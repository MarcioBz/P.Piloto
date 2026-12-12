/* A sessão determina a escola. Apenas projeções públicas permanecem em memória. */
(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const source = window.AlunoTecPublicData.createSource();
  window.AlunoTecDashboardSource = source;
  const reports = new URLSearchParams(location.search).get("secao") === "relatorios";
  let csrf = "";
  let loading = false;
  let initialized = false;
  let institutionId = "";
  let schoolName = "";
  function clear() {
    source.clear();
    initialized = false;
    $("visitorGeneralDashboard").hidden = true;
    $("visitorReports").hidden = true;
    window.AlunoTecPublicReports?.clear();
  }
  // Um servidor antigo continua em memória mesmo depois de copiar arquivos novos.
  // A ausência da rota recebe instruções de atualização, sem inventar indicadores.
  function showFailure(error) {
    clear();
    const updateRequired = error.status === 404 && error.publicRoute === true;
    const sessionExpired = [401, 403].includes(error.status);
    $("visitorYearField").hidden = true;
    $("visitorYear").disabled = true;
    window.AlunoTecSelect?.refresh($("visitorYear"));
    $("visitorInstitution").textContent = schoolName || "AlunoTec · Visitante";
    $("visitorStatus").textContent = "";
    $("visitorUpdateSteps").hidden = !updateRequired;
    $("visitorErrorTitle").textContent = updateRequired ? "Conclua a atualização do AlunoTec" : sessionExpired ? "Entre novamente para consultar a escola" : "Não foi possível abrir a consulta";
    $("visitorErrorMessage").textContent = updateRequired ? "O servidor aberto não oferece os painéis desta versão. Isso pode acontecer quando os arquivos são atualizados e a janela antiga do servidor continua aberta. Siga os passos abaixo e tente novamente." : sessionExpired ? "O acesso à instituição precisa ser confirmado novamente. Use Voltar ao acesso para entrar." : "Não foi possível carregar os indicadores da instituição. Confira se o servidor está aberto e tente novamente.";
    $("visitorError").hidden = false;
  }
  async function request(path, options = {}) {
    const response = await fetch(path, {
      credentials: "same-origin",
      cache: "no-store",
      ...options,
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrf
      },
      signal: AbortSignal.timeout(15000)
    });
    const data = await response.json();
    if (!response.ok) {
      const error = Object.assign(new Error(data.message || "Não foi possível consultar os indicadores."), {
        status: response.status,
        publicRoute: /^\/api\/guest\/(school-overview|reports)(\?|$)/.test(path)
      });
      if (error.publicRoute && [401, 403, 404].includes(error.status)) showFailure(error);
      throw error;
    }
    return data;
  }
  function setYears(years, preferred) {
    const select = $("visitorYear");
    select.replaceChildren(...years.map(year => {
      const option = document.createElement("option");
      option.value = option.textContent = year;
      return option;
    }));
    select.value = preferred;
    window.AlunoTecSelect?.refresh(select);
  }
  window.AlunoTecShell = Object.freeze({
    getYear: () => source.getItem("alunotecSchoolYear"),
    setYears
  });
  $("visitorYear").addEventListener("change", () => {
    source.setItem("alunotecSchoolYear", $("visitorYear").value);
    document.dispatchEvent(new CustomEvent("alunotec:yearchange", {
      detail: {
        year: source.getItem("alunotecSchoolYear")
      }
    }));
  });
  const menu = $("sidebar");
  const overlay = $("visitorOverlay");
  function toggleMenu(open) {
    menu.classList.toggle("open", open);
    overlay.classList.toggle("active", open);
    $("visitorMenu").setAttribute("aria-expanded", String(open));
  }
  $("visitorMenu").addEventListener("click", () => toggleMenu(!menu.classList.contains("open")));
  $("visitorMenuClose").addEventListener("click", () => toggleMenu(false));
  overlay.addEventListener("click", () => toggleMenu(false));
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") toggleMenu(false);
  });
  $("visitorLogout").addEventListener("click", async () => {
    try {
      await request("/api/auth/logout", {
        method: "POST",
        body: "{}"
      });
      clear();
      sessionStorage.removeItem("alunotecSession");
      location.href = "../index.html";
    } catch (error) {
      $("visitorStatus").textContent = error.message;
    }
  });
  async function refresh() {
    if (loading) return;
    loading = true;
    $("visitorRetry").disabled = true;
    $("visitorRetry").setAttribute("aria-busy", "true");
    $("visitorYear").disabled = true;
    window.AlunoTecSelect?.refresh($("visitorYear"));
    try {
      const session = await request("/api/session");
      if (!session.authenticated || session.role !== "CONVIDADO" || institutionId && session.institutionId !== institutionId) {
        clear();
        location.href = "../index.html";
        return;
      }
      csrf = session.csrfToken;
      schoolName = session.user?.institutionName || schoolName;
      $("visitorInstitution").textContent = schoolName || "Carregando instituição…";
      const data = await request("/api/guest/school-overview");
      if (!data.institution?.id || data.institution.id !== session.institutionId) throw new Error("Não foi possível confirmar a instituição selecionada.");
      institutionId = data.institution.id;
      source.replace(data);
      $("visitorError").hidden = true;
      $("visitorYearField").hidden = false;
      $("visitorYear").disabled = false;
      setYears(source.years, source.getItem("alunotecSchoolYear"));
      $("visitorInstitution").textContent = `${data.institution.name} · INEP ${data.institution.inep}`;
      document.title = $("visitorTitle").textContent = reports ? "Relatórios" : "Olá!";
      $("visitorHeading").textContent = reports ? "Informações para acompanhar a escola" : "Visão geral da frequência escolar";
      $("visitorSubtitle").textContent = reports ? "Consulte os indicadores gerais e a evolução da frequência." : "Acompanhe a frequência, as turmas e as principais informações da instituição.";
      $("visitorHeroIcon").setAttribute("href", reports ? "#visitor-chart" : "#visitor-home");
      const active = document.querySelectorAll("nav a")[reports ? 1 : 0];
      active.setAttribute("aria-current", "page");
      active.classList.add("active");
      $("visitorGeneralDashboard").hidden = reports;
      $("visitorReports").hidden = !reports;
      $("visitorStatus").textContent = "Consulta pública · Indicadores gerais · Somente leitura";
      if (reports && !initialized) window.AlunoTecPublicReports.start({
        request,
        source
      });else if (reports) await window.AlunoTecPublicReports.refresh();
      initialized = true;
      document.dispatchEvent(new CustomEvent("alunotec:school-view-ready"));
    } catch (error) {
      showFailure(error);
    } finally {
      loading = false;
      $("visitorRetry").disabled = false;
      $("visitorRetry").setAttribute("aria-busy", "false");
      $("visitorYear").disabled = !source.ready;
      window.AlunoTecSelect?.refresh($("visitorYear"));
    }
  }
  $("visitorRetry").addEventListener("click", refresh);
  window.addEventListener("focus", refresh);
  refresh();
})();
