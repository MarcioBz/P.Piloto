/* Calendário compartilhado: navegação, limites e aplicação nos campos reais. */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const model = require("../shared/calendar.js");
const { setup } = require("./helpers/calendar-dom.cjs");

test("Mês digitado aceita nome, acento, abreviação e número", () => {
  for (const [value, month] of [["março", 3], ["MARCO", 3], ["Mar.", 3], ["dezembro", 12], ["12", 12], ["02", 2], [" jul ", 7]]) assert.equal(model.parseMonth(value), month);
  for (const value of ["", "ma", "ju", "0", "13", "1e1", "ontem"]) assert.equal(model.parseMonth(value), null);
});

test("Salto de mês/ano preserva limites do calendário e rejeita período inválido", () => {
  const limits = { min: "2026-11-19", max: "2027-02-03" };
  assert.equal(model.periodFor("2026", "dezembro", limits), "2026-12");
  assert.equal(model.periodFor("2025", "12", limits), null);
  assert.equal(model.periodFor("2026", "10", limits), null);
  assert.equal(model.periodFor("2027", "12", limits, true), "2027-02");
  assert.equal(model.periodFor("2026", "1", limits, true), "2026-11");
  assert.equal(model.periodFor("20", "1"), null);
  assert.equal(model.periodFor("0000", "1"), null);
});

test("Lista de anos respeita os limites e permite digitar anos fora da janela sugerida", () => {
  assert.deepEqual(model.yearOptions("2026", { min: "2026-01-01", max: "2026-12-31" }), ["2026"]);
  assert.deepEqual(model.yearOptions("2026", {}, "1850"), ["1850"]);
  assert.deepEqual(model.yearOptions("2026", { max: "2026-12-31" }, "2027"), []);
  assert.ok(model.yearOptions("2026", {}, "200").every(year => year.startsWith("200")));
  for (const year of ["0001", "1800", "2026", "9000", "9999"]) {
    const values = model.yearOptions(year);
    assert.ok(values.length <= 221);
    assert.ok(values.includes(year));
  }
});

test("Grade conserva anos bissextos, segunda-feira como início e limites de dias", () => {
  const cells = model.monthDays("2024-02");
  assert.equal(cells.length, 42);
  assert.equal(cells[0].value, "2024-01-29");
  assert.ok(cells.some(day => day.value === "2024-02-29" && !day.disabled));
  assert.equal(model.validDate("2026-02-29"), false);
  assert.equal(model.validDate("2024-02-29"), true);
  assert.equal(model.monthDays("2026-02", "2026-02-10", "2026-02-20").filter(day => !day.disabled).length, 11);
});

test("Digitar mês e ano navega sem aplicar a data até clicar no dia", () => {
  const ui = setup();
  const selected = [];
  ui.open({ onSelect: value => selected.push(value) });
  ui.edit("month", "fevereiro").emit("keydown", { key: "Enter" });
  assert.equal(ui.get("#at-calendar-month-input").value, "fevereiro");
  ui.edit("year", "2012").emit("keydown", { key: "Enter" });
  assert.equal(ui.get("#at-calendar-year-input").value, "2012");
  assert.deepEqual(selected, []);
  ui.get('[data-at-date="2012-02-29"]').click();
  assert.deepEqual(selected, ["2012-02-29"]);
  assert.equal(ui.get("#at-calendar-dialog").open, false);
});

test("As listas permitem selecionar mês e ano com mouse e conservam a marcação original", () => {
  const ui = setup();
  const selected = [];
  ui.open({ onSelect: value => selected.push(value) });
  ui.get('[data-at-picker="month"]').click();
  assert.equal(ui.get("#at-calendar-month-options").hidden, false);
  assert.equal(ui.get("#at-calendar-month-input").getAttribute("aria-expanded"), "true");
  ui.get("#at-calendar-month-option-6").click();
  assert.equal(ui.get("#at-calendar-month-input").value, "junho");
  ui.get('[data-at-picker="year"]').click();
  ui.get("#at-calendar-year-option-2024").click();
  assert.equal(ui.get("#at-calendar-year-input").value, "2024");
  assert.deepEqual(selected, []);
  ui.get('[data-at-date="2024-06-15"]').click();
  assert.deepEqual(selected, ["2024-06-15"]);
});

test("Ano fora do limite é recusado; dia selecionado e calendário continuam válidos", () => {
  const ui = setup();
  const selected = [];
  ui.open({ min: "2026-01-01", max: "2026-12-31", onSelect: value => selected.push(value) });
  const input = ui.edit("year", "2025");
  input.emit("keydown", { key: "Enter" });
  assert.equal(ui.get("#at-calendar-period-error").hidden, false);
  assert.equal(input.getAttribute("aria-invalid"), "true");
  assert.equal(ui.get("#at-calendar-month").textContent, "dezembro de 2026");
  assert.deepEqual(selected, []);
  ui.edit("year", "2026").emit("keydown", { key: "Enter" });
  assert.equal(ui.get("#at-calendar-period-error").hidden, true);
  ui.get('[data-at-date="2026-12-02"]').click();
  assert.deepEqual(selected, ["2026-12-02"]);
});

