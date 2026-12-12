"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const {
  AsyncLocalStorage
} = require("node:async_hooks");
const localTransactions = new WeakMap();
const transactionContext = new AsyncLocalStorage();

// A URI é uma credencial do servidor. Ela nunca é devolvida à interface.
function connectionOptions(env) {
  let url;
  try {
    url = new URL(String(env.DATABASE_URL || ""));
    decodeURIComponent(url.password);
  } catch {
    throw new Error("Configure DATABASE_URL com a conexão PostgreSQL do Supabase.");
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !/(?:^|\.)(?:supabase\.co|pooler\.supabase\.com)$/.test(url.hostname) || !url.username || !url.password || /YOUR[ _-]?(?:DATABASE[ _-]?)?PASSWORD|SUA.?SENHA|\[(?:PASSWORD|SENHA)\]/i.test(decodeURIComponent(url.password))) {
    throw new Error("Use a URI PostgreSQL do seu projeto Supabase, com a senha real do banco. Prefira Session pooler no painel Conectar.");
  }
  if (url.hostname.endsWith(".pooler.supabase.com") && url.port === "6543") {
    throw new Error("Selecione Session pooler, na porta 5432. O backend persistente usa conexões de sessão.");
  }

  // A configuração TLS explícita não pode ser substituída pelos parâmetros
  // da URI. A verificação do certificado permanece obrigatória.
  for (const name of ["ssl", "sslmode", "sslcert", "sslkey", "sslrootcert", "sslnegotiation", "uselibpqcompat"]) {
    url.searchParams.delete(name);
  }
  const ssl = {
    rejectUnauthorized: true,
    minVersion: "TLSv1.2"
  };
  if (env.SUPABASE_CA_FILE) {
    const certificate = path.isAbsolute(env.SUPABASE_CA_FILE) ? env.SUPABASE_CA_FILE : path.resolve(__dirname, env.SUPABASE_CA_FILE);
    ssl.ca = fs.readFileSync(certificate, "utf8");
  }
  return {
    connectionString: url.toString(),
    ssl,
    max: 5,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 30000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
    application_name: "alunotec"
  };
}

