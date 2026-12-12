/* Credenciais recuperáveis: banco PostgreSQL descartável e nenhum serviço real. */
const {
  test
} = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const {
  createFixture
} = require("./helpers/postgres-fixture.cjs");
const {
  startServer
} = require("../backend/server.js");
const {
  createCredentialVault
} = require("../backend/credentials.js");
test("Somente administradores consultam e alteram a última credencial da conta selecionada", async t => {
  const fixture = await createFixture();
  const env = {
    HOST: "127.0.0.1",
    PORT: "0",
    ALUNOTEC_ADMIN_EMAIL: "acessos@example.invalid",
    ALUNOTEC_ADMIN_PASSWORD: crypto.randomBytes(24).toString("hex"),
    ALUNOTEC_CODE_SECRET: fixture.secret
  };
  const options = {
    database: fixture.db,
    env,
    adminRegistry: {
      entries: [],
      allowed: email => email === env.ALUNOTEC_ADMIN_EMAIL
    },
    installSignalHandlers: false
  };
  let app = await startServer(options);
  let origin = `http://127.0.0.1:${app.server.address().port}`;
  const admin = {};
  async function api(path, method = "GET", body, session = admin) {
    const response = await fetch(origin + path, {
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
      data,
      cache: response.headers.get("cache-control")
    };
  }
  const login = (person, password, session = {}) => api("/api/auth/login", "POST", {
    email: person.email,
    password
  }, session);
  try {
    assert.equal((await login({
      email: env.ALUNOTEC_ADMIN_EMAIL
    }, env.ALUNOTEC_ADMIN_PASSWORD, admin)).status, 200);
    const first = await api("/api/institutions", "POST", {
      name: "Instituição A",
      inep: "12345678",
      schoolYears: ["8", "9"],
      staff: [{
        name: "Secretária",
        email: "secretaria-acessos@example.invalid",
        role: "SECRETARIA_ESCOLAR"
      }, {
        name: "Coordenação",
        email: "coord-acessos@example.invalid",
        role: "COORDENADOR"
      }]
    });
    assert.equal(first.status, 201);
    const other = await api("/api/institutions", "POST", {
      name: "Instituição B",
      inep: "87654321",
      schoolYears: ["9"],
      staff: [{
        name: "Coordenação B",
        email: "coord-b-acessos@example.invalid",
        role: "COORDENADOR"
      }]
    });
    assert.equal(other.status, 201);
    const staff = first.data.credentials;
    const secretary = staff.find(item => item.role === "SECRETARIA_ESCOLAR");
    const coordinator = staff.find(item => item.role === "COORDENADOR");
    const body = account => ({
      accountId: account.id,
      role: account.role
    });
    const url = "/api/institutions/12345678/accesses";
    const agent = {
      id: first.data.institution.id,
      role: "AGENTE_EDUCACIONAL"
    };
    const secretarySession = {};
    const coordinatorSession = {};
    await login(secretary, secretary.initialPassword, secretarySession);
    await login(coordinator, coordinator.initialPassword, coordinatorSession);
    const agentSession = {};
    assert.equal((await api("/api/institution/login", "POST", {
      inep: "12345678",
      code: first.data.accessCode
    }, agentSession)).status, 200);
    const guest = {};
    assert.equal((await api("/api/guest/login", "POST", {
      institutionId: agent.id
    }, guest)).status, 200);
    await t.test("Consulta repetida preserva senha, hash, salt e sessões; a listagem não contém segredos", async () => {
      const before = await fixture.db.prepare("SELECT password_hash,password_salt FROM users WHERE id=?").get(secretary.id);
      const list = await api(url);
      assert.equal(list.status, 200);
      assert.equal(list.data.accounts.length, 3);
      assert.ok(list.data.accounts.every(account => account.credentialUpdatedAt));
      assert.ok(!JSON.stringify(list.data).includes(secretary.initialPassword));
      for (const account of [...staff, agent]) {
        for (let repeat = 0; repeat < 2; repeat++) {
          const result = await api(url + "/reveal", "POST", body(account));
          assert.equal(result.status, 200);
          assert.equal(result.cache, "no-store");
          assert.equal(result.data.value, account === agent ? first.data.accessCode : account.initialPassword);
        }
      }
      assert.deepEqual(await fixture.db.prepare("SELECT password_hash,password_salt FROM users WHERE id=?").get(secretary.id), before);
      assert.equal((await api("/api/session", "GET", undefined, secretarySession)).data.authenticated, true);
      const stored = await fixture.db.prepare("SELECT * FROM credential_secrets").all();
      assert.equal(stored.length, 5);
      assert.ok(!JSON.stringify(stored).includes(secretary.initialPassword));
      assert.ok(stored.every(item => /^[0-9a-f]{24}$/.test(item.nonce) && /^[0-9a-f]{32}$/.test(item.auth_tag)));
      const events = await fixture.db.prepare("SELECT * FROM audit_events").all();
      assert.ok(!JSON.stringify(events).includes(secretary.initialPassword));
    });
    await t.test("Sessão, CSRF, perfil e instituição são validados também nas rotas de revelar e alterar", async () => {
      assert.equal((await api(url, "GET", undefined, {})).status, 401);
      for (const session of [secretarySession, coordinatorSession, agentSession, guest]) {
        assert.equal((await api(url, "GET", undefined, session)).status, 403);
        for (const action of ["reveal", "reset"]) assert.equal((await api(url + "/" + action, "POST", body(secretary), session)).status, 403);
      }
      for (const action of ["reveal", "reset"]) {
        assert.equal((await api(url + "/" + action, "POST", body(secretary), {
          cookie: admin.cookie
        })).status, 403);
        assert.equal((await api(url + "/" + action, "POST", body(other.data.credentials[0]))).status, 404);
        assert.equal((await api(url + "/" + action, "POST", {
          ...body(secretary),
          role: "ADMINISTRADOR"
        })).status, 400);
      }
    });
    await t.test("Troca explícita de senha encerra só as sessões daquela pessoa e preserva as demais", async () => {
      const result = await api(url + "/reset", "POST", body(secretary));
      assert.equal(result.status, 200);
      assert.match(result.data.value, /^\d{8}$/);
      assert.notEqual(result.data.value, secretary.initialPassword);
      assert.equal((await api(url + "/reveal", "POST", body(secretary))).data.value, result.data.value);
      assert.equal((await api("/api/session", "GET", undefined, secretarySession)).data.authenticated, false);
      assert.equal((await api("/api/session", "GET", undefined, coordinatorSession)).data.authenticated, true);
      assert.equal((await api("/api/session", "GET", undefined, agentSession)).data.authenticated, true);
      assert.equal((await login(secretary, secretary.initialPassword)).status, 401);
      assert.equal((await login(secretary, result.data.value, secretarySession)).status, 200);
      const chosen = "nova-senha-individual-ficticia";
      assert.equal((await api("/api/account/change-password", "POST", {
        currentPassword: result.data.value,
        newPassword: chosen
      }, secretarySession)).status, 200);
      assert.equal((await api(url + "/reveal", "POST", body(secretary))).data.value, chosen);
    });
    let newCode;
    await t.test("Troca do agente mantém cinco dígitos e não altera a senha da coordenação", async () => {
      const result = await api(url + "/reset", "POST", body(agent));
      assert.equal(result.status, 200);
      newCode = result.data.value;
      assert.match(newCode, /^\d{5}$/);
      assert.notEqual(newCode, first.data.accessCode);
      assert.equal((await api("/api/session", "GET", undefined, agentSession)).data.authenticated, false);
      assert.equal((await api("/api/session", "GET", undefined, coordinatorSession)).data.authenticated, true);
      assert.equal((await api(url + "/reveal", "POST", body(coordinator))).data.value, coordinator.initialPassword);
      assert.equal((await api("/api/institution/login", "POST", {
        inep: "12345678",
        code: first.data.accessCode
      }, {})).status, 401);
      assert.equal((await api("/api/institution/login", "POST", {
        inep: "12345678",
        code: newCode
      }, {})).status, 200);
    });
    await t.test("Conta antiga sem cópia recuperável recebe aviso e não tem a senha alterada", async () => {
      await fixture.db.prepare("DELETE FROM credential_secrets WHERE user_id=?").run(coordinator.id);
      const before = await fixture.db.prepare("SELECT password_hash,password_salt FROM users WHERE id=?").get(coordinator.id);
      assert.equal((await api(url + "/reveal", "POST", body(coordinator))).status, 409);
      assert.deepEqual(await fixture.db.prepare("SELECT password_hash,password_salt FROM users WHERE id=?").get(coordinator.id), before);
      await fixture.db.prepare("UPDATE users SET status='inactive' WHERE id=?").run(coordinator.id);
      assert.equal((await api(url + "/reset", "POST", body(coordinator))).status, 409);
    });
    await t.test("Cópias cifradas resistem a reinício e recusam chave ou conta incorreta", async () => {
      const vault = createCredentialVault(fixture.db, fixture.secret);
      const original = await vault.get("institution", agent.id);
      assert.equal(original.value, newCode);
      await assert.rejects(createCredentialVault(fixture.db, "outra-chave").get("institution", agent.id), /chave do servidor/);
      const row = await fixture.db.prepare("SELECT * FROM credential_secrets WHERE institution_id=?").get(agent.id);
      await fixture.db.prepare("UPDATE credential_secrets SET ciphertext=?,nonce=?,auth_tag=? WHERE institution_id=?").run(row.ciphertext, row.nonce, row.auth_tag, other.data.institution.id);
      await assert.rejects(vault.get("institution", other.data.institution.id), /chave do servidor/);
      await app.close();
      app = await startServer(options);
      origin = `http://127.0.0.1:${app.server.address().port}`;
      assert.equal((await api(url + "/reveal", "POST", body(agent))).data.value, newCode);
    });
  } finally {
    await app.close();
    await fixture.close();
  }
});
