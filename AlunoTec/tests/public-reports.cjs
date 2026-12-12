/* Dados públicos calculados com o modelo real, sem nomes nem históricos pessoais. */
const {
  test
} = require("node:test");
const assert = require("node:assert/strict");
const publicReports = require("../backend/public-reports.js");
const reports = require("../relat/relat.js");
const dashboard = require("../shared/dashboard-data.js");
const students = require("../shared/utils.js");
const {
  createSource
} = require("../visitante/data.js");
const utils = globalThis.AlunoTecUtils;
const session = {
  institution_id: "escola-publica",
  institution_name: "Escola de teste",
  institution_inep: "12345678"
};
const pupil = {
  id: "PESSOA-PRIVADA-a",
  name: "NOME-PESSOAL",
  whatsapp: "TELEFONE-PRIVADO",
  document: "DOCUMENTO-PRIVADO"
};
const catalog = {
  base: [{
    id: "sala-a",
    name: "Turma A",
    year: "2026",
    grade: "9º ano",
    shift: "Integral",
    students: [pupil]
  }, {
    id: "sala-b",
    name: "Turma B",
    year: "2026",
    grade: "9º ano",
    shift: "Integral",
    students: []
  }],
  electives: [{
    id: "eletiva",
    name: "Informática",
    year: "2026",
    grade: "9º ano",
    students: [{
      ...pupil,
      id: "PESSOA-PRIVADA-e",
      originStudentId: pupil.id
    }]
  }]
};
const calls = Object.fromEntries([["sala-a", "2026-12-08", "presente"], ["sala-b", "2026-12-10", "ausente"], ["eletiva", "2026-12-10", "justificado"]].map(([classId, date, status], index) => [String(index), {
  classId,
  date,
  year: "2026",
  shift: "Integral",
  students: {
    [classId === "eletiva" ? "PESSOA-PRIVADA-e" : pupil.id]: {
      name: pupil.name,
      status
    }
  }
}]));
const movements = [{
  studentId: pupil.id,
  type: "base",
  sourceClassId: "sala-a",
  destinationClassId: "sala-b",
  date: "2026-12-09"
}];
const state = {
  alunotecSchoolYear: "2026",
  alunotec_turmas_v2: JSON.stringify(catalog),
  alunotec_frequencia_v1: JSON.stringify(calls),
  alunotec_alunos_remanejamentos_v1: JSON.stringify(movements),
  alunotec_professores_v1: JSON.stringify([{
    name: "CONTA-PRIVADA",
    email: "EMAIL-PRIVADO",
    code: "CODIGO-PRIVADO"
  }])
};
function noPeople(payload) {
  assert.doesNotMatch(JSON.stringify(payload), /PESSOA-PRIVADA|NOME-PESSOAL|TELEFONE-PRIVADO|DOCUMENTO-PRIVADO|CONTA-PRIVADA|EMAIL-PRIVADO|CODIGO-PRIVADO|studentId|personId|studentRefs|transferHistory/);
}
test("O Início público usa os mesmos totais do Início administrativo, sem cadastros individuais", () => {
  const payload = publicReports.schoolOverview(session, state);
  noPeople(payload);
  assert.deepEqual(payload.dashboardByYear["2026"], dashboard.summarize(catalog, calls, "2026"));
  assert.equal(payload.classes.length, 3);
  assert.equal(payload.classes.some(item => "students" in item), false);
  const source = createSource();
  assert.equal(source.ready, false);
  source.replace(payload);
  assert.equal(source.getItem("alunotec_frequencia_v1"), null);
  assert.equal(source.getItem("alunotec_alunos_remanejamentos_v1"), null);
  assert.deepEqual(source.dashboardClasses("2026"), payload.dashboardByYear["2026"]);
  const copy = source.dashboardClasses("2026");
  copy[0].present = 999;
  assert.equal(source.dashboardClasses("2026")[0].present, 1);
  source.setItem("alunotecSchoolYear", "invalido");
  assert.equal(source.getItem("alunotecSchoolYear"), "2026");
  source.clear();
  assert.equal(source.ready, false);
  assert.deepEqual(source.dashboardClasses("2026"), []);
});
test("Todos os relatórios públicos gerais preservam os cálculos, tabelas e gráficos administrativos", () => {
  const data = reports.prepareData(catalog, calls, movements, students);
  for (const action of ["overview", "room", "system", "weekly", "electives", "comparison", "period", "monthly", "closing"]) {
    const query = new URLSearchParams({
      action,
      year: "2026",
      start: "2026-12-01",
      end: "2026-12-10"
    });
    const result = publicReports.report(session, state, query);
    noPeople(result);
    const rows = reports.filterRows(data, result.filters, result.view);
    assert.deepEqual(result.summary, reports.totals(rows), action);
    assert.deepEqual(result.table.rows, reports.reportTable(data, result.filters, result.view, result.mode, rows).rows, action);
    assert.deepEqual(result.charts, reports.reportCharts(rows, result.filters, {
      view: result.view,
      mode: result.mode
    }), action);
    assert.equal(result.summary.students, 1);
  }
  const onlyClass = publicReports.report(session, state, new URLSearchParams("action=room&year=2026&classId=sala-b"));
  assert.equal(onlyClass.summary.absent, 1);
  assert.equal(onlyClass.summary.present, 0);
  assert.equal(onlyClass.table.rows.length, 1);
});
test("Datas, período, turma e tipo de relatório são validados antes de devolver dados públicos", () => {
  for (const query of ["action=student", "action=absences", "action=qualquer", "year=20", "year=2026&start=2026-02-30", "year=2026&start=2025-12-31", "year=2026&start=2026-12-10&end=2026-01-01", "classId=turma-estrangeira", "action=comparison&reality=student", "action=weekly&year=2026&anchor=2026-99-99"]) {
    assert.throws(() => publicReports.report(session, state, new URLSearchParams(query)), error => error.status === 400, query);
  }
  const weekly = publicReports.report(session, state, new URLSearchParams("action=weekly&year=2026&anchor=2026-12-10"));
  assert.equal(weekly.filters.start, "2026-12-07");
  assert.equal(weekly.filters.end, "2026-12-13");
  const closing = publicReports.report(session, state, new URLSearchParams("action=closing&year=2026&anchor=2026-11"));
  assert.equal(closing.filters.end, "2026-11-30");
  noPeople(publicReports.schoolOverview(session, {}));
  assert.equal(publicReports.report(session, {}, new URLSearchParams("year=2026")).summary.records, 0);
});
test("A eletiva mostra a turma de sala atual na data consultada e preserva a origem no histórico", () => {
  const index = students.createIndex(catalog, movements, "2026");
  for (const [date, classroom] of [["2026-12-08", "Turma A"], ["2026-12-10", "Turma B"]]) {
    const value = index.describe(catalog.electives[0].students[0], {
      classId: "eletiva",
      date
    });
    const markup = utils.studentMarkup(value, {
      classroomContext: true,
      showMovementState: true
    });
    assert.match(markup, new RegExp("Turma de sala: " + classroom));
    assert.equal(value.origin.name, "Turma A");
    assert.match(utils.studentMarkup(value), /Origem: Turma A/);
  }
  const unrelated = students.createIndex({
    base: [],
    electives: catalog.electives
  }, [], "2026");
  assert.match(utils.studentMarkup(unrelated.describe(catalog.electives[0].students[0]), {
    classroomContext: true
  }), /Turma de sala: não identificada/);
});
