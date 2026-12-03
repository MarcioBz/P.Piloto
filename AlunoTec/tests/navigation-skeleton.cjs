/* Testes do ciclo da transição, com DOM e relógio controlados.
   Não substituem uma avaliação visual em navegador. */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(require.resolve("../shared/navigation-skeleton.js"), "utf8");

function setup({
  reduced = false,
  accessibilityReduced = false,
  busy = null,
  sidebarBusy = null,
  withMain = true,
  withTopbar = true,
  withSidebar = true,
  session = new Map(),
  storageUnavailable = false,
  writeBlocked = false,
} = {}) {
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
    querySelector(selector) { return selector === ":scope > .topbar" && withTopbar ? topbar : null; }
    querySelectorAll(selector) {
      return this === sidebar && selector === ".sidebar-nav > .nav-link, .sidebar-nav > .nav-title, .sidebar-nav > .nav-separator"
        ? sidebarItems
        : [];
    }
    closest(selector) {
      if (selector === ".sidebar-nav a.nav-link") return this.link || null;
      if (selector === "#sidebar") return this.insideSidebar && withSidebar ? sidebar : null;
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
  if (accessibilityReduced) root.dataset.atReducedMotion = "true";
  const body = new Element();
  body.dataset.appPage = "frequency";
  const main = new Element();
  if (busy !== null) main.setAttribute("aria-busy", busy);
  const topbar = new Element();
  const sidebar = new Element();
  if (sidebarBusy !== null) sidebar.setAttribute("aria-busy", sidebarBusy);
  // Reproduz a estrutura permitida, mantendo os elementos reais durante o efeito.
  const sidebarItems = ["nav-link", "nav-link", "nav-separator", "nav-title", "nav-link"].map(className => {
    const item = new Element();
    item.classList.add(className);
    sidebar.append(item);
    return item;
  });
  const activeLink = sidebarItems[0];
  activeLink.classList.add("active");
  activeLink.setAttribute("aria-current", "page");
  const document = new Element();
  document.documentElement = root;
  document.body = body;
  document.readyState = "loading";
  document.createElement = () => new Element();
  document.querySelector = selector => selector === ".app > .main" && withMain ? main : null;
  document.getElementById = id => id === "sidebar" && withSidebar ? sidebar : null;
  const window = new Element();
  window.innerHeight = 900;
  window.matchMedia = () => ({ matches: reduced });
  window.requestAnimationFrame = callback => { const id = ++nextId; frames.set(id, callback); return id; };
  const setTimeout = (callback, delay) => { const id = ++nextId; timers.set(id, { callback, at: now + delay }); return id; };
  const clearTimeout = id => timers.delete(id);
  const location = new URL("https://school.example/admin/dashboard.html");
  Object.defineProperty(window, "localStorage", { get() { throw new Error("Skeleton tentou ler dados locais."); } });
  const storageKeys = [];
  Object.defineProperty(window, "sessionStorage", {
    get() {
      if (storageUnavailable) throw new Error("Armazenamento bloqueado.");
      return {
        getItem(key) {
          storageKeys.push(key);
          return session.get(key) ?? null;
        },
        setItem(key, value) {
          storageKeys.push(key);
          if (writeBlocked) throw new Error("Gravação bloqueada.");
          session.set(key, value);
        },
      };
    },
  });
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
  const headerLayer = () => topbar.children.find(child => child.id === "at-topbar-skeleton");
  const sidebarLayer = () => sidebar.children.find(child => child.id === "at-sidebar-skeleton");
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
  return {
    root, body, main, topbar, sidebar, sidebarItems, activeLink,
    window, document, session, storageKeys, advance, frame, ready, settle, click,
    layer, headerLayer, sidebarLayer, Element,
  };
}

test("Mostra placeholders na chegada e revela o conteúdo após sua montagem", () => {
  const ui = setup();
  assert.equal(ui.root.classList.contains("at-page-loading"), true);
  ui.ready();
  assert.match(ui.layer().innerHTML, /at-skeleton-hero/);
  assert.match(ui.layer().innerHTML, /at-skeleton-table/);
  assert.match(ui.headerLayer().innerHTML, /at-skeleton-topbar-year/);
  assert.equal(ui.headerLayer().getAttribute("aria-hidden"), "true");
  assert.equal(ui.main.getAttribute("aria-busy"), "true");
  assert.equal(ui.layer().getAttribute("aria-hidden"), "true");
  ui.advance(180);
  assert.equal(ui.root.classList.contains("at-page-loading"), false);
  assert.equal(ui.main.getAttribute("aria-busy"), null);
  assert.equal(ui.headerLayer().dataset.state, "leaving");
  ui.advance(140);
  assert.equal(ui.layer(), undefined);
  assert.equal(ui.headerLayer(), undefined);
});

test("Trocar de aba mostra o desenho de destino e preserva o clique nativo", () => {
  const ui = setup();
  ui.settle();
  const event = ui.click({ page: "classes", href: "https://school.example/turmas/index.html", label: "Turmas" });
  assert.equal(event.defaultPrevented, false);
  assert.equal(ui.root.classList.contains("at-page-loading"), true);
  assert.match(ui.layer().innerHTML, /at-skeleton-catalog/);
  assert.equal(ui.headerLayer().dataset.state, "loading");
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
    assert.equal(ui.headerLayer(), undefined);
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
  assert.equal(ui.headerLayer(), undefined);
});

test("Voltar pelo histórico limpa o skeleton restaurado no cache do navegador", () => {
  const ui = setup();
  ui.settle();
  ui.click();
  ui.window.emit("pageshow", { persisted: true });
  assert.equal(ui.root.classList.contains("at-page-loading"), false);
  assert.equal(ui.layer(), undefined);
  assert.equal(ui.headerLayer(), undefined);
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
  assert.equal(ui.headerLayer(), undefined);
});

test("A preferência de acessibilidade também elimina a espera do skeleton", () => {
  const ui = setup({ accessibilityReduced: true });
  ui.ready();
  ui.advance(0);
  assert.equal(ui.root.classList.contains("at-page-loading"), false);
  assert.equal(ui.layer(), undefined);
  assert.equal(ui.headerLayer(), undefined);
  assert.equal(ui.sidebarLayer(), undefined);
});

test("Uma falha de montagem não deixa a página escondida indefinidamente", () => {
  const ui = setup({ withMain: false });
  ui.advance(6001);
  assert.equal(ui.root.classList.contains("at-page-loading"), false);
  assert.equal(ui.layer(), undefined);
  assert.equal(ui.headerLayer(), undefined);
});

test("A barra recebe os quatro grupos de placeholders sem substituir controles ou seus eventos", () => {
  const ui = setup();
  const yearControl = new ui.Element();
  yearControl.value = "2026";
  let clicks = 0;
  yearControl.addEventListener("click", () => clicks++);
  ui.topbar.append(yearControl);
  ui.ready();
  for (const name of ["year", "notification", "connection", "profile"]) {
    assert.ok(ui.headerLayer().innerHTML.includes(`at-skeleton-topbar-${name}`));
  }
  assert.equal(ui.topbar.children[0], yearControl);
  assert.equal(yearControl.value, "2026");
  ui.advance(400);
  assert.equal(ui.headerLayer(), undefined);
  assert.equal(ui.topbar.children.length, 1);
  assert.equal(ui.topbar.children[0], yearControl);
  yearControl.emit("click");
  assert.equal(clicks, 1);
});

test("Uma nova navegação durante a saída suave reutiliza a barra e cancela sua remoção anterior", () => {
  const ui = setup();
  ui.ready();
  ui.advance(150);
  const header = ui.headerLayer();
  assert.equal(header.dataset.state, "leaving");
  assert.equal(ui.sidebarLayer().dataset.state, "leaving");
  ui.click({ page: "classes" });
  assert.equal(ui.sidebarLayer(), undefined);
  assert.equal(ui.root.classList.contains("at-sidebar-loading"), false);
  ui.window.AlunoTecNavigationSkeleton.mount(ui.main);
  ui.advance(200);
  assert.equal(ui.headerLayer(), header);
  assert.equal(header.dataset.state, "loading");
  assert.equal(ui.topbar.children.filter(child => child.id === "at-topbar-skeleton").length, 1);
  assert.equal(ui.root.classList.contains("at-page-loading"), true);
  ui.advance(3500);
  assert.equal(ui.headerLayer(), undefined);
  assert.equal(ui.layer(), undefined);
});

test("Uma página sem barra superior ainda conclui o skeleton de conteúdo normalmente", () => {
  const ui = setup({ withTopbar: false });
  ui.ready();
  assert.equal(ui.headerLayer(), undefined);
  assert.equal(ui.layer().style.top, "0px");
  ui.advance(400);
  assert.equal(ui.layer(), undefined);
  assert.equal(ui.main.getAttribute("aria-busy"), null);
  assert.equal(ui.root.classList.contains("at-page-loading"), false);
});

test("A primeira abertura cobre a lateral sem substituir itens, eventos ou estado anterior", () => {
  const ui = setup({ sidebarBusy: "false" });
  let clicks = 0;
  ui.activeLink.addEventListener("click", () => clicks++);
  assert.equal(ui.root.classList.contains("at-sidebar-loading"), true);
  ui.ready();
  const skeleton = ui.sidebarLayer();
  assert.equal(skeleton.getAttribute("aria-hidden"), "true");
  assert.equal(ui.sidebar.getAttribute("aria-busy"), "true");
  assert.equal((skeleton.innerHTML.match(/class="at-skeleton-sidebar-row"/g) || []).length, 3);
  assert.equal((skeleton.innerHTML.match(/class="at-skeleton-sidebar-heading"/g) || []).length, 1);
  assert.equal((skeleton.innerHTML.match(/class="at-skeleton-sidebar-separator"/g) || []).length, 1);
  assert.equal(ui.session.get("alunotec_sidebar_intro_v1"), "1");
  assert.deepEqual([...new Set(ui.storageKeys)], ["alunotec_sidebar_intro_v1"]);
  ui.advance(180);
  assert.equal(ui.root.classList.contains("at-sidebar-loading"), false);
  assert.equal(ui.sidebar.getAttribute("aria-busy"), "false");
  assert.equal(skeleton.dataset.state, "leaving");
  ui.advance(140);
  assert.equal(ui.sidebarLayer(), undefined);
  assert.deepEqual(ui.sidebar.children, ui.sidebarItems);
  ui.activeLink.emit("click");
  assert.equal(clicks, 1);
  assert.equal(ui.activeLink.getAttribute("aria-current"), "page");
});

test("Navegar ou atualizar na mesma sessão mantém a lateral disponível; nova sessão tem a apresentação", () => {
  const session = new Map([["outro_estado_visual", "preservado"]]);
  const initial = setup({ session });
  initial.settle();
  initial.click();
  assert.equal(initial.sidebarLayer(), undefined);
  const destination = setup({ session });
  assert.equal(destination.root.classList.contains("at-sidebar-loading"), false);
  destination.ready();
  assert.equal(destination.sidebarLayer(), undefined);
  assert.ok(destination.layer());
  assert.ok(destination.headerLayer());
  destination.advance(400);
  const reload = setup({ session });
  reload.ready();
  assert.equal(reload.sidebarLayer(), undefined);
  assert.equal(session.get("outro_estado_visual"), "preservado");
  const freshSession = setup();
  freshSession.ready();
  assert.ok(freshSession.sidebarLayer());
});

test("Bloquear a leitura ou a gravação da marca visual não bloqueia o menu nem o conteúdo", () => {
  for (const options of [{ storageUnavailable: true }, { writeBlocked: true }]) {
    const ui = setup(options);
    ui.ready();
    assert.equal(ui.sidebarLayer(), undefined);
    assert.equal(ui.sidebar.getAttribute("aria-busy"), null);
    assert.equal(ui.root.classList.contains("at-sidebar-loading"), false);
    ui.advance(400);
    assert.equal(ui.root.classList.contains("at-page-loading"), false);
    const event = ui.click();
    assert.equal(event.defaultPrevented, false);
    assert.ok(ui.layer());
    assert.equal(ui.sidebarLayer(), undefined);
  }
});

test("A seleção de destino é temporária e se desfaz após cancelamento ou retorno pelo histórico", () => {
  for (const restore of [ui => ui.advance(3501), ui => ui.window.emit("pageshow", { persisted: true })]) {
    const ui = setup();
    ui.settle();
    const event = ui.click();
    assert.equal(event.target.classList.contains("at-nav-pending"), true);
    assert.equal(ui.sidebar.classList.contains("at-nav-switching"), true);
    assert.equal(event.target.getAttribute("aria-current"), null);
    assert.equal(ui.activeLink.classList.contains("active"), true);
    assert.equal(ui.activeLink.getAttribute("aria-current"), "page");
    restore(ui);
    assert.equal(event.target.classList.contains("at-nav-pending"), false);
    assert.equal(ui.sidebar.classList.contains("at-nav-switching"), false);
    assert.equal(ui.activeLink.classList.contains("active"), true);
    assert.equal(ui.activeLink.getAttribute("aria-current"), "page");
    assert.equal(ui.root.classList.contains("at-sidebar-loading"), false);
  }
});

test("Cliques rápidos mudam só o destaque temporário e encerram a apresentação inicial", () => {
  const ui = setup();
  ui.ready();
  const first = ui.click({ page: "classes" });
  const second = ui.click({ page: "institution", href: "https://school.example/inst/inst.html" });
  assert.equal(first.target.classList.contains("at-nav-pending"), false);
  assert.equal(second.target.classList.contains("at-nav-pending"), true);
  assert.equal(ui.sidebarLayer(), undefined);
  assert.deepEqual(ui.sidebar.children, ui.sidebarItems);
  assert.equal(ui.sidebar.getAttribute("aria-busy"), null);
  assert.equal(ui.root.classList.contains("at-sidebar-loading"), false);
  ui.advance(3501);
  assert.equal(second.target.classList.contains("at-nav-pending"), false);
  assert.equal(ui.sidebar.classList.contains("at-nav-switching"), false);
});

test("Ausência da lateral, falha inicial ou movimento reduzido não deixam cobertura residual", () => {
  for (const options of [{ withSidebar: false }, { withMain: false }, { reduced: true }]) {
    const ui = setup(options);
    ui.ready();
    ui.advance(options.reduced ? 0 : 6001);
    assert.equal(ui.sidebarLayer(), undefined);
    assert.equal(ui.root.classList.contains("at-sidebar-loading"), false);
    assert.equal(ui.sidebar.getAttribute("aria-busy"), null);
  }
  const stalled = setup();
  stalled.window.AlunoTecNavigationSkeleton.mount(stalled.main);
  assert.ok(stalled.sidebarLayer());
  stalled.advance(6001);
  assert.equal(stalled.sidebarLayer(), undefined);
  assert.equal(stalled.root.classList.contains("at-sidebar-loading"), false);
  assert.equal(stalled.sidebar.getAttribute("aria-busy"), null);
});
