/* Testa os eventos reais de area.js sobre um DOM controlado e uma API de teste.
   A API controlada não é instalada no produto nem representa autenticação real. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const core = require("../shared/attendance-core.js");
const { portal, flush } = require("./helpers/portal-dom.cjs");
const profile = { id: "prof-1", name: "Professor de Teste", subject: "Informática" };
const students = [{ id: "aluno-1", name: "Aluno de Teste", originClassName: "9º A" }];
function api() {
  const data = { calls: [], diary: [], grades: [], queries: [], mutations: [], forbidden: false, agent: false };
  const session = { authenticated: true, role: "PROFESSOR", profile, features: { teacherElectives: true, sharedAttendance: true } };
  const service = {
    enabled: true,
    session: async () => {
      if (data.forbidden) { const error = new Error("Acesso revogado"); error.status = 403; throw error; }
      return session;
    },
    classes: async (year, semester) => {
      data.queries.push({ action: "classes", year, semester });
      return { classes: [{ id: "e-1", name: "Eletiva de Teste", studentCount: 1, status: "Ativa" }], totalStudents: 1, currentBimester: 1 };
    },
    workbook: async (id, selected) => {
      data.queries.push({ action: "workbook", id, ...selected });
      return core.clone({
        scope: selected, class: { id, name: "Eletiva de Teste", status: "Ativa" }, students,
        attendance: data.calls.filter(item => item.bimester === selected.bimester),
        selectedAttendance: data.calls.find(item => item.date === selected.date && item.shift === selected.shift) || null,
        diary: data.diary.filter(item => item.bimester === selected.bimester),
        grades: data.grades.filter(item => item.bimester === selected.bimester),
        permissions: { attendance: true, diary: true, grades: true },
      });
    },
    recordAttendance: async payload => {
      data.mutations.push({ action: "attendance", payload });
      const sent = payload.calls[0];
      const previous = data.calls.find(item => item.id === sent.id);
      if (previous?.source === "agent" || (previous?.revision ?? null) !== payload.expectedRevisions[sent.id]) {
        const error = new Error("A chamada foi alterada. Atualize a consulta."); error.status = 409; throw error;
      }
      const confirmed = { ...sent, source: "teacher", teacherId: profile.id, revision: (previous?.revision || 0) + 1 };
      data.calls = [...data.calls.filter(item => item.id !== sent.id), confirmed];
      return { committed: true, calls: [confirmed] };
    },
    saveDiary: async (id, payload) => {
      data.mutations.push({ action: "diary", payload });
      const old = data.diary.find(item => item.id === payload.id);
      const entry = { ...payload, teacherId: profile.id, revision: (old?.revision || 0) + 1, signature: { name: payload.signature, teacherId: profile.id, signedAt: "2026-12-01T12:00:00Z" } };
      data.diary = [...data.diary.filter(item => item.id !== entry.id), entry];
      return { entry };
    },
    saveGrades: async (id, payload) => {
      data.mutations.push({ action: "grades", payload });
      const grades = payload.grades.map(item => ({ ...item, teacherId: profile.id, revision: (data.grades.find(old => old.id === item.id)?.revision || 0) + 1 }));
      data.grades = [...data.grades.filter(item => !grades.some(grade => grade.id === item.id)), ...grades];
      return { committed: true, grades };
    },
  };
  return { service, data, session };
}
const open = (ui, action) => ui.click("portalClasses", `data-portal-class="e-1" data-action="${action}"`);

test("Cartões mostram somente a atribuição da API e os quatro botões abrem os painéis", async () => {
  const { service } = api();
  const ui = await portal(service);
  assert.equal(ui.get("teacherPortal").hidden, false);
  assert.equal(ui.get("portalClassCount").textContent, 1);
  assert.equal(ui.get("portalStudentCount").textContent, 1);
  assert.match(ui.get("portalClasses").innerHTML, /Frequência.*Diário.*Notas.*Relatórios/s);
  for (const [action, panel] of [["attendance", "Attendance"], ["diary", "Diary"], ["grades", "Grades"], ["reports", "Reports"]]) {
    await open(ui, action);
    assert.equal(ui.get("portalWorkspace").hidden, false);
    assert.equal(ui.get(`portal${panel}Panel`).hidden, false);
  }
});

test("Chamada seleciona presença, salva na fonte canônica e aparece na consulta", async () => {
  const { service, data } = api();
  const ui = await portal(service);
  await open(ui, "attendance");
  await ui.click("portalAttendanceRows", 'data-status="presente" data-student="aluno-1"');
  await ui.click("portalSaveAttendance");
  assert.equal(data.calls.length, 1);
  assert.equal(data.calls[0].students["aluno-1"].status, "presente");
  assert.equal(data.calls[0].id, core.key(data.calls[0]));
  assert.match(ui.get("portalWorkspaceMessage").textContent, /fonte compartilhada/);
  assert.match(ui.get("portalAttendanceHistory").innerHTML, /Professor/);
  // O agente recebe exatamente este registro, sem outro armazenamento para o professor.
  const agentCache = core.mergeShared({}, data.calls).calls;
  assert.equal(agentCache[data.calls[0].id].teacherId, profile.id);
  await ui.click("portalSaveAttendance");
  assert.equal(data.calls.length, 1);
  assert.equal(data.calls[0].revision, 2);
});

test("Chamada do agente fica protegida e conflito 409 conserva o rascunho", async () => {
  const { service, data } = api();
  const ui = await portal(service);
  await open(ui, "attendance");
  await ui.click("portalMarkAll");
  const query = data.queries.at(-1);
  const call = core.createCall({ ...query, classId: "e-1", className: "Eletiva de Teste", roster: students, draft: { "aluno-1": { status: "ausente" } } });
  data.calls = [{ ...call, revision: 1, source: "agent", protectedByAgent: true }];
  await ui.click("portalSaveAttendance");
  assert.match(ui.get("portalWorkspaceMessage").textContent, /alterada/);
  assert.equal(data.calls[0].students["aluno-1"].status, "ausente");
  await open(ui, "attendance");
  assert.equal(ui.get("portalSaveAttendance").disabled, true);
  const before = data.mutations.length;
  await ui.click("portalSaveAttendance");
  assert.equal(data.mutations.length, before);
});

test("Diário salva, consulta e edita o mesmo registro com assinatura", async () => {
  const { service, data } = api();
  const ui = await portal(service);
  await open(ui, "diary");
  await ui.input("portalDiaryContent", "Conteúdo de teste");
  await ui.input("portalDiaryActivities", "Atividade de teste");
  await ui.submit("portalDiaryForm");
  assert.equal(data.diary.length, 1);
  assert.equal(data.diary[0].signature.name, profile.name);
  assert.match(ui.get("portalDiaryList").innerHTML, /Conteúdo de teste/);
  const id = data.diary[0].id;
  await ui.click("portalDiaryList", `data-diary-id="${id}" data-diary-mode="consult"`);
  assert.equal(ui.get("portalDiaryFields").disabled, true);
  assert.equal(ui.get("portalDiaryContent").value, "Conteúdo de teste");
  await ui.click("portalDiaryList", `data-diary-id="${id}" data-diary-mode="edit"`);
  await ui.input("portalDiaryContent", "Conteúdo corrigido");
  await ui.submit("portalDiaryForm");
  assert.equal(data.diary.length, 1);
  assert.equal(data.diary[0].id, id);
  assert.equal(data.diary[0].revision, 2);
});

test("Notas são persistidas por aluno e bimestre, e relatórios leem os lançamentos", async () => {
  const { service, data } = api();
  const ui = await portal(service);
  await open(ui, "grades");
  const row = ui.get("portalGradeRows").querySelectorAll("[data-grade-student]")[0];
  const fields = row.querySelectorAll("[data-grade-field]");
  fields.find(item => item.dataset.gradeField === "assessmentGrade").value = "0";
  fields.find(item => item.dataset.gradeField === "bimesterGrade").value = "8,5";
  await ui.get("portalGradeRows").fire("input");
  await ui.click("portalSaveGrades");
  assert.equal(data.grades.length, 1);
  assert.equal(data.grades[0].assessmentGrade, 0);
  assert.equal(data.grades[0].bimesterGrade, 8.5);
  await open(ui, "reports");
  assert.match(ui.get("portalReportGrades").innerHTML, /8.5/);
  await ui.change("portalBimester", 2);
  assert.equal(ui.get("portalReportsPanel").hidden, false);
  assert.match(ui.get("portalReportGrades").innerHTML, /Nenhuma nota/);
  assert.equal(data.grades[0].bimester, 1);
  const last = data.queries.at(-1);
  assert.equal(last.bimester, 2);
  assert.equal(last.semester, ui.get("portalSemester").value);
  await ui.change("portalSemester", 1);
  assert.equal(data.grades.length, 1);
});

test("Revogação limpa os dados privados e serviço desativado nunca usa códigos locais", async () => {
  const { service, data } = api();
  const ui = await portal(service);
  await open(ui, "attendance");
  data.forbidden = true;
  await ui.window.fire("focus");
  await flush();
  assert.equal(ui.get("teacherPortal").hidden, true);
  assert.equal(ui.get("teacherPortalGuard").hidden, false);
  assert.equal(ui.get("portalClasses").innerHTML, "");
  assert.equal(ui.get("portalAttendanceRows").innerHTML, "");
  let requested = false;
  const disabled = await portal({ enabled: false, session: () => { requested = true; } });
  assert.equal(requested, false);
  assert.match(disabled.get("portalGuardText").textContent, /autenticação e o banco compartilhado/);
});

test("Rascunho não é descartado quando o professor cancela a troca de atividade", async () => {
  const { service, data } = api();
  const ui = await portal(service, { confirm: () => false });
  await open(ui, "grades");
  await ui.get("portalGradeRows").fire("input");
  const count = data.queries.length;
  await ui.click("portalTabs", 'data-portal-tab="diary"');
  assert.equal(data.queries.length, count);
  assert.equal(ui.get("portalGradesPanel").hidden, false);
  await ui.change("portalBimester", 2);
  assert.equal(ui.get("portalBimester").value, "1");
});

test("Resposta atrasada de outro bimestre não substitui os dados atuais", async () => {
  const { service } = api();
  const normal = service.workbook;
  let release;
  service.workbook = async (id, selected) => {
    const response = await normal(id, selected);
    if (selected.bimester === 1) await new Promise(resolve => { release = resolve; });
    return response;
  };
  const ui = await portal(service);
  await open(ui, "reports");
  assert.equal(typeof release, "function");
  await ui.change("portalBimester", 2);
  assert.match(ui.get("portalClassInfo").textContent, /2º bimestre/);
  release();
  await flush();
  assert.match(ui.get("portalClassInfo").textContent, /2º bimestre/);
  assert.equal(ui.get("portalReportsPanel").hidden, false);
});
