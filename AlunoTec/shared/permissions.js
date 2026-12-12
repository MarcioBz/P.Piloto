/* Política única de páginas e ações. O navegador usa a mesma matriz da API.
   O perfil exibido nunca substitui a sessão validada pelo servidor. */
(() => {
  "use strict";

  const titles = Object.freeze({
    dashboard: "Início",
    frequency: "Frequência",
    students: "Alunos",
    classes: "Turmas",
    reports: "Relatórios",
    electives: "Eletivas",
    enrollment: "Matrícula",
    institution: "Instituição",
    teachers: "Professores",
    settings: "Dados e cópia de segurança"
  });
  const routes = Object.freeze({
    dashboard: "admin/dashboard.html",
    frequency: "frequencia/frequencia.html",
    students: "aluno/aluno.html",
    classes: "turmas/index.html",
    reports: "relat/relat.html",
    electives: "eletivas/eletivas.html",
    enrollment: "matricula/matricula.html",
    institution: "inst/inst.html",
    teachers: "config/config.html",
    settings: "config/backup.html"
  });
  const pageAccess = Object.freeze({
    ADMINISTRADOR: Object.keys(titles),
    SECRETARIA_ESCOLAR: ["dashboard", "frequency", "students", "classes", "reports", "enrollment", "electives", "teachers"],
    COORDENADOR: ["dashboard", "frequency", "students", "classes", "reports", "enrollment", "electives", "teachers"],
    AGENTE_EDUCACIONAL: ["dashboard", "frequency", "students", "classes", "reports", "enrollment"],
    CONVIDADO: ["dashboard", "reports"],
    PROFESSOR: ["dashboard", "reports", "electives"]
  });
  function role(value) {
    const normalized = String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
    if (["ADMINISTRADOR", "ADMIN", "SUPER_ADMIN", "LOCAL"].includes(normalized)) return "ADMINISTRADOR";
    if (["SECRETARIA", "SECRETARIA_ESCOLAR", "ADMINISTRATIVO"].includes(normalized)) return "SECRETARIA_ESCOLAR";
    if (["COORDENACAO", "COORDENADOR"].includes(normalized)) return "COORDENADOR";
    if (["AGENTE_EDUCACIONAL", "INSTITUCIONAL"].includes(normalized)) return "AGENTE_EDUCACIONAL";
    if (["VISITANTE", "CONVIDADO"].includes(normalized)) return "CONVIDADO";
    return normalized;
  }
  function teacherSection(search = "") {
    const section = new URLSearchParams(search).get("secao");
    return section === "inicio" ? "home" : section === "relatorios" ? "reports" : "electives";
  }
  function logicalPage(page, search = "") {
    if (page === "visitor") return new URLSearchParams(search).get("secao") === "relatorios" ? "reports" : "dashboard";
    if (page !== "teacher") return page;
    const section = teacherSection(search);
    return section === "home" ? "dashboard" : section === "reports" ? "reports" : "electives";
  }
  function canView(value, page) {
    return pageAccess[role(value)]?.includes(page) === true;
  }
  function canEdit(value, page) {
    const profile = role(value);
    if (profile === "ADMINISTRADOR") return true;
    if (["SECRETARIA_ESCOLAR", "COORDENADOR"].includes(profile)) return pageAccess[profile].includes(page);
    if (profile === "AGENTE_EDUCACIONAL") return ["frequency", "students", "classes", "enrollment"].includes(page);
    return profile === "PROFESSOR" && page === "electives";
  }
  function canExportReports(value) {
    return ["ADMINISTRADOR", "SECRETARIA_ESCOLAR", "COORDENADOR"].includes(role(value));
  }
  function routeFor(value, page) {
    if (!canView(value, page)) return "";
    if (role(value) === "CONVIDADO") return "visitante/index.html" + (page === "reports" ? "?secao=relatorios" : "");
    if (role(value) === "PROFESSOR") {
      return page === "dashboard" ? "professores/area.html?secao=inicio" : page === "reports" ? "professores/area.html?secao=relatorios" : "professores/area.html";
    }
    return routes[page] || "";
  }
  function canVisit(value, page, pathname = "") {
    if (!canView(value, page)) return false;
    if (role(value) === "CONVIDADO") return pathname.endsWith("/visitante/index.html");
    if (pathname.endsWith("/visitante/index.html")) return false;
    if (role(value) === "PROFESSOR") return pathname.endsWith("/professores/area.html");
    return !pathname.endsWith("/professores/area.html");
  }
  function pageForURL(url) {
    if (url.pathname.endsWith("/visitante/index.html")) return url.searchParams.get("secao") === "relatorios" ? "reports" : "dashboard";
    if (url.pathname.endsWith("/professores/area.html")) return logicalPage("teacher", url.search);
    return Object.entries(routes).find(([, route]) => url.pathname.endsWith("/" + route))?.[0] || "";
  }

  // O institucional gerencia chamadas, alunos, turmas e matrículas. Cadastro
  // de instituição, professores e configurações continua administrativo.
  const institutionalKeys = new Set(["alunotec_frequencia_v1", "alunotec_frequencia_alertas_v1", "alunotec_frequencia_alertas_ocultos_v1", "alunotec_turmas_activity_v1", "alunotec_turmas_v2", "alunotec_alunos_remanejamentos_v1", "alunotecSchoolYear", "alunotec_matriculas_v1", "alunotec_matriculas_sync_v1"]);
  function canWriteKey(value, key) {
    if (role(value) === "ADMINISTRADOR") return true;
    if (["SECRETARIA_ESCOLAR", "COORDENADOR"].includes(role(value))) return institutionalKeys.has(key);
    return role(value) === "AGENTE_EDUCACIONAL" && institutionalKeys.has(key);
  }
  function writableState(value, state) {
    return Object.fromEntries(Object.entries(state || {}).filter(([key]) => canWriteKey(value, key)));
  }
  const labels = Object.freeze({
    ADMINISTRADOR: "Administração",
    SECRETARIA_ESCOLAR: "Secretária escolar",
    COORDENADOR: "Coordenação",
    AGENTE_EDUCACIONAL: "Agente educacional",
    PROFESSOR: "Professor",
    CONVIDADO: "Visitante"
  });
  const label = value => labels[role(value)] || "Usuário";
  const api = Object.freeze({
    titles,
    role,
    label,
    teacherSection,
    logicalPage,
    canView,
    canEdit,
    canExportReports,
    routeFor,
    canVisit,
    pageForURL,
    canWriteKey,
    writableState
  });
  if (typeof module !== "undefined" && module.exports) module.exports = api;else window.AlunoTecPermissions = api;
})();
