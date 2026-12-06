const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const rules = require("../shared/backend-state.js");
const { backend, dom, drain, storageClass } = require("./helpers/backend-dom.cjs");
const { teachersUI } = require("./helpers/teachers-dom.cjs");

test("A cópia escolar exclui perfil, preferências e metadados sem excluir cadastros", () => {
  const data = {
    alunotec_turmas_v2: '{"base":[],"electives":[]}',
    alunotec_matriculas_v1: '{"aluno":"fictício"}',
    "alunotec.profile.v1": '{"name":"Outro usuário"}',
    "alunotec.profile.account.v1:admin": '{"name":"Meu perfil"}',
    alunotec_accessibility_v1: '{"contrast":true}',
    alunotecSession: "sessão fictícia",
    alunotec_backend_restore_journal_v1: "cópia privada",
  };
  assert.deepEqual(Object.keys(rules.sharedState(data)), ["alunotec_turmas_v2", "alunotec_matriculas_v1"]);
});

test("Carregar dados preserva o perfil e uma falha de quota restaura os cadastros anteriores", () => {
  const Storage = storageClass();
  const storage = new Storage();
  storage.setItem("alunotec_turmas_v2", "cadastro original");
  storage.setItem("alunotec.profile.v1", "perfil local");
  rules.replaceState(storage, { alunotec_turmas_v2: "novo cadastro", "alunotec.profile.v1": "perfil de outra pessoa" });
  assert.equal(storage.getItem("alunotec_turmas_v2"), "novo cadastro");
  assert.equal(storage.getItem("alunotec.profile.v1"), "perfil local");
  const originalSet = storage.setItem;
  let fail = true;
  storage.setItem = function(key, value) {
    if (key === "alunotec_turmas_v2" && fail) { fail = false; throw new Error("Quota simulada"); }
    originalSet.call(this, key, value);
  };
  assert.throws(() => rules.replaceState(storage, { alunotec_turmas_v2: "não confirmado" }), /Quota/);
  assert.equal(storage.getItem("alunotec_turmas_v2"), "novo cadastro");
  assert.equal(storage.getItem("alunotec.profile.v1"), "perfil local");
  assert.equal(storage.getItem("alunotec_backend_restore_journal_v1"), null);
  assert.throws(() => rules.replaceState(storage, null), /válidos/);
  assert.equal(storage.getItem("alunotec_turmas_v2"), "novo cadastro");
});

test("Uma restauração interrompida recupera a cópia anterior antes dos controladores", () => {
  const Storage = storageClass();
  const storage = new Storage();
  storage.setItem("alunotec_turmas_v2", "cópia incompleta");
  storage.setItem("alunotec_backend_restore_journal_v1", JSON.stringify({ version: 1, before: { alunotec_turmas_v2: "cópia íntegra" } }));
  assert.equal(rules.recoverRestore(storage), true);
  assert.equal(storage.getItem("alunotec_turmas_v2"), "cópia íntegra");
});

test("O perfil online ignora o nome legado e a edição fica isolada por conta", async () => {
  const Storage = storageClass();
  const storage = new Storage();
  storage.setItem("alunotec.profile.v1", JSON.stringify({ name: "Perfil do colega" }));
  const serverNames = new Map();
  function open(id) {
    const ui = dom();
    const trigger = new ui.Element("button");
    trigger.id = "profileButton";
    trigger.innerHTML = '<span class="avatar">A</span><strong>Administrador</strong>';
    const menu = new ui.Element("div");
    menu.id = "profileDropdown";
    menu.innerHTML = '<span class="avatar">A</span><strong>Administrador</strong><button>Sair</button>';
    ui.document.body.append(trigger, menu);
    ui.window.AlunoTecBackendState = rules;
    const sessionStorage = new Storage();
    sessionStorage.setItem("alunotecSession", JSON.stringify({ mode: "server", role: "ADMINISTRADOR", profile: { id, name: serverNames.get(id) || "Administrador", email: "teste@example.invalid" } }));
    ui.window.AlunoTecAccess = { session: () => JSON.parse(sessionStorage.getItem("alunotecSession")) };
    vm.runInNewContext(fs.readFileSync(require.resolve("../shared/profile.js"), "utf8"), {
      window: ui.window, document: ui.document, localStorage: storage, sessionStorage,
      fetch: async (url, options = {}) => {
        const payload = options.body ? JSON.parse(options.body) : null;
        if (payload) serverNames.set(id, payload.name);
        return { ok: true, json: async () => payload || { authenticated: true, csrfToken: "token-teste" } };
      },
    });
    return ui;
  }
  const first = open("admin-a");
  assert.equal(first.get("#profileButton").querySelector("strong").textContent, "Administrador");
  const input = first.get("#at-profile-name");
  input.value = "Meu nome";
  first.get("#at-profile-email").value = "teste@example.invalid";
  first.get(".at-profile-form").emit("submit");
  await drain();
  assert.equal(first.get("#profileButton").querySelector("strong").textContent, "Meu nome");
  const other = open("admin-b");
  assert.equal(other.get("#profileButton").querySelector("strong").textContent, "Administrador");
  assert.equal(open("admin-a").get("#profileButton").querySelector("strong").textContent, "Meu nome");
  assert.equal(JSON.parse(storage.getItem("alunotec.profile.v1")).name, "Perfil do colega");
});

