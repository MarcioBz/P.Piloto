/* DOM mínimo para testar o controlador sem navegador nem dependências.
   Não avalia CSS, layout ou comportamentos nativos do navegador. */
const fs = require("node:fs");
const vm = require("node:vm");
const core = require("../../shared/attendance-core.js");
const records = require("../../professores/records.js");
const decode = value => String(value || "").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const camel = name => name.replace(/-([a-z])/g, (_, char) => char.toUpperCase());
class Element {
  constructor(attributes = "") {
    this.attributes = {};
    this.listeners = new Map();
    this.dataset = {};
    this.children = [];
    this.value = "";
    this.hidden = false;
    this.disabled = false;
    this.textContent = "";
    this._html = "";
    this.classes = new Set();
    this.classList = {
      toggle: (name, active) => active ? this.classes.add(name) : this.classes.delete(name),
      add: name => this.classes.add(name), remove: name => this.classes.delete(name),
    };
    for (const match of attributes.matchAll(/([\w-]+)="([^"]*)"/g)) this.setAttribute(match[1], decode(match[2]));
  }
  setAttribute(name, value) {
    this.attributes[name] = value;
    if (name === "id") this.id = value;
    if (name === "value") this.value = value;
    if (name.startsWith("data-")) this.dataset[camel(name.slice(5))] = value;
  }
  getAttribute(name) { return this.attributes[name] ?? null; }
  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(listener);
  }
  async fire(type, extra = {}) {
    const event = { target: this, preventDefault() {}, ...extra };
    await Promise.all((this.listeners.get(type) || []).map(listener => listener(event)));
  }
  replaceChildren(...children) { this.children = children; this._html = ""; }
  focus() {}
  reset() { this.onReset?.(); }
  get innerHTML() { return this._html; }
  set innerHTML(value) {
    this._html = value;
    if (this.id === "portalGradeRows") {
      this.children = [...value.matchAll(/<tr data-grade-student="([^"]+)">([\s\S]*?)<\/tr>/g)].map(match => {
        const row = new Element(`data-grade-student="${match[1]}"`);
        row.children = [...match[2].matchAll(/<(input|textarea)\b([^>]+)>([^<]*)/g)].map(field => {
          const input = new Element(field[2]);
          if (field[1] === "textarea") input.value = decode(field[3]);
          return input;
        });
        return row;
      });
    }
  }
  closest(selector) {
    const match = selector.match(/^\[data-([\w-]+)\]$/);
    return match && Object.hasOwn(this.dataset, camel(match[1])) ? this : null;
  }
  querySelectorAll(selector) {
    if (selector === "[data-portal-tab]") return this.tabs || [];
    const match = selector.match(/^\[data-([\w-]+)\]$/);
    return match ? this.children.filter(item => Object.hasOwn(item.dataset, camel(match[1]))) : [];
  }
  click() { return this.fire("click"); }
}
const flush = async () => { for (let i = 0; i < 30; i++) await new Promise(resolve => setImmediate(resolve)); };
async function portal(service, { confirm = () => true } = {}) {
  const html = fs.readFileSync(require.resolve("../../professores/area.html"), "utf8");
  const document = new Element();
  const window = new Element();
  const nodes = new Map();
  for (const match of html.matchAll(/<[\w-]+\b([^>]*\bid="[^"]+"[^>]*)>/g)) {
    const element = new Element(match[1]);
    nodes.set(element.id, element);
  }
  const tabs = [...html.matchAll(/<button[^>]*data-portal-tab="([^"]+)"[^>]*>/g)].map(match => new Element(`data-portal-tab="${match[1]}"`));
  nodes.get("portalTabs").tabs = tabs;
  nodes.get("portalAttendanceShift").value = "";
  nodes.get("portalBimester").value = "1";
  nodes.get("portalWorkspace").hidden = true;
  nodes.get("teacherPortal").hidden = true;
  nodes.get("portalDiaryForm").onReset = () => {
    for (const id of ["portalDiaryElective", "portalDiaryClass", "portalDiaryDate", "portalDiaryContent", "portalDiaryActivities", "portalDiaryObservations", "portalDiarySignature"]) nodes.get(id).value = "";
  };
  document.getElementById = id => nodes.get(id);
  document.querySelectorAll = selector => selector === "[data-portal-tab]" ? tabs : [];
  document.hidden = false;
  window.AlunoTecAttendance = core;
  window.AlunoTecTeacherRecords = records;
  window.AlunoTecTeacherService = service;
  window.AlunoTecShell = { getYear: () => "2026", setYears() {} };
  window.AlunoTecSelect = { enhance() {}, refresh() {}, refreshAll() {} };
  window.AlunoTecCalendar = { bind() {}, refresh() {} };
  window.confirm = confirm;
  Object.defineProperty(window, "localStorage", { get() { throw new Error("Professor tentou consultar localStorage."); } });
  let sequence = 0;
  vm.runInNewContext(fs.readFileSync(require.resolve("../../professores/area.js"), "utf8"), {
    window, document, crypto: { randomUUID: () => `uuid-${++sequence}` }, Intl, Date, console,
  });
  await document.fire("DOMContentLoaded");
  await flush();
  return {
    nodes, window, document, tabs,
    get: id => nodes.get(id),
    async click(id, attributes = null) {
      await nodes.get(id).fire("click", attributes ? { target: new Element(attributes) } : {});
      await flush();
    },
    async change(id, value) {
      nodes.get(id).value = String(value);
      await nodes.get(id).fire("change");
      await flush();
    },
    async input(id, value) {
      nodes.get(id).value = value;
      await nodes.get(id).fire("input");
    },
    async submit(id) { await nodes.get(id).fire("submit"); await flush(); },
  };
}
module.exports = { Element, portal, flush };