test("Setas e Escape atuam na lista antes de fechar o calendário", () => {
  const ui = setup();
  ui.open();
  const input = ui.get("#at-calendar-month-input");
  input.focus();
  input.emit("keydown", { key: "ArrowUp" });
  input.emit("keydown", { key: "Enter" });
  assert.equal(input.value, "novembro");
  assert.equal(ui.get("#at-calendar-dialog").open, true);
  input.focus();
  input.emit("click");
  const event = input.emit("keydown", { key: "Escape" });
  assert.equal(event.defaultPrevented, true);
  assert.equal(ui.get("#at-calendar-month-options").hidden, true);
  assert.equal(ui.get("#at-calendar-dialog").open, true);
});

test("Fechamento mensal conserva o modo mês e aplica somente o mês confirmado", () => {
  const ui = setup();
  const selected = [];
  ui.open({ mode: "month", value: "2026-11", min: "2025-01", max: "2027-12", onSelect: value => selected.push(value) });
  assert.equal(ui.get(".at-calendar-grid").classList.contains("is-months"), true);
  assert.equal(ui.get(".at-calendar-grid").querySelectorAll("[data-at-date]").length, 12);
  ui.edit("year", "2025").emit("keydown", { key: "Enter" });
  assert.deepEqual(selected, []);
  ui.get('[data-at-date="2025-04"]').click();
  assert.deepEqual(selected, ["2025-04"]);
});

test("Hoje, Limpar e marcas de chamada mantêm seu funcionamento", () => {
  const ui = setup();
  const selected = [];
  const config = { marks: new Map([["2026-12-02", "complete"], ["2026-12-03", "partial"]]), partialLabel: "Pendente", onSelect: value => selected.push(value) };
  ui.open(config);
  assert.equal(ui.get('[data-at-date="2026-12-02"]').classList.contains("has-call"), true);
  assert.equal(ui.get('[data-at-date="2026-12-03"]').classList.contains("is-partial"), true);
  ui.get("[data-at-today]").click();
  assert.deepEqual(selected, ["2026-12-01"]);
  ui.open(config);
  ui.get("[data-at-clear]").click();
  assert.deepEqual(selected, ["2026-12-01", ""]);
});

test("Vínculo com o campo mantém ID, eventos input/change e recuperação de foco", () => {
  const ui = setup();
  const form = new ui.Element("form");
  const input = new ui.Element("input");
  input.id = "birthDate";
  input.type = "date";
  input.value = "2012-02-29";
  form.append(input);
  ui.document.body.append(form);
  const events = [];
  input.addEventListener("input", () => events.push("input"));
  input.addEventListener("change", () => events.push("change"));
  const binding = ui.calendar.bind({ input });
  binding.button.click();
  ui.get('[data-at-date="2012-02-28"]').click();
  assert.equal(input.value, "2012-02-28");
  assert.deepEqual(events, ["input", "change"]);
  assert.equal(ui.document.activeElement, binding.button);
  assert.equal(binding.button.getAttribute("aria-expanded"), "false");
});


test("Escape descarta um ano inválido e remove o erro do campo restaurado", () => {
  const ui = setup();
  ui.open({ min: "2026-01-01", max: "2026-12-31" });
  const input = ui.edit("year", "2025");
  input.emit("keydown", { key: "Enter" });
  assert.equal(input.getAttribute("aria-invalid"), "true");
  input.emit("keydown", { key: "Escape" });
  assert.equal(input.value, "2026");
  assert.equal(input.getAttribute("aria-invalid"), null);
  assert.equal(ui.get("#at-calendar-period-error").hidden, true);
  assert.equal(ui.get("#at-calendar-dialog").open, true);
});


test("Sair do campo aplica o mês digitado e mantém a lista do próximo campo utilizável", () => {
  const ui = setup();
  ui.open();
  ui.edit("month", "junho");
  ui.get("#at-calendar-year-input").focus();
  assert.equal(ui.get("#at-calendar-month-input").value, "junho");
  assert.equal(ui.get("#at-calendar-month").textContent, "junho de 2026");
  assert.equal(ui.get("#at-calendar-year-options").hidden, false);
});

test("Um dia antigo removido ao aplicar o ano digitado não salva uma data do ano anterior", () => {
  const ui = setup();
  const selected = [];
  ui.open({ value: "2012-02-01", onSelect: value => selected.push(value) });
  ui.edit("year", "2013");
  const old = ui.get('[data-at-date="2012-02-28"]');
  old.click();
  assert.equal(ui.get("#at-calendar-year-input").value, "2013");
  assert.deepEqual(selected, []);
  ui.get('[data-at-date="2013-02-28"]').click();
  assert.deepEqual(selected, ["2013-02-28"]);
});