test("O salvamento inicial é automático e o painel não cobre as abas nem a acessibilidade", async () => {
  const ui = await backend();
  assert.equal(ui.get("#alunotecDbPanel"), null);
  assert.ok(ui.get(".at-a11y-trigger"));
  ui.localStorage.setItem("alunotec.profile.v1", "perfil privado");
  await ui.advance(901);
  assert.equal(ui.server.revision, 1);
  assert.equal(ui.server.state["alunotec.profile.v1"], undefined);
  assert.equal(ui.get(".at-sync-notice").hidden, true);
  ui.window.AlunoTecBackendClient.syncNow();
  await ui.advance(1000);
  assert.equal(ui.server.revision, 1);
  ui.localStorage.setItem("alunotec_accessibility_v1", "preferência privada");
  await ui.advance(1000);
  assert.equal(ui.server.revision, 1);
  ui.localStorage.setItem("alunotec_frequencia_v1", "nova chamada");
  await ui.advance(1000);
  assert.equal(ui.server.state.alunotec_frequencia_v1, "nova chamada");
});

test("Conflito mantém as duas versões e pausa o envio sem sobrescrever o servidor", async () => {
  const ui = await backend();
  await ui.advance(1000);
  ui.server.revision++;
  ui.server.state.alunotec_frequencia_v1 = "registro de outra sessão";
  ui.localStorage.setItem("alunotec_frequencia_v1", "registro local");
  await ui.advance(1000);
  assert.equal(ui.server.state.alunotec_frequencia_v1, "registro de outra sessão");
  assert.equal(ui.localStorage.getItem("alunotec_frequencia_v1"), "registro local");
  assert.equal(ui.window.AlunoTecBackendClient.enabled(), false);
  assert.equal(ui.get(".at-sync-notice").hidden, false);
});

test("As ações manuais ficam na página de cópias e só carregam dados após confirmação", async () => {
  const ui = await backend({ page: "settings", revision: 2 });
  assert.equal(ui.get("#alunotecDbPanel").parent, ui.target);
  ui.server.state = { alunotec_frequencia_v1: "registro da escola", "alunotec.profile.v1": "perfil do colega" };
  ui.localStorage.setItem("alunotec.profile.v1", "perfil próprio");
  ui.confirm(false);
  await ui.click("[data-pull]");
  assert.equal(ui.localStorage.getItem("alunotec_frequencia_v1"), null);
  ui.confirm(true);
  await ui.click("[data-pull]");
  assert.equal(ui.localStorage.getItem("alunotec_frequencia_v1"), "registro da escola");
  assert.equal(ui.localStorage.getItem("alunotec.profile.v1"), "perfil próprio");
});

test("Uma queda de rede mantém a chamada local e a envia quando a conexão volta", async () => {
  const ui = await backend();
  await ui.advance(1000);
  ui.server.offline = true;
  ui.navigator.onLine = false;
  ui.localStorage.setItem("alunotec_frequencia_v1", "chamada pendente");
  await ui.advance(1000);
  assert.equal(ui.localStorage.getItem("alunotec_frequencia_v1"), "chamada pendente");
  assert.equal(ui.server.state.alunotec_frequencia_v1, undefined);
  ui.server.offline = false;
  ui.navigator.onLine = true;
  ui.window.emit("online");
  await ui.advance(1000);
  assert.equal(ui.server.state.alunotec_frequencia_v1, "chamada pendente");
});

