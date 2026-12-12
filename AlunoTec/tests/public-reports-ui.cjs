/* Eventos reais da consulta pública em DOM controlado, sem simular renderização CSS. */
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
const {
  createSource
} = require("../visitante/data.js");
const catalog = {
  base: ["a", "b"].map(id => ({
    id,
    name: "Turma " + id,
    year: "2026",
    grade: "9º ano",
    students: [{
      id: "pessoa-" + id,
      name: "NOME-PRIVADO"
    }]
  })),
  electives: []
};
const calls = {
  chamada: {
    classId: "a",
    year: "2026",
    date: "2026-12-10",
    students: {
      "pessoa-a": {
        name: "NOME-PRIVADO",
        status: "presente"
      }
    }
  }
};
const saved = {
  alunotecSchoolYear: "2026",
  alunotec_turmas_v2: JSON.stringify(catalog),
  alunotec_frequencia_v1: JSON.stringify(calls)
};
const session = {
  institution_id: "escola",
  institution_name: "Escola",
  institution_inep: "12345678"
};
function publicUI() {
  const html = fs.readFileSync(require.resolve("../visitante/index.html"), "utf8");
  const ui = setup(html);
  ui.document.body.dataset.appPage = "visitor";
  const prepare = node => {
    node.classList.toggle = (name, value) => {
      const active = value === undefined ? !node.classList.contains(name) : value;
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
  ui.Element.prototype.prepend = function (...nodes) {
    for (const node of nodes.reverse()) {
      if (node.parent) {
        node.parent.children = node.parent.children.filter(child => child !== node);
        node.parent.childNodes = node.parent.childNodes.filter(child => child !== node);
      }
      node.parent = this;
      this.children.unshift(node);
      this.childNodes.unshift(node);
    }
  };
  ui.window.AlunoTecAccess = {
    canUseCurrentPage: () => true,
    canExportReports: () => false
  };
  ui.window.AlunoTecCalendar = {
    bind() {},
    close() {},
    open(options) {
      ui.calendar = options;
    }
  };
  ui.context.URLSearchParams = URLSearchParams;
  ui.context.TextEncoder = TextEncoder;
  ui.context.location = {
    search: "?secao=relatorios"
  };
  Object.defineProperty(ui.context, "localStorage", {
    get() {
      throw new Error("O visitante não pode ler dados locais.");
    }
  });
  ui.run("../../shared/utils.js");
  ui.run("../../relat/relat.js");
  ui.run("../../visitante/reports.js");
  const source = createSource();
  source.replace(publicReports.schoolOverview(session, saved));
  const queries = [];
  const request = async path => {
    queries.push(path);
    return publicReports.report(session, saved, new URL(path, "http://teste.local").searchParams);
  };
  ui.window.AlunoTecPublicReports.start({
    request,
    source
  });
  return {
    ...ui,
    source,
    queries,
    get calendar() {
      return ui.calendar;
    },
    get: id => ui.document.getElementById("rp-" + id)
  };
}
test("Visitante abre turmas por série e renderiza tabela e gráfico gerais sem nomes ou exportação", async () => {
  const ui = publicUI();
  assert.equal(ui.window.AlunoTecStudents, undefined);
  assert.equal(ui.get("catalog").hidden, false);
  ui.document.querySelector('[data-report="room"]').click();
  await drain();
  assert.equal(ui.get("class-picker").hidden, false);
  assert.equal(ui.get("picker-grid").querySelectorAll("[data-report-class]").length, 2);
  assert.equal(ui.get("picker-grid").querySelectorAll(".at-grade-cards").length, 1);
  ui.get("picker-grid").emit("click", {
    target: ui.document.querySelector('[data-report-class="a"]')
  });
  await drain();
  assert.equal(ui.get("workspace").hidden, false);
  assert.equal(ui.get("class-evolution").hidden, false);
  assert.equal(ui.get("selected-class-name").textContent, "Turma a");
  assert.match(ui.get("table-body").textContent, /Turma a/);
  assert.ok(ui.get("line-chart").querySelector("svg"));
  assert.equal(ui.get("export"), null);
  assert.doesNotMatch(ui.get("dashboard").textContent, /NOME-PRIVADO|pessoa-a/);
  ui.get("back-catalog").click();
  ui.document.querySelector('[data-report="overview"]').click();
  await drain();
  assert.equal(ui.get("rate").textContent, "100,0%");
  assert.equal(ui.get("students").textContent, "1");
  assert.equal(ui.get("metrics").hidden, false);
  assert.equal(ui.get("class-evolution").hidden, true);
  assert.equal(ui.get("evolution").parentElement?.id, "rp-charts");
});
test("Filtros públicos aplicam calendário, realidade, datas e troca de ano sem persistir cadastros", async () => {
  const ui = publicUI();
  ui.document.querySelector('[data-report="comparison"]').click();
  await drain();
  ui.document.querySelector('[data-chart-date="start"]').click();
  ui.calendar.onSelect("2026-12-01");
  ui.document.querySelector('[data-chart-date="end"]').click();
  ui.calendar.onSelect("2026-12-09");
  ui.get("comparison-reality").value = "system";
  ui.get("chart-query").emit("submit");
  await drain();
  const query = new URL(ui.queries.at(-1), "http://teste.local").searchParams;
  assert.equal(query.get("start"), "2026-12-01");
  assert.equal(query.get("end"), "2026-12-09");
  assert.equal(query.get("reality"), "system");
  assert.equal(ui.get("table-body").querySelectorAll("tr").length, 0);
  ui.get("chart-year").click();
  await drain();
  assert.equal(ui.get("table-body").querySelectorAll("tr").length, 1);
  ui.document.emit("alunotec:yearchange", {
    detail: {
      year: "2026"
    }
  });
  await drain();
  assert.equal(ui.source.getItem("alunotec_frequencia_v1"), null);
  ui.window.AlunoTecPublicReports.clear();
  assert.equal(ui.get("table-body").children.length, 0);
  assert.equal(ui.get("line-chart").children.length, 0);
});
