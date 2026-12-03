/* DOM, preferências do dispositivo e layout controlados para testar os
   eventos do componente real. Não faz renderização visual nem simula ARIA. */
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(require.resolve("../../shared/accessibility.js"), "utf8");
const camel = value => value.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());

function setup({ storage = new Map(), blocked = false, writeBlocked = false, systemMotion = false, fallbackTarget = false } = {}) {
  let document;
  let mutation;
  let nextFrame = 0;
  const frames = new Map();
  const accesses = [];
  class UIEvent {
    constructor(type, options = {}) {
      Object.assign(this, { type, bubbles: true, defaultPrevented: false }, options);
    }
    preventDefault() { this.defaultPrevented = true; }
    stopPropagation() { this.stopped = true; }
  }
  class Element {
    constructor(tag = "div") {
      this.tagName = tag.toUpperCase();
      this.namespaceURI = tag === "svg" ? "http://www.w3.org/2000/svg" : "http://www.w3.org/1999/xhtml";
      this.attributes = new Map();
      this.dataset = {};
      this.children = [];
      this.childNodes = [];
      this.events = new Map();
      this.classes = new Set();
      this.classList = {
        contains: name => this.classes.has(name),
        add: name => this.classes.add(name),
        remove: name => this.classes.delete(name),
      };
      const properties = new Map();
      this.style = {
        setProperty: (name, value) => properties.set(name, value),
        removeProperty: name => properties.delete(name),
        getPropertyValue: name => properties.get(name) || "",
      };
      this.baseFont = 16;
      this.disabled = false;
      this.checked = false;
      this.open = false;
    }
    set className(value) { this.classes = new Set(value.split(/\s+/).filter(Boolean)); }
    get className() { return [...this.classes].join(" "); }
    set textContent(value) {
      this.children = [];
      this.childNodes = [{ nodeType: 3, textContent: String(value) }];
    }
    get textContent() { return this.childNodes.map(node => node.textContent).join(""); }
    set innerHTML(value) {
      this.children = [];
      this.childNodes = [];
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
        if (!tag) { stack.at(-1).childNodes.push({ nodeType: 3, textContent: token }); continue; }
        const element = new Element(tag[1]);
        for (const attr of tag[2].matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s/>]+)))?/g)) {
          element.setAttribute(attr[1], attr[2] ?? attr[3] ?? attr[4] ?? "");
        }
        stack.at(-1).append(element);
        if (!voids.has(element.tagName) && !token.endsWith("/>")) stack.push(element);
      }
    }
    setAttribute(name, value) {
      value = String(value);
      this.attributes.set(name, value);
      if (name === "class") this.className = value;
      if (name === "id") this.id = value;
      if (["type", "value"].includes(name)) this[name] = value;
      if (name.startsWith("data-")) this.dataset[camel(name.slice(5))] = value;
    }
    getAttribute(name) {
      if (name === "id") return this.id ?? null;
      if (name.startsWith("data-")) return this.dataset[camel(name.slice(5))] ?? null;
      return this.attributes.get(name) ?? null;
    }
    removeAttribute(name) {
      this.attributes.delete(name);
      if (name.startsWith("data-")) delete this.dataset[camel(name.slice(5))];
    }
    hasAttribute(name) { return this.getAttribute(name) !== null; }
    append(...nodes) {
      nodes.forEach(node => { node.parent = this; this.children.push(node); this.childNodes.push(node); });
    }
    prepend(node) { node.parent = this; this.children.unshift(node); this.childNodes.unshift(node); }
    contains(node) { return this === node || this.children.some(child => child.contains(node)); }
    get isConnected() { return document.body.contains(this); }
    getClientRects() { return this.isConnected && !this.hasAttribute("hidden") ? [1] : []; }
    matches(selector) {
      if (selector.includes(",")) return selector.split(",").some(part => this.matches(part.trim()));
      if (selector === "*") return true;
      if (selector.startsWith(".")) return this.classList.contains(selector.slice(1));
      if (selector.startsWith("#")) return this.id === selector.slice(1);
      const attribute = selector.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);
      if (attribute) return attribute[2] === undefined ? this.hasAttribute(attribute[1]) : this.getAttribute(attribute[1]) === attribute[2];
      return this.tagName === selector.toUpperCase();
    }
    closest(selector) { return this.matches(selector) ? this : this.parent?.closest(selector) || null; }
    querySelectorAll(selector) {
      return this.children.flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]);
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    addEventListener(type, listener) {
      if (!this.events.has(type)) this.events.set(type, []);
      this.events.get(type).push(listener);
    }
    dispatchEvent(event) {
      event.target ||= this;
      let node = this;
      do {
        (node.events.get(event.type) || []).forEach(listener => listener(event));
        node = event.bubbles && !event.stopped ? node.parent : null;
      } while (node);
      return !event.defaultPrevented;
    }
    emit(type, options = {}) { const event = new UIEvent(type, options); this.dispatchEvent(event); return event; }
    click() { if (!this.disabled) this.emit("click"); }
    focus() { document.activeElement = this; }
    scrollIntoView() { this.scrolled = true; }
    showModal() { this.open = true; this.querySelector("[autofocus]")?.focus(); }
    close() { this.open = false; this.emit("close", { bubbles: false }); }
  }

  document = new Element("document");
  document.documentElement = new Element("html");
  document.body = new Element("body");
  document.append(document.documentElement);
  document.documentElement.append(document.body);
  document.readyState = "loading";
  document.createElement = tag => new Element(tag);
  document.activeElement = document.body;
  const main = new Element("main");
  main.id = "existingMain";
  const target = new Element("section");
  target.className = "content";
  main.append(target);
  document.body.append(main);
  const originalQuery = document.querySelectorAll.bind(document);
  document.querySelectorAll = selector => selector.startsWith(".app >")
    ? (fallbackTarget ? [] : [target])
    : originalQuery(selector);
  const paragraph = new Element("p");
  paragraph.textContent = "Texto existente";
  paragraph.baseFont = 14;
  target.append(paragraph);
  const window = new Element("window");
  const motion = new Element("media");
  motion.matches = systemMotion;
  window.matchMedia = () => motion;
  window.requestAnimationFrame = callback => { const id = ++nextFrame; frames.set(id, callback); return id; };
  window.getComputedStyle = element => {
    const scale = Number(document.documentElement.dataset.atTextSize || 100) / 100;
    const measured = element.hasAttribute("data-at-a11y-font") && !document.documentElement.classList.contains("at-a11y-measuring");
    return { fontSize: `${element.baseFont * (measured ? scale : 1)}px` };
  };
  Object.defineProperty(window, "localStorage", {
    get() {
      if (blocked) throw new Error("Armazenamento bloqueado");
      return {
        getItem(key) { accesses.push(key); return storage.get(key) ?? null; },
        setItem(key, value) {
          accesses.push(key);
          if (writeBlocked) throw new Error("Gravação bloqueada");
          storage.set(key, value);
        },
        removeItem(key) {
          accesses.push(key);
          if (writeBlocked) throw new Error("Gravação bloqueada");
          storage.delete(key);
        },
      };
    },
  });
  const context = vm.createContext({
    window, document, CustomEvent: UIEvent,
    MutationObserver: class {
      constructor(callback) { mutation = callback; }
      observe() {}
    },
  });
  vm.runInContext(source, context);
  const get = selector => document.querySelector(selector);
  function flush() {
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach(callback => callback());
  }
  function mount() { document.emit("DOMContentLoaded"); flush(); }
  function toggle(option, checked = true) {
    const input = get(`[data-at-a11y-option="${option}"]`);
    input.checked = checked;
    input.emit("change");
    flush();
  }
  return {
    document, window, motion, main, target, paragraph, Element,
    storage, accesses, get, flush, mount, toggle,
    mutate: () => { mutation(); flush(); },
    rerun: () => vm.runInContext(source, context),
  };
}
module.exports = { setup };
