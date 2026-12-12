"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const net = require("node:net");
const {
  DatabaseSync,
  backup
} = require("node:sqlite");
const {
  openDatabase
} = require("./database.js");
const {
  createQuestions
} = require("./terminal.js");
const tables = [["login_limits", ["identity"]], ["initial_password_reservations", ["fingerprint"]], ["institutions", ["id"]], ["teachers", ["id"]], ["users", ["id"]], ["revoked_teacher_codes", ["code_hash"]], ["teacher_workbooks", ["id"]], ["sessions", ["token_hash"]], ["app_state", ["scope_key"]], ["audit_events", ["id"]], ["notification_receipts", ["event_id", "account_key"]], ["password_recovery", ["id"]], ["cloud_state_history", ["id"]], ["audit_cloud_outbox", ["id"]],
  ["credential_secrets", ["id"]]
];
const jsonColumns = new Set(["payload", "assignments", "attendance", "diary", "grades", "class_ids"]);
const identifier = value => '"' + String(value).replace(/"/g, '""') + '"';
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  }
  return value;
}
function sameValue(column, first, second) {
  if (first === second) return true;
  if (jsonColumns.has(column)) {
    try {
      return JSON.stringify(canonical(JSON.parse(first))) === JSON.stringify(canonical(JSON.parse(second)));
    } catch {
      return false;
    }
  }
  return typeof first === "number" && Number(second) === first;
}

// A leitura é feita em uma transação consistente, sem alterar o SQLite.
function readSnapshot(filename, secretFilename, secretOverride = null) {
  const source = new DatabaseSync(filename, {
    readOnly: true
  });
  try {
    const check = source.prepare("PRAGMA quick_check").get();
    if (Object.values(check)[0] !== "ok") throw new Error("O SQLite não passou na verificação de integridade. Preserve o arquivo e revise-o antes de migrar.");
    if (source.prepare("PRAGMA foreign_key_check").all().length) throw new Error("O SQLite tem vínculos pendentes. A migração foi interrompida sem alterar os dados.");
    source.exec("BEGIN");
    const present = new Set(source.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name));
    const records = {};
    for (const [table] of tables) {
      records[table] = present.has(table) ? source.prepare("SELECT * FROM " + identifier(table)).all() : [];
    }
    source.exec("COMMIT");
    const encrypted = records.institutions.length + records.teachers.length + records.revoked_teacher_codes.length + records.password_recovery.length + records.credential_secrets.length;
    const secret = secretOverride || (fs.existsSync(secretFilename) ? fs.readFileSync(secretFilename, "utf8").trim() : null);
    if (encrypted && !secret) throw new Error("O arquivo code.key é necessário para preservar os códigos existentes. Restaure a chave local antes de migrar.");
    const fingerprint = crypto.createHash("sha256").update(JSON.stringify({
      records,
      secret
    })).digest("hex");
    return {
      records,
      secret,
      fingerprint,
      counts: Object.fromEntries(tables.map(([table]) => [table, records[table].length]))
    };
  } finally {
    source.close();
  }
}
async function insertPreserving(db, table, keys, rows) {
  const columns = await db.prepare("SELECT column_name FROM information_schema.columns WHERE table_schema='alunotec' AND table_name=?").all(table);
  const known = new Set(columns.map(row => row.column_name));
  for (const row of rows) {
    const names = Object.keys(row).filter(name => name !== "row_order");
    if (names.some(name => !known.has(name))) throw new Error("A tabela " + table + " tem campos de outra versão. A importação foi cancelada sem substituir dados.");
    const placeholders = names.map(() => "?").join(",");
    const values = names.map(name => row[name]);
    await db.prepare("INSERT INTO " + identifier(table) + "(" + names.map(identifier).join(",") + ") VALUES(" + placeholders + ") ON CONFLICT(" + keys.map(identifier).join(",") + ") DO NOTHING").run(...values);
    const existing = await db.prepare("SELECT * FROM " + identifier(table) + " WHERE " + keys.map(key => identifier(key) + "=?").join(" AND ")).get(...keys.map(key => row[key]));
    if (!existing || names.some(name => !sameValue(name, row[name], existing[name]))) {
      throw new Error("Há um registro diferente na tabela central " + table + ". A migração foi cancelada para preservar as duas versões; nenhum registro remoto foi sobrescrito.");
    }
  }
}

