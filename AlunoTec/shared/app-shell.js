/* ==========================================================
   ALUNOTEC | ESTRUTURA COMPARTILHADA
   Monta uma única navegação para todas as páginas internas e
   conecta os controles globais sem repetir lógica por página.
========================================================== */
(() => {
  "use strict";

  const page = document.body.dataset.appPage;
  if (!page) return;
  const permissions = window.AlunoTecPermissions;
  const currentRole = window.AlunoTecAccess?.session()?.role || "";
  const currentPage = permissions?.logicalPage(page, location.search) || page;

  const pages = [
    {
      id: "dashboard",
      label: "Início",
      href: "admin/dashboard.html",
      icon: "home",
    },
    {
      id: "frequency",
      label: "Frequência",
      href: "frequencia/frequencia.html",
      icon: "calendar",
    },
    {
      id: "students",
      label: "Alunos",
      href: "aluno/aluno.html",
      icon: "users",
    },
    { id: "classes", label: "Turmas", href: "turmas/index.html", icon: "book" },
    {
      id: "reports",
      label: "Relatórios",
      href: "relat/relat.html",
      icon: "chart",
    },
    {
      id: "electives",
      label: "Eletivas",
      href: "eletivas/eletivas.html",
      icon: "capelo",
      group: "PROFESSORES",
    },
    {
      id: "enrollment",
      label: "Matrícula",
      href: "matricula/matricula.html",
      icon: "enrollment",
      group: "ADMINISTRAÇÃO",
    },
    {
      id: "institution",
      label: "Instituição",
      href: "inst/inst.html",
      icon: "building",
      group: "ADMINISTRAÇÃO",
    },
    {
      id: "teachers",
      label: "Professores",
      href: "config/config.html",
      icon: "teacher",
      group: "ADMINISTRAÇÃO",
    },
  ];

  const icons = {
    home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
    calendar:
      '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    // Ficha de cadastro para identificar a entrada de Matrícula no menu.
    enrollment:
      '<path d="M9 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3"/>' +
      '<rect x="9" y="2" width="6" height="4" rx="1"/>' +
      '<circle cx="12" cy="11" r="2"/>' +
      '<path d="M8 18v-1a4 4 0 0 1 8 0v1"/>',
    users:
      '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    teacher:
      '<rect x="3" y="3" width="18" height="13" rx="2"/><path d="M2 16h20M8 16l-3 5M16 16l3 5M7 7h7M7 10h4"/><rect x="14" y="12" width="4" height="2" rx=".5"/>',
    book: '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 4.5v17M8 6h8M8 10h8"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    capelo: '<path d="m2 9 10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5M22 9v7"/>',
    building:
      '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 21v-4h6v4M8 7h2M14 7h2M8 11h2M14 11h2"/>',
    settings:
      '<path d="M4 6h5m4 0h7M4 12h9m4 0h3M4 18h2m4 0h10"/><circle cx="11" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    chevron: '<path d="m7 10 5 5 5-5"/>',
    calendarSmall:
      '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
    wifi: '<path d="M5 9a11 11 0 0 1 14 0M8 12a6.5 6.5 0 0 1 8 0M11 15a2 2 0 0 1 2 0M12 19h.01"/>',
    switch: '<path d="M4 7h15m-4-4 4 4-4 4M20 17H5m4-4-4 4 4 4"/>',
    logout: '<path d="M10 17l5-5-5-5M15 12H3M21 3v18"/>',
    support:
      '<path d="M4 13v-2a8 8 0 0 1 16 0v2M4 13h3v6H5a2 2 0 0 1-2-2v-2a2 2 0 0 1 1-2ZM20 13h-3v6h2a2 2 0 0 0 2-2v-2a2 2 0 0 0-1-2ZM17 19a5 5 0 0 1-5 3h-1"/>',
    /* Símbolos exclusivos dos indicadores; não substituem os da navegação. */
    "metric-students":
      '<circle cx="9" cy="8" r="3.25" fill="currentColor" opacity=".12" stroke="none"/>' +
      '<circle cx="9" cy="8" r="3.25"/><path d="M3 21v-2.5a6 6 0 0 1 12 0V21M17 5a3 3 0 0 1 0 6M18 15a4 4 0 0 1 4 4v2"/>',
    "metric-present":
      '<rect x="3" y="5" width="18" height="5" rx="2" fill="currentColor" opacity=".12" stroke="none"/>' +
      '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18m-13 5 3 3 5-5"/>',
    "metric-absent":
      '<rect x="3" y="5" width="18" height="5" rx="2" fill="currentColor" opacity=".12" stroke="none"/>' +
      '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18m-12 4 6 5m0-5-6 5"/>',
    "metric-rate":
      '<path d="M4.93 19.07a10 10 0 1 1 14.14 0L12 13Z" fill="currentColor" opacity=".08" stroke="none"/>' +
      '<path d="M4.93 19.07a10 10 0 1 1 14.14 0M5 12h2M7 6l1.5 1.5M12 3v2M17 6l-1.5 1.5M19 12h2M8 20h8M13 12l4-4"/><circle cx="12" cy="13" r="1.5"/>',
    "metric-justified":
      '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z" fill="currentColor" opacity=".08" stroke="none"/>' +
      '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9ZM14 3v6h6M8 8h2m-2 8 2.5 2.5 5-5"/>',
    "metric-classes":
      '<rect x="4" y="6" width="14" height="15" rx="2" fill="currentColor" opacity=".1" stroke="none"/>' +
      '<rect x="4" y="6" width="14" height="15" rx="2"/><path d="M8 3h11a2 2 0 0 1 2 2v12M8 10h6M8 14h6M8 18h3"/>',
    "metric-base-students":
      '<rect x="4" y="3" width="16" height="18" rx="2" fill="currentColor" opacity=".08" stroke="none"/>' +
      '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="9" r="2.5"/><path d="M8 17a4 4 0 0 1 8 0M4 18h2"/>',
    "metric-elective-students":
      '<path d="m2 6 10-4 10 4-10 4Z" fill="currentColor" opacity=".14" stroke="none"/>' +
      '<path d="m2 6 10-4 10 4-10 4ZM7 8.5V12a5 5 0 0 0 10 0V8.5M22 6v6M4 22v-2a4 4 0 0 1 4-4M20 22v-2a4 4 0 0 0-4-4"/>',
    "metric-electives":
      '<path d="m2 8 10-5 10 5-10 5Z" fill="currentColor" opacity=".14" stroke="none"/>' +
      '<path d="m2 8 10-5 10 5-10 5ZM6 10v6c3 3 9 3 12 0v-6M22 8v8"/><circle cx="22" cy="18" r="1" fill="currentColor" stroke="none"/>',
    "metric-active":
      '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z" fill="currentColor" opacity=".1" stroke="none"/>' +
      '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Zm-4 9 3 3 5-6"/>',
    "metric-inactive":
      '<circle cx="8" cy="7" r="3" fill="currentColor" opacity=".12" stroke="none"/>' +
      '<circle cx="8" cy="7" r="3"/><path d="M2 21v-2a6 6 0 0 1 10-4.5"/><circle cx="18" cy="17" r="4"/><path d="M16 17h4"/>',
    "metric-transfer":
      '<path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4"/><circle cx="4" cy="8" r="1" fill="currentColor" stroke="none"/><circle cx="20" cy="16" r="1" fill="currentColor" stroke="none"/>',
    "metric-teachers":
      '<rect x="3" y="3" width="18" height="13" rx="2" fill="currentColor" opacity=".1" stroke="none"/>' +
      '<rect x="3" y="3" width="18" height="13" rx="2"/><path d="M2 16h20M8 16l-3 5M16 16l3 5M7 7h8M7 10h5"/><rect x="15" y="12" width="3" height="2" rx=".5"/>',
    "metric-subjects":
      '<path d="M12 5C9 3 6 3 3 4v15c3-1 6-1 9 1Z" fill="currentColor" opacity=".1" stroke="none"/>' +
      '<path d="M12 5C9 3 6 3 3 4v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1Zm0 0v15M6 8h3M6 12h3M15 8h3M15 12h3"/>',
    "metric-campus":
      '<path d="m3 10 9-7 9 7Z" fill="currentColor" opacity=".14" stroke="none"/>' +
      '<path d="m3 10 9-7 9 7M5 9v12h14V9M2 21h20M10 21v-5h4v5M8 12h.01M16 12h.01"/>',
    "metric-linked":
      '<path d="M10 13a5 5 0 0 0 7 .5l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7-.5l-3 3a5 5 0 0 0 7 7l2-2"/>',
    "metric-waiting":
      '<circle cx="12" cy="12" r="9" fill="currentColor" opacity=".08" stroke="none"/>' +
      '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2M12 3v1M21 12h-1M12 21v-1M3 12h1"/>',
    "metric-calendar":
      '<rect x="3" y="5" width="18" height="5" rx="2" fill="currentColor" opacity=".12" stroke="none"/>' +
      '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/>',
  };

  // icon: Executa icon.
  function icon(name, className = "") {
    const classes = ["at-icon", className].filter(Boolean).join(" ");
    return `<svg class="${classes}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#at-icon-${name}"></use></svg>`;
  }

  /* ==========================================================
     BIBLIOTECA DE ÍCONES COMPARTILHADA
     Registra uma única coleção SVG para o menu, o topbar e os indicadores comuns.
  ========================================================== */
  // installIconLibrary: Executa install icon library.
  function installIconLibrary() {
    const namespace = "http://www.w3.org/2000/svg";
    const sprite = document.createElementNS(namespace, "svg");
    sprite.id = "atIconLibrary";
    sprite.classList.add("at-icon-library");
    sprite.setAttribute("aria-hidden", "true");
    sprite.setAttribute("focusable", "false");

    Object.entries(icons).forEach(([name, paths]) => {
      const symbol = document.createElementNS(namespace, "symbol");
      symbol.id = `at-icon-${name}`;
      symbol.setAttribute("viewBox", "0 0 24 24");
      symbol.innerHTML = paths;
      sprite.append(symbol);
    });

    document.body.prepend(sprite);
  }

  installIconLibrary();

  // createSidebar: Cria sidebar.
  function createSidebar() {
    const sidebar = document.createElement("aside");
    sidebar.className = "sidebar";
    sidebar.id = "sidebar";
    sidebar.setAttribute("aria-label", "Menu principal");

    const links = [];
    let currentGroup = "";
    pages.forEach((item) => {
      if (permissions && !permissions.canView(currentRole, item.id)) return;
      if (permissions?.role(currentRole) === "PROFESSOR") {
        item = { ...item, href: permissions.routeFor(currentRole, item.id) };
      }
      if (item.group && item.group !== currentGroup) {
        if (currentGroup)
          links.push('<div class="nav-separator" aria-hidden="true"></div>');
        links.push(`<p class="nav-title">${item.group}</p>`);
        currentGroup = item.group;
      }
      const active = item.id === currentPage;
      links.push(
        `<a class="nav-link${active ? " active" : ""}" data-app-page-link="${item.id}" href="../${item.href}"${active ? ' aria-current="page"' : ""}>${icon(item.icon)}<span>${item.label}</span></a>`,
      );
    });

    sidebar.innerHTML = `
      <!-- =====================================================
           MARCA E FECHAMENTO
           Mantém o logotipo e o controle de saída do menu móvel.
      ===================================================== -->
      <div class="sidebar-brand">
        <a href="../${permissions?.routeFor(currentRole, "dashboard") || "admin/dashboard.html"}" class="sidebar-logo-link" aria-label="Ir para o início do AlunoTec">
          <img src="../assets/images/logo-alunotec1.png" alt="AlunoTec">
        </a>
        <button class="sidebar-close" id="sidebarClose" type="button" aria-label="Fechar menu"></button>
      </div>

      <!-- =====================================================
           LINKS DE NAVEGAÇÃO
           Destaca a página atual e aponta para as demais áreas do sistema.
      ===================================================== -->
      <nav class="sidebar-nav" aria-label="Navegação principal">${links.join("")}</nav>

      <!-- =====================================================
           SUPORTE E RODAPÉ
           Mantém suporte, direitos e créditos do projeto em todas as páginas.
      ===================================================== -->
      <div class="sidebar-bottom">
        <button class="support-card" type="button">
          ${icon("support")}
          <span><strong>Suporte</strong><small>Precisa de ajuda?</small></span>
        </button>
        <footer class="sidebar-footer">
          <strong>AlunoTec • <span id="footerYear" data-school-year>${new Date().getFullYear()}</span></strong>
          <span>Todos os direitos reservados.</span>
          <div class="sidebar-footer-credits" aria-label="Créditos do projeto">
            <span><strong>Criador:</strong> Márcio Bezerra</span>
            <span><strong>Colaboradores:</strong><br>Estevan Martins<br>Mateus Ferreira</span>
          </div>
        </footer>
      </div>`;

    return sidebar;
  }

  // createTopbar: Cria topbar.
  function createTopbar() {
    const header = document.createElement("header");
    header.className = "topbar";
    header.innerHTML = `
      <!-- =====================================================
           LADO ESQUERDO
           Abre o menu no celular e permite escolher o ano letivo global.
      ===================================================== -->
      <div class="topbar-left">
        <button class="menu-button" id="menuButton" type="button" aria-label="Abrir menu" aria-expanded="false" aria-controls="sidebar">
          ${icon("menu")}
        </button>
        <div class="year-custom-select" id="yearDropdown">
          <button class="custom-select-trigger" id="yearPickerButton" type="button" aria-haspopup="listbox" aria-expanded="false" aria-controls="yearMenu">
            <span class="custom-select-icon">${icon("calendarSmall")}</span>
            <span class="custom-select-content"><small>Ano letivo</small><strong id="selectedYear">${new Date().getFullYear()}</strong></span>
            ${icon("menu", "custom-select-menu-icon")}
          </button>
          <div class="custom-select-menu" id="yearMenu" role="listbox" hidden></div>
          <input type="hidden" id="yearSelect" value="${new Date().getFullYear()}">
          ${page === "students" ? '<div class="shell-year-compat" hidden><select id="yearFilter" aria-label="Ano letivo dos alunos"></select></div>' : ""}
        </div>
      </div>

      <!-- =====================================================
           LADO DIREITO
           Reúne avisos, estado da conexão e ações do perfil.
      ===================================================== -->
      <div class="topbar-right">
        <button class="activity-bell" id="activityBell" type="button" aria-label="Notificações" aria-expanded="false">
          ${icon("bell")}
          <span class="activity-bell-count" id="activityBellCount" hidden>0</span>
        </button>
        <button class="connection" id="connectionStatus" type="button" aria-label="Verificar conexão com a internet">
          ${icon("wifi")}
          <span><strong id="connectionTitle">Verificando</strong><small id="connectionSubtitle">Verificando acesso à internet…</small></span>
        </button>
        <div class="profile">
          <button class="profile-button" id="profileButton" type="button" aria-expanded="false" aria-controls="profileDropdown">
            <span class="avatar">A</span>
            <span class="profile-text"><strong>Administrador</strong><small>Administração</small></span>
            ${icon("menu", "profile-menu-icon")}
          </button>
          <div class="profile-dropdown" id="profileDropdown">
            <div class="dropdown-profile">
              <span class="avatar">A</span>
              <div><strong>Administrador</strong><small>Administração</small></div>
            </div>
            <div class="dropdown-divider"></div>
            ${(!permissions || permissions.canView(currentRole, "settings")) ? `<a class="at-backup-menu-link" href="../config/backup.html">${icon("settings")}<span>Dados e cópia de segurança</span></a>` : ""}
            <button id="switchAccount" type="button">${icon("switch")}<span>Trocar de conta</span></button>
            <div class="dropdown-divider"></div>
            <button class="logout" id="logoutButton" type="button">${icon("logout")}<span>Sair</span></button>
          </div>
        </div>
      </div>`;
    return header;
  }

  /* ==========================================================
     CONTEÚDO DA PÁGINA
     Reaproveita a área existente e a organiza dentro do shell compartilhado.
  ========================================================== */
  document
    .querySelectorAll(
      ".sidebar, .topbar, .sidebar-overlay, header.management-header",
    )
    .forEach((element) => element.remove());

  let content = document.querySelector(
    "main.main, main.main-area, main.management-main, main",
  );
  const body = document.body;

  if (!content) {
    content = document.createElement("main");
    content.className = "main";
    [...body.childNodes].forEach((node) => {
      if (
        node.nodeType === Node.ELEMENT_NODE &&
        ["SCRIPT", "STYLE"].includes(node.tagName)
      )
        return;
      content.append(node);
    });
  }

  let main = content;
  if (content.classList.contains("management-main")) {
    main = document.createElement("div");
    main.className = "main management-layout";
    content.replaceWith(main);
    main.append(content);
  } else {
    main.classList.add("main");
  }

  let app = main.closest(".app, .app-shell, .app-layout");
  if (!app) {
    app = document.createElement("div");
    main.before(app);
    app.append(main);
  }
  app.classList.remove("app-shell", "app-layout");
  app.classList.add("app");

  if (main.parentElement !== app) app.append(main);
  if (!app.isConnected) body.append(app);
  app.prepend(createSidebar());
  main.prepend(createTopbar());

  const overlay = document.createElement("div");
  overlay.className = "sidebar-overlay";
  overlay.id = "sidebarOverlay";
  overlay.setAttribute("aria-hidden", "true");
  app.append(overlay);

  /* ==========================================================
     MENU LATERAL
     Centraliza abertura, fechamento, foco e atributos acessíveis do menu.
  ========================================================== */
  const sidebar = document.getElementById("sidebar");
  const sidebarOverlay = document.getElementById("sidebarOverlay");
  const menuButton = document.getElementById("menuButton");
  const sidebarClose = document.getElementById("sidebarClose");

  // closeSidebar: Fecha sidebar.
  function closeSidebar() {
    const wasOpen = sidebar.classList.contains("open");
    sidebar.classList.remove("open");
    sidebarOverlay.classList.remove("active");
    menuButton.setAttribute("aria-expanded", "false");
    return wasOpen;
  }

  // openSidebar: Abre sidebar.
  function openSidebar() {
    sidebar.classList.add("open");
    sidebarOverlay.classList.add("active");
    menuButton.setAttribute("aria-expanded", "true");
  }

  menuButton.addEventListener("click", openSidebar);
  sidebarClose.addEventListener("click", closeSidebar);
  sidebarOverlay.addEventListener("click", closeSidebar);
  sidebar
    .querySelectorAll("a")
    .forEach((link) => link.addEventListener("click", closeSidebar));

  /* ==========================================================
     ANO LETIVO COMPARTILHADO
     Mantém as opções, o valor salvo e o evento usado pelas páginas funcionais.
  ========================================================== */
  const yearDropdown = document.getElementById("yearDropdown");
  const yearButton = document.getElementById("yearPickerButton");
  const yearMenu = document.getElementById("yearMenu");
  const yearInput = document.getElementById("yearSelect");
  const studentYearSelect = document.getElementById("yearFilter");
  const schoolYearKey = "alunotecSchoolYear";
  const calendarYearKey = "alunotec_last_calendar_year_v1";
  // validYear: Valida ano letivo.
  const validYear = value => /^\d{4}$/.test(String(value || ""));

  // normalizeClassYear: Normaliza turma ano letivo.
  function normalizeClassYear(item) {
    const declaredYear = String(item?.year || "").trim();
    if (/^\d{4}$/.test(declaredYear)) return declaredYear;

    const dateYear = String(item?.date || "").slice(0, 4);
    if (/^\d{4}$/.test(dateYear)) return dateYear;

    let savedYear = "";
    try { savedYear = localStorage.getItem(schoolYearKey) || ""; } catch {}
    return validYear(savedYear) ? String(savedYear) : String(new Date().getFullYear());
  }

  // getSavedClasses: Busca saved classes.
  function getSavedClasses() {
    if (page === "teacher") return [];
    try {
      const saved = JSON.parse(
        localStorage.getItem("alunotec_turmas_v2") || "{}",
      );
      const classes = [
        ...(Array.isArray(saved?.base) ? saved.base : []),
        ...(Array.isArray(saved?.electives) ? saved.electives : []),
      ].filter(item => item && typeof item === "object");
      let changed = false;
      classes.forEach(item => {
        if (validYear(item.year)) return;
        // Fixa o ano dos cadastros antigos uma vez, sem alterar seus alunos ou datas.
        item.year = normalizeClassYear(item); changed = true;
      });
      if (changed) {
        try { localStorage.setItem("alunotec_turmas_v2", JSON.stringify(saved)); } catch {}
      }
      return classes;
    } catch {
      return [];
    }
  }

  // yearsFromSavedClasses: Executa years from saved classes.
  function yearsFromSavedClasses() {
    const current = new Date().getFullYear();
    const years = new Set(getSavedClasses().map(normalizeClassYear));
    // A janela avança a cada ano. Anos com dados permanecem disponíveis fora dela.
    for (let year = current - 1; year <= current + 5; year++) years.add(String(year));
    try {
      const saved = localStorage.getItem(schoolYearKey);
      if (validYear(saved)) years.add(String(saved));
      const calls = page === "teacher" ? {} : JSON.parse(localStorage.getItem("alunotec_frequencia_v1") || "{}");
      Object.values(calls || {}).forEach(call => {
        const year = validYear(call?.year) ? String(call.year) : String(call?.date || "").slice(0, 4);
        if (validYear(year)) years.add(year);
      });
    } catch {}
    years.delete("2025");
    return [...years].sort((a, b) => Number(b) - Number(a));
  }

  // initialSchoolYear: Executa initial escola ano letivo.
  function initialSchoolYear() {
    const current = String(new Date().getFullYear());
    let saved = "", previousCalendarYear = "";
    try {
      saved = localStorage.getItem(schoolYearKey) || "";
      previousCalendarYear = localStorage.getItem(calendarYearKey) || "";
      localStorage.setItem(calendarYearKey, current);
    } catch {}
    if ((!validYear(previousCalendarYear) || Number(previousCalendarYear) < Number(current)) &&
        (!validYear(saved) || Number(saved) < Number(current))) return current;
    return validYear(saved) ? saved : current;
  }

  // setYears: Define years.
  function setYears(_values, preferredYear, notify = false) {
    // Um ano novo pode ser escolhido antes do cadastro de suas turmas.
    const years = yearsFromSavedClasses();
    const options = years.length ? years : [String(new Date().getFullYear())];
    let savedYear = "";
    try {
      savedYear = localStorage.getItem(schoolYearKey) || "";
    } catch {}
    let selected = String(preferredYear || savedYear || new Date().getFullYear());
    if (!options.includes(selected)) selected = String(new Date().getFullYear());

    yearMenu.replaceChildren();
    options.forEach((year) => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = `custom-option${year === selected ? " selected" : ""}`;
      option.dataset.value = year;
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(year === selected));
      option.innerHTML = `<span>${year}</span>${year === selected ? '<span class="option-check" aria-hidden="true">✓</span>' : ""}`;
      yearMenu.append(option);
    });

    document.getElementById("selectedYear").textContent = selected;
    yearInput.value = selected;
    document.querySelectorAll("[data-school-year]").forEach((element) => {
      element.textContent = selected;
    });

    if (studentYearSelect) {
      const changed = studentYearSelect.value !== selected;
      studentYearSelect.replaceChildren(
        ...options.map((year) => new Option(year, year)),
      );
      studentYearSelect.value = selected;
      if (notify && changed)
        studentYearSelect.dispatchEvent(new Event("change", { bubbles: true }));
    }

    try {
      localStorage.setItem(schoolYearKey, selected);
    } catch {}
    if (notify) {
      document.dispatchEvent(
        new CustomEvent("alunotec:yearchange", { detail: { year: selected } }),
      );
    }
    return selected;
  }

  // closeYearMenu: Fecha ano letivo menu.
  function closeYearMenu() {
    yearDropdown.classList.remove("open");
    yearButton.setAttribute("aria-expanded", "false");
    yearMenu.hidden = true;
  }

  yearButton.addEventListener("click", (event) => {
    event.stopPropagation();
    const open = !yearDropdown.classList.contains("open");
    yearDropdown.classList.toggle("open", open);
    yearButton.setAttribute("aria-expanded", String(open));
    yearMenu.hidden = !open;
  });

  yearMenu.addEventListener("click", (event) => {
    const option = event.target.closest("[data-value]");
    if (!option) return;
    event.stopPropagation();
    setYears(
      [...yearMenu.querySelectorAll("[data-value]")].map(
        (item) => item.dataset.value,
      ),
      option.dataset.value,
      true,
    );
    closeYearMenu();
  });

  // Normaliza cadastros legados antes de atualizar a seleção na virada do ano.
  getSavedClasses();
  setYears(yearsFromSavedClasses(), initialSchoolYear());

  window.addEventListener("storage", (event) => {
    if (event.key === schoolYearKey) {
      setYears(yearsFromSavedClasses(), event.newValue || "", true);
      return;
    }

    if (["alunotec_turmas_v2", "alunotec_frequencia_v1"].includes(event.key)) {
      const availableYears = yearsFromSavedClasses();
      const currentYear = yearInput.value;
      setYears(
        availableYears,
        currentYear,
        !availableYears.includes(currentYear),
      );
    }
  });

  /* ==========================================================
     PERFIL E CONEXÃO
     Compartilha abertura do perfil e estado de rede nas páginas sem monitor próprio.
  ========================================================== */
  const profile = document.querySelector(".profile");
  const profileButton = document.getElementById("profileButton");
  const profileDropdown = document.getElementById("profileDropdown");

  // closeProfile: Fecha perfil.
  function closeProfile() {
    profile.classList.remove("open");
    profileButton.setAttribute("aria-expanded", "false");
  }

  profileButton.addEventListener("click", (event) => {
    event.stopPropagation();
    closeYearMenu();
    const open = !profile.classList.contains("open");
    profile.classList.toggle("open", open);
    profileButton.setAttribute("aria-expanded", String(open));
  });
  profileDropdown.addEventListener("click", (event) => event.stopPropagation());

  const connection = document.getElementById("connectionStatus");
  const connectionTitle = document.getElementById("connectionTitle");
  const connectionSubtitle = document.getElementById("connectionSubtitle");

  let genericConnectionRequest = 0;

  // updateGenericConnection: Atualiza generic connection.
  async function updateGenericConnection() {
    if (["dashboard", "students", "frequency", "classes"].includes(page)) {
      return;
    }

    const request = ++genericConnectionRequest;
    if (!navigator.onLine) {
      connection.disabled = false;
      connection.removeAttribute("aria-busy");
      connection.classList.remove("checking");
      connection.classList.add("offline");
      connectionTitle.textContent = "Offline";
      connectionSubtitle.textContent = "Sem conexão de rede neste dispositivo";
      return;
    }

    connection.disabled = true;
    connection.setAttribute("aria-busy", "true");
    connection.classList.remove("offline");
    connection.classList.add("checking");
    connectionTitle.textContent = "Verificando";
    connectionSubtitle.textContent = "Testando o acesso à internet…";

    const started = Date.now();
    let reachable = false;
    try {
      await fetch("https://www.gstatic.com/generate_204", {
        mode: "no-cors",
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      reachable = true;
    } catch {
      // Uma falha pode ser bloqueio do teste; não comprova falta de internet.
    }

    // Torna o retorno do clique perceptível mesmo em conexões rápidas.
    const remaining = 600 - (Date.now() - started);
    if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
    if (request !== genericConnectionRequest) return;

    connection.disabled = false;
    connection.removeAttribute("aria-busy");
    connection.classList.remove("checking");
    connection.classList.toggle("offline", !navigator.onLine);
    connectionTitle.textContent = !navigator.onLine
      ? "Offline"
      : reachable ? "Online" : "Não confirmado";
    connectionSubtitle.textContent = !navigator.onLine
      ? "Sem conexão de rede neste dispositivo"
      : reachable
        ? "Acesso externo verificado • clique para testar novamente"
        : "O teste pode ter sido bloqueado • clique para tentar novamente";
  }

  connection.addEventListener("click", updateGenericConnection);
  window.addEventListener("online", updateGenericConnection);
  window.addEventListener("offline", updateGenericConnection);
  updateGenericConnection();

  /* ==========================================================
     CENTRAL ÚNICA DE NOTIFICAÇÕES
     Abrir preserva as não lidas. Contador, destaque e ações compartilham
     os mesmos registros em todas as páginas, sem alterar as chamadas.
  ========================================================== */
  {
    const bell = document.getElementById("activityBell");
    const badge = document.getElementById("activityBellCount");
    const activityKey = "alunotec_turmas_activity_v1";
    const alertsKey = "alunotec_frequencia_alertas_v1";
    const dismissedKey = "alunotec_frequencia_alertas_ocultos_v1";
    let noticesDialog = null;

    // readNoticeArray: Lê notice array.
    function readNoticeArray(key) {
      const feed = window.AlunoTecNotificationFeed;
      if (window.AlunoTecAccess?.session()?.mode === "server" && key === activityKey) return feed?.items() || [];
      if (page === "teacher") return [];
      try {
        const data = JSON.parse(localStorage.getItem(key) || "[]");
        if (key === alertsKey && feed && Array.isArray(data)) return feed.localAlerts(data);
        return Array.isArray(data) ? data : [];
      } catch { return []; }
    }

    // noticeState: Executa notice estado.
    function noticeState() {
      const year = String(yearInput.value || new Date().getFullYear());
      // valid: Valida a etapa correspondente.
      const valid = item => item && typeof item === "object" && !Array.isArray(item);
      // byDate: Executa by data.
      const byDate = (a, b) => (Date.parse(b.date || b.createdAt) || 0) - (Date.parse(a.date || a.createdAt) || 0);
      const activities = readNoticeArray(activityKey).filter(valid).sort(byDate);
      const alerts = readNoticeArray(alertsKey).filter(item => valid(item) &&
        item.active !== false && String(item.year || year) === year).sort(byDate);
      const unread = [...alerts, ...activities].filter(item => item.read !== true).length;
      return { year, activities, alerts, unread, total: activities.length + alerts.length };
    }

    // noticeDate: Executa notice data.
    function noticeDate(item, dateOnly) {
      const raw = String(item.date || item.createdAt || "");
      const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T12:00:00` : raw);
      if (Number.isNaN(date.getTime())) return "";
      return new Intl.DateTimeFormat("pt-BR", dateOnly ? { dateStyle: "short" } :
        { dateStyle: "short", timeStyle: "short" }).format(date);
    }

    // noticeIdentity: Executa notice identity.
    function noticeIdentity(item) {
      return JSON.stringify(["id", "signature", "year", "date", "createdAt", "message"]
        .map(field => String(item[field] ?? "")));
    }

    // renderNotices: Monta notices.
    function renderNotices(state) {
      if (!noticesDialog?.open) return;
      const list = noticesDialog.querySelector(".at-notifications-list");
      const scrollTop = list.scrollTop;
      list.replaceChildren();
      // section: Executa section.
      const section = (title, items, alert, emptyText) => {
        const heading = document.createElement("h3");
        heading.className = "at-notifications-section"; heading.textContent = title;
        list.append(heading);
        if (!items.length) {
          const empty = document.createElement("p");
          empty.className = "at-notifications-empty"; empty.textContent = emptyText;
          list.append(empty); return;
        }
        items.forEach(item => {
          const unread = item.read !== true;
          const row = document.createElement("article");
          row.className = `at-notification${unread ? " is-unread" : ""}${alert ? " is-alert" : ""}`;
          row.dataset.notificationId = String(item.id || item.signature || "");
          row.dataset.notificationKind = alert ? "alert" : "activity";
          row.dataset.notificationKey = noticeIdentity(item);
          row.tabIndex = unread ? 0 : -1;
          const dot = document.createElement("span");
          dot.className = "at-notification-dot"; dot.setAttribute("aria-hidden", "true");
          const content = document.createElement("div"); content.className = "at-notification-content";
          const message = document.createElement("p");
          message.textContent = String(item.message || (alert ? "Alerta importante de frequência." : "Alteração nas turmas."));
          const time = document.createElement("time"); time.textContent = noticeDate(item, alert);
          content.append(message, time); row.append(dot, content);
          if (item.actor?.email) {
            const account = document.createElement("small");
            account.textContent = `Conta: ${item.actor.email}`;
            account.className = "at-notification-account";
            content.append(account);
          }
          if (unread) {
            const label = document.createElement("span"); label.className = "at-notification-state";
            label.textContent = "Não lida"; row.append(label);
            row.setAttribute("role", "button");
            row.setAttribute("aria-label", `Marcar como lida: ${message.textContent}`);
            row.title = "Clique para marcar como lida";
            row.addEventListener("click", () => markNoticeRead(item, alert));
            row.addEventListener("keydown", event => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              markNoticeRead(item, alert);
            });
          }
          list.append(row);
        });
      };
      section("Alertas de frequência", state.alerts, true, "Nenhum alerta importante de frequência.");
      section("Alterações recentes", state.activities, false, "Nenhuma alteração recente.");
      noticesDialog.querySelector("[data-notices-read]").disabled = !state.unread;
      noticesDialog.querySelector("[data-notices-clear]").disabled = !state.total;
      list.scrollTop = scrollTop;
    }

    // updateNotices: Atualiza notices.
    function updateNotices() {
      const state = noticeState();
      const count = state.unread > 99 ? "99+" : String(state.unread);
      if (badge.textContent !== count) badge.textContent = count;
      badge.hidden = !state.unread;
      bell.classList.toggle("has-activity", state.unread > 0);
      bell.classList.toggle("urgent", state.alerts.some(item => item.read !== true));
      bell.setAttribute("aria-label", state.unread ? `Notificações: ${state.unread} não lida(s)` : "Notificações: nenhuma não lida");
      renderNotices(state);
      return state;
    }

    // feedback: Executa feedback.
    function feedback(message) {
      if (noticesDialog) noticesDialog.querySelector(".at-notifications-feedback").textContent = message;
    }

    // saveNoticeChanges: Salva notice changes.
    function saveNoticeChanges(updates) {
      if (page === "teacher") return false;
      const before = new Map(Object.keys(updates).map(key => [key, localStorage.getItem(key)]));
      try {
        Object.entries(updates).forEach(([key, value]) => localStorage.setItem(key, JSON.stringify(value)));
      } catch (error) {
        before.forEach((value, key) => {
          try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch {}
        });
        updateNotices(); feedback("Não foi possível salvar a alteração das notificações neste navegador.");
        return false;
      }
      updateNotices();
      window.dispatchEvent(new CustomEvent("alunotec:notifications-updated"));
      return true;
    }

    // markNoticeRead: Executa mark notice read.
    async function markNoticeRead(item, alert = false) {
      const feed = window.AlunoTecNotificationFeed;
      if (feed) {
        try {
          if (alert) feed.markLocal([item]);
          else await feed.change([item.id]);
          feedback("Notificação marcada como lida para sua conta.");
        } catch (error) { feedback(error.message); }
        return;
      }
      const key = alert ? alertsKey : activityKey;
      const identity = noticeIdentity(item);
      const records = readNoticeArray(key);
      const index = records.findIndex(record => record && typeof record === "object" &&
        !Array.isArray(record) && record.read !== true && noticeIdentity(record) === identity);
      if (index < 0) return;

      records[index] = { ...records[index], read: true };
      if (!saveNoticeChanges({ [key]: records })) return;
      feedback("Notificação marcada como lida.");

      if (noticesDialog?.open) {
        const list = noticesDialog.querySelector(".at-notifications-list");
        const row = Array.from(list.children).find(element =>
          element.dataset.notificationKind === (alert ? "alert" : "activity") &&
          element.dataset.notificationKey === identity);
        row?.focus({ preventScroll: true });
      }
    }

    // markNoticesRead: Executa mark notices read.
    async function markNoticesRead() {
      const state = noticeState();
      if (!state.unread) return;
      const feed = window.AlunoTecNotificationFeed;
      if (feed) {
        try {
          await feed.change(state.activities.filter(item => !item.read).map(item => item.id));
          feed.markLocal(state.alerts);
          feedback("Notificações marcadas como lidas para sua conta.");
        } catch (error) { feedback(error.message); }
        return;
      }
      const updates = {
        [activityKey]: readNoticeArray(activityKey).map(item => item && typeof item === "object" ? { ...item, read: true } : item),
        [alertsKey]: readNoticeArray(alertsKey).map(item => item && item.active !== false &&
          String(item.year || state.year) === state.year ? { ...item, read: true } : item),
      };
      if (saveNoticeChanges(updates)) feedback("Notificações marcadas como lidas.");
    }

    // clearNotices: Limpa notices.
    async function clearNotices() {
      const state = noticeState();
      if (!state.total) return;
      const feed = window.AlunoTecNotificationFeed;
      if (feed) {
        try {
          await feed.change(state.activities.map(item => item.id), true);
          feed.markLocal(state.alerts, true);
          feedback("Notificações limpas somente para sua conta.");
        } catch (error) { feedback(error.message); }
        return;
      }
      const dismissed = new Set(readNoticeArray(dismissedKey));
      state.alerts.forEach(item => { if (item.signature) dismissed.add(item.signature); });
      // Leitura nova dos registros: identifica os alertas visíveis pelo ano e atividade.
      const remaining = readNoticeArray(alertsKey).filter(item => !item || item.active === false ||
        String(item.year || state.year) !== state.year);
      if (saveNoticeChanges({ [activityKey]: [], [alertsKey]: remaining, [dismissedKey]: [...dismissed] }))
        feedback("Notificações limpas.");
    }

    // openNotices: Abre notices.
    function openNotices() {
      closeYearMenu(); closeProfile();
      window.AlunoTecNotificationFeed?.refresh();
      if (!noticesDialog) {
        const dialog = document.createElement("dialog");
        dialog.id = "at-notifications-dialog";
        dialog.setAttribute("aria-labelledby", "at-notifications-title");
        dialog.innerHTML = `<header class="at-notifications-heading">
          <span class="at-notifications-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg></span>
          <div><h2 id="at-notifications-title">Notificações</h2><p>Alertas importantes e alterações recentes</p></div>
          <button type="button" class="at-notifications-close" data-notices-close aria-label="Fechar notificações">×</button>
        </header>
        <div class="at-notifications-list" tabindex="0" role="region" aria-label="Lista de notificações"></div>
        <footer class="at-notifications-footer">
          <button type="button" data-notices-read>Marcar como lidas</button>
          <button type="button" data-notices-clear>Limpar notificações</button>
        </footer>
        <p class="at-notifications-feedback" role="status" aria-live="polite"></p>`;
        noticesDialog = dialog; document.body.append(dialog);
        dialog.querySelector("[data-notices-close]").addEventListener("click", () => dialog.close());
        dialog.querySelector("[data-notices-read]").addEventListener("click", markNoticesRead);
        dialog.querySelector("[data-notices-clear]").addEventListener("click", clearNotices);
        dialog.addEventListener("click", event => {
          if (event.target !== dialog) return;
          const rect = dialog.getBoundingClientRect();
          if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
        });
        dialog.addEventListener("close", () => {
          bell.setAttribute("aria-expanded", "false"); bell.focus();
          dialog.querySelector(".at-notifications-feedback").textContent = "";
        });
      }
      if (!noticesDialog.open) noticesDialog.showModal();
      bell.setAttribute("aria-expanded", "true");
      updateNotices();
    }

    window.AlunoTecNotifications = Object.freeze({ open: openNotices, update: updateNotices,
      markRead: markNoticeRead, markAllRead: markNoticesRead, clear: clearNotices, getState: noticeState });
    bell.dataset.headerNotices = "ready";
    bell.setAttribute("aria-haspopup", "dialog");
    // Esta é a única ação do sino; os módulos das páginas apenas atualizam os dados.
    bell.addEventListener("click", openNotices);
    document.addEventListener("alunotec:yearchange", updateNotices);
    window.addEventListener("storage", event => {
      if (!event.key || [activityKey, alertsKey, dismissedKey, "alunotecSchoolYear"].includes(event.key)) updateNotices();
    });
    ["focus", "alunotec:frequency-updated", "alunotec:datarestored"].forEach(name => window.addEventListener(name, updateNotices));
    updateNotices();
  }

  /* ==========================================================
     FECHAMENTO GLOBAL
     Fecha menus ao clicar fora, pressionar Escape ou ampliar a janela.
  ========================================================== */
  document.addEventListener("click", (event) => {
    if (!yearDropdown.contains(event.target)) closeYearMenu();
    if (!profile.contains(event.target)) closeProfile();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const wasSidebarOpen = closeSidebar();
    closeYearMenu();
    closeProfile();
    if (wasSidebarOpen) menuButton.focus();
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 1000) closeSidebar();
  });

  async function closeAccountSession() {
    const active = window.AlunoTecAccess?.session();
    if (active?.mode !== "server" && page !== "teacher") return;
    if (window.AlunoTecBackendClient) await window.AlunoTecBackendClient.logout();
    else if (window.AlunoTecTeacherService?.enabled) await window.AlunoTecTeacherService.logout();
  }

  function showAccountError(message) {
    const dialog = document.createElement("dialog");
    dialog.className = "at-app-dialog";
    const title = document.createElement("h2");
    title.textContent = "Confira a conexão";
    const text = document.createElement("p");
    text.textContent = message || "Há alterações aguardando envio. Confira a conexão antes de sair da conta.";
    const close = document.createElement("button");
    close.type = "button";
    close.className = "management-button";
    close.textContent = "Entendi";
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove());
    dialog.append(title, text, close);
    document.body.append(dialog);
    dialog.showModal();
    close.focus();
  }

  document.getElementById("switchAccount").addEventListener("click", async () => {
    try { await closeAccountSession(); } catch (error) { showAccountError(error.message); return; }
    sessionStorage.removeItem("alunotecSession");
    window.location.href = "../index.html";
  });
  document.getElementById("logoutButton").addEventListener("click", async () => {
    try { await closeAccountSession(); } catch (error) { showAccountError(error.message); return; }
    try {
      sessionStorage.removeItem("alunotecSession");
      localStorage.removeItem("alunotec_supabase_session_v1");
    } catch {}
    window.location.href = "../index.html";
  });

  window.AlunoTecShell = {
    closeSidebar,
    closeProfile,
    setYears,
    getYears: yearsFromSavedClasses,
    getClassYear(classId, fallback = "") {
      const matches = getSavedClasses().filter(
        (entry) => String(entry?.id) === String(classId),
      );
      const item = matches.find(entry => normalizeClassYear(entry) === String(fallback)) || matches[0];
      return item ? normalizeClassYear(item) : String(fallback || "");
    },
    getYear: () => yearInput.value,
  };

  // O skeleton usa este shell já montado, sem recriar menu ou topbar.
  window.AlunoTecNavigationSkeleton?.mount(main);
})();
