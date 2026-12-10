/* Hierarquia e isolamento entre escolas com PostgreSQL e contas descartáveis. */
const {
  test
} = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const {
  startServer
} = require("../backend/server.js");
const {
  readAdminRegistry
} = require("../backend/admin-registry.js");
const {
  createFixture
} = require("./helpers/postgres-fixture.cjs");
test("Os três endereços definidos são fundadores, inclusive o Gmail remetente", () => {
  const registry = readAdminRegistry(path.resolve(__dirname, "../backend/admin-emails.json"));
  assert.deepEqual(registry.entries.map(entry => entry.email).sort(), ["marcio.bezerramd@gmail.com", "nobreestevan@gmail.com", "aluno.tec2k26@gmail.com"].sort());
  assert.equal(registry.allowed("Aluno.Tec2K26@gmail.com"), true);
  assert.equal(registry.allowed("outro-administrador@example.invalid"), false);
  assert.equal(registry.allowed("marcio.bezerrati@gmail.com"), false);
});
test("Administradores gerenciam escolas e funcionários mantêm vínculo individual e isolamento", async () => {
  const fixture = await createFixture();
  const emails = ["fundador-um@example.invalid", "fundador-dois@example.invalid", "remetente-fundador@example.invalid"];
  const registry = {
    entries: emails.map((email, index) => ({
      email,
      name: "Fundador " + index
    })),
    allowed: email => emails.includes(String(email).toLowerCase())
  };
  const password = "senha-ficticia-de-permissoes";
  let app;
  try {
    app = await startServer({
      database: fixture.db,
      env: {
        HOST: "127.0.0.1",
        PORT: "0"
      },
      adminRegistry: registry,
      installSignalHandlers: false
    });
    const origin = `http://127.0.0.1:${app.server.address().port}`;
    async function api(route, session = {}, method = "GET", body) {
      const response = await fetch(origin + route, {
        method,
        headers: {
          "Content-Type": "application/json",
          Origin: origin,
          ...(session.cookie ? {
            Cookie: session.cookie
          } : {}),
          ...(session.csrf ? {
            "X-CSRF-Token": session.csrf
          } : {})
        },
        ...(body === undefined ? {} : {
          body: JSON.stringify(body)
        })
      });
      const cookie = response.headers.get("set-cookie");
      if (cookie) session.cookie = cookie.split(";")[0];
      const data = await response.json();
      if (data.csrfToken) session.csrf = data.csrfToken;
      return {
        status: response.status,
        data
      };
    }
    async function login(email) {
      const salt = crypto.randomBytes(16).toString("hex");
      await fixture.db.prepare("UPDATE users SET password_hash=?,password_salt=?,password_ready=1,must_change_password=0,temporary_expires_at=NULL WHERE email=?").run(crypto.scryptSync(password, salt, 64).toString("hex"), salt, email);
      const session = {};
      assert.equal((await api("/api/auth/login", session, "POST", {
        email,
        password
      })).status, 200);
      return session;
    }
    const founders = [];
    for (const email of emails) {
      const session = await login(email);
      assert.equal((await api("/api/session", session)).data.isFounder, true);
      founders.push(session);
    }
    const owner = founders[0];
    const createdA = await api("/api/institutions", owner, "POST", {
      name: "Escola A",
      inep: "12345678"
    });
    assert.equal(createdA.status, 201);
    const schoolA = createdA.data.institution;
    const createdB = await api("/api/institutions", owner, "POST", {
      name: "Escola B",
      inep: "87654321"
    });
    assert.equal(createdB.status, 201);
    assert.equal(createdB.data.selected, false);
    const schoolB = createdB.data.institution;
    const stateFor = school => ({
      alunotec_turmas_v2: JSON.stringify({
        base: [],
        electives: [{
          id: "eletiva-" + school.id,
          name: school.name,
          year: "2026",
          status: "Ativa",
          students: []
        }]
      })
    });
    assert.equal((await api("/api/state", owner, "PUT", {
      expectedRevision: 0,
      state: stateFor(schoolA)
    })).status, 200);
    const oldFounderSession = {
      ...owner
    };
    assert.equal((await api(`/api/institutions/${schoolB.id}/select`, owner, "POST", {})).status, 200);
    assert.equal((await api("/api/session", oldFounderSession)).data.authenticated, false);
    assert.equal((await api("/api/state", {
      cookie: owner.cookie,
      csrf: oldFounderSession.csrf
    }, "PUT", {
      expectedRevision: 0,
      state: stateFor(schoolA)
    })).status, 403);
    assert.equal((await api("/api/state", owner, "PUT", {
      expectedRevision: 0,
      state: stateFor(schoolB)
    })).status, 200);
    // No modelo atual, todo ADMINISTRADOR gerencia instituições; funcionários ficam na própria escola.
    const adminEmail = "administrador-a@example.invalid";
    const created = await api("/api/accounts", founders[1], "POST", {
      name: "Admin A",
      email: adminEmail,
      role: "ADMINISTRADOR",
      institutionId: schoolA.id,
      isFounder: true
    });
    assert.equal(created.status, 201);
    const admin = await login(adminEmail);
    assert.equal((await api("/api/session", admin)).data.isFounder, false);
    assert.equal((await api("/api/accounts", admin, "POST", {
      name: "Não autorizado",
      email: "novo-admin@example.invalid",
      role: "ADMINISTRADOR",
      isFounder: true
    })).status, 403);
    assert.equal((await api("/api/institutions", admin, "POST", {
      name: "Escola C",
      inep: "11223344"
    })).status, 201);
    assert.equal((await api("/api/institutions", admin)).data.institutions.length, 3);
    assert.equal((await api(`/api/institutions/${schoolB.id}/select`, admin, "POST", {})).status, 200);
    assert.equal((await api("/api/session", admin)).data.institutionId, schoolB.id);
    assert.equal((await api(`/api/institutions/${schoolB.inep}`, admin, "PATCH", {
      name: "Escola B atualizada"
    })).status, 200);
    const staffEmail = "secretaria-a@example.invalid";
    const staffCreated = await api("/api/accounts", owner, "POST", {
      name: "Secretária A",
      email: staffEmail,
      role: "SECRETARIA_ESCOLAR",
      institutionId: schoolA.id
    });
    assert.equal(staffCreated.status, 201);
    const employee = await login(staffEmail);
    for (const route of ["/api/institutions", "/api/accounts", "/api/integrations/status"]) assert.equal((await api(route, employee)).status, 403);
    assert.equal((await api(`/api/institutions/${schoolB.id}/select`, employee, "POST", {})).status, 403);
    assert.equal(JSON.parse((await api("/api/state?scopeKey=school:" + schoolB.id, employee)).data.state.alunotec_turmas_v2).electives[0].name, "Escola A");
    const before = await fixture.db.prepare("SELECT id,password_hash FROM users WHERE id=?").get(staffCreated.data.credentials.id);
    assert.equal((await api(`/api/accounts/${before.id}`, owner, "PATCH", {
      name: "Secretária remanejada",
      email: staffEmail,
      institutionId: schoolB.id,
      status: "active"
    })).status, 200);
    assert.equal((await api("/api/session", employee)).data.authenticated, false);
    const after = await fixture.db.prepare("SELECT id,password_hash,institution_id FROM users WHERE id=?").get(before.id);
    assert.equal(after.id, before.id);
    assert.equal(after.password_hash, before.password_hash);
    assert.equal(after.institution_id, schoolB.id);
    const rebound = await login(staffEmail);
    assert.equal((await api("/api/session", rebound)).data.institutionId, schoolB.id);
    assert.equal(JSON.parse((await api("/api/state", rebound)).data.state.alunotec_turmas_v2).electives[0].name, "Escola B");
    // Um vínculo antigo adulterado na sessão não permite ler a escola estrangeira.
    await fixture.db.prepare("UPDATE sessions SET institution_id=? WHERE user_id=?").run(schoolA.id, before.id);
    assert.equal((await api("/api/session", rebound)).data.authenticated, false);
  } finally {
    if (app) await app.close();
    await fixture.close();
  }
});
