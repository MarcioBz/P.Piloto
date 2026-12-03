/* Valida os eventos reais do editor, incluindo a confirmação de descarte. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { teachersUI, flush } = require("./helpers/teachers-dom.cjs");
const teacher = {
  id: "prof-teste", name: "Professor de teste", subject: "Informática",
  status: "active", code: "01234",
  assignments: { "2026": { "1": ["e1"], "2": ["e2"] } },
  createdAt: "2026-01-01T12:00:00.000Z", updatedAt: "2026-01-01T12:00:00.000Z",
};
const fill = async ui => {
  await ui.set("teacherName", "Professor fictício");
  await ui.set("teacherSubject", "Disciplina de teste");
};

test("Clicar fora não fecha o cadastro vazio nem preenchido", async () => {
  const ui = await teachersUI();
  await ui.click("newTeacher");
  await ui.outside();
  assert.equal(ui.get("teacherDialog").open, true);
  await ui.set("teacherName", "Nome incompleto");
  await ui.outside();
  assert.equal(ui.get("teacherDialog").open, true);
  assert.equal(ui.get("teacherName").value, "Nome incompleto");
  assert.equal(ui.get("teacherDiscard").open, false);
});

test("Cadastro sem alteração fecha normalmente e não reserva outro código", async () => {
  const ui = await teachersUI();
  await ui.click("newTeacher");
  await ui.closeEditor();
  assert.equal(ui.get("teacherDialog").open, false);
  assert.equal(ui.get("teacherDiscard").open, false);
  assert.equal(ui.saved().teachers.length, 0);
});

test("Cancelar abre o aviso; continuar preserva nome, disciplina e vínculos dos dois semestres", async () => {
  const ui = await teachersUI();
  await ui.click("newTeacher");
  await fill(ui);
  await ui.choose("1", "e1");
  await ui.choose("2", "e2");
  await ui.closeEditor();
  assert.equal(ui.get("teacherDialog").open, true);
  assert.equal(ui.get("teacherDiscard").open, true);
  assert.equal(ui.document.activeElement.id, "keepTeacherDraft");
  await ui.click("keepTeacherDraft");
  assert.equal(ui.get("teacherDiscard").open, false);
  assert.equal(ui.get("teacherName").value, "Professor fictício");
  await ui.get("teacherForm").fire("submit");
  await flush();
  assert.deepEqual(ui.saved().teachers[0].assignments["2026"], { "1": ["e1"], "2": ["e2"] });
  assert.equal(ui.get("teacherDialog").open, false);
});

test("O X do cadastro avisa e o X do aviso mantém o rascunho", async () => {
  const ui = await teachersUI();
  await ui.click("newTeacher");
  await ui.set("teacherName", "Nome incompleto");
  await ui.closeEditor("x");
  assert.equal(ui.get("teacherDiscard").open, true);
  await ui.closeWarning();
  assert.equal(ui.get("teacherDialog").open, true);
  assert.equal(ui.get("teacherDiscard").open, false);
  assert.equal(ui.get("teacherName").value, "Nome incompleto");
});

test("Esc respeita a confirmação e Esc no aviso retorna ao formulário", async () => {
  const ui = await teachersUI();
  await ui.click("newTeacher");
  await ui.set("teacherName", "Não perder");
  const event = await ui.escape("teacherDialog");
  assert.equal(event.defaultPrevented, true);
  assert.equal(ui.get("teacherDialog").open, true);
  assert.equal(ui.get("teacherDiscard").open, true);
  await ui.escape("teacherDiscard");
  assert.equal(ui.get("teacherDiscard").open, false);
  assert.equal(ui.get("teacherName").value, "Não perder");
});

test("Somente o descarte confirmado limpa o formulário, sem salvar um professor", async () => {
  const ui = await teachersUI();
  await ui.click("newTeacher");
  await fill(ui);
  await ui.choose("1", "e1");
  await ui.closeEditor();
  await ui.click("discardTeacherDraft");
  assert.equal(ui.get("teacherDialog").open, false);
  assert.equal(ui.get("teacherDiscard").open, false);
  assert.equal(ui.saved().teachers.length, 0);
  await ui.click("newTeacher");
  assert.equal(ui.get("teacherName").value, "");
  assert.equal(ui.get("teacherSubject").value, "");
  assert.equal(ui.get("teacherClassTags").hidden, true);
  await ui.closeEditor();
  assert.equal(ui.get("teacherDiscard").open, false);
});

test("Trocar a visualização do semestre ou desfazer a seleção não cria um aviso falso", async () => {
  const ui = await teachersUI();
  await ui.click("newTeacher");
  await ui.set("teacherTerm", "1");
  await ui.choose("2", "e2");
  await ui.choose("2", "e2", false);
  await ui.closeEditor();
  assert.equal(ui.get("teacherDiscard").open, false);
  assert.equal(ui.get("teacherDialog").open, false);
});

test("Edição detecta mudança de nome, disciplina, status e vínculos sem alterar o cadastro original", async () => {
  const ui = await teachersUI({ teacher });
  for (const [field, value] of [["teacherName", "Outro nome"], ["teacherSubject", "Outra matéria"], ["teacherStatus", "inactive"]]) {
    await ui.edit(teacher.id);
    await ui.set(field, value);
    await ui.closeEditor();
    assert.equal(ui.get("teacherDiscard").open, true);
    await ui.click("discardTeacherDraft");
  }
  await ui.edit(teacher.id);
  await ui.choose("1", "e1", false);
  await ui.set("teacherTerm", "2");
  await ui.closeEditor();
  assert.equal(ui.get("teacherDiscard").open, true);
  assert.deepEqual(ui.saved().teachers, [teacher]);
});

test("Edição sem mudanças ou com valores restaurados fecha sem confirmação", async () => {
  const ui = await teachersUI({ teacher });
  await ui.edit(teacher.id);
  await ui.set("teacherName", "Temporário");
  await ui.set("teacherName", teacher.name);
  await ui.set("teacherTerm", "2");
  await ui.closeEditor("x");
  assert.equal(ui.get("teacherDiscard").open, false);
  assert.equal(ui.get("teacherDialog").open, false);
});

test("Durante o salvamento, Cancelar, Esc e clique fora não descartam o cadastro", async () => {
  let release;
  const ui = await teachersUI({ lockRequest: task => new Promise(resolve => { release = () => resolve(task()); }) });
  await ui.click("newTeacher");
  await fill(ui);
  await ui.choose("1", "e1");
  const saving = ui.get("teacherForm").fire("submit");
  await flush();
  assert.equal(ui.get("saveTeacher").disabled, true);
  await ui.closeEditor();
  await ui.escape("teacherDialog");
  await ui.outside();
  assert.equal(ui.get("teacherDialog").open, true);
  assert.equal(ui.get("teacherDiscard").open, false);
  release();
  await saving;
  await flush();
  assert.equal(ui.get("teacherDialog").open, false);
  assert.equal(ui.saved().teachers.length, 1);
});

test("Falha ao salvar preserva o preenchimento e volta a avisar ao cancelar", async () => {
  const ui = await teachersUI({ lockRequest: async () => { throw new Error("Falha de teste"); } });
  await ui.click("newTeacher");
  await fill(ui);
  await ui.get("teacherForm").fire("submit");
  assert.equal(ui.get("teacherDialog").open, true);
  assert.equal(ui.get("teacherName").value, "Professor fictício");
  assert.equal(ui.get("teacherFormError").hidden, false);
  await ui.closeEditor();
  assert.equal(ui.get("teacherDiscard").open, true);
  assert.equal(ui.saved().teachers.length, 0);
});
