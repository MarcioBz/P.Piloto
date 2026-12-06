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
test("Fundadores gerenciam escolas; os demais perfis respeitam a escola vinculada e a hierarquia", async () => {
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
    const adminEmail = "administrador-a@example.invalid";
    const adminCreated = await api("/api/accounts", founders[1], "POST", {
      name: "Secretaria A",
      email: adminEmail,
      role: "ADMINISTRADOR",
      institutionId: schoolA.id,
      isFounder: true
    });
    assert.equal(adminCreated.status, 201);
    assert.equal((await api("/api/accounts", founders[2], "POST", {
      name: "Secretaria B",
      email: "administrador-b@example.invalid",
      role: "ADMINISTRADOR",
      institutionId: schoolB.id
    })).status, 201);
    const admin = await login(adminEmail);
    const identity = (await api("/api/session", admin)).data;
    assert.equal(identity.isFounder, false);
    assert.equal(identity.institutionId, schoolA.id);
    assert.equal(identity.scopeKey, "school:" + schoolA.id);
    for (const role of ["ADMINISTRADOR", "FUNDADOR"]) assert.equal((await api("/api/accounts", admin, "POST", {
      name: "Não permitido",
      email: "bloqueado@example.invalid",
      role,
      isFounder: true
    })).status, 403);
    assert.equal((await api("/api/institutions", admin, "POST", {
      name: "Outra escola",
      inep: "11223344"
    })).status, 403);
    assert.equal((await api(`/api/institutions/${schoolB.id}/select`, admin, "POST", {})).status, 403);
    assert.deepEqual((await api("/api/institutions", admin)).data.institutions.map(school => school.id), [schoolA.id]);
    assert.equal((await api(`/api/institutions/${schoolB.inep}`, admin, "PATCH", {
      name: "Não alterar"
    })).status, 404);
    assert.equal((await api(`/api/institutions/${schoolB.inep}/code`, admin, "POST", {})).status, 404);
    const agentEmail = "institucional-a@example.invalid";
    assert.equal((await api("/api/accounts", admin, "POST", {
      name: "Agente A",
      email: agentEmail,
      role: "AGENTE_EDUCACIONAL"
    })).status, 201);
    assert.equal((await api("/api/accounts", admin, "POST", {
      name: "Não criar em B",
      email: "agente-falso@example.invalid",
      role: "AGENTE_EDUCACIONAL",
      institutionId: schoolB.id
    })).status, 403);
    const teacherPayload = {
      name: "Professor A",
      email: "professor-a@example.invalid",
      subject: "Disciplina",
      year: "2026",
      terms: {
        "1": ["eletiva-" + schoolA.id]
      }
    };
    const teacherA = await api("/api/teachers", admin, "POST", teacherPayload);
    assert.equal(teacherA.status, 201);
    assert.equal((await api("/api/teachers", admin, "POST", {
      ...teacherPayload,
      email: "outro-professor@example.invalid",
      institutionId: schoolB.id
    })).status, 403);
    const teacherB = await api("/api/teachers", owner, "POST", {
      ...teacherPayload,
      name: "Professor B",
      email: "professor-b@example.invalid",
      terms: {
        "1": ["eletiva-" + schoolB.id]
      }
    });
    assert.equal(teacherB.status, 201);
    const teachersA = (await api("/api/teachers", admin)).data.document.teachers;
    assert.equal(teachersA.some(teacher => teacher.id === teacherA.data.teacher.id), true);
    assert.equal(teachersA.some(teacher => teacher.id === teacherB.data.teacher.id), false);
    assert.equal((await api(`/api/teachers/${teacherB.data.teacher.id}`, admin, "PATCH", {
      name: "Não alterar"
    })).status, 404);
    assert.equal(JSON.parse((await api("/api/state?scopeKey=school:" + schoolB.id, admin)).data.state.alunotec_turmas_v2).electives[0].name, "Escola A");
    assert.equal((await api("/api/account", admin, "PATCH", {
      name: "Secretaria A",
      email: adminEmail,
      institutionId: schoolB.id,
      isFounder: true
    })).status, 200);
    assert.equal((await api("/api/session", admin)).data.institutionId, schoolA.id);
    await fixture.db.prepare("UPDATE sessions SET institution_id=? WHERE user_id=?").run(schoolB.id, adminCreated.data.id);
    assert.equal((await api("/api/session", admin)).data.institutionId, schoolA.id);
    const list = (await api("/api/accounts", admin)).data;
    assert.equal(list.canCreateAdministrators, false);
    assert.equal(list.accounts.every(account => account.role !== "ADMINISTRADOR" && account.institutionId === schoolA.id), true);
    assert.equal((await api(`/api/accounts/${adminCreated.data.id}/send-password`, admin, "POST", {})).status, 403);
    const agentB = await api("/api/accounts", owner, "POST", {
      name: "Agente B",
      email: "institucional-b@example.invalid",
      role: "AGENTE_EDUCACIONAL",
      institutionId: schoolB.id
    });
    assert.equal(agentB.status, 201);
    assert.equal((await api(`/api/accounts/${agentB.data.id}`, admin, "PATCH", {
      name: "Não alterar",
      email: "institucional-b@example.invalid"
    })).status, 404);
    assert.equal((await api(`/api/accounts/${agentB.data.id}/send-password`, admin, "POST", {})).status, 404);
    await fixture.db.prepare("INSERT INTO users(id,email,password_hash,password_salt,role,created_at,admin_authorized) VALUES(?,?,?,?,?,?,1)").run("antigo-sem-vinculo", "sem-escola@example.invalid", "hash-ficticio", "salt-ficticio", "ADMINISTRADOR", "data-ficticia");
    const unbound = await login("sem-escola@example.invalid");
    assert.equal((await api("/api/session", unbound)).data.institutionId, null);
    assert.equal((await api("/api/institutions", unbound)).data.institutions.length, 0);
    assert.equal((await api("/api/accounts", unbound, "POST", {
      name: "Sem vínculo",
      email: "agente-sem-vinculo@example.invalid",
      role: "AGENTE_EDUCACIONAL"
    })).status, 400);
    for (const email of [agentEmail, teacherPayload.email]) {
      const limited = await login(email);
      assert.equal((await api("/api/session", limited)).data.isFounder, false);
      for (const role of ["ADMINISTRADOR", "AGENTE_EDUCACIONAL", "PROFESSOR"]) assert.equal((await api("/api/accounts", limited, "POST", {
        name: "Bloqueado",
        email: "nova-conta@example.invalid",
        role,
        isFounder: true
      })).status, 403);
      assert.equal((await api("/api/institutions", limited, "POST", {
        name: "Não criar",
        inep: "11223344"
      })).status, 403);
      assert.equal((await api("/api/teachers", limited, "POST", teacherPayload)).status, 403);
      assert.equal((await api("/api/accounts", limited)).status, 403);
    }
    const before = await fixture.db.prepare("SELECT id,password_hash FROM users WHERE id=?").get(adminCreated.data.id);
    assert.equal((await api(`/api/accounts/${adminCreated.data.id}`, owner, "PATCH", {
      name: "Secretaria remanejada",
      email: adminEmail,
      institutionId: schoolB.id,
      status: "active"
    })).status, 200);
    assert.equal((await api("/api/session", admin)).data.authenticated, false);
    const after = await fixture.db.prepare("SELECT id,password_hash,institution_id FROM users WHERE id=?").get(adminCreated.data.id);
    assert.equal(after.id, before.id);
    assert.equal(after.password_hash, before.password_hash);
    assert.equal(after.institution_id, schoolB.id);
    const rebound = await login(adminEmail);
    assert.equal((await api("/api/session", rebound)).data.institutionId, schoolB.id);
    assert.equal(JSON.parse((await api("/api/state", rebound)).data.state.alunotec_turmas_v2).electives[0].name, "Escola B");
  } finally {
    if (app) await app.close();
    await fixture.close();
  }
});
