/* DOM controlado para os eventos reais do calendário. Não renderiza CSS. */
const fs = require("node:fs");
const vm = require("node:vm");
const camel = value => value.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
function setup() {
  let document;
  class CalendarEvent {
    constructor(type, options = {}) {
      Object.assign(this, { type, bubbles: true, defaultPrevented: false, stopped: false }, options);
    }
    preventDefault() { this.defaultPrevented = true; }
    stopPropagation() { this.stopped = true; }
  }
  class Element {
    constructor(tag = "div") {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.parent = null;
      this.attributes = new Map();
      this.dataset = {};
      this.events = new Map();
      this.classes = new Set();
      this.classList = {
        contains: name => this.classes.has(name),
        add: name => this.classes.add(name),
        remove: name => this.classes.delete(name),
        toggle: (name, enabled) => enabled ? this.classes.add(name) : this.classes.delete(name),
      };
      this.value = "";
      this.type = "text";
      this.disabled = false;
      this.hidden = false;
      this.open = false;
      this._text = "";
    }
    set className(value) { this.classes = new Set(value.split(/\s+/).filter(Boolean)); }
    get className() { return [...this.classes].join(" "); }
    set textContent(value) { this._text = String(value); this.children = []; }
    get textContent() { return this._text + this.children.map(child => child.textContent).join(""); }
    set innerHTML(value) {
      this.children = [];
      this._text = "";
      const stack = [this];
      const voids = new Set(["INPUT", "BR", "HR", "META", "LINK"]);
      for (const token of value.match(/<[^>]+>|[^<]+/g) || []) {
        if (token.startsWith("</")) {
          const name = token.match(/^<\/([\w-]+)/)?.[1]?.toUpperCase();
          for (let index = stack.length - 1; index > 0; index--) {
            if (stack[index].tagName === name) { stack.length = index; break; }
          }
          continue;
        }
        const tag = token.match(/^<([\w-]+)\b([^>]*)>/);
        if (!tag) { stack.at(-1)._text += token; continue; }
        const node = new Element(tag[1]);
        for (const match of tag[2].matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s/>]+)))?/g)) {
          node.setAttribute(match[1], match[2] ?? match[3] ?? match[4] ?? "");
        }
        stack.at(-1).append(node);
        if (!voids.has(node.tagName) && !token.endsWith("/>")) stack.push(node);
      }
    }
    setAttribute(name, value) {
      value = String(value);
      this.attributes.set(name, value);
      if (name === "class") this.className = value;
      if (name === "id") this.id = value;
      if (["type", "value", "min", "max"].includes(name)) this[name] = value;
      if (["hidden", "disabled", "required"].includes(name)) this[name] = true;
      if (name.startsWith("data-")) this.dataset[camel(name.slice(5))] = value;
    }
    getAttribute(name) {
      if (name === "id") return this.id ?? null;
      if (name.startsWith("data-")) return this.dataset[camel(name.slice(5))] ?? null;
      return this.attributes.get(name) ?? null;
    }
    removeAttribute(name) { this.attributes.delete(name); }
    hasAttribute(name) { return this.getAttribute(name) !== null; }
    append(...nodes) { for (const node of nodes) { node.parent = this; this.children.push(node); } }
    replaceChildren(...nodes) { this.children = []; this._text = ""; this.append(...nodes); }
    after(node) {
      const index = this.parent.children.indexOf(this);
      this.parent.children.splice(index + 1, 0, node);
      node.parent = this.parent;
    }
    contains(node) { return this === node || this.children.some(child => child.contains(node)); }
    get isConnected() { return document.body.contains(this); }
    getClientRects() { return this.isConnected ? [1] : []; }
    getBoundingClientRect() { return { left: 0, top: 0, right: 380, bottom: 480 }; }
    get form() { return this.closest("form"); }
    matches(selector) {
      if (selector.includes(",")) return selector.split(",").some(part => this.matches(part.trim()));
      if (selector.endsWith(":not(:disabled)")) return !this.disabled && this.matches(selector.replace(":not(:disabled)", ""));
      if (selector.startsWith("#")) return this.id === selector.slice(1);
      if (selector.startsWith(".")) return this.classList.contains(selector.slice(1));
      const attr = selector.match(/^(\w+)?\[([\w-]+)(?:="([^"]*)")?\]$/);
      if (attr) return (!attr[1] || this.tagName === attr[1].toUpperCase()) && (attr[3] === undefined ? this.hasAttribute(attr[2]) : this.getAttribute(attr[2]) === attr[3]);
      return this.tagName === selector.toUpperCase();
    }
    closest(selector) { return this.matches(selector) ? this : this.parent?.closest(selector) || null; }
    querySelectorAll(selector) {
      return this.children.flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]);
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    addEventListener(name, callback) {
      if (!this.events.has(name)) this.events.set(name, []);
      this.events.get(name).push(callback);
    }
    dispatchEvent(event) {
      event.target ||= this;
      let node = this;
      do {
        for (const callback of node.events.get(event.type) || []) callback(event);
        node = event.bubbles && !event.stopped ? node.parent : null;
      } while (node);
      return !event.defaultPrevented;
    }
    emit(name, options = {}) { const event = new CalendarEvent(name, options); this.dispatchEvent(event); return event; }
    focus() {
      if (document.activeElement === this) return;
      const old = document.activeElement;
      if (old?.tagName === "INPUT" && old.value !== old.focusValue) old.emit("change");
      old?.emit("blur", { bubbles: false });
      document.activeElement = this;
      this.focusValue = this.value;
      this.emit("focus", { bubbles: false });
    }
    select() {}
    scrollIntoView() {}
    showModal() { this.open = true; }
    close() { this.open = false; this.emit("close", { bubbles: false }); }
    click() {
      if (this.disabled) return;
      const event = this.emit("pointerdown");
      if (!event.defaultPrevented) this.focus();
      this.emit("click");
    }
    setCustomValidity(value) { this.validationMessage = value; }
  }
  document = new Element("document");
  document.body = new Element("body");
  document.append(document.body);
  document.activeElement = document.body;
  document.createElement = tag => new Element(tag);
  document.createTextNode = text => { const node = new Element("text"); node.textContent = text; return node; };
  document.getElementById = id => document.querySelector(`#${id}`);
  class CalendarDate extends Date {
    constructor(...args) { super(...(args.length ? args : ["2026-12-01T15:00:00Z"])); }
  }
  const window = {};
  const context = { window, document, Date: CalendarDate, Intl, Map, Set, Event: CalendarEvent, queueMicrotask };
  vm.runInNewContext(fs.readFileSync(require.resolve("../../shared/calendar.js"), "utf8"), context);
  const calendar = window.AlunoTecCalendar;
  const get = selector => document.querySelector(selector);
  const open = config => calendar.open({ title: "Data de teste", value: "2026-12-01", ...config });
  function edit(kind, value) {
    const input = get(`#at-calendar-${kind}-input`);
    input.focus();
    input.value = value;
    input.emit("input");
    return input;
  }
  return { document, calendar, get, open, edit, Element };
}
module.exports = { setup };
