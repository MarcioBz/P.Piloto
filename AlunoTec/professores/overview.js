/* Início e Relatórios usam os mesmos componentes do administrativo e a
   leitura geral da escola autenticada. A escrita docente continua restrita. */
(() => {
  "use strict";

  const view = window.AlunoTecPermissions?.teacherSection(location.search);
  if (!["home", "reports"].includes(view) || window.AlunoTecAccess?.canUseCurrentPage?.() === false) return;
  const source = window.AlunoTecTeacherOverviewData.createSource(() => window.AlunoTecUtils);
  window.AlunoTecScopedReports = source;
  window.AlunoTecDashboardSource = source;
  const $ = id => document.getElementById(id);
  let request = 0;
  function notify() {
    document.dispatchEvent(new CustomEvent("alunotec:report-data-ready"));
    document.dispatchEvent(new CustomEvent("alunotec:school-view-ready"));
  }
  async function load() {
    const current = ++request;
    source.clear();
    $("teacherOverview").hidden = false;
    $("teacherGeneralDashboard").hidden = true;
    $("teacherReports").hidden = true;
    $("overviewFeedback").textContent = "Carregando os indicadores da escola…";
    $("teacherPortalGuard").hidden = true;
    notify();
    try {
      const session = await window.AlunoTecTeacherService.session();
      if (!session.authenticated || session.role !== "PROFESSOR" || !session.institutionId) throw new Error("Entre com seu código individual de professor para consultar a escola.");
      const result = await window.AlunoTecTeacherService.schoolOverview();
      if (current !== request) return;
      if (result.institution?.id !== session.institutionId) throw new Error("Os dados recebidos não correspondem à instituição autenticada.");
      if (!result.state || typeof result.state.alunotec_turmas_v2 !== "string") throw new Error("O serviço retornou indicadores incompletos da escola.");
      source.replace(result.state);
      const year = String(window.AlunoTecShell?.getYear?.() || source.getItem("alunotecSchoolYear"));
      source.setItem("alunotecSchoolYear", year);
      $("teacherGeneralDashboard").hidden = view !== "home";
      $("teacherReports").hidden = view !== "reports";
      $("overviewFeedback").textContent = "";
      notify();
    } catch (error) {
      if (current !== request) return;
      $("overviewFeedback").textContent = error.message || "Não foi possível carregar os indicadores da escola.";
    }
  }
  document.addEventListener("alunotec:yearchange", event => {
    source.setItem("alunotecSchoolYear", event.detail?.year || window.AlunoTecShell?.getYear?.());
  });
  window.addEventListener("focus", load);
  load();
})();
