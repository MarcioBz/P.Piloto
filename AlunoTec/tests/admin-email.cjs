/* Correção de e-mail sobre PostgreSQL descartável. Nenhuma mensagem real é enviada. */
const {
  test
} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  readAdminRegistry
} = require("../backend/admin-registry.js");
const {
  createAccounts
} = require("../backend/accounts.js");
const {
  startServer
} = require("../backend/server.js");
const {
  createFixture
} = require("./helpers/postgres-fixture.cjs");
const oldEmail = "anterior@example.invalid";
const newEmail = "corrigido@example.invalid";
function registry(previousEmails = [oldEmail]) {
  return {
    entries: [{
      name: "Administrador de teste",
      email: newEmail,
      previousEmails
    }],
    allowed: email => String(email).toLowerCase() === newEmail
  };
}
function options(fixture, adminRegistry = registry(), mailer) {
  return {
    database: fixture.db,
    env: {
      HOST: "127.0.0.1",
      PORT: "0",
      GMAIL_USER: "",
      GMAIL_APP_PASSWORD: ""
    },
    adminRegistry,
    mailer,
    installSignalHandlers: false
  };
}
test("Endereços anteriores identificam a conta sem autorizar o login antigo", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "alunotec-email-registry-"));
  const file = path.join(directory, "administradores.json");
  try {
    const entry = {
      nome: "Administrador",
      email: newEmail,
      emailsAnteriores: [oldEmail.toUpperCase()]
    };
    fs.writeFileSync(file, JSON.stringify({
      administradores: [entry]
    }));
    const result = readAdminRegistry(file);
    assert.equal(result.allowed(newEmail), true);
    assert.equal(result.allowed(oldEmail), false);
    assert.deepEqual(result.entries[0].previousEmails, [oldEmail]);
    for (const invalid of [[newEmail], [oldEmail, oldEmail], ["inválido"], oldEmail]) {
      fs.writeFileSync(file, JSON.stringify({
        administradores: [{
          ...entry,
          emailsAnteriores: invalid
        }]
      }));
      assert.throws(() => readAdminRegistry(file), /anteriores|emailsAnteriores/);
    }
  } finally {
    fs.rmSync(directory, {
      recursive: true,
      force: true
    });
  }
});
test("A correção preserva a conta e seus dados; a senha inicial é enviada só ao novo endereço", async () => {
  const fixture = await createFixture();
  let app;
  try {
    const accounts = createAccounts(fixture.db);
    const saved = await accounts.save({
      name: "Administrador de teste",
      email: oldEmail,
      role: "ADMINISTRADOR"
    });
    await fixture.db.prepare("UPDATE users SET password_ready=1 WHERE id=?").run(saved.id);
    const before = await fixture.db.prepare("SELECT * FROM users WHERE id=?").get(saved.id);
    const scope = "admin:" + saved.id;
    await fixture.db.prepare("INSERT INTO app_state(scope_key,revision,payload,updated_at) VALUES(?,?,?,?)").run(scope, 7, '{"turmas":["preservada"]}', "data-ficticia");
    await fixture.db.prepare("INSERT INTO sessions(token_hash,user_id,csrf_hash,csrf_token,expires_at,created_at) VALUES(?,?,?,?,?,?)").run("sessao-antiga", saved.id, "hash-ficticio", "token-ficticio", Date.now() + 60000, "data-ficticia");
    await fixture.db.prepare("INSERT INTO password_recovery(id,user_id,email_hash,code_hash,expires_at,created_at) VALUES(?,?,?,?,?,?)").run("recuperacao-antiga", saved.id, "email-hash-ficticio", "codigo-hash-ficticio", Date.now() + 60000, Date.now());
    await fixture.db.prepare("INSERT INTO audit_events(id,scope_key,actor_id,actor_name,actor_role,actor_email,action,message,created_at) VALUES(?,?,?,?,?,?,?,?,?)").run("evento-preservado", scope, saved.id, "Administrador de teste", "ADMINISTRADOR", oldEmail, "teste", "Registro histórico", "data-ficticia");
    await fixture.db.prepare("INSERT INTO notification_receipts(event_id,account_key,read_at) VALUES(?,?,?)").run("evento-preservado", "admin:" + saved.id, "data-ficticia");
    app = await startServer(options(fixture));
    const updated = await fixture.db.prepare("SELECT * FROM users WHERE email=?").get(newEmail);
    assert.equal(updated.id, before.id);
    assert.equal(updated.password_hash, before.password_hash);
    assert.equal(updated.password_salt, before.password_salt);
    assert.equal(updated.created_at, before.created_at);
    assert.equal(updated.password_ready, 0);
    assert.equal((await fixture.db.prepare("SELECT count(*) AS total FROM users").get()).total, 1);
    assert.equal((await fixture.db.prepare("SELECT count(*) AS total FROM sessions").get()).total, 0);
    assert.equal((await fixture.db.prepare("SELECT count(*) AS total FROM password_recovery").get()).total, 0);
    assert.equal((await fixture.db.prepare("SELECT revision FROM app_state WHERE scope_key=?").get(scope)).revision, 7);
    assert.equal((await fixture.db.prepare("SELECT actor_email FROM audit_events WHERE id=?").get("evento-preservado")).actor_email, oldEmail);
    assert.equal((await fixture.db.prepare("SELECT count(*) AS total FROM notification_receipts").get()).total, 1);
    await app.close();
    app = null;
    const messages = [];
    let delivered;
    const delivery = new Promise(resolve => {
      delivered = resolve;
    });
    const mailer = {
      enabled: true,
      send: async message => {
        messages.push(message);
        delivered();
      }
    };
    app = await startServer(options(fixture, registry(), mailer));
    await delivery;
    const ready = await fixture.db.prepare("SELECT id,password_ready,must_change_password FROM users WHERE email=?").get(newEmail);
    assert.equal(ready.id, before.id);
    assert.equal(ready.password_ready, 1);
    assert.equal(ready.must_change_password, 1);
    assert.equal(messages.length, 1);
    assert.equal(messages[0].to, newEmail);
    const initialPassword = messages[0].text.match(/Senha inicial: ([^\n]+)/)[1];
    const origin = `http://127.0.0.1:${app.server.address().port}`;
    for (const [email, expected] of [[oldEmail, 401], [newEmail, 200]]) {
      const response = await fetch(origin + "/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: origin
        },
        body: JSON.stringify({
          email,
          password: initialPassword,
          role: "ADMINISTRADOR"
        })
      });
      assert.equal(response.status, expected);
      await response.json();
    }
    await app.close();
    app = await startServer(options(fixture, registry(), mailer));
    await fixture.db.check();
    assert.equal(messages.length, 1, "Reiniciar não deve reenviar a senha já emitida.");
  } finally {
    if (app) await app.close();
    await fixture.close();
  }
});
test("Contas diferentes com o endereço antigo e o novo interrompem a correção", async () => {
  const fixture = await createFixture();
  try {
    const accounts = createAccounts(fixture.db);
    await accounts.save({
      name: "Antigo",
      email: oldEmail,
      role: "ADMINISTRADOR"
    });
    await accounts.save({
      name: "Novo",
      email: newEmail,
      role: "ADMINISTRADOR"
    });
    await assert.rejects(startServer(options(fixture)), /contas diferentes/);
    assert.equal((await fixture.db.prepare("SELECT count(*) AS total FROM users").get()).total, 2);
  } finally {
    await fixture.close();
  }
});
test("Uma correção não promove uma conta institucional para administrador", async () => {
  const fixture = await createFixture();
  try {
    await createAccounts(fixture.db).save({
      name: "Institucional",
      email: oldEmail,
      role: "INSTITUCIONAL"
    });
    await assert.rejects(startServer(options(fixture)), /outro perfil/);
    const remaining = await fixture.db.prepare("SELECT email,role FROM users").get();
    assert.equal(remaining.email, oldEmail);
    assert.equal(remaining.role, "INSTITUCIONAL");
  } finally {
    await fixture.close();
  }
});
test("Uma colisão posterior reverte a correção anterior na mesma transação", async () => {
  const fixture = await createFixture();
  try {
    const accounts = createAccounts(fixture.db);
    const first = await accounts.save({
      name: "Primeiro",
      email: oldEmail,
      role: "ADMINISTRADOR"
    });
    await fixture.db.prepare("UPDATE users SET password_ready=1 WHERE id=?").run(first.id);
    const secondEmail = "outro-anterior@example.invalid";
    await accounts.save({
      name: "Segundo",
      email: secondEmail,
      role: "ADMINISTRADOR"
    });
    await assert.rejects(startServer(options(fixture, registry([oldEmail, secondEmail]))), /contas diferentes/);
    const restored = await fixture.db.prepare("SELECT email,password_ready FROM users WHERE id=?").get(first.id);
    assert.equal(restored.email, oldEmail);
    assert.equal(restored.password_ready, 1);
    assert.equal(await fixture.db.prepare("SELECT id FROM users WHERE email=?").get(newEmail), undefined);
  } finally {
    await fixture.close();
  }
});