// Mantém as consultas parametrizadas existentes e adapta apenas o dialeto.
function postgresQuery(source) {
  let sql = String(source).trim();
  const ignore = /^INSERT\s+OR\s+IGNORE\s+INTO\b/i.test(sql);
  sql = sql.replace(/^INSERT\s+OR\s+IGNORE\s+INTO\b/i, "INSERT INTO");
  let result = "";
  let quote = "";
  let index = 0;
  for (let position = 0; position < sql.length; position++) {
    const char = sql[position];
    if (quote) {
      result += char;
      if (char === quote) {
        if (sql[position + 1] === quote) result += sql[++position];else quote = "";
      }
    } else if (char === "'" || char === '"') {
      quote = char;
      result += char;
    } else if (char === "?") {
      result += "$" + ++index;
    } else {
      result += char;
    }
  }
  result = result.replace(/(\$\d+)\s+IS\s+(NOT\s+)?NULL/gi, "$1::text IS $2NULL").replace(/([\w.]+)\s*=\s*(\$\d+)\s+COLLATE\s+NOCASE/gi, "lower($1)=lower($2)").replace(/([\w.]+)\s+COLLATE\s+NOCASE/gi, "lower($1)").replace(/\b([\w]+\.)?rowid\b/gi, "$1row_order").replace(/\bAS\s+([a-zA-Z_][\w]*)/g, (all, alias) => /[A-Z]/.test(alias) ? `AS "${alias}"` : all);
  if (ignore) result = result.replace(/;\s*$/, "") + " ON CONFLICT DO NOTHING";
  return result;
}
function safeDatabaseError(error) {
  if (error.status) return error;
  const code = String(error.code || "");
  if (code === "23505") return Object.assign(new Error("Já existe um cadastro com esses dados. Atualize a lista antes de tentar novamente."), {
    status: 409,
    code
  });
  if (code === "23503") return Object.assign(new Error("O cadastro relacionado mudou. Atualize a página e confira os vínculos."), {
    status: 409,
    code
  });
  if (["40001", "40P01"].includes(code)) return Object.assign(new Error("Outra alteração foi confirmada ao mesmo tempo. Atualize a página antes de salvar."), {
    status: 409,
    code
  });
  const message = code === "28P01" ? "O Supabase recusou a senha do banco. Confira DATABASE_URL; ela usa a senha PostgreSQL, não a Secret key da API." : ["42P01", "3F000"].includes(code) ? "A estrutura central ainda não foi preparada. Execute MIGRAR-PARA-SUPABASE.bat." : /CERT|TLS|SSL/.test(code) ? "Não foi possível verificar o certificado do banco. Confira a conexão e, se necessário, SUPABASE_CA_FILE." : "Não foi possível acessar o banco central. Confira a conexão PostgreSQL e a disponibilidade do Supabase. Nenhum banco local foi usado como substituto.";
  return Object.assign(new Error(message), {
    status: 503,
    code
  });
}
function createPostgresDatabase(pool, project = "Supabase") {
  const context = new AsyncLocalStorage();
  const initializedClients = new WeakSet();
  const clientStates = new WeakMap();
  let connected = false;
  let lastError = "";
  function unavailable(error) {
    const safe = safeDatabaseError(error);
    connected = false;
    lastError = safe.message;
    return safe;
  }
  function brokenConnection(error) {
    const code = String(error.code || "");
    return /^(?:08|57P0[123])/.test(code) || ["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EPIPE", "ENETUNREACH", "EHOSTUNREACH", "ENETDOWN", "EHOSTDOWN", "ENOTFOUND", "EAI_AGAIN"].includes(code) || /connection (?:terminated|closed)|client .*not queryable|socket hang up|write after end/i.test(error.message || "");
  }

  // O pool só cuida do cliente ocioso. Durante uma transação, inclusive entre
  // consultas, o cliente também precisa de um listener próprio de erro.
  function observeClient(client) {
    let state = clientStates.get(client);
    if (state) return state;
    state = {
      failure: null
    };
    clientStates.set(client, state);
    if (typeof client.on === "function") {
      client.on("error", error => {
        state.failure = unavailable(error);
      });
    }
    return state;
  }
  function onIdleError(error, client) {
    const safe = unavailable(error);
    if (client) observeClient(client).failure = safe;
    // O próprio pg remove clientes ociosos que emitiram erro. Não liberar
    // novamente aqui: o cliente em uso será descartado no seu finally.
  }
  if (typeof pool.on === "function") {
    pool.on("error", onIdleError);
    pool.on("connect", observeClient);
    pool.on("acquire", observeClient);
  }

  // Cada SQL é enviado uma única vez. Uma falha no COMMIT pode deixar o
  // resultado incerto; repetir a transação automaticamente duplicaria escritas.
  async function execute(client, sql, values = []) {
    const state = observeClient(client);
    if (state.failure) throw state.failure;
    try {
      const result = await client.query(sql, values);
      if (state.failure) throw state.failure;
      connected = true;
      lastError = "";
      return result;
    } catch (error) {
      const safe = unavailable(error);
      if (brokenConnection(error)) state.failure = safe;
      throw state.failure || safe;
    }
  }
  async function acquire() {
    let client;
    try {
      client = await pool.connect();
      const state = observeClient(client);
      if (state.failure) throw state.failure;
      if (!initializedClients.has(client)) {
        await execute(client, "SET search_path TO alunotec,pg_catalog");
        await execute(client, "SET statement_timeout TO 15000");
        initializedClients.add(client);
      }
      return client;
    } catch (error) {
      const safe = unavailable(error);
      if (client) client.release(safe);
      throw safe;
    }
  }
  function release(client) {
    // Um valor verdadeiro faz o pool destruir a conexão rompida. Na próxima
    // aquisição ele abre outra conexão e aplica novamente a configuração SQL.
    client.release(clientStates.get(client)?.failure || undefined);
  }
  async function rollback(client, savepoint = "") {
    const state = observeClient(client);
    if (state.failure) return;
    try {
      await execute(client, savepoint ? "ROLLBACK TO SAVEPOINT " + savepoint : "ROLLBACK");
      if (savepoint) await execute(client, "RELEASE SAVEPOINT " + savepoint);
    } catch (error) {
      // Não mascarar o erro que motivou o rollback. A conexão fica inutilizada
      // para impedir um COMMIT posterior de uma transação que não foi restaurada.
      state.failure = unavailable(error);
    }
  }
  async function query(sql, values = []) {
    const active = context.getStore();
    let client;
    try {
      client = active?.client || (await acquire());
      return await execute(client, sql, values);
    } finally {
      if (client && !active) release(client);
    }
  }
  const database = {
    dialect: "postgres",
    prepare(sql) {
      const text = postgresQuery(sql);
      return {
        async get(...values) {
          return (await query(text, values)).rows[0];
        },
        async all(...values) {
          return (await query(text, values)).rows;
        },
        async run(...values) {
          const result = await query(text, values);
          return {
            changes: result.rowCount || 0
          };
        }
      };
    },
    async exec(sql) {
      if (/^\s*(?:BEGIN|COMMIT|ROLLBACK)\b/i.test(sql)) {
        throw new Error("Use uma transação vinculada ao mesmo cliente PostgreSQL.");
      }
      return query(sql);
    },
    async transaction(operation) {
      const active = context.getStore();
      if (active) {
        const name = "alunotec_nested_" + ++active.sequence;
        await execute(active.client, "SAVEPOINT " + name);
        try {
          const result = await operation();
          await execute(active.client, "RELEASE SAVEPOINT " + name);
          return result;
        } catch (error) {
          await rollback(active.client, name);
          throw error;
        }
      }
      const client = await acquire();
      try {
        await execute(client, "BEGIN");
        return await context.run({
          client,
          sequence: 0
        }, async () => {
          const result = await operation();
          await execute(client, "COMMIT");
          return result;
        });
      } catch (error) {
        await rollback(client);
        throw error;
      } finally {
        release(client);
      }
    },
    async advisoryLock(key) {
      if (!context.getStore()) throw new Error("O bloqueio precisa estar dentro de uma transação.");
      await query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [String(key)]);
    },
    async check() {
      await query("SELECT 1");
      return database.status();
    },
    status() {
      return {
        configured: true,
        connected,
        centralized: true,
        project,
        lastError
      };
    },
    async close() {
      try {
        await pool.end();
      } finally {
        connected = false;
        if (typeof pool.removeListener === "function") {
          // Conservar o listener de erro até o pool ser coletado: um socket
          // encerrado ainda pode entregar um evento atrasado durante o shutdown.
          pool.removeListener("connect", observeClient);
          pool.removeListener("acquire", observeClient);
        }
      }
    }
  };
  return database;
}

