/* Instituições: lista filtrável, edição em janela e geração protegida dos acessos. */
(() => {
  "use strict";

  if (window.AlunoTecAccess?.canUseCurrentPage?.() === false) return;
  const $ = id => document.getElementById(id);
  const form = $("institutionForm");
  const dialog = $("institutionDialog");
  const accessDialog = $("institutionAccessDialog");
  const staff = window.AlunoTecInstitutionStaff;
  // Ativa o filtro visual também no primeiro carregamento da página.
  window.AlunoTecSelect?.enhance($("institutionYearFilter"));
  let csrf = "";
  let selectedInstitution = null;
  let schools = [];
  let editing = null;
  let busy = false;
  let authorized = false;
  function setStatus(message) {
    $(dialog.open ? "institutionStatus" : "institutionPageStatus").textContent = message;
  }
  async function request(path, options = {}) {
    const response = await fetch(`/api${path}`, {
      credentials: "same-origin",
      cache: "no-store",
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(csrf ? {
          "X-CSRF-Token": csrf
        } : {}),
        ...(options.headers || {})
      }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || `Falha HTTP ${response.status}`);
    if (data.csrfToken) csrf = data.csrfToken;
    return data;
  }
  const yearsOf = school => Array.isArray(school.schoolYears) ? school.schoolYears : [];
  const normalize = value => String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  function button(text, action, secondary = false) {
    const element = document.createElement("button");
    element.type = "button";
    element.className = "management-button" + (secondary ? " secondary" : "");
    element.textContent = text;
    element.addEventListener("click", () => action(element));
    return element;
  }
  function render() {
    const query = normalize($("institutionSearch").value || "");
    const year = $("institutionYearFilter").value || "";
    const filtered = schools.filter(school => normalize(school.name + " " + school.inep).includes(query) && (!year || yearsOf(school).includes(year)));
    $("institutionTotal").textContent = String(schools.length);
    $("institutionConfigured").textContent = String(schools.filter(school => yearsOf(school).length).length);
    $("institutionYearsCount").textContent = String(new Set(schools.flatMap(yearsOf)).size);
    $("institutionInUse").textContent = schools.some(school => school.id === selectedInstitution) ? "1" : "0";
    $("institutionListStatus").textContent = `${filtered.length} de ${schools.length} instituição(ões) exibida(s).`;
    $("institutionListCount").textContent = `${filtered.length} instituição(ões) nesta consulta`;
    $("institutionList").replaceChildren();
    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "institution-empty";
      empty.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#at-icon-building"></use></svg>';
      const title = document.createElement("strong");
      title.textContent = schools.length ? "Nenhuma instituição encontrada" : "Nenhuma instituição cadastrada";
      const help = document.createElement("p");
      help.textContent = schools.length ? "Tente outro nome, INEP ou ano escolar." : "Use Nova instituição para cadastrar a primeira escola.";
      empty.append(title, help);
      $("institutionList").append(empty);
    }
    for (const school of filtered) {
      const row = document.createElement("article");
      row.className = "institution-row";
      const info = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = school.name;
      const inep = document.createElement("p");
      inep.textContent = `INEP ${school.inep}`;
      const tags = document.createElement("div");
      tags.className = "institution-year-tags";
      for (const text of yearsOf(school).length ? yearsOf(school).map(year => `${year}º ano`) : ["Anos escolares não configurados"]) {
        const tag = document.createElement("span");
        tag.textContent = text;
        tags.append(tag);
      }
      info.append(title, inep, tags);
      const actions = document.createElement("div");
      actions.className = "institution-row-actions";
      if (school.id === selectedInstitution) {
        const badge = document.createElement("span");
        badge.className = "institution-in-use";
        badge.textContent = "Instituição em uso";
        actions.append(badge);
      } else actions.append(button("Selecionar escola", element => selectSchool(school, element), true));
      actions.append(button("Editar instituição", () => openForm(school), true), button("Gerar código do agente", element => rotateCode(school, element)));
      row.append(info, actions);
      $("institutionList").append(row);
    }
  }
  async function loadSchools() {
    const result = await request("/institutions");
    schools = result.institutions;
    render();
  }
  function setBusy(value) {
    busy = value;
    for (const control of form.querySelectorAll("button,input")) control.disabled = value;
    $("closeInstitution").disabled = value;
    $("saveInstitution").textContent = value ? "Salvando…" : editing ? "Salvar alterações" : "Cadastrar instituição";
  }
  async function openForm(school = null) {
    if (!authorized || busy) return;
    try {
      const details = school ? await request(`/institutions/${school.inep}`) : null;
      editing = details?.institution || null;
      form.reset();
      $("institutionTitle").textContent = editing ? "Editar instituição" : "Nova instituição";
      $("schoolName").value = editing?.name || "";
      $("schoolInep").value = editing?.inep || "";
      $("schoolAgentCode").value = editing ? "Código já cadastrado" : "Gerado ao salvar";
      $("schoolAgentHelp").textContent = editing ? "O código atual permanece válido. Para substituí-lo, use Gerar código do agente na lista." : "Código exclusivo gerado automaticamente após cadastrar a instituição.";
      for (const input of form.querySelectorAll('[name="schoolYears"]')) input.checked = yearsOf(editing || {}).includes(input.value);
      staff.reset(details?.staff || []);
      $("institutionStatus").textContent = "";
      $("deleteInstitution").hidden = !editing;
      setBusy(false);
      dialog.showModal();
      $("schoolName").focus();
    } catch (error) {
      setStatus(error.message);
    }
  }
  function showAccess(school, code, credentials = []) {
    $("agentCodeSchool").textContent = `${school.name} · INEP ${school.inep}`;
    $("copyAgentCode").textContent = "Copiar código";
    $("agentCodeCard").hidden = !code;
    $("agentAccessCode").textContent = code || "";
    staff.showCredentials(credentials);
    accessDialog.showModal();
  }
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy || !form.reportValidity()) return;
    try {
      const schoolYears = [...form.querySelectorAll('[name="schoolYears"]')].filter(input => input.checked).map(input => input.value);
      if (!schoolYears.length) throw new Error("Selecione pelo menos um ano escolar atendido pela instituição.");
      const people = staff.drafts();
      setBusy(true);
      $("institutionStatus").textContent = "Salvando instituição e acessos…";
      const result = await request(editing ? `/institutions/${editing.inep}` : "/institutions", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({
          name: $("schoolName").value.trim(),
          inep: $("schoolInep").value.trim(),
          schoolYears,
          staff: people,
          removedStaffIds: staff.removedStaffIds(people),
          ...(editing ? {
            expectedUpdatedAt: editing.updated_at
          } : {})
        })
      });
      const school = result.institution;
      const message = editing ? "Instituição atualizada." : "Instituição cadastrada.";
      dialog.close();
      $("institutionPageStatus").textContent = message;
      // A confirmação dos acessos não depende de gravar o cache ou reler a lista.
      if (result.accessCode || result.credentials?.length) showAccess(school, result.accessCode, result.credentials);
      if (result.selected) selectedInstitution = school.id;
      if (selectedInstitution === school.id) {
        try {
          const old = JSON.parse(localStorage.getItem("alunotec_institution_v1") || "{}");
          localStorage.setItem("alunotec_institution_v1", JSON.stringify({
            ...old,
            schoolName: school.name,
            schoolInep: school.inep,
            schoolYears: yearsOf(school)
          }));
          if (result.selected) window.dispatchEvent(new CustomEvent("alunotec:institution-created"));
        } catch {
          $("institutionPageStatus").textContent = message + " Reabra a página para conferir os dados da instituição.";
        }
      }
      await loadSchools().catch(error => {
        $("institutionPageStatus").textContent = `${message} ${error.message}`;
      });
    } catch (error) {
      $("institutionStatus").textContent = error.message;
    } finally {
      setBusy(false);
    }
  });
  $("newInstitution").addEventListener("click", () => openForm());
  for (const id of ["closeInstitution", "cancelInstitution"]) $(id).addEventListener("click", () => {
    if (!busy) dialog.close();
  });
  dialog.addEventListener("cancel", event => {
    if (busy) event.preventDefault();
  });
  $("closeInstitutionAccess").addEventListener("click", () => accessDialog.close());
  accessDialog.addEventListener("close", () => {
    $("agentAccessCode").textContent = "";
    staff.showCredentials([]);
  });
  $("institutionSearch").addEventListener("input", render);
  $("institutionYearFilter").addEventListener("change", render);
  $("copyAgentCode").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("agentAccessCode").textContent);
      $("copyAgentCode").textContent = "Código copiado";
    } catch {
      $("copyAgentCode").textContent = "Selecione o código para copiar";
    }
  });
  $("deleteInstitution").addEventListener("click", async () => {
    if (!editing || busy) return;
    const confirmation = prompt(`Excluir ${editing.name} e seus dados escolares? Digite o INEP ${editing.inep} para confirmar.`);
    if (confirmation !== editing.inep) return;
    setBusy(true);
    try {
      await request(`/institutions/${editing.inep}`, {
        method: "DELETE",
        body: JSON.stringify({
          confirmInep: confirmation
        })
      });
      window.location.reload();
    } catch (error) {
      setStatus(error.message);
      setBusy(false);
    }
  });
  async function rotateCode(school, element) {
    if (!confirm(`Gerar outro código para ${school.name}? O código anterior deixará de funcionar.`)) return;
    element.disabled = true;
    try {
      const result = await request(`/institutions/${school.inep}/code`, {
        method: "POST",
        body: "{}"
      });
      showAccess(school, result.accessCode);
    } catch (error) {
      setStatus(error.message);
    } finally {
      element.disabled = false;
    }
  }
  async function selectSchool(school, button) {
    button.disabled = true;
    try {
      const client = window.AlunoTecBackendClient;
      if (client?.enabled()) await client.flush();else if (window.AlunoTecBackendState && Object.keys(window.AlunoTecBackendState.snapshot(localStorage)).length) {
        throw new Error("Confira a cópia atual em Dados e cópia de segurança antes de trocar de escola.");
      }
      await request(`/institutions/${encodeURIComponent(school.id)}/select`, {
        method: "POST",
        body: "{}"
      });
      const session = await request("/session");
      const remote = await request("/state");
      const rules = window.AlunoTecBackendState;
      rules.replaceState(localStorage, remote.state);
      const scope = rules.scopeFor(session);
      sessionStorage.setItem(rules.metadataKey(session.user, scope, "revision"), String(remote.revision));
      sessionStorage.setItem(rules.metadataKey(session.user, scope, "sync"), "true");
      sessionStorage.setItem("alunotec_active_scope", scope);
      const previous = JSON.parse(sessionStorage.getItem("alunotecSession") || "{}");
      sessionStorage.setItem("alunotecSession", JSON.stringify({
        ...previous,
        role: session.role,
        isFounder: session.isFounder,
        profile: session.profile,
        institutionId: session.institutionId
      }));
      window.location.reload();
    } catch (error) {
      setStatus(error.message);
      button.disabled = false;
    }
  }
  (async () => {
    try {
      const session = await request("/session");
      authorized = session.authenticated && session.role === "ADMINISTRADOR";
      $("newInstitution").disabled = !authorized;
      if (!authorized) throw new Error("Entre com uma conta administrativa para gerenciar instituições.");
      selectedInstitution = session.institutionId || null;
      await loadSchools();
    } catch (error) {
      $("institutionListStatus").textContent = error.message;
    }
  })();
})();
