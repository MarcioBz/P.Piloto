/* Controladores de instituição em DOM controlado; não representa renderização visual. */
const {
  test
} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const {
  dom,
  drain,
  storageClass
} = require("./helpers/backend-dom.cjs");
async function fixture() {
  const ui = dom();
  ui.main.innerHTML = fs.readFileSync(require.resolve("../inst/inst.html"), "utf8");
  ui.Element.prototype.remove = function () {
    this.parent.children = this.parent.children.filter(node => node !== this);
    this.parent.childNodes = this.parent.childNodes.filter(node => node !== this);
  };
  const $ = id => ui.document.getElementById(id);
  $("institutionForm").reportValidity = () => true;
  $("institutionForm").reset = () => {
    for (const input of $("institutionForm").querySelectorAll("input")) {
      input.value = input.getAttribute("value") || "";
      input.checked = false;
    }
  };
  const requests = [];
  const copied = [];
  const schools = [{
    id: "a",
    name: "Instituição A",
    inep: "12345678",
    schoolYears: ["6", "9"],
    updated_at: "2026-12-09T00:00:00.000Z"
  }, {
    id: "b",
    name: "Escola B",
    inep: "87654321",
    schoolYears: []
  }];
  const Storage = storageClass();
  ui.window.AlunoTecPermissions = require("../shared/permissions.js");
  ui.window.AlunoTecAccess = {
    canUseCurrentPage: () => true
  };
  const context = vm.createContext({
    window: ui.window,
    document: ui.document,
    localStorage: new Storage(),
    sessionStorage: new Storage(),
    URL,
    navigator: {
      clipboard: {
        writeText: async value => {
          copied.push(value);
        }
      }
    },
    CustomEvent: class {
      constructor(type) {
        this.type = type;
      }
    },
    confirm: () => true,
    prompt: () => null,
    fetch: async (url, options = {}) => {
      const body = options.body ? JSON.parse(options.body) : null;
      requests.push({
        url,
        body,
        method: options.method || "GET"
      });
      let data;
      if (url === "/api/session") data = {
        authenticated: true,
        role: "ADMINISTRADOR",
        csrfToken: "token",
        institutionId: "a"
      };else if (url === "/api/institutions" && options.method === "POST") {
        const school = {
          id: "c",
          name: body.name,
          inep: body.inep,
          schoolYears: body.schoolYears
        };
        schools.push(school);
        data = {
          institution: school,
          accessCode: "00123",
          credentials: body.staff.map((person, index) => ({
            ...person,
            id: String(index),
            initialPassword: "0000000" + index
          }))
        };
      } else if (url === "/api/institutions") data = {
        institutions: schools
      };else if (url === "/api/institutions/12345678") data = {
        institution: schools[0],
        staff: [{
          id: "secretaria",
          name: "Secretária",
          email: "s@example.invalid",
          role: "SECRETARIA_ESCOLAR",
          status: "active"
        }, {
          id: "coord",
          name: "Coord",
          email: "c@example.invalid",
          role: "COORDENADOR",
          status: "active"
        }]
      };else throw new Error("Rota não esperada: " + url);
      return {
        ok: true,
        json: async () => data
      };
    }
  });
  for (const filename of ["../inst/staff.js", "../inst/inst.js"]) vm.runInContext(fs.readFileSync(require.resolve(filename), "utf8"), context);
  await drain();
  return {
    ...ui,
    $,
    requests,
    copied
  };
}
test("Lista calcula indicadores e filtra instituições por nome, INEP e anos", async () => {
  const ui = await fixture();
  assert.equal(ui.$("institutionTotal").textContent, "2");
  assert.equal(ui.$("institutionConfigured").textContent, "1");
  assert.equal(ui.$("institutionYearsCount").textContent, "2");
  assert.equal(ui.$("institutionInUse").textContent, "1");
  assert.match(ui.$("institutionList").textContent, /Instituição em uso/);
  ui.$("institutionSearch").value = "instituicao a";
  ui.$("institutionSearch").emit("input");
  assert.match(ui.$("institutionListStatus").textContent, /^1 de 2/);
  ui.$("institutionSearch").value = "87654321";
  ui.$("institutionSearch").emit("input");
  assert.match(ui.$("institutionList").textContent, /Escola B/);
  ui.$("institutionSearch").value = "";
  ui.$("institutionYearFilter").value = "8";
  ui.$("institutionYearFilter").emit("change");
  assert.match(ui.$("institutionListStatus").textContent, /^0 de 2/);
});
test("Janela exige anos visíveis, aceita vários coordenadores e exibe credenciais na confirmação", async () => {
  const ui = await fixture();
  ui.$("newInstitution").click();
  await drain();
  assert.equal(ui.$("institutionDialog").open, true);
  assert.equal(ui.$("institutionTitle").textContent, "Nova instituição");
  const years = ui.$("institutionForm").querySelectorAll('[name="schoolYears"]');
  assert.equal(years.length, 9);
  for (const input of years) assert.match(input.closest("label").textContent, new RegExp(input.value + "º ano"));
  ui.$("schoolName").value = "Escola C";
  ui.$("schoolInep").value = "11223344";
  ui.$("institutionForm").emit("submit");
  await drain();
  assert.match(ui.$("institutionStatus").textContent, /pelo menos um ano/);
  assert.equal(ui.requests.some(item => item.method === "POST"), false);
  years.filter(input => ["6", "9"].includes(input.value)).forEach(input => {
    input.checked = true;
  });
  ui.$("newSecretaryName").value = "Secretária C";
  ui.$("newSecretaryEmail").value = "secretaria-c@example.invalid";
  ui.$("addCoordinator").click();
  [...ui.$("institutionCoordinators").children].forEach((row, index) => {
    row.querySelector("[data-staff-name]").value = "Coordenador " + index;
    row.querySelector("[data-staff-email]").value = `coord-${index}@example.invalid`;
  });
  ui.$("institutionForm").emit("submit");
  await drain();
  const sent = ui.requests.find(item => item.method === "POST").body;
  assert.deepEqual(sent.schoolYears, ["6", "9"]);
  assert.equal(sent.staff.length, 3);
  assert.equal(ui.$("institutionDialog").open, false);
  assert.equal(ui.$("institutionAccessDialog").open, true);
  assert.equal(ui.$("agentAccessCode").textContent, "00123");
  assert.equal(ui.$("staffCredentials").querySelectorAll("output").length, 3);
  ui.$("staffCredentials").querySelector("button").click();
  await drain();
  assert.deepEqual(ui.copied, ["00000000"]);
  ui.$("closeInstitutionAccess").click();
  assert.equal(ui.$("staffCredentials").textContent, "");
});
test("Editar preenche anos e equipe existente, sem revelar nem regenerar senhas", async () => {
  const ui = await fixture();
  ui.$("institutionList").querySelectorAll("button").find(button => button.textContent === "Editar instituição").click();
  await drain();
  assert.equal(ui.$("institutionTitle").textContent, "Editar instituição");
  assert.equal(ui.$("schoolName").value, "Instituição A");
  assert.equal(ui.$("newSecretaryName").value, "Secretária");
  assert.equal(ui.$("institutionCoordinators").children.length, 1);
  const row = ui.$("institutionCoordinators").children[0];
  assert.equal(row.dataset.staffId, "coord");
  row.querySelector("button").click();
  const people = ui.window.AlunoTecInstitutionStaff.drafts();
  assert.deepEqual([...ui.window.AlunoTecInstitutionStaff.removedStaffIds(people)], ["coord"]);
  assert.equal(ui.requests.some(item => item.method === "POST" || item.method === "PATCH"), false);
});