test("O modo local não usa a sessão do servidor que possa existir no navegador", async () => {
  const ui = await backend({ mode: "local" });
  assert.equal(ui.requests.length, 0);
  assert.equal(ui.window.AlunoTecBackendClient, undefined);
  assert.equal(ui.get("#alunotecDbPanel"), null);
});

test("Trocar de escola com banco vazio não apaga nem envia o cache da escola anterior", async () => {
  const ui = await backend({ previousScope: "school:outra-escola" });
  await ui.advance(1000);
  assert.equal(ui.server.revision, 0);
  assert.equal(ui.localStorage.getItem("alunotec_turmas_v2"), '{"base":[],"electives":[]}');
  assert.equal(ui.window.AlunoTecBackendClient.enabled(), false);
});

test("Cadastrar a instituição inicia a cópia no escopo correto sem descartar os cadastros locais", async () => {
  const ui = await backend();
  await ui.advance(1000);
  ui.localStorage.setItem("alunotec_frequencia_v1", "cadastro preservado");
  ui.server.scope = "school:escola-nova";
  ui.server.institution = "escola-nova";
  ui.server.revision = 0;
  ui.server.state = {};
  ui.window.emit("alunotec:institution-created");
  await drain();
  await ui.advance(1000);
  assert.equal(ui.server.state.alunotec_frequencia_v1, "cadastro preservado");
  assert.equal(ui.sessionStorage.getItem("alunotec_active_scope"), "school:escola-nova");
});

test("Professores orienta o administrador a cadastrar a instituição, sem mandá-lo refazer o login", async () => {
  const ui = await teachersUI({ service: {
    enabled: true,
    session: async () => ({ authenticated: true, role: "ADMINISTRADOR" }),
    canManage: () => true,
    list: async () => {
      const error = new Error("Cadastre a escola antes de incluir professores.");
      error.status = 404;
      throw error;
    },
  } });
  assert.equal(ui.get("teacherGuardLink").href, "../inst/inst.html");
  assert.equal(ui.get("teacherGuardLink").textContent, "Cadastrar instituição");
  assert.equal(ui.get("teacherContent").hidden, true);
});

test("A Matrícula grava para o administrador verificado e conserva os bloqueios de outros perfis", async () => {
  const combinations = [
    { mode: "server", localRole: "ADMINISTRADOR", remoteRole: "ADMINISTRADOR", id: "admin-test", expected: true },
    { mode: "server", localRole: "ADMINISTRADOR", remoteRole: "ADMINISTRADOR", id: "outra-conta", expected: false },
    { mode: "server", localRole: "ADMINISTRADOR", remoteRole: "AGENTE_EDUCACIONAL", id: "admin-test", expected: false },
    { mode: "server", localRole: "PROFESSOR", remoteRole: "PROFESSOR", id: "admin-test", expected: false },
    { mode: "local", localRole: "LOCAL", expected: true },
    { mode: "local", localRole: "CONVIDADO", expected: false },
  ];
  for (const entry of combinations) {
    const Storage = storageClass();
    const storage = new Storage();
    const sessionStorage = new Storage();
    sessionStorage.setItem("alunotecSession", JSON.stringify({ mode: entry.mode, role: entry.localRole, profile: { id: "admin-test" } }));
    const window = { AlunoTecAuth: {}, dispatchEvent() {}, crypto: require("node:crypto").webcrypto };
    const document = { currentScript: { src: "http://school.example/shared/access.js" }, body: { dataset: { appPage: "enrollment" } }, addEventListener() {} };
    const context = vm.createContext({
      window, document, localStorage: storage, sessionStorage, URL,
      location: new URL("http://school.example/matricula/matricula.html"),
      CustomEvent: class { constructor(type) { this.type = type; } },
      fetch: async () => ({ ok: true, json: async () => ({ authenticated: true, role: entry.remoteRole, profile: { id: entry.id } }) }),
    });
    vm.runInContext(fs.readFileSync(require.resolve("../shared/access.js"), "utf8"), context);
    vm.runInContext(fs.readFileSync(require.resolve("../shared/enrollment-store.js"), "utf8"), context);
    if (entry.mode === "server") {
      assert.equal(window.AlunoTecAccess.canManageEnrollment(), false);
      await window.AlunoTecAccess.verifyServerSession();
    }
    assert.equal(window.AlunoTecAccess.canManageEnrollment(), entry.expected);
    if (entry.expected) {
      await window.AlunoTecEnrollment.savePolo({ name: "Polo fictício" });
      assert.equal(window.AlunoTecEnrollment.read().polos.length, 1);
    } else {
      await assert.rejects(async () => window.AlunoTecEnrollment.savePolo({ name: "Polo fictício" }), /entrada local/);
      assert.equal(window.AlunoTecEnrollment.read().polos.length, 0);
    }
  }
});

