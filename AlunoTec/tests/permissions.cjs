/* Contrato dos quatro perfis e verificação dos controladores reais, com
   identidade fictícia recebida da API. Nenhum dado de produção é usado. */
const {
  test
} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const policy = require("../shared/permissions.js");
const {
  storageClass
} = require("./helpers/backend-dom.cjs");
test("O menu segue os seis perfis e exportações respeitam a rotina escolar", () => {
  const cases = [["ADMINISTRADOR", ["dashboard", "frequency", "students", "classes", "reports", "electives", "enrollment", "institution", "teachers", "settings"]], ["SECRETARIA_ESCOLAR", ["dashboard", "frequency", "students", "classes", "reports", "electives", "enrollment", "teachers"]], ["COORDENADOR", ["dashboard", "frequency", "students", "classes", "reports", "electives", "enrollment", "teachers"]], ["Institucional", ["dashboard", "frequency", "students", "classes", "reports", "enrollment"]], ["Visitante", ["dashboard", "reports"]], ["PROFESSOR", ["dashboard", "reports", "electives"]]];
  for (const [role, pages] of cases) {
    assert.deepEqual(Object.keys(policy.titles).filter(page => policy.canView(role, page)), pages);
    assert.equal(policy.canExportReports(role), ["ADMINISTRADOR", "SECRETARIA_ESCOLAR", "COORDENADOR"].includes(role));
  }
  for (const page of ["frequency", "students", "classes", "enrollment"]) assert.equal(policy.canEdit("Institucional", page), true);
  assert.equal(policy.canEdit("Institucional", "teachers"), false);
  assert.equal(policy.routeFor("PROFESSOR", "dashboard"), "professores/area.html?secao=inicio");
  assert.equal(policy.canVisit("PROFESSOR", "reports", "/relat/relat.html"), false);
  assert.equal(policy.canView("perfil-inventado", "dashboard"), false);
});
async function access(role, page, pathname, {
  serverRole = role,
  cachedId = "pessoa-teste"
} = {}) {
  const Storage = storageClass();
  const localStorage = new Storage();
  const sessionStorage = new Storage();
  const local = role === "CONVIDADO";
  sessionStorage.setItem("alunotecSession", JSON.stringify({
    mode: local ? "local" : "server",
    role,
    profile: {
      id: cachedId
    }
  }));
  const classes = new Set();
  const document = {
    currentScript: {
      src: "http://school.example/shared/access.js"
    },
    body: {
      dataset: {
        appPage: page
      }
    },
    documentElement: {
      classList: {
        add: value => classes.add(value),
        remove: value => classes.delete(value)
      }
    },
    querySelector: () => null,
    addEventListener() {}
  };
  const location = new URL(pathname, "http://school.example");
  const redirects = [];
  location.replace = url => redirects.push(url);
  const window = {
    AlunoTecPermissions: policy,
    AlunoTecAuth: {},
    dispatchEvent() {}
  };
  vm.runInNewContext(fs.readFileSync(require.resolve("../shared/access.js"), "utf8"), {
    window,
    document,
    localStorage,
    sessionStorage,
    URL,
    location,
    CustomEvent: class {
      constructor(type) {
        this.type = type;
      }
    },
    fetch: async () => ({
      ok: true,
      json: async () => ({
        authenticated: true,
        role: serverRole,
        profile: {
          id: "pessoa-teste"
        }
      })
    })
  });
  if (!local) await window.AlunoTecAccess.verifyServerSession();
  return {
    window,
    document,
    sessionStorage,
    localStorage,
    classes,
    redirects
  };
}
test("Digitar o endereço proibido redireciona; professor e visitante não ganham acesso aos cadastros", async () => {
  for (const [role, path, expected] of [["AGENTE_EDUCACIONAL", "/config/config.html", "/admin/dashboard.html"], ["CONVIDADO", "/aluno/aluno.html", "/visitante/index.html"], ["PROFESSOR", "/relat/relat.html", "/professores/area.html?secao=relatorios"]]) {
    const page = path.includes("config") ? "teachers" : path.includes("aluno") ? "students" : "reports";
    const ui = await access(role, page, path);
    assert.equal(ui.classes.has("at-route-blocked"), true);
    assert.equal(new URL(ui.redirects.at(-1)).pathname + new URL(ui.redirects.at(-1)).search, expected);
    assert.equal(ui.window.AlunoTecAccess.canExportReports(), false);
  }
});
test("Matrícula permite editar após verificar o Institucional e recusa metadados de outra conta", async () => {
  const ui = await access("AGENTE_EDUCACIONAL", "enrollment", "/matricula/matricula.html");
  assert.equal(ui.window.AlunoTecAccess.canManageEnrollment(), true);
  assert.equal(ui.document.title, "Matrícula");
  const forged = await access("ADMINISTRADOR", "teachers", "/config/config.html", {
    serverRole: "PROFESSOR"
  });
  assert.equal(forged.window.AlunoTecAccess.canManageEnrollment(), false);
  assert.equal(JSON.parse(forged.sessionStorage.getItem("alunotecSession")).role, "PROFESSOR");
  assert.equal(forged.classes.has("at-route-blocked"), true);
});
test("O título da guia acompanha cada seção real, sem acrescentar a marca", async () => {
  for (const [search, title] of [["?secao=inicio", "Início"], ["?secao=relatorios", "Relatórios"], ["", "Eletivas"]]) {
    const ui = await access("PROFESSOR", "teacher", `/professores/area.html${search}`);
    assert.equal(ui.document.title, title);
    assert.equal(ui.redirects.length, 0);
    assert.equal(ui.document.body.dataset.reportExport, "false");
  }
});
test("Entrar como visitante depende da escola escolhida e da sessão confirmada no servidor", async () => {
  const Storage = storageClass();
  const sessionStorage = new Storage();
  let opened = 0;
  const window = {
    AlunoTecBackendState: require("../shared/backend-state.js"),
    AlunoTecGuest: {
      open: async () => {
        opened++;
      }
    }
  };
  const location = {
    href: "http://school.example/index.html"
  };
  const requests = [];
  vm.runInNewContext(fs.readFileSync(require.resolve("../shared/backend-auth.js"), "utf8"), {
    window,
    document: {
      currentScript: {
        src: "http://school.example/shared/backend-auth.js"
      }
    },
    localStorage: new Storage(),
    sessionStorage,
    URL,
    location,
    fetch: async (url, options) => {
      requests.push({
        url,
        ...options
      });
      return {
        ok: true,
        json: async () => url === "/api/session" ? {
          authenticated: true,
          role: "CONVIDADO",
          institutionId: "escola-a",
          profile: {
            id: "escola-a",
            name: "Visitante"
          },
          csrfToken: "csrf-ficticio"
        } : {
          authenticated: true
        }
      };
    }
  });
  await window.AlunoTecAuth.guestLogin();
  assert.equal(opened, 1);
  assert.equal(requests.length, 0);
  await window.AlunoTecAuth.guestLogin({
    institutionId: "escola-a"
  });
  assert.deepEqual(requests.map(item => item.url), ["/api/guest/login", "/api/session"]);
  assert.equal(JSON.parse(requests[0].body).institutionId, "escola-a");
  assert.equal(JSON.parse(sessionStorage.getItem("alunotecSession")).role, "CONVIDADO");
  assert.equal(location.href, "http://school.example/visitante/index.html");
});
