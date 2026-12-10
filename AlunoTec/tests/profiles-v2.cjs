/* Contratos dos seis perfis em PostgreSQL descartável, sem tocar no Supabase real. */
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
test("Perfis, códigos, isolamento, sessões, inativação, CSRF e visita pública", async t => {
  const fixture = await createFixture();
  const env = {
    HOST: "127.0.0.1",
    PORT: "0",
    ALUNOTEC_ADMIN_EMAIL: "fundador@example.invalid",
    ALUNOTEC_ADMIN_PASSWORD: "senha-admin-apenas-teste",
    ALUNOTEC_CODE_SECRET: fixture.secret
  };
  const registry = {
    entries: [],
    allowed: email => email === env.ALUNOTEC_ADMIN_EMAIL
  };
  const application = await startServer({
    database: fixture.db,
    env,
    adminRegistry: registry,
    installSignalHandlers: false
  });
  const origin = `http://127.0.0.1:${application.server.address().port}`;
  async function api(url, session = {}, method = "GET", body, extra = {}) {
    const response = await fetch(origin + url, {
      method,
      redirect: "manual",
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        ...(session.cookie ? {
          Cookie: session.cookie
        } : {}),
        ...(session.csrf ? {
          "X-CSRF-Token": session.csrf
        } : {}),
        ...extra
      },
      ...(body === undefined ? {} : {
        body: JSON.stringify(body)
      })
    });
    const cookie = response.headers.get("set-cookie");
    if (cookie) session.cookie = cookie.split(";")[0];
    const data = await response.json().catch(() => ({}));
    if (data.csrfToken) session.csrf = data.csrfToken;
    return {
      status: response.status,
      data,
      headers: response.headers
    };
  }
  const admin = {};
  let school;
  let other;
  let secretary;
  let coordinator;
  let teacher;
  const staff = {};
  try {
    await t.test("Admin cria instituição com contas independentes e oito dígitos exclusivos", async () => {
      assert.equal((await api("/api/auth/login", admin, "POST", {
        email: env.ALUNOTEC_ADMIN_EMAIL,
        password: env.ALUNOTEC_ADMIN_PASSWORD,
        requestedRole: "CONVIDADO"
      })).status, 200);
      assert.equal((await api("/api/session", admin)).data.role, "ADMINISTRADOR");
      const result = await api("/api/institutions", admin, "POST", {
        name: "Escola A",
        inep: "12345678",
        staff: [{
          name: "Secretária A",
          email: "secretaria@example.invalid",
          role: "SECRETARIA_ESCOLAR"
        }, {
          name: "Coordenador A",
          email: "coordenador@example.invalid",
          role: "COORDENADOR"
        }]
      });
      assert.equal(result.status, 201, JSON.stringify(result.data));
      school = result.data;
      [secretary, coordinator] = school.credentials;
      assert.match(secretary.initialPassword, /^\d{8}$/);
      assert.match(coordinator.initialPassword, /^\d{8}$/);
      assert.notEqual(secretary.initialPassword, coordinator.initialPassword);
      const rows = await fixture.db.prepare("SELECT * FROM users WHERE role IN ('SECRETARIA_ESCOLAR','COORDENADOR')").all();
      assert.notEqual(rows[0].password_salt, rows[1].password_salt);
      for (const row of rows) {
        assert.equal(row.institution_id, school.institution.id);
        assert.equal(row.password_hash.length, 128);
        assert.doesNotMatch(JSON.stringify(row), new RegExp(secretary.initialPassword + "|" + coordinator.initialPassword));
      }
      assert.equal((await fixture.db.prepare("SELECT * FROM initial_password_reservations").all()).length, 2);
      const invalid = await api("/api/institutions", admin, "POST", {
        name: "Escola inválida",
        inep: "44444444",
        staff: [{
          name: "Erro",
          email: "invalid",
          role: "COORDENADOR"
        }]
      });
      assert.equal(invalid.status, 400);
      assert.equal(await fixture.db.prepare("SELECT id FROM institutions WHERE inep='44444444'").get(), undefined);
    });
    await t.test("Servidor identifica secretária e coordenador sem aceitar papel escolhido", async () => {
      for (const person of [secretary, coordinator]) {
        const current = {};
        assert.equal((await api("/api/auth/login", current, "POST", {
          email: person.email,
          password: person.initialPassword,
          requestedRole: "ADMINISTRADOR",
          institutionId: "escola-falsa"
        })).status, 200);
        const session = (await api("/api/session", current)).data;
        assert.equal(session.role, person.role);
        assert.equal(session.institutionId, school.institution.id);
        assert.equal(session.passwordChangeRequired, false);
        staff[person.role] = current;
        assert.equal((await api("/inst/inst.html", current)).status, 403);
        assert.equal((await api("/config/backup.html", current)).status, 403);
        assert.equal((await api("/config/config.html", current)).status, 200);
        assert.equal((await api("/api/institutions", current, "POST", {
          name: "Invasão",
          inep: "87654321"
        })).status, 403);
        assert.equal((await api("/api/institutions", current)).status, 403);
        assert.equal((await api("/api/institutions/12345678/code", current, "POST", {})).status, 403);
        assert.equal((await api("/api/accounts", current, "POST", {
          name: "Admin",
          email: "invasor@example.invalid",
          role: "ADMINISTRADOR"
        })).status, 403);
        assert.equal((await api("/api/integrations/status", current)).status, 403);
      }
    });
    await t.test("Rotina escolar preserva dados protegidos e exige CSRF", async () => {
      const state = {
        alunotecSchoolYear: "2026",
        alunotec_turmas_v2: JSON.stringify({
          base: [{
            id: "base-a",
            students: [{
              id: "aluno-a",
              name: "Nome privado",
              document: "DOC-PRIVADO"
            }]
          }],
          electives: [{
            id: "eletiva-a",
            name: "Robótica",
            year: "2026",
            students: [{
              id: "aluno-a",
              name: "Nome privado"
            }]
          }]
        }),
        alunotec_institution_v1: JSON.stringify({
          protected: "segredo"
        })
      };
      assert.equal((await api("/api/state", admin, "PUT", {
        expectedRevision: 0,
        state
      })).status, 200);
      const current = staff.SECRETARIA_ESCOLAR;
      assert.equal((await api("/api/state", {
        cookie: current.cookie
      }, "PUT", {
        expectedRevision: 1,
        state
      })).status, 403);
      assert.equal((await api("/api/state", current, "PUT", {
        expectedRevision: 1,
        state: {
          alunotec_institution_v1: "alteração"
        }
      })).status, 403);
      assert.equal((await api("/api/state", current, "PUT", {
        expectedRevision: 1,
        state: {
          alunotec_frequencia_v1: JSON.stringify({
            call: {
              students: {
                a: {
                  status: "presente"
                },
                b: {
                  status: "ausente"
                }
              }
            }
          })
        }
      })).status, 200);
      assert.equal((await api("/api/state", admin)).data.state.alunotec_institution_v1, state.alunotec_institution_v1);
    });
    await t.test("Funcionários gerenciam professores da sua escola e professor entra só com o código", async () => {
      const created = await api("/api/teachers", staff.SECRETARIA_ESCOLAR, "POST", {
        name: "Docente A",
        subject: "Robótica",
        year: "2026",
        terms: {
          1: ["eletiva-a"]
        }
      });
      assert.equal(created.status, 201, JSON.stringify(created.data));
      teacher = created.data.teacher;
      assert.match(teacher.code, /^\d{5}$/);
      const current = {};
      assert.equal((await api("/api/teacher/login", current, "POST", {
        code: teacher.code,
        institutionId: "falsa",
        role: "ADMINISTRADOR"
      })).status, 200);
      assert.equal((await api("/api/session", current)).data.role, "PROFESSOR");
      assert.equal((await api("/api/teacher/classes?year=2026&semester=1", current)).data.classes.length, 1);
      assert.equal((await api("/api/teacher/classes?year=2026&semester=2", current)).data.classes.length, 0);
      assert.equal((await api("/api/teacher/classes/eletiva-a?year=2025&semester=1", current)).status, 403);
      assert.equal((await api("/api/teacher/classes/outra?year=2026&semester=1", current)).status, 403);
      assert.equal((await api("/api/teachers", current)).status, 403);
      assert.equal((await api("/professores/area.html", current)).status, 200);
      assert.equal((await api("/aluno/aluno.html", current)).status, 403);
      assert.equal((await api("/api/state", current)).status, 403);
      assert.equal((await api("/api/attendance", current, "POST", {
        semester: "1",
        calls: [{
          id: "chamada",
          classId: "eletiva-a",
          year: "2026",
          type: "electives",
          bimester: 1,
          date: "2026-03-03",
          students: {
            "aluno-a": {
              status: "presente"
            }
          }
        }]
      })).status, 200);
      assert.equal((await api(`/api/teachers/${teacher.id}/status`, staff.COORDENADOR, "PATCH", {
        status: "inactive"
      })).status, 200);
      assert.equal((await api("/api/session", current)).data.authenticated, false);
      assert.equal((await api("/api/teacher/login", {}, "POST", {
        code: teacher.code
      })).status, 401);
      assert.equal((await api(`/api/teachers/${teacher.id}/status`, staff.COORDENADOR, "PATCH", {
        status: "active"
      })).status, 200);
    });
    await t.test("INEP e código institucional são diferentes das senhas de funcionários", async () => {
      const agent = {};
      for (const credentials of [{
        inep: "1234567",
        code: school.accessCode
      }, {
        inep: "12345678",
        code: "123456"
      }, {
        inep: "12345678",
        code: secretary.initialPassword
      }]) assert.equal((await api("/api/institution/login", {}, "POST", credentials)).status, 401);
      assert.equal((await api("/api/institution/login", agent, "POST", {
        inep: "12345678",
        code: school.accessCode
      })).status, 200);
      assert.equal((await api("/api/session", agent)).data.role, "AGENTE_EDUCACIONAL");
      assert.equal((await api("/api/teachers", agent)).status, 403);
      assert.equal((await api("/config/config.html", agent)).status, 403);
      assert.equal((await api("/api/state", agent)).status, 200);
      assert.equal((await api("/api/institutions/12345678/code", agent, "POST", {})).status, 403);
    });
    await t.test("Outra escola nunca é escolhida por funcionários nem aceita IDs estrangeiros", async () => {
      other = (await api("/api/institutions", admin, "POST", {
        name: "Escola B",
        inep: "87654321"
      })).data;
      assert.equal((await api(`/api/institutions/${other.institution.id}/select`, staff.SECRETARIA_ESCOLAR, "POST", {})).status, 403);
      assert.equal((await api("/api/teachers", staff.COORDENADOR, "POST", {
        institutionId: other.institution.id
      })).status, 403);
      assert.equal((await api(`/api/institutions/${other.institution.id}/select`, admin, "POST", {})).status, 200);
      assert.deepEqual((await api("/api/state", admin)).data.state, {});
      assert.equal((await api("/api/state", staff.SECRETARIA_ESCOLAR)).data.scopeKey, undefined);
      assert.match((await api("/api/state", staff.SECRETARIA_ESCOLAR)).data.state.alunotec_turmas_v2, /Nome privado/);
      assert.equal((await api(`/api/teachers/${teacher.id}/status`, admin, "PATCH", {
        status: "inactive"
      })).status, 404);
    });
    await t.test("Visitante exige escolha explícita, troca sessão e só recebe totais da escola", async () => {
      const catalog = await api("/api/public/institutions");
      assert.equal(catalog.data.institutions.length, 2);
      assert.deepEqual(Object.keys(catalog.data.institutions[0]).sort(), ["id", "inep", "name"]);
      assert.equal((await api("/api/guest/login", {}, "POST", {})).status, 400);
      assert.equal((await api("/api/guest/login", {}, "POST", {
        institutionId: "não-existe"
      })).status, 400);
      const guest = {
        ...admin
      };
      const oldCookie = admin.cookie;
      assert.equal((await api("/api/guest/login", guest, "POST", {
        institutionId: school.institution.id
      })).status, 200);
      assert.notEqual(guest.cookie, oldCookie);
      assert.equal((await api("/api/session", {
        cookie: oldCookie
      })).data.authenticated, false);
      assert.equal((await api("/api/session", guest)).data.role, "CONVIDADO");
      assert.equal((await api("/visitante/index.html", guest)).status, 200);
      assert.equal((await api("/admin/dashboard.html", guest)).status, 403);
      const overview = await api("/api/guest/overview?institutionId=" + other.institution.id, guest);
      assert.equal(overview.data.institution.id, school.institution.id);
      assert.equal(overview.data.students, 1);
      assert.equal(overview.data.attendance.absent, 1);
      assert.doesNotMatch(JSON.stringify(overview.data), /Nome privado|DOC-PRIVADO|aluno-a|segredo|password|accessCode/);
      for (const [url, method, body] of [["/api/state", "GET"], ["/api/state", "PUT", {
        state: {},
        expectedRevision: 2
      }], ["/api/teachers", "POST", {}], ["/api/account", "PATCH", {}], ["/api/account/change-password", "POST", {}], ["/api/notifications/read", "POST", {}], ["/api/attendance", "POST", {}], ["/api/institutions", "POST", {}], ["/api/accounts", "POST", {}]]) assert.equal((await api(url, guest, method, body)).status, 403, url);
      assert.equal((await api("/api/auth/logout", guest, "POST", {})).status, 200);
      assert.equal((await api("/api/guest/overview", guest)).status, 401);
      assert.equal((await api("/api/auth/login", admin, "POST", {
        email: env.ALUNOTEC_ADMIN_EMAIL,
        password: env.ALUNOTEC_ADMIN_PASSWORD
      })).status, 200);
    });
    await t.test("Mudança de perfil e inativação revogam sessões; senhas não saem na listagem", async () => {
      const accounts = (await api("/api/accounts", admin)).data;
      assert.doesNotMatch(JSON.stringify(accounts), new RegExp(secretary.initialPassword + "|" + coordinator.initialPassword + "|password_hash|password_salt"));
      assert.equal((await api(`/api/accounts/${secretary.id}`, admin, "PATCH", {
        name: secretary.name,
        email: secretary.email,
        role: "COORDENADOR",
        institutionId: school.institution.id,
        status: "active"
      })).status, 200);
      assert.equal((await api("/api/session", staff.SECRETARIA_ESCOLAR)).data.authenticated, false);
      const login = {};
      assert.equal((await api("/api/auth/login", login, "POST", {
        email: secretary.email,
        password: secretary.initialPassword
      })).status, 200);
      assert.equal((await api("/api/session", login)).data.role, "COORDENADOR");
      assert.equal((await api(`/api/accounts/${secretary.id}`, admin, "PATCH", {
        name: secretary.name,
        email: secretary.email,
        status: "inactive",
        institutionId: school.institution.id
      })).status, 200);
      assert.equal((await api("/api/state", login)).status, 401);
      assert.equal((await api("/api/auth/login", {}, "POST", {
        email: secretary.email,
        password: secretary.initialPassword
      })).status, 401);
    });
    await t.test("Excluir escola exige confirmação e não permite a funcionários apagar instituições", async () => {
      assert.equal((await api("/api/institutions/87654321", staff.COORDENADOR, "DELETE", {
        confirmInep: "87654321"
      })).status, 403);
      assert.equal((await api("/api/institutions/87654321", admin, "DELETE", {})).status, 400);
      assert.equal((await api("/api/institutions/87654321", admin, "DELETE", {
        confirmInep: "87654321"
      })).status, 200);
      assert.equal((await api("/api/public/institutions")).data.institutions.length, 1);
      assert.equal((await api("/api/auth/login", admin, "POST", {
        email: env.ALUNOTEC_ADMIN_EMAIL,
        password: env.ALUNOTEC_ADMIN_PASSWORD
      })).status, 200);
    });
    await t.test("Reinício preserva hashes e dois servidores compartilham limites e sessões", async () => {
      const before = await fixture.db.prepare("SELECT password_hash,password_salt FROM users WHERE id=?").get(coordinator.id);
      const second = await startServer({
        database: fixture.otherDatabase(),
        env,
        adminRegistry: registry,
        installSignalHandlers: false
      });
      const secondOrigin = `http://127.0.0.1:${second.server.address().port}`;
      try {
        const response = await fetch(secondOrigin + "/api/session", {
          headers: {
            Cookie: staff.COORDENADOR.cookie
          }
        });
        assert.equal((await response.json()).role, "COORDENADOR");
        assert.deepEqual(await fixture.db.prepare("SELECT password_hash,password_salt FROM users WHERE id=?").get(coordinator.id), before);
        for (let index = 0; index < 8; index++) await fetch(secondOrigin + "/api/teacher/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: secondOrigin
          },
          body: JSON.stringify({
            code: "inválido"
          })
        });
        assert.equal((await api("/api/teacher/login", {}, "POST", {
          code: teacher.code
        })).status, 429);
      } finally {
        await second.close();
      }
    });
    await t.test("Tentativas excessivas e origem externa não abrem sessão", async () => {
      assert.equal((await api("/api/teacher/login", {}, "POST", {
        code: teacher.code
      }, {
        Origin: "https://outra-origem.invalid"
      })).status, 403);
      for (let index = 0; index < 8; index++) await api("/api/teacher/login", {}, "POST", {
        code: "inválido"
      });
      assert.equal((await api("/api/teacher/login", {}, "POST", {
        code: teacher.code
      })).status, 429);
    });
  } finally {
    await application.close();
    await fixture.close();
  }
});
