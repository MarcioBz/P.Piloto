/* Controladores reais com DOM controlado; sem renderização visual ou rede externa. */
const {
  test
} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const rules = require("../shared/backend-state.js");
const {
  dom,
  drain,
  storageClass
} = require("./helpers/backend-dom.cjs");
test("O administrador comum não recebe a opção de criar administradores nem escolher outra escola", async () => {
  const ui = dom();
  ui.main.innerHTML = fs.readFileSync(require.resolve("../config/backup.html"), "utf8");
  ui.document.getElementById("accountForm").reset = () => {};
  ui.window.AlunoTecAccess = {
    session: () => ({
      mode: "server"
    })
  };
  vm.runInNewContext(fs.readFileSync(require.resolve("../config/accounts.js"), "utf8"), {
    window: ui.window,
    document: ui.document,
    async fetch(url) {
      const data = url === "/api/session" ? {
        authenticated: true,
        role: "ADMINISTRADOR",
        isFounder: false,
        institutionId: "a",
        csrfToken: "token-ficticio"
      } : url === "/api/institutions" ? {
        institutions: [{
          id: "a",
          name: "Escola A"
        }]
      } : url === "/api/accounts" ? {
        accounts: []
      } : {
        supabase: {},
        gmail: {}
      };
      return {
        ok: true,
        json: async () => data
      };
    }
  });
  await drain();
  assert.equal(ui.document.getElementById("accountAdministratorOption").disabled, true);
  assert.equal(ui.document.getElementById("accountInstitutionField").hidden, true);
  assert.match(ui.document.getElementById("accountsPolicy").textContent, /sua escola/);
});
async function institutionsUI({
  founder = true,
  flushFails = false
} = {}) {
  const ui = dom();
  ui.main.innerHTML = fs.readFileSync(require.resolve("../inst/inst.html"), "utf8");
  const Storage = storageClass();
  const localStorage = new Storage();
  const sessionStorage = new Storage();
  localStorage.setItem("alunotec_turmas_v2", '{"escola":"A"}');
  localStorage.setItem("alunotec.profile.v1", "preferência pessoal");
  sessionStorage.setItem("alunotec_active_scope", "school:a");
  sessionStorage.setItem("alunotecSession", JSON.stringify({
    mode: "server",
    role: "ADMINISTRADOR",
    profile: {
      id: "fundador"
    },
    institutionId: "a"
  }));
  const requests = [];
  let selected = "a";
  let reloads = 0;
  ui.window.AlunoTecAccess = {
    canUseCurrentPage: () => true
  };
  ui.window.AlunoTecBackendState = rules;
  ui.window.AlunoTecBackendClient = {
    enabled: () => true,
    async flush() {
      requests.push({
        url: "flush"
      });
      if (flushFails) throw new Error("O rascunho atual ainda não foi salvo.");
    }
  };
  ui.window.location = {
    reload: () => {
      reloads++;
    }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve("../inst/inst.js"), "utf8"), {
    window: ui.window,
    document: ui.document,
    localStorage,
    sessionStorage,
    confirm: () => true,
    prompt: () => null,
    navigator: {
      clipboard: {
        writeText: async () => {}
      }
    },
    async fetch(url, options = {}) {
      requests.push({
        url,
        options
      });
      let data;
      if (url === "/api/session") data = {
        authenticated: true,
        role: "ADMINISTRADOR",
        isFounder: founder,
        profile: {
          id: "fundador"
        },
        user: {
          id: "fundador",
          role: "ADMINISTRADOR",
          institutionId: selected
        },
        institutionId: selected,
        scopeKey: "school:" + selected,
        csrfToken: "csrf-" + selected
      };else if (url === "/api/institutions") data = {
        institutions: founder ? [{
          id: "a",
          name: "Escola A",
          inep: "12345678"
        }, {
          id: "b",
          name: "Escola B",
          inep: "87654321"
        }] : [{
          id: "a",
          name: "Escola A",
          inep: "12345678"
        }]
      };else if (url === "/api/institutions/b/select") {
        selected = "b";
        data = {
          csrfToken: "csrf-b"
        };
      } else if (url === "/api/state") data = {
        revision: 4,
        state: {
          alunotec_turmas_v2: '{"escola":"B"}'
        }
      };else throw new Error("Rota inesperada no teste: " + url);
      return {
        ok: true,
        json: async () => data
      };
    }
  });
  await drain();
  async function choose() {
    const button = ui.document.getElementById("institutionList").querySelectorAll("button").find(node => node.textContent === "Selecionar escola");
    for (const listener of button.events.get("click") || []) await listener({
      preventDefault() {}
    });
    await drain();
  }
  return {
    ...ui,
    localStorage,
    sessionStorage,
    requests,
    choose,
    reloads: () => reloads
  };
}
test("O fundador salva a escola anterior e carrega somente os dados da escola selecionada", async () => {
  const ui = await institutionsUI();
  await ui.choose();
  assert.equal(ui.requests.findIndex(request => request.url === "flush") < ui.requests.findIndex(request => request.url === "/api/institutions/b/select"), true);
  assert.equal(ui.localStorage.getItem("alunotec_turmas_v2"), '{"escola":"B"}');
  assert.equal(ui.localStorage.getItem("alunotec.profile.v1"), "preferência pessoal");
  assert.equal(ui.sessionStorage.getItem("alunotec_active_scope"), "school:b");
  assert.equal(ui.reloads(), 1);
});
test("Um rascunho que falhou ao salvar impede a troca de escola", async () => {
  const ui = await institutionsUI({
    flushFails: true
  });
  await ui.choose();
  assert.equal(ui.requests.some(request => request.url.endsWith("/select")), false);
  assert.equal(ui.localStorage.getItem("alunotec_turmas_v2"), '{"escola":"A"}');
  assert.equal(ui.reloads(), 0);
  assert.match(ui.document.getElementById("institutionStatus").textContent, /rascunho/);
});
test("A tela do administrador comum mostra sua escola e oculta o cadastro de novas escolas", async () => {
  const ui = await institutionsUI({
    founder: false
  });
  assert.equal(ui.document.getElementById("institutionRegistration").hidden, true);
  assert.equal(ui.document.getElementById("institutionList").querySelectorAll("button").some(button => button.textContent === "Selecionar escola"), false);
});