test("Vincular uma eletiva espera a gravação real, mesmo antes do temporizador da navegação", async () => {
  const ui = await backend();
  const classes = { base: [], electives: [{ id: "nova-eletiva", year: "2026", name: "Nova eletiva", status: "Ativa", students: [] }] };
  ui.localStorage.setItem("alunotec_turmas_v2", JSON.stringify(classes));
  assert.equal(ui.server.revision, 0);
  await ui.window.AlunoTecBackendClient.flush();
  assert.equal(JSON.parse(ui.server.state.alunotec_turmas_v2).electives[0].id, "nova-eletiva");
  const revision = ui.server.revision;
  await ui.window.AlunoTecBackendClient.flush();
  assert.equal(ui.server.revision, revision);
  ui.server.offline = true;
  ui.localStorage.setItem("alunotec_turmas_v2", JSON.stringify({ base: [], electives: [] }));
  await assert.rejects(ui.window.AlunoTecBackendClient.flush(), /Sem conexão/);
  assert.equal(ui.server.revision, revision);
});

test("O seletor atualiza as eletivas da escola sem perder o nome já digitado", async () => {
  let published = false;
  let catalog = [];
  const calls = [];
  const ui = await teachersUI({
    backendClient: { flush: async () => { calls.push("salvar"); published = true; } },
    service: {
      enabled: true, canManage: () => true,
      session: async () => ({ authenticated: true, role: "ADMINISTRADOR" }),
      list: async () => {
        assert.equal(published, true);
        calls.push("consultar");
        return { document: { version: 1, revision: 0, teachers: [], revokedCodes: [] }, classes: { base: [], electives: catalog } };
      },
    },
  });
  await ui.click("newTeacher");
  await ui.set("teacherName", "Rascunho preservado");
  catalog = [{ id: "eletiva-nova", year: "2026", name: "Eletiva recém-criada", status: "Ativa", students: [] }];
  published = false;
  await ui.click("teacherClassToggle");
  assert.equal(ui.get("teacherClassPanel").open, true);
  assert.match(ui.get("teacherClassOptions").innerHTML, /Eletiva recém-criada/);
  assert.equal(ui.get("teacherName").value, "Rascunho preservado");
  assert.deepEqual(calls, ["salvar", "consultar", "salvar", "consultar"]);
});

test("A entrada local conserva suas eletivas mesmo com a API habilitada", async () => {
  const ui = await teachersUI({ mode: "local", service: { enabled: true, session: async () => { throw new Error("API não deve ser consultada no modo local"); } } });
  await ui.click("newTeacher");
  await ui.click("teacherClassToggle");
  assert.match(ui.get("teacherClassOptions").innerHTML, /Eletiva de teste 1/);
  assert.equal(ui.get("teacherGuard").hidden, true);
});

test("Um envio concluído só no servidor não gera conflito ao abrir a página seguinte com a mesma cópia", async () => {
  const ui = await backend({ revision: 1, savedRevision: 0, savedSync: true,
    remoteState: { alunotec_turmas_v2: '{"base":[],"electives":[]}' },
  });
  await ui.window.AlunoTecBackendClient.flush();
  assert.equal(ui.window.AlunoTecBackendClient.enabled(), true);
  assert.equal(ui.server.revision, 1);
  assert.equal(ui.requests.filter(item => item.method === "PUT").length, 0);
});
