/* Reproduz a rota ausente da captura sem acessar o banco ou o computador do usuário. */
const {
  test
} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {
  setup
} = require("./helpers/select-dom.cjs");
const {
  drain
} = require("./helpers/backend-dom.cjs");
const publicReports = require("../backend/public-reports.js");
const session = {
  institution_id: "escola",
  institution_name: "Escola escolhida",
  institution_inep: "12345678"
};
const saved = {
  alunotecSchoolYear: "2026",
  alunotec_turmas_v2: JSON.stringify({
    base: [{
      id: "turma",
      name: "Turma 01",
      year: "2026",
      grade: "9º ano",
      students: [{
        id: "pessoa-privada",
        name: "NOME-PRIVADO"
      }]
    }],
    electives: []
  }),
  alunotec_frequencia_v1: JSON.stringify({
    chamada: {
      date: "2026-12-10",
      year: "2026",
      classId: "turma",
      students: {
        "pessoa-privada": {
          status: "presente",
          name: "NOME-PRIVADO"
        }
      }
    }
  })
};
async function visitor({
  reports = false,
  missing = "overview",
  status = 404
} = {}) {
  const ui = setup(fs.readFileSync(require.resolve("../visitante/index.html"), "utf8"));
  ui.document.body.dataset.appPage = "visitor";
  const prepare = node => {
    node.classList.toggle = (name, active) => {
      if (active === undefined) active = !node.classList.contains(name);
      if (active) node.classList.add(name);else node.classList.remove(name);
    };
    node.children.forEach(prepare);
  };
  prepare(ui.document);
  Object.defineProperty(ui.Element.prototype, "parentElement", {
    configurable: true,
    get() {
      return this.parent;
    }
  });
  ui.Element.prototype.prepend = function (node) {
    if (node.parent) {
      node.parent.children = node.parent.children.filter(child => child !== node);
      node.parent.childNodes = node.parent.childNodes.filter(child => child !== node);
    }
    node.parent = this;
    this.children.unshift(node);
    this.childNodes.unshift(node);
  };
  const selectAll = ui.document.querySelectorAll.bind(ui.document);
  ui.document.querySelectorAll = selector => selector === "nav a" ? ui.document.querySelector("nav").querySelectorAll("a") : selectAll(selector);
  const queries = [];
  let missingRoute = missing;
  ui.window.AlunoTecPublicData = require("../visitante/data.js");
  ui.window.AlunoTecAccess = {
    canUseCurrentPage: () => true,
    canExportReports: () => false
  };
  ui.window.AlunoTecCalendar = {
    bind() {},
    refresh() {},
    close() {}
  };
  Object.assign(ui.context, {
    URLSearchParams,
    TextEncoder,
    AbortSignal,
    CustomEvent: class {
      constructor(type, options) {
        this.type = type;
        Object.assign(this, options);
      }
    },
    location: {
      search: reports ? "?secao=relatorios" : ""
    },
    sessionStorage: {
      removeItem() {}
    },
    fetch: async path => {
      queries.push(path);
      const blocked = missingRoute === "overview" && path === "/api/guest/school-overview" || missingRoute === "reports" && path.startsWith("/api/guest/reports?");
      const data = blocked ? {
        message: "Rota de API não encontrada."
      } : path === "/api/session" ? {
        authenticated: true,
        role: "CONVIDADO",
        csrfToken: "csrf",
        institutionId: "escola",
        user: {
          institutionName: session.institution_name
        }
      } : path === "/api/guest/school-overview" ? publicReports.schoolOverview(session, saved) : publicReports.report(session, saved, new URL(path, "http://teste.local").searchParams);
      return {
        ok: !blocked,
        status: blocked ? status : 200,
        json: async () => data
      };
    }
  });
  Object.defineProperty(ui.context, "localStorage", {
    get() {
      throw new Error("A recuperação não pode consultar cadastros do navegador.");
    }
  });
  ui.run("../../shared/utils.js");
  ui.run("../../relat/relat.js");
  ui.run("../../visitante/reports.js");
  ui.run("../../visitante/visitor.js");
  await drain();
  return {
    ...ui,
    queries,
    get: id => ui.document.getElementById(id),
    restoreServer() {
      missingRoute = "";
    }
  };
}
test("Rota antiga ausente explica a atualização, encerra o carregamento e recupera o Início ao tentar novamente", async () => {
  const ui = await visitor();
  assert.equal(ui.get("visitorError").hidden, false);
  assert.match(ui.get("visitorErrorTitle").textContent, /atualização do AlunoTec/);
  assert.equal(ui.get("visitorUpdateSteps").hidden, false);
  assert.match(ui.get("visitorUpdateSteps").textContent, /Ctrl\+C/);
  assert.match(ui.get("visitorUpdateSteps").textContent, /backend/);
  assert.match(ui.get("visitorUpdateSteps").textContent, /INICIAR\.bat/);
  assert.equal(ui.get("visitorInstitution").textContent, "Escola escolhida");
  assert.equal(ui.get("visitorYearField").hidden, true);
  assert.equal(ui.get("visitorYear").disabled, true);
  assert.equal(ui.get("visitorGeneralDashboard").hidden, true);
  assert.equal(ui.get("visitorRetry").disabled, false);
  assert.equal(ui.window.AlunoTecDashboardSource.ready, false);
  assert.deepEqual(ui.queries, ["/api/session", "/api/guest/school-overview"]);
  ui.restoreServer();
  ui.get("visitorRetry").click();
  await drain();
  assert.equal(ui.get("visitorError").hidden, true);
  assert.equal(ui.get("visitorYearField").hidden, false);
  assert.equal(ui.get("visitorYear").disabled, false);
  assert.equal(ui.get("visitorYear").value, "2026");
  assert.equal(ui.get("visitorGeneralDashboard").hidden, false);
  assert.equal(ui.window.AlunoTecDashboardSource.ready, true);
  assert.equal(ui.window.AlunoTecDashboardSource.dashboardClasses("2026")[0].present, 1);
});
test("Rota ausente durante a consulta de um relatório limpa os resultados e permite reabrir o catálogo", async () => {
  const ui = await visitor({
    reports: true,
    missing: "reports"
  });
  assert.equal(ui.get("visitorReports").hidden, false);
  ui.document.querySelector('[data-report="room"]').click();
  await drain();
  assert.equal(ui.get("visitorError").hidden, false);
  assert.equal(ui.get("visitorReports").hidden, true);
  assert.equal(ui.get("rp-table-body").children.length, 0);
  assert.equal(ui.window.AlunoTecDashboardSource.ready, false);
  ui.restoreServer();
  ui.get("visitorRetry").click();
  await drain();
  assert.equal(ui.get("visitorReports").hidden, false);
  assert.equal(ui.get("visitorError").hidden, true);
  ui.document.querySelector('[data-report="overview"]').click();
  await drain();
  assert.equal(ui.get("rp-workspace").hidden, false);
  assert.equal(ui.get("rp-rate").textContent, "100,0%");
  assert.doesNotMatch(ui.get("rp-dashboard").textContent, /NOME-PRIVADO|pessoa-privada/);
});
test("Falhas de autorização não são apresentadas como atualização e não deixam indicadores anteriores visíveis", async () => {
  for (const status of [401, 403]) {
    const ui = await visitor({
      status
    });
    assert.equal(ui.get("visitorError").hidden, false);
    assert.equal(ui.get("visitorUpdateSteps").hidden, true);
    assert.match(ui.get("visitorErrorTitle").textContent, /Entre novamente/);
    assert.equal(ui.window.AlunoTecDashboardSource.ready, false);
    assert.equal(ui.get("visitorGeneralDashboard").hidden, true);
  }
});
