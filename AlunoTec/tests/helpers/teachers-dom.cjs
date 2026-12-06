/* DOM controlado para executar o cadastro real e testar perda de rascunhos.
   Não avalia CSS nem substitui os comportamentos nativos do navegador. */
const fs = require("node:fs");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");
const { Element, flush } = require("./portal-dom.cjs");

async function teachersUI({ teacher = null, lockRequest = task => task(), service = null,
  mode = service?.enabled ? "server" : "local", backendClient = null } = {}) {
  const html = fs.readFileSync(require.resolve("../../config/config.html"), "utf8");
  const document = new Element();
  const window = new Element();
  const nodes = new Map();
  const all = [];
  const classes = {
    base: [],
    electives: ["e1", "e2"].map((id, index) => ({
      id,
      year: "2026",
      name: `Eletiva de teste ${index + 1}`,
      status: "Ativa",
      students: [],
    })),
  };
  const storage = new Map([
    ["alunotecSchoolYear", "2026"],
    ["alunotec_turmas_v2", JSON.stringify(classes)],
  ]);
  if (teacher) {
    storage.set("alunotec_professores_v1", JSON.stringify({
      version: 1, revision: 0, teachers: [teacher], revokedCodes: [],
    }));
  }

  class Node extends Element {
    constructor(attributes = "") {
      super(attributes);
      this.open = false;
    }
    focus() { document.activeElement = this; }
    showModal() { this.open = true; }
    close() {
      if (!this.open) return;
      this.open = false;
      void this.fire("close");
    }
    getBoundingClientRect() { return { left: 100, top: 100, right: 800, bottom: 700 }; }
    async fire(type, extra = {}) {
      let prevented = false;
      const event = {
        target: this,
        preventDefault() { prevented = true; },
        ...extra,
      };
      await Promise.all((this.listeners.get(type) || []).map(listener => listener(event)));
      // Escape sem preventDefault fecharia o diálogo nativo.
      if (type === "cancel" && !prevented) this.close();
      return { defaultPrevented: prevented };
    }
    get innerHTML() { return super.innerHTML; }
    set innerHTML(value) {
      super.innerHTML = value;
      if (this.id !== "teacherClassOptions") return;
      this.children = [...value.matchAll(/<input\b([^>]+)>/g)].map(match => {
        const input = new Node(match[1]);
        input.type = "checkbox";
        input.checked = /\bchecked\b/.test(match[1]);
        input.disabled = /\bdisabled\b/.test(match[1]);
        return input;
      });
    }
    querySelectorAll(selector) {
      if (selector === "input:not(:disabled)") return this.children.filter(item => !item.disabled);
      return super.querySelectorAll(selector);
    }
  }

  for (const match of html.matchAll(/<[a-z][\w-]*\b([^>]*)>/gi)) {
    const element = new Node(match[1]);
    all.push(element);
    if (element.id) nodes.set(element.id, element);
  }
  const get = id => nodes.get(id);
  get("teacherTermFilter").value = "all";
  get("teacherStatusFilter").value = "all";
  get("teacherForm").onReset = () => {
    for (const id of ["teacherName", "teacherSubject", "teacherCode"]) get(id).value = "";
    get("teacherStatus").value = "active";
    get("teacherTerm").value = "1";
  };
  document.getElementById = get;
  document.querySelectorAll = selector => {
    const match = selector.match(/^\[data-([\w-]+)\]$/);
    return match ? all.filter(item => item.getAttribute(`data-${match[1]}`) !== null) : [];
  };
  window.AlunoTecUtils = { escapeHTML: value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]) };
  window.AlunoTecTeacherService = service || { enabled: false };
  window.AlunoTecAccess = { session: () => ({ mode, role: mode === "local" ? "LOCAL" : "ADMINISTRADOR" }) };
  if (backendClient) window.AlunoTecBackendClient = backendClient;
  window.AlunoTecShell = { getYear: () => "2026" };
  window.AlunoTecSelect = { close() {}, enhance() {}, refreshAll() {} };
  window.dispatchEvent = event => { void window.fire(event.type); };
  const context = vm.createContext({
    window, document, Intl, Date, console,
    crypto: webcrypto,
    Event: class { constructor(type) { this.type = type; } },
    navigator: { locks: { request: (key, task) => lockRequest(task) } },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
  });
  for (const file of ["../../shared/teachers-store.js", "../../config/teachers.js"]) {
    vm.runInContext(fs.readFileSync(require.resolve(file), "utf8"), context);
  }
  await flush();
  return {
    get, document, storage,
    async click(id) { await get(id).fire("click"); await flush(); },
    async closeEditor(action = "cancel") {
      const buttons = all.filter(item => item.dataset.closeTeacher === "teacherDialog");
      await buttons[action === "x" ? 0 : 1].fire("click");
      await flush();
    },
    async outside() {
      await get("teacherDialog").fire("click", { clientX: 0, clientY: 0 });
    },
    async escape(id) { return get(id).fire("cancel"); },
    async set(id, value) {
      get(id).value = value;
      await get(id).fire(id === "teacherTerm" ? "change" : "input");
    },
    async choose(term, id, checked = true) {
      get("teacherTerm").value = term;
      await get("teacherTerm").fire("change");
      const input = get("teacherClassOptions").children.find(item => item.value === id);
      input.checked = checked;
      await get("teacherClassOptions").fire("change", { target: input });
    },
    async edit(id) {
      await get("teacherRows").fire("click", { target: new Node(`data-teacher-action="edit" data-teacher-id="${id}"`) });
    },
    async closeWarning() {
      const close = all.find(item => item.dataset.closeTeacher === "teacherDiscard" && item.id !== "keepTeacherDraft");
      await close.fire("click");
    },
    saved() { return JSON.parse(storage.get("alunotec_professores_v1") || '{"teachers":[]}'); },
  };
}
module.exports = { teachersUI, flush };
