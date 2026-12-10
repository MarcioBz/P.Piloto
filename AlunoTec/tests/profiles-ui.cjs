/* Controladores reais em DOM controlado: seleção de escola e credenciais únicas. */
const {
  test
} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const {
  dom,
  drain
} = require("./helpers/backend-dom.cjs");
test("Visitante recebe todas as escolas, começa sem seleção e só envia a escolha confirmada", async () => {
  const ui = dom();
  ui.Element.prototype.add = function (child) {
    this.append(child);
  };
  ui.Element.prototype.reportValidity = () => true;
  const calls = [];
  ui.window.AlunoTecAuth = {
    guestLogin: async payload => {
      calls.push(payload);
    }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve("../login/guest-login.js"), "utf8"), {
    window: ui.window,
    document: ui.document,
    Option: function (text, value) {
      const node = new ui.Element("option");
      node.textContent = text;
      node.value = value;
      return node;
    },
    fetch: async () => ({
      ok: true,
      json: async () => ({
        institutions: [{
          id: "a",
          name: "Escola A",
          inep: "12345678"
        }, {
          id: "b",
          name: "Escola B",
          inep: "87654321"
        }]
      })
    })
  });
  await ui.window.AlunoTecGuest.open();
  const select = ui.document.getElementById("guestSchool");
  assert.equal(select.value, "");
  assert.equal(select.children.length, 3);
  ui.document.getElementById("guestSchoolForm").emit("submit");
  await drain();
  assert.equal(calls.length, 0);
  select.value = "b";
  ui.document.getElementById("guestSchoolForm").emit("submit");
  await drain();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].institutionId, "b");
});
test("Falha ao buscar escolas mantém o acesso de visitante indisponível", async () => {
  const ui = dom();
  vm.runInNewContext(fs.readFileSync(require.resolve("../login/guest-login.js"), "utf8"), {
    window: ui.window,
    document: ui.document,
    Option: function (text, value) {
      const node = new ui.Element("option");
      node.textContent = text;
      node.value = value;
      return node;
    },
    fetch: async () => {
      throw new Error("Falha controlada");
    }
  });
  await ui.window.AlunoTecGuest.open();
  assert.equal(ui.document.getElementById("guestEnter").disabled, true);
  assert.equal(ui.document.getElementById("guestMessage").textContent, "Falha controlada");
});
test("Formulário da instituição separa os funcionários e copia a senha sem expô-la na listagem", async () => {
  const ui = dom();
  ui.main.innerHTML = fs.readFileSync(require.resolve("../inst/inst.html"), "utf8");
  ui.Element.prototype.before = function (child) {
    this.parent.insertBefore(child, this);
  };
  const copied = [];
  ui.window.AlunoTecPermissions = require("../shared/permissions.js");
  vm.runInNewContext(fs.readFileSync(require.resolve("../inst/staff.js"), "utf8"), {
    window: ui.window,
    document: ui.document,
    navigator: {
      clipboard: {
        writeText: async value => {
          copied.push(value);
        }
      }
    }
  });
  const set = (id, value) => {
    ui.document.getElementById(id).value = value;
  };
  for (const id of ["newSecretaryName", "newSecretaryEmail"]) set(id, "");
  set("newSecretaryName", "Pessoa A");
  assert.throws(() => ui.window.AlunoTecInstitutionStaff.drafts(), /nome e e-mail/);
  set("newSecretaryEmail", "pessoa-a@example.invalid");
  const drafts = ui.window.AlunoTecInstitutionStaff.drafts();
  assert.equal(drafts.length, 1);
  assert.equal(drafts[0].role, "SECRETARIA_ESCOLAR");
  ui.window.AlunoTecInstitutionStaff.showCredentials([{
    name: "Pessoa A",
    email: "pessoa-a@example.invalid",
    role: "SECRETARIA_ESCOLAR",
    initialPassword: "00123456"
  }]);
  const output = ui.document.getElementById("staffCredentials").querySelector("output");
  assert.equal(output.textContent, "00123456");
  const copy = ui.document.querySelectorAll("button").find(node => node.textContent === "Copiar senha");
  copy.click();
  await drain();
  assert.deepEqual(copied, ["00123456"]);
});
