/* Instituições e equipe em PostgreSQL descartável: não usa .env nem serviços reais. */
const {
  test
} = require("node:test");
const assert = require("node:assert/strict");
const {
  createFixture
} = require("./helpers/postgres-fixture.cjs");
const {
  startServer
} = require("../backend/server.js");
test("Instituição mantém anos escolares e várias contas independentes com edição segura", async t => {
  const fixture = await createFixture();
  const env = {
    HOST: "127.0.0.1",
    PORT: "0",
    ALUNOTEC_ADMIN_EMAIL: "instituicoes@example.invalid",
    ALUNOTEC_ADMIN_PASSWORD: "senha-administrativa-ficticia",
    ALUNOTEC_CODE_SECRET: fixture.secret
  };
  const registry = {
    entries: [],
    allowed: email => email === env.ALUNOTEC_ADMIN_EMAIL
  };
  const app = await startServer({
    database: fixture.db,
    env,
    adminRegistry: registry,
    installSignalHandlers: false
  });
  const origin = `http://127.0.0.1:${app.server.address().port}`;
  const admin = {};
  async function api(url, method = "GET", body, session = admin) {
    const response = await fetch(origin + url, {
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
    if (response.headers.get("set-cookie")) session.cookie = response.headers.get("set-cookie").split(";")[0];
    const data = await response.json();
    if (data.csrfToken) session.csrf = data.csrfToken;
    return {
      status: response.status,
      data
    };
  }
  let school;
  let credentials;
  let secretary;
  let coordinators;
  try {
    await api("/api/auth/login", "POST", {
      email: env.ALUNOTEC_ADMIN_EMAIL,
      password: env.ALUNOTEC_ADMIN_PASSWORD
    });
    await t.test("Cadastro grava anos ordenados, secretária e vários coordenadores com senhas distintas", async () => {
      const created = await api("/api/institutions", "POST", {
        name: "Instituição A",
        inep: "12345678",
        schoolYears: ["9", "6", "8", "6"],
        staff: [{
          name: "Secretária",
          email: "secretaria-anos@example.invalid",
          role: "SECRETARIA_ESCOLAR"
        }, {
          name: "Coordenador 1",
          email: "coord1-anos@example.invalid",
          role: "COORDENADOR"
        }, {
          name: "Coordenador 2",
          email: "coord2-anos@example.invalid",
          role: "COORDENADOR"
        }]
      });
      assert.equal(created.status, 201);
      school = created.data.institution;
      credentials = created.data.credentials;
      school.accessCode = created.data.accessCode;
      assert.deepEqual(school.schoolYears, ["6", "8", "9"]);
      assert.equal(new Set(credentials.map(person => person.initialPassword)).size, 3);
      for (const person of credentials) assert.match(person.initialPassword, /^\d{8}$/);
      const details = (await api("/api/institutions/12345678")).data;
      assert.equal(details.staff.length, 3);
      secretary = details.staff.find(person => person.role === "SECRETARIA_ESCOLAR");
      coordinators = details.staff.filter(person => person.role === "COORDENADOR");
      assert.doesNotMatch(JSON.stringify(details), /password|accessCode|code_hash|code_nonce/);
      const list = (await api("/api/institutions")).data.institutions;
      assert.deepEqual(list[0].schoolYears, ["6", "8", "9"]);
    });
    await t.test("Edição mantém IDs, hashes, senhas e código existentes", async () => {
      const before = await fixture.db.prepare("SELECT id,password_hash,password_salt FROM users WHERE institution_id=? ORDER BY id").all(school.id);
      const oldCode = await fixture.db.prepare("SELECT code_hash FROM institutions WHERE id=?").get(school.id);
      const saved = await api("/api/institutions/12345678", "PATCH", {
        name: "Instituição atualizada",
        inep: "12345678",
        schoolYears: ["6", "9"],
        staff: [{
          ...secretary,
          name: "Secretária atualizada"
        }, ...coordinators],
        expectedUpdatedAt: school.updated_at
      });
      assert.equal(saved.status, 200);
      assert.deepEqual(saved.data.credentials, []);
      school = {
        ...school,
        ...saved.data.institution
      };
      secretary.name = "Secretária atualizada";
      assert.deepEqual(await fixture.db.prepare("SELECT id,password_hash,password_salt FROM users WHERE institution_id=? ORDER BY id").all(school.id), before);
      assert.deepEqual(await fixture.db.prepare("SELECT code_hash FROM institutions WHERE id=?").get(school.id), oldCode);
      const stale = await api("/api/institutions/12345678", "PATCH", {
        name: "Sobrescrita",
        expectedUpdatedAt: "2020-01-01T00:00:00.000Z"
      });
      assert.equal(stale.status, 409);
    });
    await t.test("Anos inválidos, e-mails duplicados e funcionários de outra escola revertem a operação", async () => {
      for (const years of [[], ["10"], ["x"], "6"]) assert.equal((await api("/api/institutions/12345678", "PATCH", {
        name: "Não alterar",
        schoolYears: years
      })).status, 400);
      const other = await api("/api/institutions", "POST", {
        name: "Instituição B",
        inep: "87654321",
        schoolYears: ["1"],
        staff: [{
          name: "Coord B",
          email: "coord-b-anos@example.invalid",
          role: "COORDENADOR"
        }]
      });
      const foreign = other.data.credentials[0];
      assert.equal((await api("/api/institutions/12345678", "PATCH", {
        name: "Não alterar",
        staff: [{
          id: foreign.id,
          name: "Invasão",
          email: foreign.email,
          role: "COORDENADOR"
        }]
      })).status, 404);
      assert.equal((await api("/api/institutions/12345678", "PATCH", {
        name: "Não alterar",
        staff: [{
          name: "Duplicado",
          email: secretary.email,
          role: "COORDENADOR"
        }]
      })).status, 409);
      assert.equal((await api("/api/institutions/12345678")).data.institution.name, "Instituição atualizada");
    });
    await t.test("Novos cadastros fora dos anos oferecidos são rejeitados pelo servidor", async () => {
      assert.equal((await api("/api/state", "PUT", {
        expectedRevision: 0,
        state: {
          alunotec_turmas_v2: JSON.stringify({
            base: [{
              id: "fora",
              grade: "7º ano"
            }],
            electives: []
          })
        }
      })).status, 403);
      assert.equal((await api("/api/state", "PUT", {
        expectedRevision: 0,
        state: {
          alunotec_turmas_v2: JSON.stringify({
            base: [{
              id: "legado",
              grade: "9º ano",
              students: []
            }],
            electives: []
          })
        }
      })).status, 200);
      assert.equal((await api("/api/institutions/12345678", "PATCH", {
        name: "Instituição atualizada",
        schoolYears: ["6"]
      })).status, 200);
      const current = (await api("/api/state")).data;
      assert.equal((await api("/api/state", "PUT", {
        expectedRevision: current.revision,
        state: {
          ...current.state,
          alunotecSchoolYear: "2026"
        }
      })).status, 200);
      const latest = (await api("/api/state")).data;
      assert.equal((await api("/api/state", "PUT", {
        expectedRevision: latest.revision,
        state: {
          ...latest.state,
          alunotec_matriculas_v1: JSON.stringify({
            enrollments: [{
              id: "nova",
              registration: {
                grade: "9"
              }
            }]
          })
        }
      })).status, 403);
      assert.equal((await api("/api/state", "PUT", {
        expectedRevision: latest.revision,
        state: {
          ...latest.state,
          alunotec_matriculas_v1: JSON.stringify({
            enrollments: [{
              id: "nova",
              registration: {
                grade: "6"
              }
            }]
          })
        }
      })).status, 200);
    });
    await t.test("Remover coordenador desativa só aquela conta e trocar e-mail preserva a senha", async () => {
      const detail = (await api("/api/institutions/12345678")).data;
      const changed = await api("/api/institutions/12345678", "PATCH", {
        name: detail.institution.name,
        staff: [{
          ...coordinators[0],
          email: "coord-novo-anos@example.invalid"
        }],
        removedStaffIds: [coordinators[1].id]
      });
      assert.equal(changed.status, 200);
      assert.equal(changed.data.credentials.length, 0);
      const preserved = {};
      assert.equal((await api("/api/auth/login", "POST", { email: "coord-novo-anos@example.invalid", password: credentials.find(person => person.id === coordinators[0].id).initialPassword }, preserved)).status, 200);
      assert.equal((await fixture.db.prepare("SELECT status FROM users WHERE id=?").get(coordinators[1].id)).status, "inactive");
      assert.equal((await fixture.db.prepare("SELECT status FROM users WHERE id=?").get(secretary.id)).status, "active");
      const secretarySession = {};
      assert.equal((await api("/api/auth/login", "POST", {
        email: secretary.email,
        password: credentials.find(person => person.id === secretary.id).initialPassword
      }, secretarySession)).status, 200);
      assert.equal((await api("/api/institutions/12345678", "GET", undefined, secretarySession)).status, 403);
      assert.equal((await api("/api/institutions/12345678", "PATCH", {
        name: "Não alterar"
      }, secretarySession)).status, 403);
      assert.deepEqual((await api("/api/institution/context?institutionId=outra", "GET", undefined, secretarySession)).data.institution.schoolYears, ["6"]);
      assert.equal((await api("/api/institutions/12345678", "PATCH", {
        name: "Não alterar"
      }, {
        cookie: admin.cookie
      })).status, 403);
    });
  } finally {
    await app.close();
    await fixture.close();
  }
});