// O mesmo contrato permite verificar o modo legado em bancos descartáveis.
// O modo PostgreSQL nunca muda para SQLite quando há uma falha de rede.
async function transaction(db, operation) {
  if (typeof db.transaction === "function") return db.transaction(operation);
  if (transactionContext.getStore() === db) return operation();
  const previous = localTransactions.get(db) || Promise.resolve();
  const task = previous.catch(() => {}).then(async () => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = await transactionContext.run(db, operation);
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  });
  localTransactions.set(db, task);
  return task.finally(() => {
    if (localTransactions.get(db) === task) localTransactions.delete(db);
  });
}
async function advisoryLock(db, key) {
  if (db.dialect === "postgres") await db.advisoryLock(key);
}
async function openDatabase(env, options = {}) {
  const mode = String(env.ALUNOTEC_STORAGE || (env.DATABASE_URL ? "postgres" : "sqlite")).toLowerCase();
  if (mode === "postgres") {
    const config = connectionOptions(env);
    const {
      Pool,
      types
    } = require("pg");
    types.setTypeParser(20, value => {
      const number = Number(value);
      if (!Number.isSafeInteger(number)) throw new Error("O banco retornou um número fora do limite seguro.");
      return number;
    });
    const pool = new Pool(config);
    const db = createPostgresDatabase(pool, new URL(config.connectionString).hostname);
    try {
      await db.check();
      if (!options.allowUninitialized) {
        const state = await db.prepare("SELECT value FROM app_metadata WHERE key='migration_complete'").get();
        if (state?.value !== "1") throw new Error("O banco central ainda não recebeu a migração. Execute MIGRAR-PARA-SUPABASE.bat antes de iniciar.");
      }
      return db;
    } catch (error) {
      await db.close();
      throw error;
    }
  }
  if (mode !== "sqlite") throw new Error("ALUNOTEC_STORAGE deve ser postgres ou sqlite.");
  const {
    DatabaseSync
  } = require("node:sqlite");
  const filename = env.ALUNOTEC_DB ? path.resolve(__dirname, env.ALUNOTEC_DB) : path.join(__dirname, "data", "alunotec.sqlite");
  fs.mkdirSync(path.dirname(filename), {
    recursive: true
  });
  const db = new DatabaseSync(filename);
  db.dialect = "sqlite";
  return db;
}
async function codeSecretFor(db, env) {
  if (db.dialect === "postgres") {
    const row = await db.prepare("SELECT value FROM app_metadata WHERE key='code_secret'").get();
    if (!row?.value) throw new Error("A chave de identificação ainda não foi migrada. Execute MIGRAR-PARA-SUPABASE.bat.");
    if (env.ALUNOTEC_CODE_SECRET && env.ALUNOTEC_CODE_SECRET !== row.value) {
      throw new Error("ALUNOTEC_CODE_SECRET difere da chave central. Preserve a chave da migração para manter os identificadores existentes.");
    }
    return row.value;
  }
  if (env.ALUNOTEC_CODE_SECRET) return env.ALUNOTEC_CODE_SECRET;
  const filename = path.join(__dirname, "data", "code.key");
  fs.mkdirSync(path.dirname(filename), {
    recursive: true
  });
  try {
    return fs.readFileSync(filename, "utf8").trim();
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    const secret = crypto.randomBytes(32).toString("hex");
    fs.writeFileSync(filename, secret, {
      mode: 0o600,
      flag: "wx"
    });
    return secret;
  }
}
module.exports = {
  openDatabase,
  createPostgresDatabase,
  connectionOptions,
  postgresQuery,
  transaction,
  advisoryLock,
  codeSecretFor,
  safeDatabaseError
};
