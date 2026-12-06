/* Executa as novas consultas no DOM controlado. Não mede aparência visual. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { Element, flush } = require("./helpers/portal-dom.cjs");
const records = require("../professores/records.js");
const core = require("../shared/attendance-core.js");
const policy = require("../shared/permissions.js");

async function overview(view, change = {}) {
  const nodes = new Map();
  const document = new Element();
  const window = new Element();
  let year = "2026";
  const queries = [];
  const html = fs.readFileSync(require.resolve("../professores/area.html"), "utf8");
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) nodes.set(match[1], new Element(`id="${match[1]}"`));
  document.getElementById = id => nodes.get(id);
  const profile = { id: "docente", name: "Professor fictício", subject: "Robótica" };
  const workbook = (id, scope) => ({
    scope, class: { id, name: "Robótica", status: "Ativa" },
    students: [{ id: "aluno-1", name: "Aluno autorizado" }], attendance: [], grades: [], diary: [],
  });
  window.AlunoTecPermissions = policy;
  window.AlunoTecAccess = { canUseCurrentPage: () => true };
  window.AlunoTecAttendance = core;
  window.AlunoTecTeacherRecords = records;
  window.AlunoTecShell = { getYear: () => year };
  window.AlunoTecSelect = { enhance() {} };
  window.AlunoTecTeacherService = {
    session: async () => ({ authenticated: true, role: "PROFESSOR", profile }),
    classes: async (year, semester) => { queries.push({ year, semester }); return { classes: [{ id: "vinculada" }] }; },
    workbook: async (id, scope) => {
      queries.push({ id, ...scope });
      const result = workbook(id, scope);
      return change.workbook ? change.workbook(result) : result;
    },
    ...change.service,
  };
  Object.defineProperty(window, "localStorage", { get() { throw new Error("As consultas docentes não usam o cache geral."); } });
  vm.runInNewContext(fs.readFileSync(require.resolve("../professores/overview.js"), "utf8"), {
    window, document, location: { search: view === "home" ? "?secao=inicio" : "?secao=relatorios" }, Intl, Date,
  });
  await flush();
  return { get: id => nodes.get(id), queries,
    async changeBimester(value) { nodes.get("overviewBimester").value = value; await nodes.get("overviewBimester").fire("change"); await flush(); },
    async changeYear(value) { year = value; await document.fire("alunotec:yearchange"); await flush(); },
  };
}

test("Início docente mostra alunos e turmas autorizados; mudança de ano refaz as consultas", async () => {
  const ui = await overview("home");
  assert.equal(ui.get("teacherPortalGuard").hidden, true);
  assert.equal(ui.get("teacherOverview").hidden, false);
  assert.match(ui.get("overviewMetrics").innerHTML, /Turmas vinculadas/);
  assert.match(ui.get("overviewContent").innerHTML, /Robótica/);
  assert.match(ui.get("overviewContent").innerHTML, /Acessar eletivas/);
  await ui.changeYear("2027");
  assert.equal(ui.queries.at(-1).year, "2027");
  assert.match(ui.get("overviewContext").textContent, /2027/);
});

test("Relatórios do professor mostram frequência, notas e diário do bimestre, sem ações de arquivo", async () => {
  const ui = await overview("reports", { workbook: data => ({
    ...data,
    diary: [{ ...data.scope, id: "diario", revision: 1, teacherId: "docente", date: "2026-12-04", content: "Estudo de robótica", activities: "Atividade prática", signature: { teacherId: "docente", name: "Professor fictício" } }],
    grades: [{ ...data.scope, id: "nota", revision: 1, teacherId: "docente", studentId: "aluno-1", recordedDate: "2026-12-04", assessmentGrade: 8, bimesterGrade: 9 }],
  }) });
  assert.match(ui.get("overviewContent").innerHTML, /Aluno autorizado/);
  assert.match(ui.get("overviewContent").innerHTML, /Estudo de robótica/);
  assert.match(ui.get("overviewContent").innerHTML, /<td>8<\/td><td>9<\/td>/);
  assert.doesNotMatch(ui.get("overviewContent").innerHTML, /<button|download=|imprimir/i);
  await ui.changeBimester("2");
  assert.equal(ui.queries.at(-1).bimester, 2);
});

test("Resposta de outro professor ou falha de autorização mantém o conteúdo vazio", async () => {
  const ui = await overview("reports", { workbook: data => ({ ...data, grades: [{
    ...data.scope, id: "nota", revision: 1, teacherId: "outro-docente", studentId: "aluno-1", recordedDate: "2026-12-04", assessmentGrade: 8,
  }] }) });
  assert.equal(ui.get("overviewContent").innerHTML, "");
  assert.match(ui.get("overviewFeedback").textContent, /fora do professor/);
  const denied = await overview("reports", { service: { session: async () => ({ authenticated: false }) } });
  assert.equal(denied.queries.length, 0);
  assert.match(denied.get("overviewFeedback").textContent, /e-mail cadastrado/);
});
