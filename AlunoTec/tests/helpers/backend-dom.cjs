/* Integra os controladores reais com DOM/relógio controlados e dados fictícios.
   Não renderiza a interface nem acessa contas ou bancos do usuário. */
const fs = require("node:fs");
const vm = require("node:vm");
const { setup: uiSetup } = require("./accessibility-dom.cjs");
const rules = require("../../shared/backend-state.js");

function storageClass() {
  return class MemoryStorage {
    getItem(key) { return Object.hasOwn(this, key) ? this[key] : null; }
    setItem(key, value) { Object.defineProperty(this, key, { value: String(value), writable: true, enumerable: true, configurable: true }); }
    removeItem(key) { delete this[key]; }
    clear() { Object.keys(this).forEach(key => delete this[key]); }
  };
}

function dom() {
  const ui = uiSetup();
  ui.mount();
  ui.document.getElementById = id => ui.document.querySelector(`#${id}`);
  ui.Element.prototype.replaceChildren = function(...children) {
    this.children = [];
    this.childNodes = [];
    this.append(...children);
  };
  ui.Element.prototype.insertBefore = function(child, before) {
    if (!before) return this.append(child);
    child.parent = this;
    this.children.splice(this.children.indexOf(before), 0, child);
    this.childNodes.splice(this.childNodes.indexOf(before), 0, child);
  };
  ui.Element.prototype.after = function(child) {
    child.parent = this.parent;
    this.parent.children.splice(this.parent.children.indexOf(this) + 1, 0, child);
    this.parent.childNodes.splice(this.parent.childNodes.indexOf(this) + 1, 0, child);
  };
  return ui;
}

const drain = async () => { for (let index = 0; index < 35; index++) await Promise.resolve(); };

async function backend({ page = "frequency", mode = "server", revision = 0, previousScope = null,
  savedRevision = null, savedSync = null, remoteState = {} } = {}) {
  const ui = dom();
  ui.document.body.dataset.appPage = page;
  ui.target.className = "management-main";
  const topbar = new ui.Element("header");
  topbar.className = "topbar";
  ui.main.prepend(topbar);
  const Storage = storageClass();
  const localStorage = new Storage();
  const sessionStorage = new Storage();
  localStorage.setItem("alunotec_turmas_v2", '{"base":[],"electives":[]}');
  if (previousScope) sessionStorage.setItem("alunotec_active_scope", previousScope);
  const identity = { id: "test-admin" };
  if (savedRevision !== null) sessionStorage.setItem(rules.metadataKey(identity, "admin:test-admin", "revision"), String(savedRevision));
  if (savedSync !== null) sessionStorage.setItem(rules.metadataKey(identity, "admin:test-admin", "sync"), String(savedSync));
  const server = { scope: "admin:test-admin", revision, state: remoteState, offline: false, institution: null };
  const requests = [];
  const timers = new Map();
  let clock = 0;
  let timerId = 0;
  let confirmations = true;
  ui.window.AlunoTecDialog = { confirm: async () => confirmations };
  let reloads = 0;
  ui.window.AlunoTecBackendState = rules;
  ui.window.AlunoTecAccess = { session: () => ({ mode, role: "ADMINISTRADOR", profile: { id: "test-admin", name: "Administrador" } }) };
  const navigator = { onLine: true };
  const context = vm.createContext({
    window: ui.window, document: ui.document, Storage, localStorage, sessionStorage, navigator,
    TypeError,
    location: { protocol: "http:", reload() { reloads++; } },
    CustomEvent: class { constructor(type, options = {}) { this.type = type; Object.assign(this, options); } },
    confirm: () => confirmations,
    setTimeout(callback, delay) { const id = ++timerId; timers.set(id, { callback, at: clock + delay }); return id; },
    clearTimeout: id => timers.delete(id),
    async fetch(url, options = {}) {
      const method = options.method || "GET";
      requests.push({ url, method, ...(options.body ? { body: JSON.parse(options.body) } : {}) });
      if (server.offline) throw new TypeError("Falha de rede simulada");
      let status = 200;
      let data;
      if (url === "/api/auth/session") {
        data = { authenticated: true, scopeKey: server.scope, csrfToken: "csrf-de-teste", institutionId: server.institution,
          user: { id: "test-admin", role: "ADMINISTRADOR", institutionId: server.institution, institutionName: server.institution ? "Escola fictícia" : null } };
      } else if (url === "/api/state" && method === "GET") {
        data = { revision: server.revision, state: server.state };
      } else if (url === "/api/state" && method === "PUT") {
        const body = JSON.parse(options.body);
        if (body.expectedRevision !== server.revision) { status = 409; data = { message: "Conflito simulado" }; }
        else { server.state = body.state; server.revision++; data = { revision: server.revision }; }
      } else data = { ok: true };
      return { ok: status < 400, status, json: async () => JSON.parse(JSON.stringify(data)) };
    },
  });
  vm.runInContext(fs.readFileSync(require.resolve("../../shared/backend-client.js"), "utf8"), context);
  await drain();
  async function advance(milliseconds) {
    const target = clock + milliseconds;
    while (true) {
      const due = [...timers].filter(([, timer]) => timer.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      clock = due[1].at;
      await due[1].callback();
      await drain();
    }
    clock = target;
  }
  async function click(selector) {
    const node = ui.get(selector);
    const event = { target: node, currentTarget: node, preventDefault() {} };
    for (const listener of node.events.get("click") || []) await listener(event);
    await drain();
  }
  return { ...ui, localStorage, sessionStorage, server, requests, navigator, advance, click,
    confirm: value => { confirmations = value; },
    reloads: () => reloads,
  };
}

module.exports = { backend, dom, drain, storageClass };
