const {
  test
} = require("node:test");
const assert = require("node:assert/strict");
const {
  EventEmitter
} = require("node:events");
const {
  connectionOptions,
  postgresQuery,
  createPostgresDatabase
} = require("../backend/database.js");
const {
  databaseURL
} = require("../backend/configure.js");
const {
  createFixture
} = require("./helpers/postgres-fixture.cjs");
const uri = "postgresql://postgres.ficticio:senha-ficticia@aws-0-sa-east-1.pooler.supabase.com:5432/postgres";
test("A conexão exige Supabase, senha do banco, Session pooler e certificado TLS verificado", () => {
  for (const address of ["https://projeto.supabase.co", "postgresql://postgres:senha@exemplo.invalid/postgres", uri.replace(":5432/", ":6543/"), uri.replace("senha-ficticia", "[YOUR-PASSWORD]"), uri.replace("senha-ficticia", "[YOUR-DATABASE-PASSWORD]")]) {
    assert.throws(() => connectionOptions({
      DATABASE_URL: address
    }));
  }
  const options = connectionOptions({
    DATABASE_URL: uri + "?sslmode=disable&ssl=0&uselibpqcompat=true"
  });
  assert.equal(options.ssl.rejectUnauthorized, true);
  assert.equal(options.ssl.minVersion, "TLSv1.2");
  assert.equal(options.keepAlive, true);
  assert.equal(options.keepAliveInitialDelayMillis, 10000);
  assert.equal(new URL(options.connectionString).searchParams.has("sslmode"), false);
  assert.equal(new URL(options.connectionString).searchParams.has("ssl"), false);
});
test("O campo separado da senha codifica símbolos sem executar ou expor seu conteúdo", () => {
  const password = " senha@#%$`'á:/com-simbolos ";
  const result = databaseURL(uri.replace("senha-ficticia", "[YOUR-PASSWORD]"), password);
  assert.equal(decodeURIComponent(new URL(result).password), password);
  assert.doesNotThrow(() => connectionOptions({
    DATABASE_URL: result
  }));
});
test("Consultas continuam parametrizadas, preservam aliases e ignoram interrogações literais", () => {
  const sql = postgresQuery("SELECT '?' AS exemplo, password_ready AS passwordReady FROM users WHERE email=? COLLATE NOCASE AND id=?");
  assert.match(sql, /'\?' AS exemplo/);
  assert.match(sql, /AS "passwordReady"/);
  assert.match(sql, /lower\(email\)=lower\(\$1\)/);
  assert.match(sql, /id=\$2/);
  assert.match(postgresQuery("INSERT OR IGNORE INTO audit_events(id) VALUES(?)"), /ON CONFLICT DO NOTHING$/);
});
test("Uma transação e seus savepoints usam o mesmo cliente e revertem somente a parte que falhou", async () => {
  const fixture = await createFixture();
  try {
    const before = fixture.calls.length;
    await fixture.db.transaction(async () => {
      await fixture.db.prepare("INSERT INTO app_state(scope_key,revision,payload,updated_at) VALUES(?,?,?,?)").run("retained", 1, "{}", "data-ficticia");
      await assert.rejects(fixture.db.transaction(async () => {
        await fixture.db.prepare("INSERT INTO app_state(scope_key,revision,payload,updated_at) VALUES(?,?,?,?)").run("rolled-back", 1, "{}", "data-ficticia");
        throw new Error("falha fictícia");
      }), /falha fictícia/);
    });
    const calls = fixture.calls.slice(before);
    assert.equal(new Set(calls.map(call => call.client)).size, 1);
    assert.ok(calls.some(call => call.sql.startsWith("ROLLBACK TO SAVEPOINT")));
    assert.equal((await fixture.db.prepare("SELECT count(*) AS total FROM app_state").get()).total, 1);
    assert.equal((await fixture.db.prepare("SELECT scope_key FROM app_state").get()).scope_key, "retained");
  } finally {
    await fixture.close();
  }
});
test("Uma falha de rede não troca para SQLite e não divulga a URI ou a senha", async () => {
  const pool = new EventEmitter();
  pool.connect = async () => {
    throw Object.assign(new Error("Conexão recusada: " + uri), {
      code: "ECONNREFUSED"
    });
  };
  pool.end = async () => {};
  const db = createPostgresDatabase(pool, "projeto-ficticio");
  await assert.rejects(db.check(), error => {
    assert.equal(error.status, 503);
    assert.equal(error.message.includes("senha-ficticia"), false);
    return true;
  });
  assert.equal(db.dialect, "postgres");
  assert.equal(db.status().connected, false);
  pool.emit("error", Object.assign(new Error("falha externa"), {
    code: "ECONNRESET"
  }));
  assert.equal(db.status().connected, false);
  assert.equal(db.status().lastError.includes("senha-ficticia"), false);
  await db.close();
});
