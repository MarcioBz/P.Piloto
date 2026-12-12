/* Eventos dos componentes reais em DOM controlado; não substitui a revisão visual. */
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
const {
  setup
} = require("./helpers/select-dom.cjs");
const rules = require("../shared/backend-state.js");
const {
  storageClass
} = require("./helpers/backend-dom.cjs");
function removable(ui) {
  ui.Element.prototype.remove = function () {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter(item => item !== this);
    this.parent.childNodes = this.parent.childNodes.filter(item => item !== this);
  };
}
test("Confirmação estilizada restaura o foco e só aceita após a escolha explícita", async () => {
  const ui = dom();
  removable(ui);
  const previous = new ui.Element("button");
  ui.document.body.append(previous);
  previous.focus();
  vm.runInNewContext(fs.readFileSync(require.resolve("../shared/dialog.js"), "utf8"), {
    window: ui.window,
    document: ui.document
  });
  for (const action of ["cancel", "accept", "escape"]) {
    const pending = ui.window.AlunoTecDialog.confirm({
      title: "Dados da instituição",
      message: "<img src=x>"
    });
    const dialog = ui.document.querySelector(".at-confirm-dialog");
    assert.equal(dialog.querySelector("p").textContent, "<img src=x>");
    assert.equal(ui.document.activeElement, dialog.querySelector("[data-cancel]"));
    if (action === "escape") dialog.emit("cancel");else dialog.querySelector(action === "accept" ? "[data-confirm]" : "[data-cancel]").click();
    assert.equal(await pending, action === "accept");
    assert.equal(ui.document.activeElement, previous);
    assert.equal(ui.document.querySelector(".at-confirm-dialog"), null);
  }
});
test("Login administrativo só pergunta quando há uma cópia escolar diferente e preserva os dados ao cancelar", async () => {
  for (const scenario of ["empty", "same", "accept", "cancel"]) {
    const Storage = storageClass();
    const localStorage = new Storage();
    const sessionStorage = new Storage();
    const remote = {
      alunotec_turmas_v2: '{"base":[{"id":"na-escola"}],"electives":[]}'
    };
    if (scenario !== "empty") localStorage.setItem("alunotec_turmas_v2", scenario === "same" ? remote.alunotec_turmas_v2 : "cópia local distinta");
    localStorage.setItem("alunotec.profile.v1", "perfil pessoal");
    let questions = 0;
    const window = {
      AlunoTecBackendState: rules,
      AlunoTecDialog: {
        confirm: async () => {
          questions++;
          return scenario === "accept";
        }
      }
    };
    const session = {
      authenticated: true,
      role: "ADMINISTRADOR",
      profile: {
        id: "admin",
        name: "Admin"
      },
      user: {
        id: "admin"
      },
      institutionId: "escola"
    };
    const context = {
      window,
      document: {
        currentScript: {
          src: "http://localhost/shared/backend-auth.js"
        }
      },
      localStorage,
      sessionStorage,
      URL,
      location: {},
      Date,
      fetch: async path => ({
        ok: true,
        json: async () => path === "/api/session" ? session : path === "/api/state" ? {
          revision: 3,
          state: remote
        } : {}
      }),
      confirm: () => {
        throw new Error("Não deve abrir a confirmação nativa do navegador.");
      }
    };
    vm.runInNewContext(fs.readFileSync(require.resolve("../shared/backend-auth.js"), "utf8"), context);
    await window.AlunoTecAuth.login({
      email: "admin@example.invalid",
      password: "ficticia"
    });
    assert.equal(questions, ["accept", "cancel"].includes(scenario) ? 1 : 0);
    assert.equal(localStorage.getItem("alunotec_turmas_v2"), scenario === "cancel" ? "cópia local distinta" : remote.alunotec_turmas_v2);
    assert.equal(localStorage.getItem("alunotec.profile.v1"), "perfil pessoal");
    assert.equal(sessionStorage.getItem(rules.metadataKey(session.user, "school:escola", "sync")), String(scenario !== "cancel"));
  }
});
test("Acessos da instituição exigem seleção, não alteram ao abrir/consultar e limpam a credencial ao fechar", async () => {
  const ui = setup();
  const calls = [];
  const copied = [];
  removable(ui);
  ui.context.navigator = {
    clipboard: {
      writeText: async value => copied.push(value)
    }
  };
  ui.context.fetch = async (url, options) => {
    calls.push({
      url,
      options
    });
    const data = url === "/api/session" ? {
      authenticated: true,
      role: "ADMINISTRADOR",
      csrfToken: "csrf"
    } : url.endsWith("/accesses") ? {
      accounts: [{
        id: "secretaria",
        role: "SECRETARIA_ESCOLAR",
        name: "Secretária",
        status: "active",
        credentialUpdatedAt: "2026-12-10"
      }]
    } : {
      value: "00123456",
      updatedAt: "2026-12-10"
    };
    return {
      ok: true,
      json: async () => data
    };
  };
  let confirm;
  ui.window.AlunoTecDialog = {
    confirm: () => new Promise(resolve => {
      confirm = resolve;
    })
  };
  ui.run("../../inst/accesses.js");
  await ui.window.AlunoTecInstitutionAccess.open({
    inep: "12345678",
    name: "Escola"
  });
  const get = id => ui.document.querySelector("#" + id);
  assert.equal(get("credentialAccount").value, "");
  assert.equal(get("credentialReveal").disabled, true);
  assert.equal(calls.length, 2);
  get("credentialAccount").value = "secretaria";
  get("credentialAccount").emit("change");
  get("credentialReveal").click();
  await drain();
  assert.equal(get("credentialValue").textContent, "00123456");
  get("credentialCopy").click();
  await drain();
  assert.deepEqual(copied, ["00123456"]);
  assert.ok(calls.at(-1).url.endsWith("/reveal"));
  get("credentialReset").click();
  get("credentialReset").click();
  assert.equal(get("credentialReset").disabled, true);
  confirm(false);
  await drain();
  assert.equal(calls.filter(call => call.url.endsWith("/reset")).length, 0);
  ui.document.querySelector("[data-done]").click();
  assert.notEqual(get("credentialValue").textContent, "00123456");
  await ui.window.AlunoTecInstitutionAccess.open({
    inep: "12345678",
    name: "Escola"
  });
  assert.equal(get("credentialAccount").value, "");
  assert.equal(get("credentialCopy").disabled, true);
});
test("Relatórios docentes executam o controlador geral sem ler o cache de alunos do administrador", async () => {
  const markup = fs.readFileSync(require.resolve("../professores/area.html"), "utf8");
  const ui = setup(markup);
  ui.document.body.dataset.appPage = "teacher";
  let cacheReads = 0;
  const addClassToggle = node => {
    node.classList.toggle = (name, active) => {
      const next = active === undefined ? !node.classList.contains(name) : active;
      if (next) node.classList.add(name);else node.classList.remove(name);
      return next;
    };
    node.children.forEach(addClassToggle);
  };
  addClassToggle(ui.document);
  ui.context.TextEncoder = TextEncoder;
  ui.context.matchMedia = () => ({
    matches: true
  });
  ui.Element.prototype.setCustomValidity = function (value) {
    this.validationMessage = value;
  };
  ui.context.location = {
    search: "?secao=relatorios",
    pathname: "/professores/area.html"
  };
  ui.context.localStorage = {
    getItem() {
      cacheReads++;
      throw new Error("Cache administrativo proibido.");
    }
  };
  ui.window.AlunoTecAccess = {
    canUseCurrentPage: () => true,
    canExportReports: () => false
  };
  ui.window.AlunoTecPermissions = require("../shared/permissions.js");
  ui.window.AlunoTecCalendar = {
    bind() {},
    refresh() {},
    close() {}
  };
  ui.window.AlunoTecShell = {
    getYear: () => "2026"
  };
  const values = {
    alunotec_turmas_v2: {
      base: [],
      electives: [{
        id: "autorizada",
        name: "Turma autorizada",
        year: "2026",
        students: [{
          id: "aluno",
          name: "Aluno autorizado"
        }]
      }]
    },
    alunotec_frequencia_v1: {}
  };
  ui.window.AlunoTecScopedReports = {
    read: (key, fallback) => values[key] ?? fallback
  };
  ui.run("../../shared/utils.js");
  assert.equal(ui.window.AlunoTecStudents, undefined);
  ui.run("../../relat/relat.js");
  assert.equal(cacheReads, 0);
  assert.equal(ui.document.querySelector("#rp-export").hidden, true);
  ui.document.querySelector('[data-report="room"]').click();
  await drain();
  assert.ok(ui.document.querySelector("#rp-picker-grid").querySelector('[data-report-class="autorizada"]'));
  assert.equal(cacheReads, 0);
});
test("Visitante mantém navegação e indicadores públicos sem consultar cadastros privados", async () => {
  const html = fs.readFileSync(require.resolve("../visitante/index.html"), "utf8");
  for (const reports of [false, true]) {
    const ui = setup(html);
    const queries = [];
    let started = 0;
    const selectAll = ui.document.querySelectorAll.bind(ui.document);
    ui.document.querySelectorAll = selector => selector === "nav a" ? ui.document.querySelector("nav").querySelectorAll("a") : selectAll(selector);
    ui.window.AlunoTecPublicData = require("../visitante/data.js");
    ui.window.AlunoTecPublicReports = {
      start() {
        started++;
      },
      clear() {},
      refresh: async () => {}
    };
    Object.assign(ui.context, {
      URLSearchParams,
      AbortSignal,
      CustomEvent: class {
        constructor(type, options) {
          this.type = type;
          Object.assign(this, options);
        }
      },
      location: {
        search: reports ? "?secao=relatorios" : ""
      },
      sessionStorage: {
        removeItem() {}
      },
      localStorage: {
        getItem() {
          throw new Error("Visitante não pode ler dados escolares locais.");
        }
      },
      fetch: async url => {
        queries.push(url);
        const data = url === "/api/session" ? {
          authenticated: true,
          role: "CONVIDADO",
          csrfToken: "csrf",
          institutionId: "escola"
        } : {
          institution: {
            id: "escola",
            name: "Escola pública selecionada",
            inep: "12345678"
          },
          year: "2026",
          years: ["2026"],
          classes: [],
          dashboardByYear: {
            "2026": []
          }
        };
        return {
          ok: true,
          json: async () => data
        };
      }
    });
    ui.run("../../visitante/visitor.js");
    await drain();
    assert.deepEqual(queries, ["/api/session", "/api/guest/school-overview"]);
    assert.equal(ui.document.querySelector("#visitorTitle").textContent, reports ? "Relatórios" : "Olá!");
    assert.equal(ui.document.querySelector("#visitorGeneralDashboard").hidden, reports);
    assert.equal(ui.document.querySelector("#visitorReports").hidden, !reports);
    assert.equal(started, reports ? 1 : 0);
    assert.equal(ui.window.AlunoTecDashboardSource.getItem("alunotec_frequencia_v1"), null);
    assert.equal(ui.document.querySelector("#rp-export"), null);
    assert.equal(ui.document.querySelector('[data-report="student"]'), null);
    assert.equal(ui.document.querySelector('[data-report="absences"]'), null);
    assert.ok(ui.document.querySelector(".sidebar"));
  }
});
test("O Início docente inicializa e atualiza o mesmo controlador administrativo usando somente a fonte da escola", async () => {
  const {
    createSource
  } = require("../professores/overview-data.js");
  const ui = setup(fs.readFileSync(require.resolve("../professores/area.html"), "utf8"));
  ui.window.AlunoTecDashboardData = require("../shared/dashboard-data.js");
  ui.document.body.dataset.appPage = "teacher";
  const prepare = node => {
    node.classList.toggle = (name, active) => {
      const next = active === undefined ? !node.classList.contains(name) : active;
      if (next) node.classList.add(name);else node.classList.remove(name);
      return next;
    };
    node.children.forEach(prepare);
  };
  prepare(ui.document);
  ui.context.location = {
    search: "?secao=inicio"
  };
  ui.context.navigator = {
    onLine: true
  };
  ui.document.head = {
    appendChild() {}
  };
  ui.context.setInterval = () => 1;
  ui.context.setTimeout = () => 1;
  ui.context.clearTimeout = () => {};
  ui.context.fetch = async () => ({
    type: "opaque"
  });
  ui.context.AbortController = AbortController;
  Object.defineProperty(ui.context, "localStorage", {
    get() {
      throw new Error("O painel docente não lê o cache do administrador.");
    }
  });
  ui.window.AlunoTecPermissions = require("../shared/permissions.js");
  ui.window.AlunoTecAccess = {
    canUseCurrentPage: () => true
  };
  ui.window.AlunoTecShell = {
    getYear: () => "2026",
    setYears() {}
  };
  ui.run("../../shared/utils.js");
  const source = createSource(() => ui.window.AlunoTecUtils);
  const catalog = {
    base: [{
      id: "base",
      name: "Base Comum",
      year: "2026",
      students: [{
        id: "aluno",
        name: "Aluno"
      }]
    }],
    electives: []
  };
  const state = status => ({
    alunotecSchoolYear: "2026",
    alunotec_turmas_v2: JSON.stringify(catalog),
    alunotec_frequencia_v1: JSON.stringify({
      call: {
        date: "2026-12-10",
        classId: "base",
        year: "2026",
        students: {
          aluno: {
            status
          }
        }
      }
    })
  });
  source.replace(state("presente"));
  ui.window.AlunoTecDashboardSource = source;
  ui.run("../../admin/dashboard.js");
  ui.document.emit("DOMContentLoaded");
  await drain();
  assert.equal(ui.document.querySelector("#presentStudents").textContent, "1");
  assert.equal(ui.document.querySelector("#absentStudents").textContent, "0");
  source.replace(state("ausente"));
  ui.document.emit("alunotec:school-view-ready");
  await drain();
  assert.equal(ui.document.querySelector("#presentStudents").textContent, "0");
  assert.equal(ui.document.querySelector("#absentStudents").textContent, "1");
});
test("As listas mantêm três complementos e o selo muda somente na data do remanejamento", () => {
  const students = require("../shared/utils.js");
  const utils = globalThis.AlunoTecUtils;
  const catalog = {
    base: [{
      id: "origem",
      name: "Turma 01",
      year: "2026",
      students: [{
        id: "a",
        name: "Aluno <teste>"
      }]
    }, {
      id: "destino",
      name: "Turma 02",
      year: "2026",
      students: []
    }],
    electives: []
  };
  const index = students.createIndex(catalog, [{
    studentId: "a",
    sourceClassId: "origem",
    destinationClassId: "destino",
    type: "base",
    date: "2026-12-10"
  }], "2026");
  const ui = dom();
  for (const [date, moved] of [["2026-12-09", false], ["2026-12-10", true]]) {
    const description = index.describe({
      id: "a"
    }, {
      date
    });
    ui.target.innerHTML = utils.studentMarkup(description, {
      showMovementState: true
    });
    const details = ui.target.querySelector(".at-student-label-details");
    assert.equal(details.querySelectorAll("span").length, 3);
    assert.equal(Boolean(details.querySelector(".at-student-remapped")), moved);
    assert.equal(Boolean(details.querySelector(".at-student-not-remapped")), !moved);
    assert.match(details.textContent, moved ? /Remanejado/ : /N\/remanejado/);
    assert.equal(ui.target.querySelector("teste"), null);
  }
  assert.doesNotMatch(utils.studentMarkup(index.describe({
    id: "a"
  }, {
    date: "2026-12-09"
  })), /N\/remanejado/);
});
test("A tabela real de Alunos renderiza quatro células com nome, complementos, status e ações", () => {
  require("../shared/utils.js");
  const utils = globalThis.AlunoTecUtils;
  const source = fs.readFileSync(require.resolve("../aluno/aluno.js"), "utf8");
  const start = source.indexOf('    $("#studentRows").innerHTML = filtered.map');
  const end = source.indexOf('    $("#storageNote").textContent', start);
  assert.ok(start > 0 && end > start);
  const row = {};
  const description = {
    name: "Aluno teste",
    electives: [],
    origin: {
      name: "Turma 01"
    },
    baseRemapped: false,
    electiveRemapped: false
  };
  vm.runInNewContext(source.slice(start, end), {
    $: () => row,
    activeType: "base",
    filtered: [{
      key: "aluno-a",
      name: "Aluno teste",
      contextClassId: "origem",
      classYear: "2026",
      status: "Ativo"
    }],
    isActive: student => student.status === "Ativo",
    escapeHtml: utils.escapeHTML,
    window: {
      AlunoTecStudents: {
        label: (student, options) => utils.studentMarkup(description, options)
      }
    }
  });
  const ui = dom();
  ui.target.innerHTML = '<table><tbody>' + row.innerHTML + '</tbody></table>';
  assert.equal(ui.target.querySelectorAll("td").length, 4);
  assert.match(ui.target.textContent, /N\/remanejado/);
  assert.equal(ui.target.querySelectorAll("button").length, 2);
});
test("Na Frequência, todos os nomes recebem exatamente um selo conforme o cadastro daquele dia", () => {
  require("../shared/utils.js");
  const utils = globalThis.AlunoTecUtils;
  const source = fs.readFileSync(require.resolve("../frequencia/frequencia.js"), "utf8");
  const start = source.indexOf("  function attendanceIdentity(");
  const end = source.indexOf("  // render:", start);
  const context = {
    window: {
      AlunoTecUtils: utils,
      AlunoTecStudents: {
        info: () => ({
          origin: {
            name: "Turma 01"
          },
          electives: []
        })
      }
    },
    esc: utils.escapeHTML,
    classSchoolYear: () => "2026"
  };
  vm.runInNewContext(source.slice(start, end) + "\nidentity = attendanceIdentity;", context);
  const ui = dom();
  for (const moved of [false, true]) {
    ui.target.innerHTML = context.identity({
      name: "Aluno teste",
      remanejado: moved
    }, {
      id: "origem"
    }, "2026-12-10").name;
    const details = ui.target.querySelector(".at-student-label-details");
    assert.equal(details.querySelectorAll("span").length, 1);
    assert.equal(Boolean(details.querySelector(".at-student-not-remapped")), !moved);
    assert.equal(Boolean(details.querySelector(".at-student-remapped")), moved);
  }
});
