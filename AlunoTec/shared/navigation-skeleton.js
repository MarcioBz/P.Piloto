/* ==========================================================
   TRANSIÇÃO ENTRE ABAS
   Apresenta blocos de carregamento apenas na área de conteúdo.
   Os links continuam usando a navegação normal do navegador.
========================================================== */
(() => {
  "use strict";

  const root = document.documentElement;
  const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  const minimumVisible = () => reducedMotion() ? 0 : 180;
  const catalogPages = new Set(["classes", "electives", "enrollment", "teacher"]);
  const formPages = new Set(["institution", "settings"]);
  let main = null;
  let layer = null;
  let announcement = null;
  let previousBusy = null;
  let phase = "boot";
  let shownAt = Date.now();
  let sequence = 0;
  let watchdog;
  let finishTimer;
  let removeTimer;

  // Este arquivo é carregado no head das páginas internas. A classe evita
  // mostrar o conteúdo anterior à montagem do shell, sem alterar seu espaço.
  root.classList.add("at-page-loading");

  function placeholder(className = "") {
    return `<span class="at-skeleton-block ${className}"></span>`;
  }

  function panelFor(page) {
    if (catalogPages.has(page)) {
      return `<div class="at-skeleton-catalog">${Array.from({ length: 6 }, () => `
        <div class="at-skeleton-card">
          ${placeholder("at-skeleton-icon")}
          <div class="at-skeleton-copy">${placeholder("at-skeleton-line")}${placeholder("at-skeleton-line short")}</div>
        </div>`).join("")}</div>`;
    }
    if (formPages.has(page)) {
      return `<div class="at-skeleton-form">${Array.from({ length: 8 }, () => `
        <div>${placeholder("at-skeleton-line short")}${placeholder("at-skeleton-input")}</div>`).join("")}</div>`;
    }
    if (page === "dashboard" || page === "reports") {
      return `<div class="at-skeleton-charts">${Array.from({ length: 2 }, () => `
        <div class="at-skeleton-chart">${placeholder("at-skeleton-line short")}
          <div class="at-skeleton-bars">${[44, 72, 56, 90, 67, 81].map(height => `<span class="at-skeleton-block" style="height:${height}%"></span>`).join("")}</div>
        </div>`).join("")}</div>`;
    }
    return `<div class="at-skeleton-table">${Array.from({ length: 6 }, () => `
      <div class="at-skeleton-table-row">${Array.from({ length: 5 }, () => placeholder("at-skeleton-line")).join("")}</div>`).join("")}</div>`;
  }

  function createLayer(page) {
    if (!layer) {
      layer = document.createElement("div");
      layer.id = "at-navigation-skeleton";
      layer.className = "at-navigation-skeleton";
      layer.setAttribute("aria-hidden", "true");
      document.body.append(layer);
    }
    layer.dataset.state = "loading";
    layer.innerHTML = `
      <div class="at-skeleton-page">
        <div class="at-skeleton-hero">
          ${placeholder("at-skeleton-hero-icon")}
          <div class="at-skeleton-hero-copy">${placeholder("at-skeleton-title")}${placeholder("at-skeleton-line")}${placeholder("at-skeleton-line short")}</div>
        </div>
        <div class="at-skeleton-metrics">${Array.from({ length: 4 }, () => `
          <div class="at-skeleton-metric">${placeholder("at-skeleton-icon")}
            <div class="at-skeleton-copy">${placeholder("at-skeleton-line")}${placeholder("at-skeleton-number")}</div>
          </div>`).join("")}</div>
        <div class="at-skeleton-panel">
          <div class="at-skeleton-toolbar">${placeholder("at-skeleton-section-title")}${placeholder("at-skeleton-filter")}</div>
          ${panelFor(page)}
        </div>
      </div>`;
  }

  function positionLayer() {
    if (!layer || !main) return;
    const bounds = main.getBoundingClientRect();
    const topbar = main.querySelector(":scope > .topbar");
    const bottom = topbar?.getBoundingClientRect().bottom || 0;
    // A barra existente pode estar fora da tela após a rolagem. O efeito
    // acompanha a área disponível sem mudar sua posição ou comportamento.
    layer.style.left = `${Math.max(0, bounds.left)}px`;
    layer.style.top = `${Math.max(0, Math.min(window.innerHeight, bottom))}px`;
  }

  function setAnnouncement(message) {
    if (!announcement) {
      announcement = document.createElement("div");
      announcement.className = "at-skeleton-announcement";
      announcement.setAttribute("role", "status");
      announcement.setAttribute("aria-live", "polite");
      document.body.append(announcement);
    }
    announcement.textContent = message;
  }

  function finish(immediate = false) {
    clearTimeout(watchdog);
    clearTimeout(finishTimer);
    clearTimeout(removeTimer);
    sequence++;
    phase = "idle";
    root.classList.remove("at-page-loading");
    if (main) {
      if (previousBusy === null) main.removeAttribute("aria-busy");
      else main.setAttribute("aria-busy", previousBusy);
    }
    if (layer) {
      const leavingLayer = layer;
      const remove = () => {
        leavingLayer.remove();
        if (layer === leavingLayer) layer = null;
      };
      if (immediate || reducedMotion()) remove();
      else {
        layer.dataset.state = "leaving";
        removeTimer = setTimeout(remove, 140);
      }
    }
    if (announcement) announcement.textContent = "Área carregada.";
  }

  function start(page, label, nextPhase) {
    if (!main) return;
    clearTimeout(watchdog);
    clearTimeout(finishTimer);
    clearTimeout(removeTimer);
    if (phase === "idle" || phase === "boot") previousBusy = main.getAttribute("aria-busy");
    phase = nextPhase;
    shownAt = Date.now();
    sequence++;
    createLayer(page);
    positionLayer();
    main.setAttribute("aria-busy", "true");
    root.classList.add("at-page-loading");
    setAnnouncement(label ? `Carregando ${label}…` : "Carregando área…");
    // Se a navegação for cancelada pelo usuário ou falhar, libera a tela.
    watchdog = setTimeout(() => finish(true), nextPhase === "outgoing" ? 3500 : 6000);
  }

  function mount(candidate) {
    main ||= candidate || document.querySelector(".app > .main");
    if (!main) return;
    if (phase === "boot") start(document.body.dataset.appPage, "", "incoming");
  }

  function ready() {
    mount();
    if (!main) {
      finish(true);
      return;
    }
    const current = sequence;
    // Aguarda os listeners iniciais de DOMContentLoaded. Dois quadros
    // permitem aplicar o layout antes da revelação do conteúdo.
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (phase !== "incoming" || current !== sequence) return;
        const remaining = Math.max(0, minimumVisible() - (Date.now() - shownAt));
        finishTimer = setTimeout(() => {
          if (phase === "incoming" && current === sequence) finish();
        }, remaining);
      });
    });
  }

  document.addEventListener("click", event => {
    if (event.defaultPrevented || (event.button != null && event.button !== 0) ||
      event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.(".sidebar-nav a.nav-link");
    if (!link || !link.closest("#sidebar") || link.hasAttribute("download") ||
      (link.target && link.target.toLowerCase() !== "_self")) return;
    let destination;
    try { destination = new URL(link.href, location.href); }
    catch { return; }
    if (!["http:", "https:", "file:"].includes(destination.protocol) ||
      destination.origin !== location.origin ||
      (destination.pathname === location.pathname && destination.search === location.search)) return;
    mount();
    start(link.dataset.appPageLink || "", link.textContent.trim(), "outgoing");
    // O clique não é cancelado: histórico, novas abas e beforeunload seguem nativos.
  });

  window.addEventListener("resize", positionLayer, { passive: true });
  window.addEventListener("scroll", positionLayer, { passive: true });
  window.addEventListener("pageshow", event => {
    if (event.persisted) finish(true);
  });
  // Mesmo se outro script falhar antes da montagem, o conteúdo não fica oculto.
  watchdog = setTimeout(() => finish(true), 6000);
  window.AlunoTecNavigationSkeleton = Object.freeze({ mount });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready, { once: true });
  else ready();
})();
