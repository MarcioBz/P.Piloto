/* Usa o pg.Pool real com conexões locais controladas: nenhuma chamada ao Supabase. */
const {
  test
} = require("node:test");
const assert = require("node:assert/strict");
const {
  EventEmitter
} = require("node:events");
const {
  createRequire
} = require("node:module");
const path = require("node:path");
const {
  createPostgresDatabase
} = require("../backend/database.js");
const {
  createFixture
} = require("./helpers/postgres-fixture.cjs");
const {
  startServer
} = require("../backend/server.js");
const backendRequire = createRequire(path.resolve(__dirname, "../backend/package.json"));
const {
  Pool
} = backendRequire("pg");
const privateValue = "postgresql://usuario:SEGREDO-FICTICIO@banco.invalid/postgres";
const reset = () => Object.assign(new Error("read ECONNRESET " + privateValue), {
  code: "ECONNRESET"
});
function deferred() {
  let resolve;
  const promise = new Promise(done => {
    resolve = done;
  });
  return {
    promise,
    resolve
  };
}
function localPool(engine) {
  const state = {
    online: true,
    hook: null,
    clients: [],
    calls: [],
    releases: []
  };
  class LocalClient extends EventEmitter {
    constructor() {
      super();
      this._queryable = true;
      this._ending = false;
      this.id = state.clients.length + 1;
      state.clients.push(this);
    }
    connect(callback) {
      queueMicrotask(() => callback(state.online ? null : reset()));
    }
    async query(sql, values = []) {
      state.calls.push({
        client: this.id,
        sql,
        values
      });
      if (state.hook) await state.hook(this, sql, values);
      if (engine) {
        const result = !values.length && sql.includes(";") ? (await engine.exec(sql)).at(-1) : await engine.query(sql, values);
        const rows = (result?.rows || []).map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, typeof value === "bigint" ? Number(value) : value])));
        return {
          rows,
          rowCount: result?.affectedRows || rows.length
        };
      }
      return {
        rows: [{
          value: 1
        }],
        rowCount: 1
      };
    }
    end(callback) {
      this._ending = true;
      queueMicrotask(() => {
        this.emit("end");
        callback?.();
      });
    }
    fail(error = reset()) {
      this._queryable = false;
      this.emit("error", error);
    }
  }
  const pool = new Pool({
    Client: LocalClient,
    max: 1,
    idleTimeoutMillis: 0,
    connectionTimeoutMillis: 1000
  });
  pool.on("release", (error, client) => state.releases.push({
    client: client.id,
    error
  }));
  return {
    pool,
    state,
    db: createPostgresDatabase(pool, "banco-local-de-teste")
  };
}
function unavailable(error) {
  assert.equal(error.status, 503);
  assert.equal(error.code, "ECONNRESET");
  assert.doesNotMatch(error.message, /SEGREDO-FICTICIO|postgresql:\/\//);
  return true;
}
test("Erro de cliente ocioso é tratado, removido pelo pg.Pool e substituído na próxima consulta", async () => {
  const {
    pool,
    state,
    db
  } = localPool();
  try {
    await db.check();
    assert.equal(pool.idleCount, 1);
    assert.doesNotThrow(() => state.clients[0].fail());
    assert.equal(db.status().connected, false);
    assert.equal(pool.totalCount, 0);
    await db.check();
    assert.equal(db.status().connected, true);
    assert.equal(state.clients.length, 2);
    assert.equal(state.calls.filter(item => item.sql === "SET search_path TO alunotec,pg_catalog").length, 2);
    assert.equal(db.dialect, "postgres");
  } finally {
    await db.close();
  }
});
test("ECONNRESET entre consultas de uma transação não escapa do Client nem permite COMMIT", async () => {
  const {
    state,
    db
  } = localPool();
  const ready = deferred();
  const resume = deferred();
  let operations = 0;
  try {
    const pending = db.transaction(async () => {
      operations++;
      await db.prepare("UPDATE exemplo SET valor=?").run(1);
      ready.resolve();
      await resume.promise;
      return "não pode confirmar";
    });
    await ready.promise;
    assert.equal(state.clients[0].listenerCount("error"), 1);
    assert.doesNotThrow(() => state.clients[0].fail());
    resume.resolve();
    await assert.rejects(pending, unavailable);
    assert.equal(operations, 1);
    assert.equal(state.calls.filter(item => item.sql === "COMMIT").length, 0);
    assert.equal(state.releases.length, 1);
    assert.ok(state.releases[0].error);
    await db.check();
    assert.equal(state.clients.length, 2);
    assert.equal(state.calls.filter(item => item.sql.startsWith("UPDATE")).length, 1);
  } finally {
    resume.resolve();
    await db.close();
  }
});
test("Uma gravação interrompida em execução não é reenviada ao reconectar", async () => {
  const {
    state,
    db
  } = localPool();
  try {
    state.hook = async (client, sql) => {
      if (!sql.startsWith("INSERT")) return;
      const error = reset();
      client.fail(error);
      throw error;
    };
    await assert.rejects(db.prepare("INSERT INTO exemplo(valor) VALUES(?)").run(7), unavailable);
    assert.equal(state.releases.length, 1);
    assert.ok(state.releases[0].error);
    state.hook = null;
    await db.check();
    assert.equal(state.calls.filter(item => item.sql.startsWith("INSERT")).length, 1);
    assert.equal(db.status().connected, true);
  } finally {
    await db.close();
  }
});
test("Falha na confirmação da transação permanece incerta e não repete o callback ou a escrita", async () => {
  const {
    state,
    db
  } = localPool();
  let operations = 0;
  try {
    state.hook = async (client, sql) => {
      if (sql !== "COMMIT") return;
      const error = reset();
      client.fail(error);
      throw error;
    };
    await assert.rejects(db.transaction(async () => {
      operations++;
      await db.prepare("INSERT INTO exemplo(valor) VALUES(?)").run(1);
    }), unavailable);
    state.hook = null;
    await db.check();
    assert.equal(operations, 1);
    assert.equal(state.calls.filter(item => item.sql === "COMMIT").length, 1);
    assert.equal(state.calls.filter(item => item.sql.startsWith("INSERT")).length, 1);
  } finally {
    await db.close();
  }
});
test("Quedas na aquisição e na configuração inicial descartam a conexão uma única vez", async () => {
  for (const phase of ["acquire", "search_path", "timeout"]) {
    const {
      pool,
      state,
      db
    } = localPool();
    let fail = true;
    const duringAcquire = client => {
      if (phase === "acquire" && fail) queueMicrotask(() => client.fail());
    };
    pool.on("acquire", duringAcquire);
    state.hook = async (client, sql) => {
      if (!fail || phase === "acquire") return;
      if (phase === "search_path" && sql.includes("search_path") || phase === "timeout" && sql.includes("statement_timeout")) {
        const error = reset();
        client.fail(error);
        throw error;
      }
    };
    try {
      await assert.rejects(db.check(), unavailable);
      assert.equal(state.releases.length, 1, phase);
      assert.ok(state.releases[0].error);
      fail = false;
      await db.check();
      assert.equal(state.clients.length, 2, phase);
      assert.equal(db.status().connected, true);
    } finally {
      await db.close();
    }
  }
});
test("Reutilizar conexões não acumula listeners e eventos tardios no encerramento continuam tratados", async () => {
  const {
    pool,
    state,
    db
  } = localPool();
  for (let index = 0; index < 16; index++) {
    await db.check();
    assert.equal(state.clients.length, 1);
    assert.equal(state.clients[0].listenerCount("error"), 2);
  }
  assert.equal(state.calls.filter(item => item.sql.includes("search_path")).length, 1);
  assert.equal(pool.listenerCount("connect"), 1);
  await db.close();
  assert.equal(pool.listenerCount("connect"), 0);
  assert.doesNotThrow(() => state.clients[0].fail());
  assert.equal(db.status().connected, false);
  assert.doesNotMatch(db.status().lastError, /SEGREDO-FICTICIO/);
});
test("Rollback com falha preserva o erro original e descarta o cliente sem liberar duas vezes", async () => {
  const {
    state,
    db
  } = localPool();
  const original = Object.assign(new Error("Validação fictícia"), {
    status: 422
  });
  try {
    state.hook = async (client, sql) => {
      if (sql === "ROLLBACK") throw reset();
    };
    await assert.rejects(db.transaction(async () => {
      throw original;
    }), error => error === original);
    assert.equal(state.releases.length, 1);
    assert.ok(state.releases[0].error);
    state.hook = null;
    await db.check();
    assert.equal(state.clients.length, 2);
  } finally {
    await db.close();
  }
});
test("Um savepoint que não pôde ser restaurado impede a confirmação da transação externa", async () => {
  const {
    state,
    db
  } = localPool();
  try {
    state.hook = async (client, sql) => {
      if (sql.startsWith("ROLLBACK TO SAVEPOINT")) throw reset();
    };
    await assert.rejects(db.transaction(async () => {
      await assert.rejects(db.transaction(async () => {
        throw new Error("falha interna");
      }), /falha interna/);
      return "callback tratou o erro interno";
    }), unavailable);
    assert.equal(state.calls.filter(item => item.sql === "COMMIT").length, 0);
    assert.equal(state.releases.length, 1);
    assert.ok(state.releases[0].error);
  } finally {
    await db.close();
  }
});
test("O servidor HTTP continua aberto durante a indisponibilidade e consulta os mesmos dados após reconectar", async () => {
  const fixture = await createFixture();
  const {
    state,
    db
  } = localPool(fixture.engine);
  let app;
  try {
    app = await startServer({
      database: db,
      env: {
        HOST: "127.0.0.1",
        PORT: "0",
        ALUNOTEC_CODE_SECRET: fixture.secret
      },
      adminRegistry: {
        entries: [],
        allowed: () => false
      },
      installSignalHandlers: false
    });
    const origin = `http://127.0.0.1:${app.server.address().port}`;
    assert.equal((await fetch(origin + "/api/health")).status, 200);
    // A próxima conexão será recusada, como numa interrupção real de rede.
    state.online = false;
    assert.doesNotThrow(() => state.clients.at(-1).fail());
    const failed = await fetch(origin + "/api/health");
    assert.equal(failed.status, 503);
    assert.doesNotMatch(await failed.text(), /SEGREDO-FICTICIO|postgresql:\/\//);
    assert.equal(app.server.listening, true);
    assert.equal((await fetch(origin + "/index.html")).status, 200);
    state.online = true;
    const recovered = await fetch(origin + "/api/health");
    assert.equal(recovered.status, 200);
    assert.equal((await recovered.json()).cloudConnected, true);
    const row = await db.prepare("SELECT value FROM app_metadata WHERE key='code_secret'").get();
    assert.equal(row.value, fixture.secret);
    assert.equal(db.dialect, "postgres");
    assert.ok(state.clients.length > 1);
  } finally {
    if (app) await app.close();else await db.close();
    await fixture.close();
  }
});