// A criação das tabelas e a importação pertencem à mesma transação.
// Uma falha reverte tudo, mantendo intacto o banco que já existia.
async function migrateSnapshot(db, snapshot) {
  if (db.dialect !== "postgres") throw new Error("A migração precisa de uma conexão PostgreSQL do Supabase.");
  return db.transaction(async () => {
    await db.advisoryLock("alunotec-full-migration");
    await db.exec(fs.readFileSync(path.join(__dirname, "supabase-central-schema.sql"), "utf8"));
    const version = await db.prepare("SELECT value FROM app_metadata WHERE key='schema_version'").get();
    if (version?.value !== "1") throw new Error("A estrutura central pertence a outra versão do AlunoTec. Nenhum dado foi importado.");
    const previous = await db.prepare("SELECT counts FROM migration_log WHERE source_hash=?").get(snapshot.fingerprint);
    if (previous) return {
      alreadyImported: true,
      counts: JSON.parse(previous.counts)
    };
    const centralSecret = await db.prepare("SELECT value FROM app_metadata WHERE key='code_secret'").get();
    if (centralSecret && snapshot.secret && centralSecret.value !== snapshot.secret) {
      throw new Error("O banco central usa outra chave de identificação. A migração foi cancelada para preservar os códigos existentes.");
    }
    const secret = centralSecret?.value || snapshot.secret || crypto.randomBytes(32).toString("hex");
    await db.prepare("INSERT INTO app_metadata(key,value) VALUES('code_secret',?) ON CONFLICT DO NOTHING").run(secret);
    for (const [table, keys] of tables) await insertPreserving(db, table, keys, snapshot.records[table] || []);

    // Preserva também o que já foi enviado às duas tabelas da primeira fase.
    // Elas permanecem no esquema public, sem exclusão ou truncamento.
    const oldState = await db.prepare("SELECT to_regclass('public.alunotec_school_state') AS existing").get();
    if (oldState.existing) {
      const rows = await db.prepare("SELECT scope_key,revision,payload,updated_at FROM public.alunotec_school_state").all();
      await insertPreserving(db, "app_state", ["scope_key"], rows.map(row => ({
        scope_key: row.scope_key,
        revision: Number(row.revision),
        payload: typeof row.payload === "string" ? row.payload : JSON.stringify(row.payload),
        updated_at: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at
      })));
    }
    const oldAudit = await db.prepare("SELECT to_regclass('public.alunotec_audit_events') AS existing").get();
    if (oldAudit.existing) {
      const rows = await db.prepare("SELECT id,scope_key,actor_id,actor_name,actor_role,actor_email,action,message,class_ids,target_teacher,visibility,created_at FROM public.alunotec_audit_events").all();
      await insertPreserving(db, "audit_events", ["id"], rows.map(row => ({
        ...row,
        created_at: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at
      })));
    }
    await db.prepare("INSERT INTO migration_log(source_hash,completed_at,counts) VALUES(?,?,?)").run(snapshot.fingerprint, new Date().toISOString(), JSON.stringify(snapshot.counts));
    await db.prepare("INSERT INTO app_metadata(key,value) VALUES('migration_complete','1') ON CONFLICT(key) DO UPDATE SET value=excluded.value").run();
    return {
      alreadyImported: false,
      counts: snapshot.counts
    };
  });
}
async function serverRunning(host, port) {
  return new Promise(resolve => {
    const socket = net.createConnection({
      host,
      port
    });
    const done = value => {
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(800, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}
async function main() {
  if (typeof backup !== "function") throw new Error("A migração requer Node.js 22.16 ou superior. A versão 24 que você já usa é compatível.");
  process.loadEnvFile(path.join(__dirname, ".env"));
  if (await serverRunning(process.env.HOST || "127.0.0.1", Number(process.env.PORT || 3000))) {
    throw new Error("Encerre o servidor antigo com Ctrl+C antes da migração. A porta do AlunoTec ainda está em uso.");
  }
  const filename = process.env.ALUNOTEC_DB ? path.resolve(__dirname, process.env.ALUNOTEC_DB) : path.join(__dirname, "data", "alunotec.sqlite");
  if (!fs.existsSync(filename)) throw new Error("O SQLite local não foi encontrado. Preserve a pasta backend/data do projeto atual antes de migrar.");
  const localSecret = path.join(__dirname, "data", "code.key");
  const snapshot = readSnapshot(filename, localSecret, process.env.ALUNOTEC_CODE_SECRET);
  console.log("Registros que serão preservados e importados:");
  for (const [table, count] of Object.entries(snapshot.counts)) console.log(`  ${table}: ${count}`);
  const terminal = createQuestions();
  let accepted;
  try {
    accepted = /^(s|sim)$/i.test(await terminal.ask("Criar o banco central e importar essa cópia, sem apagar o SQLite? (s/N): "));
  } finally {
    terminal.close();
  }
  if (!accepted) {
    console.log("Migração cancelada. Nenhum dado foi alterado.");
    return;
  }
  const db = await openDatabase({
    ...process.env,
    ALUNOTEC_STORAGE: "postgres"
  }, {
    allowUninitialized: true
  });
  try {
    const directory = path.join(__dirname, "backups", new Date().toISOString().replace(/[:.]/g, "-"));
    fs.mkdirSync(directory, {
      recursive: true,
      mode: 0o700
    });
    const source = new DatabaseSync(filename, {
      readOnly: true
    });
    try {
      await backup(source, path.join(directory, "alunotec.sqlite"));
    } finally {
      source.close();
    }
    const secretFilename = localSecret;
    if (fs.existsSync(secretFilename)) fs.copyFileSync(secretFilename, path.join(directory, "code.key"));
    const result = await migrateSnapshot(db, snapshot);
    console.log(result.alreadyImported ? "Essa cópia já havia sido migrada; os dados centrais atuais foram mantidos." : "Migração concluída. Contas, sessões, cadastros e registros estão no Supabase.");
    console.log("O SQLite e o backup local foram preservados. Agora execute INICIAR.bat.");
  } finally {
    await db.close();
  }
}
if (require.main === module) main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
module.exports = {
  readSnapshot,
  migrateSnapshot,
  insertPreserving,
  tables,
  serverRunning
};
