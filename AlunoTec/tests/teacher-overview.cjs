/* Dados gerais do professor: fonte em memória e nenhuma leitura do cache local. */
const {
  test
} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const {
  Element,
  flush
} = require("./helpers/portal-dom.cjs");
const {
  createSource
} = require("../professores/overview-data.js");
const policy = require("../shared/permissions.js");
require("../shared/utils.js");
const utilities = globalThis.AlunoTecUtils;
const schoolState = {
  alunotecSchoolYear: "2026",
  alunotec_turmas_v2: JSON.stringify({
    base: [{
      id: "base",
      name: "Base comum",
      year: "2026",
      students: [{
        id: "a",
        name: "Aluno da base"
      }]
    }],
    electives: [{
      id: "eletiva",
      name: "Eletiva da escola",
      year: "2026",
      students: [{
        id: "b",
        name: "Aluno da eletiva"
      }]
    }]
  }),
  alunotec_frequencia_v1: "{}"
};
async function overview(view, change = {}) {
  const nodes = new Map();
  const document = new Element();
  const window = new Element();
  const queries = [];
  for (const match of fs.readFileSync(require.resolve("../professores/area.html"), "utf8").matchAll(/\bid="([^"]+)"/g)) nodes.set(match[1], new Element(`id="${match[1]}"`));
  document.getElementById = id => nodes.get(id);
  document.dispatchEvent = event => document.fire(event.type, event);
  window.AlunoTecPermissions = policy;
  window.AlunoTecAccess = {
    canUseCurrentPage: () => true
  };
  window.AlunoTecTeacherOverviewData = {
    createSource
  };
  window.AlunoTecUtils = utilities;
  window.AlunoTecShell = {
    getYear: () => "2026"
  };
  window.AlunoTecTeacherService = {
    session: async () => {
      queries.push("session");
      return {
        authenticated: true,
        role: "PROFESSOR",
        institutionId: "escola"
      };
    },
    schoolOverview: async () => {
      queries.push("overview");
      return {
        institution: {
          id: "escola"
        },
        state: schoolState
      };
    },
    ...change
  };
  const context = {
    window,
    document,
    location: {
      search: view === "home" ? "?secao=inicio" : "?secao=relatorios"
    },
    CustomEvent: class {
      constructor(type) {
        this.type = type;
      }
    }
  };
  Object.defineProperty(context, "localStorage", {
    get() {
      throw new Error("Cache escolar não autorizado.");
    }
  });
  vm.runInNewContext(fs.readFileSync(require.resolve("../professores/overview.js"), "utf8"), context);
  await flush();
  return {
    get: id => nodes.get(id),
    queries,
    source: window.AlunoTecScopedReports,
    document,
    window
  };
}
test("Início docente carrega os dados gerais de Base Comum e Eletivas da escola", async () => {
  const ui = await overview("home");
  assert.equal(ui.get("teacherPortalGuard").hidden, true);
  assert.equal(ui.get("teacherGeneralDashboard").hidden, false);
  assert.equal(ui.get("teacherReports").hidden, true);
  assert.deepEqual(ui.queries, ["session", "overview"]);
  assert.equal(ui.source.read("alunotec_turmas_v2").base[0].name, "Base comum");
  assert.equal(ui.source.read("alunotec_turmas_v2").electives[0].name, "Eletiva da escola");
  await ui.document.fire("alunotec:yearchange", {
    detail: {
      year: "2027"
    }
  });
  assert.equal(ui.source.getItem("alunotecSchoolYear"), "2027");
  assert.deepEqual(ui.queries, ["session", "overview"]);
});
test("Relatórios usam a mesma leitura geral e os índices de alunos são construídos em memória", async () => {
  const ui = await overview("reports");
  assert.equal(ui.get("teacherReports").hidden, false);
  assert.equal(ui.get("teacherGeneralDashboard").hidden, true);
  assert.equal(ui.source.students.info({
    id: "a",
    name: "Aluno da base"
  }, {
    year: "2026"
  }).name, "Aluno da base");
  assert.match(ui.source.students.label({
    id: "b",
    name: "Aluno da eletiva"
  }, {
    year: "2026"
  }), /Aluno da eletiva/);
  assert.equal(ui.source.getItem("alunotec_professores_v1"), null);
  ui.source.setItem("alunotec_turmas_v2", "proibido");
  assert.notEqual(ui.source.getItem("alunotec_turmas_v2"), "proibido");
});
test("Falha de sessão ou dados de outra instituição mantêm todos os painéis vazios", async () => {
  const denied = await overview("reports", {
    session: async () => ({
      authenticated: false
    })
  });
  assert.equal(denied.source.ready, false);
  assert.equal(denied.get("teacherReports").hidden, true);
  assert.equal(denied.queries.length, 0);
  assert.match(denied.get("overviewFeedback").textContent, /código individual/);
  const foreign = await overview("home", {
    schoolOverview: async () => ({
      institution: {
        id: "outra"
      },
      state: schoolState
    })
  });
  assert.equal(foreign.source.ready, false);
  assert.equal(foreign.source.getItem("alunotec_turmas_v2"), null);
  assert.match(foreign.get("overviewFeedback").textContent, /instituição autenticada/);
});
test("Atualização com erro descarta a cópia anterior em memória", async () => {
  const ui = await overview("home");
  ui.window.AlunoTecTeacherService.schoolOverview = async () => {
    throw new Error("Sessão encerrada");
  };
  await ui.window.fire("focus");
  await flush();
  assert.equal(ui.source.ready, false);
  assert.equal(ui.get("teacherGeneralDashboard").hidden, true);
  assert.equal(ui.source.getItem("alunotec_turmas_v2"), null);
});
test("A atualização dos indicadores mantém o filtro aplicado e ignora o estado intermediário de carregamento", () => {
  const source = fs.readFileSync(require.resolve("../relat/relat.js"), "utf8");
  const start = source.indexOf("  function refreshFromStorage() {");
  const end = source.indexOf('  for (const id of ["start"', start);
  assert.ok(start > 0 && end > start);
  const applied = {
    year: "2026",
    start: "2026-05-01",
    end: "2026-05-20",
    shift: "Manhã",
    classId: "base"
  };
  const state = {
    applied: {
      ...applied
    },
    stage: "report",
    classType: "base"
  };
  const scoped = {
    ready: false
  };
  let loads = 0;
  let renders = 0;
  const context = {
    scoped,
    state,
    activeReport: () => "room",
    selectedYear: () => "2026",
    loadData: () => {
      loads++;
    },
    render: () => {
      renders++;
    },
    isClassReport: () => true,
    selectedClassId: () => "base",
    chosenClass: () => ({
      id: "base"
    })
  };
  vm.runInNewContext(source.slice(start, end) + "\nrefresh = refreshFromStorage;", context);
  context.refresh();
  assert.equal(loads, 0);
  scoped.ready = true;
  context.refresh();
  assert.equal(loads, 1);
  assert.equal(renders, 1);
  assert.deepEqual(state.applied, applied);
  assert.equal(state.stage, "report");
});
