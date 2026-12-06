/* ==========================================================
   TRANSIÇÃO ENTRE ABAS
   Apresenta blocos no conteúdo e na barra superior; a lateral só na abertura.
   Os links continuam usando a navegação normal do navegador.
========================================================== */
(() => {
  "use strict";

  const root = document.documentElement;
  // reducedMotion: Executa reduced motion.
  const reducedMotion = () => root.dataset.atReducedMotion === "true" ||
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  // minimumVisible: Executa minimum visible.
  const minimumVisible = () => reducedMotion() ? 0 : 180;
  const catalogPages = new Set(["classes", "electives", "enrollment", "teacher"]);
  const formPages = new Set(["institution", "settings"]);
  const sidebarIntroKey = "alunotec_sidebar_intro_v1";
  let main = null;
  let layer = null;
  let topbarLayer = null;
  let sidebarLayer = null;
  let sidebarHost = null;
  let previousSidebarBusy = null;
  let sidebarIntroNeeded = false;
  let pendingLink = null;
  let pendingSidebar = null;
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

  // A única informação consultada é uma marca visual da sessão desta aba.
  // Se o navegador bloquear esse armazenamento, a lateral segue disponível.
  try {
    sidebarIntroNeeded = window.sessionStorage.getItem(sidebarIntroKey) !== "1";
  } catch {
    sidebarIntroNeeded = false;
  }
  if (sidebarIntroNeeded) root.classList.add("at-sidebar-loading");

  // placeholder: Executa placeholder.
  function placeholder(className = "") {
    return `<span class="at-skeleton-block ${className}"></span>`;
  }

  // panelFor: Executa painel for.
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

  // createLayer: Cria layer.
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

  // createTopbarLayer: Cria topbar layer.
  function createTopbarLayer() {
    const topbar = main?.querySelector(":scope > .topbar");
    if (!topbar) return;
    if (!topbarLayer) {
      topbarLayer = document.createElement("div");
      topbarLayer.id = "at-topbar-skeleton";
      topbarLayer.className = "at-topbar-skeleton";
      topbarLayer.setAttribute("aria-hidden", "true");
      // O desenho é temporário: os controles reais não são substituídos.
      topbarLayer.innerHTML = `
        <div class="at-skeleton-topbar-left">
          ${placeholder("at-skeleton-topbar-mobile-menu")}
          <div class="at-skeleton-topbar-year">
            ${placeholder("at-skeleton-topbar-year-icon")}
            <div class="at-skeleton-topbar-copy">
              ${placeholder("at-skeleton-topbar-year-label")}
              ${placeholder("at-skeleton-topbar-year-value")}
            </div>
            ${placeholder("at-skeleton-topbar-menu")}
          </div>
        </div>
        <div class="at-skeleton-topbar-right">
          ${placeholder("at-skeleton-topbar-notification")}
          <div class="at-skeleton-topbar-connection">
            ${placeholder("at-skeleton-topbar-connection-icon")}
            <div class="at-skeleton-topbar-copy">
              ${placeholder("at-skeleton-topbar-status")}
              ${placeholder("at-skeleton-topbar-detail")}
            </div>
          </div>
          <div class="at-skeleton-topbar-profile">
            ${placeholder("at-skeleton-topbar-avatar")}
            <div class="at-skeleton-topbar-copy at-skeleton-topbar-name">
              ${placeholder("at-skeleton-topbar-status")}
              ${placeholder("at-skeleton-topbar-detail")}
            </div>
            ${placeholder("at-skeleton-topbar-menu")}
          </div>
        </div>`;
      topbar.append(topbarLayer);
    }
    topbarLayer.dataset.state = "loading";
  }

  // createSidebarLayer: Cria sidebar layer.
  function createSidebarLayer() {
    if (!sidebarIntroNeeded) return;
    const sidebar = document.getElementById("sidebar");
    if (!sidebar) return;
    sidebarIntroNeeded = false;
    try {
      window.sessionStorage.setItem(sidebarIntroKey, "1");
    } catch {
      root.classList.remove("at-sidebar-loading");
      return;
    }

    sidebarHost = sidebar;
    previousSidebarBusy = sidebar.getAttribute("aria-busy");
    sidebar.setAttribute("aria-busy", "true");
    sidebarLayer = document.createElement("div");
    sidebarLayer.id = "at-sidebar-skeleton";
    sidebarLayer.className = "at-sidebar-skeleton";
    sidebarLayer.dataset.state = "loading";
    sidebarLayer.setAttribute("aria-hidden", "true");

    // Espelha apenas a quantidade e os tipos de linhas do menu permitido.
    // Nenhum nome, destino, permissão ou controle real é copiado ou alterado.
    const rows = Array.from(sidebar.querySelectorAll(
      ".sidebar-nav > .nav-link, .sidebar-nav > .nav-title, .sidebar-nav > .nav-separator"
    )).map(item => {
      if (item.classList.contains("nav-separator")) {
        return '<div class="at-skeleton-sidebar-separator"></div>';
      }
      if (item.classList.contains("nav-title")) {
        return `<div class="at-skeleton-sidebar-heading">${placeholder("at-skeleton-sidebar-label")}</div>`;
      }
      return `<div class="at-skeleton-sidebar-row">
        ${placeholder("at-skeleton-sidebar-icon")}
        ${placeholder("at-skeleton-sidebar-text")}
      </div>`;
    }).join("");
    sidebarLayer.innerHTML = `
      <div class="at-skeleton-sidebar-brand">${placeholder("at-skeleton-sidebar-logo")}</div>
      <div class="at-skeleton-sidebar-nav">${rows}</div>
      <div class="at-skeleton-sidebar-footer">
        ${placeholder("at-skeleton-sidebar-text")}
        ${placeholder("at-skeleton-sidebar-label")}
      </div>`;
    sidebar.append(sidebarLayer);
    root.classList.add("at-sidebar-loading");
  }

  // revealSidebar: Executa reveal sidebar.
  function revealSidebar() {
    root.classList.remove("at-sidebar-loading");
    if (!sidebarHost) return;
    if (previousSidebarBusy === null) sidebarHost.removeAttribute("aria-busy");
    else sidebarHost.setAttribute("aria-busy", previousSidebarBusy);
    sidebarHost = null;
    previousSidebarBusy = null;
  }

  // removeSidebarLayer: Remove sidebar layer.
  function removeSidebarLayer() {
    revealSidebar();
    sidebarLayer?.remove();
    sidebarLayer = null;
  }

  // clearPendingSelection: Limpa pending selection.
  function clearPendingSelection() {
    pendingLink?.classList.remove("at-nav-pending");
    pendingSidebar?.classList.remove("at-nav-switching");
    pendingLink = null;
    pendingSidebar = null;
  }

  // setPendingSelection: Define pending selection.
  function setPendingSelection(link) {
    clearPendingSelection();
    pendingLink = link;
    pendingSidebar = link.closest("#sidebar");
    // O destaque é temporário. A página atual e aria-current ficam intactos
    // para poder restaurar o menu se a navegação for cancelada.
    pendingLink.classList.add("at-nav-pending");
    pendingSidebar?.classList.add("at-nav-switching");
  }

  // positionLayer: Executa position layer.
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

  // setAnnouncement: Define announcement.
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

  // finish: Executa finish.
  function finish(immediate = false) {
    clearTimeout(watchdog);
    clearTimeout(finishTimer);
    clearTimeout(removeTimer);
    sequence++;
    phase = "idle";
    root.classList.remove("at-page-loading");
    revealSidebar();
    clearPendingSelection();
    if (main) {
      if (previousBusy === null) main.removeAttribute("aria-busy");
      else main.setAttribute("aria-busy", previousBusy);
    }
    if (layer || topbarLayer || sidebarLayer) {
      const leavingLayer = layer;
      const leavingTopbar = topbarLayer;
      const leavingSidebar = sidebarLayer;
      // remove: Remove a etapa correspondente.
      const remove = () => {
        leavingLayer?.remove();
        leavingTopbar?.remove();
        leavingSidebar?.remove();
        if (layer === leavingLayer) layer = null;
        if (topbarLayer === leavingTopbar) topbarLayer = null;
        if (sidebarLayer === leavingSidebar) sidebarLayer = null;
      };
      if (immediate || reducedMotion()) remove();
      else {
        if (leavingLayer) leavingLayer.dataset.state = "leaving";
        if (leavingTopbar) leavingTopbar.dataset.state = "leaving";
        if (leavingSidebar) leavingSidebar.dataset.state = "leaving";
        removeTimer = setTimeout(remove, 140);
      }
    }
    if (announcement) announcement.textContent = "Área carregada.";
  }

  // start: Executa start.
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
    createTopbarLayer();
    if (nextPhase === "incoming") createSidebarLayer();
    else removeSidebarLayer();
    positionLayer();
    main.setAttribute("aria-busy", "true");
    root.classList.add("at-page-loading");
    setAnnouncement(label ? `Carregando ${label}…` : "Carregando área…");
    // Se a navegação for cancelada pelo usuário ou falhar, libera a tela.
    watchdog = setTimeout(() => finish(true), nextPhase === "outgoing" ? 3500 : 6000);
  }

  // mount: Executa mount.
  function mount(candidate) {
    main ||= candidate || document.querySelector(".app > .main");
    if (!main) return;
    if (phase === "boot") start(document.body.dataset.skeletonPage || document.body.dataset.appPage, "", "incoming");
  }

  // ready: Executa ready.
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
    if (!main) return;
    setPendingSelection(link);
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
