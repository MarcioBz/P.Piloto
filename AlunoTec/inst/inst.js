/* Cadastro administrativo das escolas e emissão controlada dos códigos de agente. */
"use strict";

(() => {
  if (window.AlunoTecAccess?.canUseCurrentPage?.() === false) return;
  const form = document.getElementById("institutionForm");
  const status = document.getElementById("institutionStatus");
  const listStatus = document.getElementById("institutionListStatus");
  const list = document.getElementById("institutionList");
  const codeCard = document.getElementById("agentCodeCard");
  let csrf = "";
  let isFounder = false;
  let selectedInstitution = null;

  /** Atualiza a mensagem acessível do cadastro sem confundir o elemento com a ação. */
  function setStatus(message) {
    status.textContent = message;
  }

  /** Envia uma solicitação à API da escola e mantém a resposta em JSON. */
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

  /** Carrega a sessão, limita a tela à administração e atualiza a lista de escolas. */
  async function initialize() {
    try {
      const session = await request("/session");
      csrf = session.csrfToken || "";
      if (!session.authenticated || session.role !== "ADMINISTRADOR") {
        form.hidden = true;
        listStatus.textContent = "Entre com a conta administrativa para gerenciar escolas.";
        return;
      }
      isFounder = session.isFounder === true;
      selectedInstitution = session.institutionId || null;
      document.getElementById("institutionRegistration").hidden = !isFounder;
      await loadSchools();
    } catch (error) {
      form.hidden = true;
      listStatus.textContent = `Servidor indisponível: ${error.message}`;
    }
  }

  /** Busca as escolas registradas sem expor códigos existentes. */
  async function loadSchools() {
    const result = await request("/institutions");
    list.replaceChildren();
    if (!result.institutions.length) {
      listStatus.textContent = "Nenhuma escola cadastrada ainda.";
      return;
    }
    listStatus.textContent = isFounder ? "Selecione a escola para gerenciar seus professores e dados. Os códigos antigos não são exibidos." : "Esta é a escola vinculada à sua conta administrativa. Novas escolas e administradores são cadastrados pelos fundadores.";
    for (const school of result.institutions) {
      const row = document.createElement("article");
      row.className = "institution-row";
      const info = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = school.name;
      const details = document.createElement("p");
      details.textContent = `INEP ${school.inep}`;
      info.append(title, details);
      const actions = document.createElement("div");
      actions.className = "institution-row-actions";
      if (isFounder) {
        const choose = document.createElement("button");
        choose.className = "management-button secondary";
        choose.type = "button";
        choose.textContent = school.id === selectedInstitution ? "Escola selecionada" : "Selecionar escola";
        choose.disabled = school.id === selectedInstitution;
        choose.addEventListener("click", () => selectSchool(school, choose));
        actions.append(choose);
      }
      const edit = document.createElement("button");
      edit.className = "management-button secondary";
      edit.type = "button";
      edit.textContent = "Editar nome";
      edit.addEventListener("click", () => renameSchool(school));
      const rotate = document.createElement("button");
      rotate.className = "management-button";
      rotate.type = "button";
      rotate.textContent = "Gerar novo código";
      rotate.addEventListener("click", () => rotateCode(school, rotate));
      actions.append(edit, rotate);
      row.append(info, actions);
      list.append(row);
    }
  }

  /** Salva o nome e o INEP e apresenta o código recém-criado uma única vez. */
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    status.textContent = "Cadastrando escola…";
    codeCard.hidden = true;
    try {
      const data = await request("/institutions", {
        method: "POST",
        body: JSON.stringify({
          name: form.elements.schoolName.value.trim(),
          inep: form.elements.schoolInep.value.replace(/\D/g, ""),
          contactName: form.elements.schoolContactName.value.trim(),
          email: form.elements.schoolContactEmail.value.trim().toLowerCase()
        })
      });
      document.getElementById("agentCodeSchool").textContent = `${data.institution.name} · INEP ${data.institution.inep}`;
      document.getElementById("agentAccessCode").textContent = data.accessCode;
      codeCard.hidden = false;
      if (data.selected) {
        selectedInstitution = data.institution.id;
        const old = JSON.parse(localStorage.getItem("alunotec_institution_v1") || "{}");
        localStorage.setItem("alunotec_institution_v1", JSON.stringify({
          ...old,
          schoolName: data.institution.name,
          schoolInep: data.institution.inep
        }));
        window.dispatchEvent(new CustomEvent("alunotec:institution-created"));
      }
      setStatus("Escola cadastrada. " + (data.delivery?.message || "Cadastre os logins em Contas de acesso e selecione a escola para gerenciar seus dados."));
      form.reset();
      await loadSchools();
    } catch (error) {
      setStatus(error.message);
    } finally {
      button.disabled = false;
    }
  });

  /** Confirma o salvamento da escola atual e carrega a cópia da escola escolhida. */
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

  /** Atualiza o nome da escola sem alterar o código do agente em uso. */
  async function renameSchool(school) {
    const name = prompt("Nome da escola", school.name);
    if (name === null || !name.trim()) return;
    try {
      await request(`/institutions/${school.inep}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: name.trim()
        })
      });
      const saved = JSON.parse(localStorage.getItem("alunotec_institution_v1") || "{}");
      if (saved.schoolInep === school.inep) localStorage.setItem("alunotec_institution_v1", JSON.stringify({
        ...saved,
        schoolName: name.trim()
      }));
      setStatus("Nome atualizado.");
      await loadSchools();
    } catch (error) {
      setStatus(error.message);
    }
  }

  /** Revoga o código anterior, emite outro e mostra o novo código uma única vez. */
  async function rotateCode(school, button) {
    if (!confirm(`Gerar um novo código para ${school.name}? O código atual deixará de funcionar.`)) return;
    button.disabled = true;
    try {
      const result = await request(`/institutions/${school.inep}/code`, {
        method: "POST",
        body: "{}"
      });
      document.getElementById("agentCodeSchool").textContent = `${school.name} · INEP ${school.inep}`;
      document.getElementById("agentAccessCode").textContent = result.accessCode;
      codeCard.hidden = false;
      setStatus("Novo código emitido. O código anterior foi revogado.");
    } catch (error) {
      setStatus(error.message);
    } finally {
      button.disabled = false;
    }
  }

  /** Copia o código recém-emitido para a área de transferência. */
  document.getElementById("copyAgentCode").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(document.getElementById("agentAccessCode").textContent);
      setStatus("Código copiado.");
    } catch {
      setStatus("Não foi possível copiar automaticamente. Selecione o código e copie manualmente.");
    }
  });
  document.getElementById("schoolInep").addEventListener("input", event => {
    event.currentTarget.value = event.currentTarget.value.replace(/\D/g, "").slice(0, 8);
  });
  initialize();
})();
