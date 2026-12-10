/* Exercita os controladores reais com dados fictícios: os valores e eventos
   originais devem continuar chegando aos formulários e ao login. */
const {
  test
} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {
  setup
} = require("./helpers/select-dom.cjs");
const {
  drain,
  storageClass
} = require("./helpers/backend-dom.cjs");
test("Ano, perfil, escola e situação recebem o seletor visual ao abrir Configurações", () => {
  const ui = setup(fs.readFileSync(require.resolve("../config/backup.html"), "utf8"), "loading");
  const helper = ui.window.AlunoTecSelect;
  assert.equal(helper.registry.size, 0);
  ui.document.emit("DOMContentLoaded");
  for (const id of ["schoolYear", "accountRole", "accountInstitution", "accountStatus"]) {
    const select = ui.document.getElementById(id);
    const custom = helper.registry.get(select);
    assert.ok(custom, id);
    assert.equal(select.hidden, true);
    assert.equal(custom.button.getAttribute("role"), "combobox");
    assert.equal(custom.menu.getAttribute("role"), "listbox");
    assert.ok(custom.button.getAttribute("aria-label") || custom.button.getAttribute("aria-labelledby"));
  }
  helper.enhanceMarked();
  assert.equal(helper.registry.size, 4, "Não duplica os controles na atualização de contas");
});
test("Escolha visual preserva o valor enviado e o evento change do formulário original", () => {
  const ui = setup('<form><label for="role">Perfil</label><select id="role" data-at-select><option value="staff">Secretária</option><option value="coord">Coordenação</option></select></form>');
  const select = ui.document.getElementById("role");
  const custom = ui.window.AlunoTecSelect.registry.get(select);
  const submitted = [];
  select.addEventListener("change", () => submitted.push(select.value));
  custom.button.click();
  assert.equal(custom.menu.hidden, false);
  custom.menu.children[1].click();
  assert.equal(select.value, "coord");
  assert.deepEqual(submitted, ["coord"]);
  assert.equal(custom.value.textContent, "Coordenação");
  assert.equal(custom.menu.hidden, true);
  assert.equal(ui.document.activeElement, custom.button);
});
test("Opções carregadas depois e campos bloqueados atualizam também o controle visual", () => {
  const ui = setup('<label for="school">Escola vinculada</label><select id="school" data-at-select required><option value="">Selecione</option></select>');
  const select = ui.document.getElementById("school");
  const custom = ui.window.AlunoTecSelect.registry.get(select);
  const option = new ui.Element("option");
  option.value = "school-b";
  option.textContent = "Escola B";
  select.append(option);
  select.value = "school-b";
  ui.mutate(select);
  assert.equal(custom.menu.children.length, 2);
  assert.equal(custom.value.textContent, "Escola B");
  custom.button.click();
  select.disabled = true;
  ui.mutate(select);
  assert.equal(custom.button.disabled, true);
  assert.equal(custom.button.getAttribute("aria-disabled"), "true");
  assert.equal(custom.menu.hidden, true);
  assert.equal(custom.button.getAttribute("aria-expanded"), "false");
  select.disabled = false;
  select.required = false;
  ui.mutate(select);
  assert.equal(custom.button.disabled, false);
  assert.equal(custom.button.getAttribute("aria-required"), "false");
});
test("Teclado ignora opções indisponíveis; Escape devolve o foco e validação foca o botão", () => {
  const ui = setup('<select id="year" data-at-select required aria-label="Ano letivo"><option value="">Selecione</option><option disabled value="2025">2025</option><option value="2026">2026</option></select>');
  const select = ui.document.getElementById("year");
  const custom = ui.window.AlunoTecSelect.registry.get(select);
  custom.button.emit("keydown", {
    key: "ArrowDown"
  });
  assert.equal(ui.document.activeElement, custom.menu.children[0]);
  custom.menu.emit("keydown", {
    key: "ArrowDown"
  });
  assert.equal(ui.document.activeElement, custom.menu.children[2]);
  custom.menu.emit("keydown", {
    key: "Escape"
  });
  assert.equal(custom.menu.hidden, true);
  assert.equal(ui.document.activeElement, custom.button);
  const invalid = select.emit("invalid", {
    bubbles: false
  });
  assert.equal(invalid.defaultPrevented, true);
  assert.equal(custom.button.getAttribute("aria-invalid"), "true");
  select.validity = {
    valid: true
  };
  select.value = "2026";
  select.emit("change");
  assert.equal(custom.button.getAttribute("aria-invalid"), null);
});
test("Controles dos Relatórios preservam o prefixo e fecham ao abrir outro seletor", () => {
  const ui = setup('<select id="report"><option value="all">Todas</option></select><select id="status" data-at-select><option value="active">Ativa</option></select>');
  const helper = ui.window.AlunoTecSelect;
  const report = helper.enhance(ui.document.getElementById("report"), {
    prefix: "rp"
  });
  const status = helper.registry.get(ui.document.getElementById("status"));
  assert.equal(report.wrapper.className, "rp-select");
  report.button.click();
  status.button.click();
  assert.equal(report.menu.hidden, true);
  assert.equal(status.menu.hidden, false);
  ui.main.click();
  assert.equal(status.menu.hidden, true);
});
function guest(fetch) {
  const ui = setup();
  const calls = [];
  ui.window.AlunoTecAuth = {
    guestLogin: async payload => {
      calls.push(payload.institutionId);
    }
  };
  ui.context.fetch = fetch;
  ui.run("../../login/guest-login.js");
  return {
    ...ui,
    calls
  };
}
test("Visitante usa a lista visual e só libera entrada após selecionar uma escola", async () => {
  const ui = guest(async () => ({
    ok: true,
    json: async () => ({
      institutions: [{
        id: "school-a",
        name: "Escola A",
        inep: "12345678"
      }]
    })
  }));
  await ui.window.AlunoTecGuest.open();
  const select = ui.document.getElementById("guestSchool");
  const custom = ui.window.AlunoTecSelect.registry.get(select);
  const enter = ui.document.getElementById("guestEnter");
  assert.equal(select.value, "");
  assert.equal(enter.disabled, true);
  assert.equal(custom.button.disabled, false);
  custom.button.click();
  custom.menu.children[1].click();
  assert.equal(enter.disabled, false);
  ui.document.getElementById("guestSchoolForm").emit("submit");
  await drain();
  assert.deepEqual(ui.calls, ["school-a"]);
  assert.equal(ui.document.getElementById("guestEnterText").textContent, "Entrar como visitante");
});
test("Lista vazia do visitante bloqueia a entrada e mostra orientação", async () => {
  const ui = guest(async () => ({
    ok: true,
    json: async () => ({
      institutions: []
    })
  }));
  await ui.window.AlunoTecGuest.open();
  const select = ui.document.getElementById("guestSchool");
  assert.equal(ui.window.AlunoTecSelect.registry.get(select).button.disabled, true);
  assert.equal(ui.document.getElementById("guestEnter").disabled, true);
  assert.equal(ui.document.getElementById("guestMessage").dataset.state, "empty");
  ui.document.getElementById("guestSchoolForm").emit("submit");
  await drain();
  assert.deepEqual(ui.calls, []);
});
test("Fechar durante o carregamento impede que uma resposta antiga altere a nova janela", async () => {
  let finishFirst;
  let requests = 0;
  const ui = guest(async () => {
    requests++;
    if (requests === 1) return new Promise(resolve => {
      finishFirst = resolve;
    });
    return {
      ok: true,
      json: async () => ({
        institutions: [{
          id: "new",
          name: "Atual",
          inep: "11111111"
        }]
      })
    };
  });
  const pending = ui.window.AlunoTecGuest.open();
  const dialog = ui.document.getElementById("guestInstitutionDialog");
  assert.equal(ui.document.getElementById("guestEnter").disabled, true);
  dialog.querySelector("button").click();
  await ui.window.AlunoTecGuest.open();
  finishFirst({
    ok: true,
    json: async () => ({
      institutions: [{
        id: "old",
        name: "Antiga",
        inep: "22222222"
      }]
    })
  });
  await pending;
  const select = ui.document.getElementById("guestSchool");
  assert.deepEqual(select.options.map(option => option.value), ["", "new"]);
  assert.equal(select.value, "");
  assert.equal(ui.document.getElementById("guestEnter").disabled, true);
});
test("Filtro visual da Instituição mantém a consulta por anos e a mensagem de lista vazia", async () => {
  const ui = setup(fs.readFileSync(require.resolve("../inst/inst.html"), "utf8"));
  ui.context.fetch = async url => ({
    ok: true,
    json: async () => url === "/api/session" ? {
      authenticated: true,
      role: "ADMINISTRADOR",
      csrfToken: "teste"
    } : {
      institutions: [{
        id: "a",
        name: "Escola A",
        inep: "12345678",
        schoolYears: ["9"]
      }, {
        id: "b",
        name: "Escola B",
        inep: "87654321",
        schoolYears: ["6"]
      }]
    }
  });
  ui.run("../../inst/inst.js");
  await drain();
  const select = ui.document.getElementById("institutionYearFilter");
  const custom = ui.window.AlunoTecSelect.registry.get(select);
  assert.ok(custom);
  custom.button.click();
  custom.menu.children[9].click();
  assert.equal(select.value, "9");
  assert.match(ui.document.getElementById("institutionList").textContent, /Escola A/);
  assert.doesNotMatch(ui.document.getElementById("institutionList").textContent, /Escola B/);
  assert.match(ui.document.getElementById("institutionListStatus").textContent, /^1 de 2/);
  custom.button.click();
  custom.menu.children[1].click();
  assert.match(ui.document.querySelector(".institution-empty").textContent, /Nenhuma instituição encontrada/);
  assert.match(ui.document.getElementById("institutionListStatus").textContent, /^0 de 2/);
});
test("Ano visual das Eletivas acompanha a barra superior e preserva a filtragem ao pesquisar", () => {
  const ui = setup(fs.readFileSync(require.resolve("../eletivas/eletivas.html"), "utf8"));
  const Storage = storageClass();
  ui.context.localStorage = new Storage();
  ui.context.localStorage.setItem("alunotec_turmas_v2", JSON.stringify({
    electives: [{
      id: "robotica",
      name: "Robótica",
      year: "2026",
      students: []
    }, {
      id: "musica",
      name: "Música",
      year: "2027",
      students: []
    }]
  }));
  let year = "2026";
  ui.window.AlunoTecShell = {
    getYear: () => year,
    getYears: () => ["2027", "2026"],
    setYears(_years, selected) {
      year = selected;
      ui.document.emit("alunotec:yearchange");
    }
  };
  ui.run("../../shared/utils.js");
  ui.run("../../eletivas/eletivas.js");
  const select = ui.document.getElementById("electiveYear");
  const custom = ui.window.AlunoTecSelect.registry.get(select);
  assert.equal(custom.value.textContent, "2026");
  assert.match(ui.document.getElementById("electiveCards").textContent, /Robótica/);
  custom.button.click();
  custom.menu.children[0].click();
  assert.equal(year, "2027");
  assert.equal(custom.value.textContent, "2027");
  assert.match(ui.document.getElementById("electiveCards").textContent, /Música/);
  assert.doesNotMatch(ui.document.getElementById("electiveCards").textContent, /Robótica/);
  ui.document.getElementById("electiveSearch").value = "inexistente";
  ui.document.getElementById("electiveSearch").emit("input");
  assert.equal(custom.value.textContent, "2027");
  assert.equal(custom.menu.children.length, 2);
  assert.match(ui.document.getElementById("electiveCards").textContent, /Nenhuma eletiva corresponde à pesquisa/);
});
