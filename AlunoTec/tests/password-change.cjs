/* Fluxo real da janela inicial em DOM controlado, sem envio de e-mail. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { Element, flush } = require("./helpers/portal-dom.cjs");

function setup() {
  const nodes = new Map();
  const document = new Element();
  const window = {};
  const calls = [];
  let removed = false;
  const html = fs.readFileSync(require.resolve("../index.html"), "utf8");
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) {
    const element = new Element(`id="${match[1]}"`);
    element.showModal = () => { element.open = true; };
    element.close = () => { element.open = false; };
    element.reportValidity = () => true;
    nodes.set(match[1], element);
  }
  document.getElementById = id => nodes.get(id);
  nodes.get("initialPasswordForm").onReset = () => {
    for (const id of ["initialCurrentPassword", "initialNewPassword", "initialConfirmPassword"]) nodes.get(id).value = "";
  };
  const verified = { authenticated: true, role: "PROFESSOR", profile: { id: "docente", name: "Professor de teste" }, csrfToken: "csrf-ficticio", passwordChangeRequired: false };
  vm.runInNewContext(fs.readFileSync(require.resolve("../login/password-change.js"), "utf8"), {
    window, document, URL, location: { href: "http://localhost/index.html" },
    sessionStorage: { removeItem: () => { removed = true; } },
    fetch: async (path, options) => {
      calls.push({ path, ...options });
      return { ok: true, json: async () => path === "/api/session" ? verified : { changed: true } };
    },
  });
  return { get: id => nodes.get(id), window, calls, removed: () => removed, verified };
}

test("Primeiro acesso bloqueia Escape, confere confirmação e só conclui após a API confirmar", async () => {
  const ui = setup();
  const pending = ui.window.AlunoTecPasswordChange.complete({ ...ui.verified, passwordChangeRequired: true });
  assert.equal(ui.get("initialPasswordDialog").open, true);
  let prevented = false;
  await ui.get("initialPasswordDialog").fire("cancel", { preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true);
  ui.get("initialCurrentPassword").value = "inicial-ficticia";
  ui.get("initialNewPassword").value = "nova-senha-ficticia";
  ui.get("initialConfirmPassword").value = "outra";
  await ui.get("initialPasswordForm").fire("submit");
  assert.match(ui.get("initialPasswordError").textContent, /não coincidem/);
  assert.equal(ui.calls.length, 0);
  ui.get("initialConfirmPassword").value = "nova-senha-ficticia";
  await ui.get("initialPasswordForm").fire("submit");
  assert.equal((await pending).passwordChangeRequired, false);
  assert.equal(ui.get("initialPasswordDialog").open, false);
  assert.equal(ui.get("initialCurrentPassword").value, "");
  assert.equal(ui.calls[0].headers["X-CSRF-Token"], "csrf-ficticio");
  assert.equal(JSON.parse(ui.calls[0].body).newPassword, "nova-senha-ficticia");
});

test("Sair durante a troca encerra a conta e limpa os campos sem liberar a navegação", async () => {
  const ui = setup();
  const pending = ui.window.AlunoTecPasswordChange.complete({ ...ui.verified, passwordChangeRequired: true });
  const denied = assert.rejects(pending, /Acesso encerrado/);
  ui.get("initialCurrentPassword").value = "inicial-ficticia";
  await ui.get("cancelInitialPassword").fire("click");
  await denied;
  assert.equal(ui.calls[0].path, "/api/auth/logout");
  assert.equal(ui.removed(), true);
  assert.equal(ui.get("initialCurrentPassword").value, "");
});
