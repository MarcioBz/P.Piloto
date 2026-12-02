/* Testes do ciclo da transição, com DOM e relógio controlados.
   Não substituem uma avaliação visual em navegador. */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(require.resolve("../shared/navigation-skeleton.js"), "utf8");

function setup({ reduced = false, busy = null, withMain = true } = {}) {
  let now = 0;
  let nextId = 0;
  const timers = new Map();
  const frames = new Map();
  class Element {
    constructor() {
      this.dataset = {};
      this.style = {};
      this.attributes = new Map();
      this.children = [];
      this.listeners = new Map();
      this.textContent = "";
      this.innerHTML = "";
      this.bounds = { left: 245, bottom: 78 };
      const classes = new Set();
      this.classList = { add: value => classes.add(value), remove: value => classes.delete(value), contains: value => classes.has(value) };
    }
    append(child) { this.children.push(child); child.parent = this; }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    hasAttribute(name) { return this.attributes.has(name); }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    removeAttribute(name) { this.attributes.delete(name); }
    getBoundingClientRect() { return this.bounds; }
    querySelector(selector) { return selector === ":scope > .topbar" ? topbar : null; }
    closest(selector) {
      if (selector === ".sidebar-nav a.nav-link") return this.link || null;
      if (selector === "#sidebar") return this.insideSidebar ? sidebar : null;
      return null;
    }
    addEventListener(name, listener) {
      if (!this.listeners.has(name)) this.listeners.set(name, []);
      this.listeners.get(name).push(listener);
    }
    emit(name, values = {}) {
      const event = { target: this, ...values };
      for (const listener of this.listeners.get(name) || []) listener(event);
    }
  }
  const root = new Element();
  const body = new Element();
  body.dataset.appPage = "frequency";
  const main = new Element();
  if (busy !== null) main.setAttribute("aria-busy", busy);
  const topbar = new Element();
  const sidebar = new Element();
  const document = new Element();
  document.documentElement = root;
  document.body = body;
  document.readyState = "loading";
  document.createElement = () => new Element();
  document.querySelector = selector => selector === ".app > .main" && withMain ? main : null;
  const window = new Element();
  window.innerHeight = 900;
  window.matchMedia = () => ({ matches: reduced });
  window.requestAnimationFrame = callback => { const id = ++nextId; frames.set(id, callback); return id; };
  const setTimeout = (callback, delay) => { const id = ++nextId; timers.set(id, { callback, at: now + delay }); return id; };
  const clearTimeout = id => timers.delete(id);
  const location = new URL("https://school.example/admin/dashboard.html");
  Object.defineProperty(window, "localStorage", { get() { throw new Error("Skeleton tentou ler dados locais."); } });
  vm.runInNewContext(source, { document, window, location, URL, Date: { now: () => now }, setTimeout, clearTimeout });
  function advance(milliseconds) {
    const target = now + milliseconds;
    while (true) {
      const due = [...timers].filter(([, value]) => value.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      now = due[1].at;
      due[1].callback();
    }
    now = target;
  }
  function frame() {
    const callbacks = [...frames.values()];
    frames.clear();
    now += 16;
    callbacks.forEach(callback => callback());
  }
  const layer = () => body.children.find(child => child.id === "at-navigation-skeleton");
  function ready() {
    if (withMain) window.AlunoTecNavigationSkeleton.mount(main);
    document.emit("DOMContentLoaded");
    frame();
    frame();
  }
  function settle() { ready(); advance(400); }
  function click(options = {}, eventOptions = {}) {
    const link = new Element();
    link.link = link;
    link.insideSidebar = options.insideSidebar !== false;
    link.href = options.href || "https://school.example/frequencia/frequencia.html";
    link.textContent = options.label || "Frequência";
    link.target = options.target || "";
    link.dataset.appPageLink = options.page || "frequency";
    if (options.download) link.setAttribute("download", "arquivo");
    const event = { target: link, button: 0, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...eventOptions };
    document.emit("click", event);
    return event;
  }
  return { root, body, main, topbar, window, document, advance, frame, ready, settle, click, layer };
}

test("Mostra placeholders na chegada e revela o conteúdo após sua montagem", () => {
  const ui = setup();
  assert.equal(ui.root.classList.contains("at-page-loading"), true);
  ui.ready();
  assert.match(ui.layer().innerHTML, /at-skeleton-hero/);
  assert.match(ui.layer().innerHTML, /at-skeleton-table/);
  assert.equal(ui.main.getAttribute("aria-busy"), "true");
  assert.equal(ui.layer().getAttribute("aria-hidden"), "true");
  ui.advance(180);
  assert.equal(ui.root.classList.contains("at-page-loading"), false);
  assert.equal(ui.main.getAttribute("aria-busy"), null);
  ui.advance(140);
  assert.equal(ui.layer(), undefined);
});

test("Trocar de aba mostra o desenho de destino e preserva o clique nativo", () => {
  const ui = setup();
  ui.settle();
  const event = ui.click({ page: "classes", href: "https://school.example/turmas/index.html", label: "Turmas" });
  assert.equal(event.defaultPrevented, false);
  assert.equal(ui.root.classList.contains("at-page-loading"), true);
  assert.match(ui.layer().innerHTML, /at-skeleton-catalog/);
  assert.equal(ui.body.children.find(child => child.getAttribute("role") === "status").textContent, "Carregando Turmas…");
});

test("Ctrl, novas abas, downloads, origem externa e aba atual não acionam transição", () => {
  const ui = setup();
  ui.settle();
  for (const [link, event] of [
    [{}, { ctrlKey: true }], [{}, { metaKey: true }], [{}, { shiftKey: true }], [{}, { altKey: true }],
    [{}, { button: 1 }], [{}, { defaultPrevented: true }],
    [{ target: "_blank" }, {}], [{ download: true }, {}], [{ insideSidebar: false }, {}],
    [{ href: "https://external.example/turmas.html" }, {}], [{ href: "javascript:alert(1)" }, {}],
    [{ href: "https://school.example/admin/dashboard.html#secao" }, {}],
  ]) {
    ui.click(link, event);
    assert.equal(ui.layer(), undefined);
    assert.equal(ui.root.classList.contains("at-page-loading"), false);
  }
});

test("Navegação cancelada ou lenta libera a página sem deixar controles ocultos", () => {
  const ui = setup();
  ui.settle();
  ui.click();
  assert.equal(ui.main.getAttribute("aria-busy"), "true");
  ui.advance(3501);
  assert.equal(ui.root.classList.contains("at-page-loading"), false);
  assert.equal(ui.main.getAttribute("aria-busy"), null);
  assert.equal(ui.layer(), undefined);
});

test("Voltar pelo histórico limpa o skeleton restaurado no cache do navegador", () => {
  const ui = setup();
  ui.settle();
  ui.click();
  ui.window.emit("pageshow", { persisted: true });
  assert.equal(ui.root.classList.contains("at-page-loading"), false);
  assert.equal(ui.layer(), undefined);
  ui.advance(4000);
  assert.equal(ui.main.getAttribute("aria-busy"), null);
});

test("Troca rápida de destino não é encerrada pelo temporizador da página anterior", () => {
  const ui = setup();
  ui.ready();
  ui.click({ page: "classes" });
  ui.click({ page: "institution", href: "https://school.example/inst/inst.html" });
  ui.advance(300);
  assert.equal(ui.root.classList.contains("at-page-loading"), true);
  assert.match(ui.layer().innerHTML, /at-skeleton-form/);
  assert.doesNotMatch(ui.layer().innerHTML, /at-skeleton-catalog/);
});

test("A área preserva sua posição em notebook, celular e após rolar a barra superior", () => {
  const ui = setup();
  ui.ready();
  assert.equal(ui.layer().style.left, "245px");
  assert.equal(ui.layer().style.top, "78px");
  ui.main.bounds.left = 0;
  ui.topbar.bounds.bottom = 66;
  ui.window.emit("resize");
  assert.equal(ui.layer().style.left, "0px");
  assert.equal(ui.layer().style.top, "66px");
  ui.topbar.bounds.bottom = -150;
  ui.window.emit("scroll");
  assert.equal(ui.layer().style.top, "0px");
});

test("Movimento reduzido revela o conteúdo sem duração mínima ou animação de saída", () => {
  const ui = setup({ reduced: true, busy: "false" });
  ui.ready();
  ui.advance(0);
  assert.equal(ui.root.classList.contains("at-page-loading"), false);
  assert.equal(ui.main.getAttribute("aria-busy"), "false");
  assert.equal(ui.layer(), undefined);
});

test("Uma falha de montagem não deixa a página escondida indefinidamente", () => {
  const ui = setup({ withMain: false });
  ui.advance(6001);
  assert.equal(ui.root.classList.contains("at-page-loading"), false);
  assert.equal(ui.layer(), undefined);
});
