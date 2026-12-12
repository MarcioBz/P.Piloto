/* Consulta geral docente: PostgreSQL descartável, duas escolas e dados fictícios. */
const {
  test
} = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const vm = require("node:vm");
const {
  createFixture
} = require("./helpers/postgres-fixture.cjs");
const {
  startServer
} = require("../backend/server.js");
const {
  schoolOverview
} = require("../backend/school-overview.js");
const {
  createSource
} = require("../professores/overview-data.js");
const report = require("../relat/relat.js");
require("../shared/utils.js");
const utilities = globalThis.AlunoTecUtils;
const catalog = {
  base: [{
    id: "base",
    name: "Base Comum A",
    year: "2026",
    grade: "9º ano",
    students: [{
      id: "aluno-base",
      name: "Aluno da base",
      whatsapp: "TELEFONE-PRIVADO",
      document: "DOCUMENTO-PRIVADO"
    }]
  }],
  electives: ["eletiva-1", "eletiva-2"].map(id => ({
    id,
    name: id,
    year: "2026",
    grade: "9º ano",
    students: [{
      id: id + "-aluno",
      name: id + " aluno"
    }]
  }))
};
const calls = {
  chamada: {
    id: "chamada",
    classId: "base",
    className: "Base Comum A",
    date: "2026-12-10",
    year: "2026",
    type: "base",
    students: {
      "aluno-base": {
        studentName: "Aluno da base",
        status: "presente"
      }
    }
  }
};
const rawState = {
  alunotecSchoolYear: "2026",
  alunotec_turmas_v2: JSON.stringify(catalog),
  alunotec_frequencia_v1: JSON.stringify(calls)
};
test("A projeção dos relatórios não inclui dados de contato, documentos nem contas", () => {
  const data = schoolOverview({
    institution_id: "escola-a",
    institution_name: "Escola A",
    institution_inep: "12345678"
  }, {
    ...rawState,
    alunotec_professores_v1: '"SEGREDO-PRIVADO"'
  });
  const text = JSON.stringify(data);
  assert.doesNotMatch(text, /TELEFONE-PRIVADO|DOCUMENTO-PRIVADO|SEGREDO-PRIVADO|whatsapp|password|code_hash/);
  assert.deepEqual(Object.keys(data.state).sort(), ["alunotecSchoolYear", "alunotec_alunos_remanejamentos_v1", "alunotec_frequencia_v1", "alunotec_institution_v1", "alunotec_turmas_v2"].sort());
  assert.equal(JSON.parse(data.state.alunotec_turmas_v2).base[0].students[0].name, "Aluno da base");
  // Os formatos históricos de remanejamento continuam descrevendo a mesma turma.
  const history = [{
    alunoId: "aluno-base",
    fromClassId: "base",
    toClassId: "eletiva-1",
    date: "2026-12-01",
    type: "elective"
  }];
  const legacy = schoolOverview({
    institution_id: "escola-a"
  }, {
    ...rawState,
    alunotec_alunos_remanejamentos_v1: JSON.stringify(history)
  });
  const source = createSource(() => utilities);
  source.replace(legacy.state);
  const original = utilities.createStudentIndex(catalog, history, "2026").describe({
    id: "aluno-base"
  });
  const projected = source.students.info({
    id: "aluno-base"
  }, {
    year: "2026"
  });
  assert.deepEqual(projected.current, original.current);
  assert.deepEqual(projected.origin, original.origin);
  assert.equal(projected.electiveRemapped, original.electiveRemapped);
});
test("Os mesmos cálculos de Início e Relatórios recebem os dados da Base Comum e de todas as eletivas", () => {
  const projected = schoolOverview({
    institution_id: "escola"
  }, rawState);
  const source = createSource(() => utilities);
  source.replace(projected.state);
  const original = report.prepareData(catalog, calls);
  const teacher = report.prepareData(source.read("alunotec_turmas_v2"), source.read("alunotec_frequencia_v1"));
  assert.deepEqual(report.totals(teacher.rows), report.totals(original.rows));
  assert.equal(teacher.classes.length, 3);
  const script = fs.readFileSync(require.resolve("../admin/dashboard.js"), "utf8");
  const getClasses = script.slice(script.indexOf("  function getAllClasses() {"), script.indexOf("  // populateDashboardClassOptions:"));
  function calculate(storage) {
    const context = {
      localStorage: storage,
      window: {
        AlunoTecDashboardData: require("../shared/dashboard-data.js")
      },
      console,
      Date
    };
    vm.runInNewContext(getClasses + "\nresult = getAllClasses();", context);
    return JSON.parse(JSON.stringify(context.result));
  }
  const administrator = calculate({
    getItem: key => rawState[key] || null
  });
  assert.deepEqual(calculate(source), administrator);
  assert.equal(calculate(source)[0].present, 1);
});
test("Professor consulta somente sua escola inteira e continua sem operações administrativas ou cadernos alheios", async t => {
  const fixture = await createFixture();
  const env = {
    HOST: "127.0.0.1",
    PORT: "0",
    ALUNOTEC_ADMIN_EMAIL: "painel@example.invalid",
    ALUNOTEC_ADMIN_PASSWORD: crypto.randomBytes(24).toString("hex"),
    ALUNOTEC_CODE_SECRET: fixture.secret
  };
  const app = await startServer({
    database: fixture.db,
    env,
    adminRegistry: {
      entries: [],
      allowed: email => email === env.ALUNOTEC_ADMIN_EMAIL
    },
    installSignalHandlers: false
  });
  const origin = `http://127.0.0.1:${app.server.address().port}`;
  const admin = {};
  async function api(path, session = admin, method = "GET", body) {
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
      cache: response.headers.get("cache-control"),
      cookie: response.headers.get("set-cookie")
    };
  }
  try {
    await api("/api/auth/login", admin, "POST", {
      email: env.ALUNOTEC_ADMIN_EMAIL,
      password: env.ALUNOTEC_ADMIN_PASSWORD
    });
    await t.test("Lembrar acesso funciona no servidor local com cookie persistente, sem depender de hospedagem", async () => {
      for (const remember of [true, false]) {
        const result = await api("/api/auth/login", {}, "POST", {
          email: env.ALUNOTEC_ADMIN_EMAIL,
          password: env.ALUNOTEC_ADMIN_PASSWORD,
          remember
        });
        assert.equal(result.status, 200);
        assert.match(result.cookie, /HttpOnly; SameSite=Strict; Path=\//);
        assert.equal(result.cookie.includes("Max-Age=604800"), remember);
      }
    });
    const created = await api("/api/institutions", admin, "POST", {
      name: "Escola A",
      inep: "12345678",
      schoolYears: ["9"]
    });
    assert.equal(created.status, 201);
    const first = created.data.institution;
    assert.equal((await api("/api/state", admin, "PUT", {
      expectedRevision: 0,
      state: rawState
    })).status, 200);
    const teacher = await api("/api/teachers", admin, "POST", {
      name: "Professor A",
      subject: "Robótica",
      year: "2026",
      terms: {
        "1": ["eletiva-1"]
      }
    });
    assert.equal(teacher.status, 201);
    const professor = {};
    assert.equal((await api("/api/teacher/login", professor, "POST", {
      code: teacher.data.teacher.code
    })).status, 200);
    const second = await api("/api/institutions", admin, "POST", {
      name: "Escola B",
      inep: "87654321",
      schoolYears: ["9"]
    });
    assert.equal(second.status, 201);
    assert.equal((await api(`/api/institutions/${second.data.institution.id}/select`, admin, "POST", {})).status, 200);
    const revision = (await api("/api/state")).data.revision;
    assert.equal((await api("/api/state", admin, "PUT", {
      expectedRevision: revision,
      state: {
        alunotec_turmas_v2: JSON.stringify({
          base: [{
            id: "escola-b",
            name: "TURMA-DA-OUTRA-ESCOLA",
            year: "2026",
            grade: "9º ano",
            students: []
          }],
          electives: []
        })
      }
    })).status, 200);
    await t.test("A seleção de outra escola no administrador e parâmetros falsos não mudam a escola do professor", async () => {
      const result = await api("/api/teacher/school-overview?institutionId=" + second.data.institution.id, professor);
      assert.equal(result.status, 200);
      assert.equal(result.cache, "no-store");
      assert.equal(result.data.institution.id, first.id);
      const classes = JSON.parse(result.data.state.alunotec_turmas_v2);
      assert.equal(classes.base.length, 1);
      assert.equal(classes.electives.length, 2);
      assert.doesNotMatch(JSON.stringify(result.data), /TURMA-DA-OUTRA-ESCOLA|TELEFONE-PRIVADO|DOCUMENTO-PRIVADO/);
      assert.match(JSON.stringify(result.data), /Base Comum A|eletiva-2/);
    });
    await t.test("O novo acesso não libera escrita, exportação administrativa, snapshot bruto ou cadernos não atribuídos", async () => {
      assert.equal((await api("/api/state", professor)).status, 403);
      assert.equal((await api("/api/state", professor, "PUT", {
        expectedRevision: 0,
        state: {}
      })).status, 403);
      assert.equal((await api("/api/teacher/classes/eletiva-2/workbook?year=2026&semester=1&bimester=1", professor)).status, 403);
      assert.equal((await api("/api/institutions", professor, "POST", {
        name: "Não permitido",
        inep: "22222222"
      })).status, 403);
      assert.equal((await api("/api/teacher/school-overview", professor, "POST", {})).status, 404);
      assert.equal((await api("/api/teacher/school-overview", {})).status, 401);
      assert.equal((await api("/api/teacher/school-overview", admin)).status, 403);
    });
    await t.test("Sessão de Visitante e código de professor desativado não acessam a leitura geral docente", async () => {
      const guest = {};
      assert.equal((await api("/api/guest/login", guest, "POST", {
        institutionId: first.id
      })).status, 200);
      assert.equal((await api("/api/teacher/school-overview", guest)).status, 403);
      for (const path of ["/api/guest/school-overview", "/api/guest/reports?year=2026&action=room"]) {
        assert.equal((await api(path, {})).status, 401);
        assert.equal((await api(path, admin)).status, 403);
        assert.equal((await api(path, professor)).status, 403);
        const result = await api(path + (path.includes("?") ? "&" : "?") + "institutionId=" + second.data.institution.id, guest);
        assert.equal(result.status, 200);
        assert.equal(result.data.institution.id, first.id);
        assert.match(result.cache, /no-store/);
        assert.doesNotMatch(JSON.stringify(result.data), /Aluno da base|aluno-base|TELEFONE-PRIVADO|DOCUMENTO-PRIVADO|OUTRA-ESCOLA|studentId|studentRefs|personId|email|password/);
      }
      for (const query of ["action=student", "action=absences", "action=room&classId=de-outra-escola", "year=2026&start=2026-13-01", "action=comparison&reality=student"]) {
        assert.equal((await api("/api/guest/reports?" + query, guest)).status, 400);
      }
      assert.equal((await api("/api/state", guest)).status, 403);
      assert.equal((await api("/api/state", guest, "PUT", {
        expectedRevision: 0,
        state: {}
      })).status, 403);
      await fixture.db.prepare("UPDATE teachers SET status='inactive' WHERE id=?").run(teacher.data.teacher.id);
      assert.equal((await api("/api/teacher/school-overview", professor)).status, 401);
    });
  } finally {
    await app.close();
    await fixture.close();
  }
});
