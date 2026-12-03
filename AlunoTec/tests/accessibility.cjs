/* Testa o componente real com eventos e medidas controlados.
   Não substitui revisão visual nem avaliação com leitores de tela. */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { setup } = require("./helpers/accessibility-dom.cjs");
const key = "alunotec_accessibility_v1";

test("O painel é único, tem nome acessível e restaura o foco após fechar ou pressionar Esc", () => {
  const ui = setup();
  ui.mount();
  ui.rerun();
  assert.equal(ui.document.querySelectorAll("#at-accessibility-panel").length, 1);
  const trigger = ui.get(".at-a11y-trigger");
  const panel = ui.get("#at-accessibility-panel");
  assert.equal(trigger.getAttribute("aria-label"), "Abrir painel de acessibilidade");
  assert.equal(panel.getAttribute("aria-labelledby"), "at-a11y-title");
  trigger.click();
  assert.equal(panel.open, true);
  assert.equal(trigger.getAttribute("aria-expanded"), "true");
  assert.equal(ui.document.activeElement, ui.get(".at-a11y-close"));
  panel.emit("click", { target: panel });
  assert.equal(panel.open, true);
  ui.get(".at-a11y-close").click();
  assert.equal(ui.document.activeElement, trigger);
  trigger.click();
  panel.emit("cancel");
  assert.equal(panel.open, false);
  assert.equal(trigger.getAttribute("aria-expanded"), "false");
  assert.equal(ui.document.activeElement, trigger);
});

test("Preferências persistem entre telas sem consultar ou alterar os dados escolares", () => {
  const storage = new Map([["alunotec_alunos_v1", "cadastro preservado"]]);
  const ui = setup({ storage });
  ui.mount();
  ui.toggle("contrast");
  ui.toggle("highlightLinks");
  ui.toggle("reduceMotion");
  ui.get("[data-at-a11y-larger]").click();
  const next = setup({ storage });
  // A preferência é aplicada no head, antes de montar os controles.
  assert.equal(next.document.documentElement.dataset.atContrast, "true");
  assert.equal(next.document.documentElement.dataset.atTextSize, "115");
  next.mount();
  assert.equal(next.get('[data-at-a11y-option="contrast"]').checked, true);
  assert.equal(next.get('[data-at-a11y-option="highlightLinks"]').checked, true);
  assert.equal(next.document.documentElement.dataset.atReducedMotion, "true");
  assert.deepEqual([...new Set([...ui.accesses, ...next.accesses])], [key]);
  assert.equal(storage.get("alunotec_alunos_v1"), "cadastro preservado");
});

test("A ampliação não acumula fatores e acompanha novos textos e mudanças responsivas", () => {
  const ui = setup();
  ui.mount();
  const larger = ui.get("[data-at-a11y-larger]");
  larger.click();
  ui.flush();
  assert.equal(ui.paragraph.style.getPropertyValue("--at-a11y-base-font"), "14px");
  larger.click();
  ui.flush();
  assert.equal(ui.paragraph.style.getPropertyValue("--at-a11y-base-font"), "14px");
  assert.equal(ui.document.documentElement.dataset.atTextSize, "130");
  const added = new ui.Element("p");
  added.textContent = "Novo registro";
  added.baseFont = 12;
  ui.target.append(added);
  ui.mutate();
  assert.equal(added.style.getPropertyValue("--at-a11y-base-font"), "12px");
  ui.paragraph.baseFont = 18;
  ui.window.emit("resize");
  ui.flush();
  assert.equal(ui.paragraph.style.getPropertyValue("--at-a11y-base-font"), "18px");
  larger.click();
  ui.flush();
  assert.equal(larger.disabled, true);
  assert.equal(ui.get("[data-at-a11y-size]").textContent, "150%");
  ui.get(".at-a11y-reset").click();
  assert.equal(ui.paragraph.hasAttribute("data-at-a11y-font"), false);
  assert.equal(added.style.getPropertyValue("--at-a11y-base-font"), "");
  assert.equal(ui.get("[data-at-a11y-smaller]").disabled, true);
});

test("Restaurar o padrão remove somente a preferência e mantém a escolha de movimento do dispositivo", () => {
  const storage = new Map([["alunotecSchoolYear", "2026"]]);
  const ui = setup({ storage, systemMotion: true });
  ui.mount();
  ui.toggle("contrast");
  const motion = ui.get('[data-at-a11y-option="reduceMotion"]');
  assert.equal(motion.checked, true);
  assert.equal(motion.disabled, true);
  ui.get(".at-a11y-reset").click();
  assert.equal(storage.has(key), false);
  assert.equal(storage.get("alunotecSchoolYear"), "2026");
  assert.equal(ui.document.documentElement.dataset.atContrast, "false");
  assert.equal(ui.document.documentElement.dataset.atReducedMotion, "true");
  ui.motion.matches = false;
  ui.motion.emit("change");
  assert.equal(motion.disabled, false);
  assert.equal(ui.document.documentElement.dataset.atReducedMotion, "false");
});

test("Armazenamento bloqueado não impede os ajustes e informa quando não é possível salvá-los", () => {
  for (const options of [{ blocked: true }, { writeBlocked: true }]) {
    const ui = setup(options);
    ui.mount();
    ui.toggle("contrast");
    assert.equal(ui.document.documentElement.dataset.atContrast, "true");
    assert.match(ui.get(".at-a11y-status").textContent, /não permitiu salvá-las/);
    ui.get(".at-a11y-reset").click();
    assert.equal(ui.document.documentElement.dataset.atContrast, "false");
  }
});

test("Dados inválidos não injetam opções e não interrompem a montagem", () => {
  for (const value of ["inválido", "[]", "null", '{"version":2,"textSize":150}', '{"textSize":900,"contrast":"true"}']) {
    const ui = setup({ storage: new Map([[key, value]]) });
    ui.mount();
    assert.equal(ui.document.documentElement.dataset.atTextSize, "100");
    assert.equal(ui.document.documentElement.dataset.atContrast, "false");
    assert.ok(ui.get(".at-a11y-trigger"));
  }
});

test("Ir para o conteúdo foca a área existente, preservando IDs, controles e eventos", () => {
  for (const fallbackTarget of [false, true]) {
    const ui = setup({ fallbackTarget });
    const field = new ui.Element("input");
    field.value = "Rascunho preservado";
    ui.target.append(field);
    let clicks = 0;
    field.addEventListener("click", () => clicks++);
    ui.mount();
    ui.get(".at-a11y-skip").click();
    const focused = fallbackTarget ? ui.main : ui.target;
    assert.equal(ui.document.activeElement, focused);
    assert.equal(focused.getAttribute("tabindex"), "-1");
    assert.equal(focused.scrolled, true);
    assert.equal(ui.main.id, "existingMain");
    field.click();
    assert.equal(clicks, 1);
    assert.equal(field.value, "Rascunho preservado");
  }
});

test("Alterações em outra aba atualizam a preferência sem regravar nem ler outras chaves", () => {
  const storage = new Map();
  const ui = setup({ storage });
  ui.mount();
  storage.set(key, JSON.stringify({ version: 1, textSize: 130, highlightLinks: true }));
  ui.window.emit("storage", { key });
  ui.flush();
  assert.equal(ui.document.documentElement.dataset.atTextSize, "130");
  assert.equal(ui.get('[data-at-a11y-option="highlightLinks"]').checked, true);
  const accesses = ui.accesses.length;
  ui.window.emit("storage", { key: "alunotec_professores_v1" });
  assert.equal(ui.accesses.length, accesses);
});
