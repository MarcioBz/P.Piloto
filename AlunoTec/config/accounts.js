/* Contas individuais e diagnóstico de integrações, no visual já usado pela
   administração. Segredos continuam exclusivamente no servidor. */
(() => {
  "use strict";

  const sections = ["onlineAccounts", "integrationSettings"];
  const $ = id => document.getElementById(id);
  if (window.AlunoTecAccess?.session()?.mode !== "server") {
    sections.forEach(id => {
      $(id).hidden = true;
    });
    return;
  }
  let csrf = "";
  let editing = "";
  let records = [];
  let isFounder = false;
  let currentInstitution = null;
  let schools = [];
  const labels = {
    ADMINISTRADOR: "Administração",
    SECRETARIA_ESCOLAR: "Secretária escolar",
    COORDENADOR: "Coordenação",
    AGENTE_EDUCACIONAL: "Agente educacional",
    PROFESSOR: "Professor"
  };
  async function api(path, options = {}) {
    const response = await fetch(path, {
      credentials: "same-origin",
      cache: "no-store",
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(csrf ? {
          "X-CSRF-Token": csrf
        } : {})
      }
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || "Não foi possível concluir a solicitação.");
    return result;
  }
  function reset() {
    editing = "";
    $("accountForm").reset();
    $("accountRole").value = "SECRETARIA_ESCOLAR";
    $("accountRole").disabled = false;
    $("accountEmail").disabled = false;
    $("accountInstitutionField").hidden = false;
    $("accountInstitution").disabled = false;
    $("accountInstitution").required = true;
    $("accountInstitution").value = currentInstitution || "";
    $("saveAccount").textContent = "Cadastrar conta";
    $("accountFormTitle").textContent = "Nova conta individual";
    window.AlunoTecSelect?.refreshAll();
  }
  async function loadAccounts() {
    const result = await api("/api/accounts");
    records = result.accounts;
    $("accountRows").replaceChildren();
    for (const item of records) {
      const row = document.createElement("article");
      row.className = "account-row";
      const copy = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = item.name || "Nome pendente";
      const email = document.createElement("p");
      email.textContent = item.email;
      const status = document.createElement("small");
      const schoolName = schools.find(school => school.id === item.institutionId)?.name;
      status.textContent = `${item.isFounder ? "Fundador" : labels[item.role] || item.role} · ${item.status === "active" ? "Ativa" : "Inativa"}${item.isFounder ? " · Acesso global" : schoolName ? " · " + schoolName : " · Sem escola vinculada"}${item.passwordReady ? "" : " · Senha ainda não definida"}`;
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "management-button secondary";
      edit.textContent = "Editar conta";
      edit.addEventListener("click", () => {
        editing = item.id;
        $("accountName").value = item.name;
        $("accountEmail").value = item.email;
        $("accountRole").value = item.role;
        $("accountRole").disabled = !["SECRETARIA_ESCOLAR", "COORDENADOR"].includes(item.role);
        $("accountEmail").disabled = Boolean(item.initialAdministrator);
        $("accountInstitutionField").hidden = item.isFounder;
        $("accountInstitution").value = item.institutionId || "";
        $("accountInstitution").required = !item.isFounder;
        $("accountInstitution").disabled = item.isFounder || Boolean(item.teacherId);
        $("accountStatus").value = item.status;
        $("accountFormTitle").textContent = "Editar conta individual";
        $("saveAccount").textContent = "Salvar conta";
        $("accountName").focus();
        window.AlunoTecSelect?.refreshAll();
      });
      copy.append(name, email, status);
      const actions = document.createElement("div");
      actions.className = "management-actions";
      const send = document.createElement("button");
      send.className = "management-button secondary";
      send.type = "button";
      send.textContent = "Enviar nova senha inicial";
      send.addEventListener("click", async () => {
        if (!confirm(`Enviar uma nova senha inicial para ${item.email}? A senha atual será substituída e as sessões dessa conta serão encerradas.`)) return;
        send.disabled = true;
        try {
          const result = await api(`/api/accounts/${encodeURIComponent(item.id)}/send-password`, {
            method: "POST",
            body: "{}"
          });
          $("accountFeedback").textContent = result.message;
          await loadAccounts();
        } catch (error) {
          $("accountFeedback").textContent = error.message;
        } finally {
          send.disabled = false;
        }
      });
      actions.append(edit, send);
      row.append(copy, actions);
      $("accountRows").append(row);
    }
  }
  async function loadSchools() {
    const result = await api("/api/institutions");
    schools = result.institutions || [];
    $("accountInstitution").replaceChildren();
    const empty = document.createElement("option");
    empty.value = "";
    empty.textContent = "Selecione a escola";
    $("accountInstitution").append(empty);
    for (const school of schools) {
      const option = document.createElement("option");
      option.value = school.id;
      option.textContent = school.name;
      $("accountInstitution").append(option);
    }
  }
  async function integrations() {
    const data = await api("/api/integrations/status");
    $("supabaseStatus").textContent = data.supabase.centralized && data.supabase.connected ? "Contas e dados centralizados" : data.supabase.connected ? "Conectado ao projeto" : data.supabase.configured ? "Configurado · teste a conexão" : "Modo local · centralização pendente";
    $("supabaseDetails").textContent = data.supabase.lastError || data.supabase.project || "Configure DATABASE_URL e execute a migração para o PostgreSQL do Supabase.";
    $("gmailStatus").textContent = data.gmail.configured ? "Remetente configurado" : "Configuração pendente no servidor";
    $("gmailDetails").textContent = data.gmail.lastError || (data.gmail.sender ? `Remetente: ${data.gmail.sender}` : "Defina o Gmail remetente e a senha de app no servidor.");
    $("checkSupabase").disabled = !data.supabase.configured;
    $("testGmail").disabled = !data.gmail.configured;
  }
  $("accountForm").addEventListener("submit", async event => {
    event.preventDefault();
    if (!$("accountForm").reportValidity()) return;
    $("saveAccount").disabled = true;
    try {
      const result = await api(editing ? "/api/accounts/" + encodeURIComponent(editing) : "/api/accounts", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({
          name: $("accountName").value.trim(),
          email: $("accountEmail").value.trim().toLowerCase(),
          role: $("accountRole").value,
          status: $("accountStatus").value,
          institutionId: $("accountInstitution").value
        })
      });
      $("accountFeedback").textContent = result.message || "Conta atualizada.";
      if (result.credentials) {
        const person = result.credentials;
        const password = document.createElement("output");
        password.textContent = ` Senha inicial: ${person.initialPassword} `;
        const copy = document.createElement("button");
        copy.type = "button";
        copy.className = "management-button secondary";
        copy.textContent = "Copiar senha";
        copy.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(person.initialPassword);
            copy.textContent = "Senha copiada";
          } catch {
            copy.textContent = "Selecione a senha para copiar";
          }
        });
        $("accountFeedback").append(password, copy);
      }
      reset();
      ["accountRole", "accountStatus"].forEach(id => window.AlunoTecSelect?.enhance($(id)));
      await loadAccounts();
    } catch (error) {
      $("accountFeedback").textContent = error.message;
    } finally {
      $("saveAccount").disabled = false;
    }
  });
  $("resetAccount").addEventListener("click", reset);
  for (const [id, route] of [["checkSupabase", "/api/integrations/check"], ["testGmail", "/api/integrations/test-email"]]) {
    $(id).addEventListener("click", async () => {
      $(id).disabled = true;
      try {
        await api(route, {
          method: "POST",
          body: "{}"
        });
        $("integrationFeedback").textContent = id === "testGmail" ? "O Gmail aceitou a mensagem de teste para o e-mail da sua conta." : "Conexão com o Supabase confirmada.";
      } catch (error) {
        $("integrationFeedback").textContent = error.message;
      } finally {
        await integrations().catch(() => {});
      }
    });
  }
  (async () => {
    try {
      const session = await api("/api/session");
      if (!session.authenticated || session.role !== "ADMINISTRADOR") {
        sections.forEach(id => {
          $(id).hidden = true;
        });
        return;
      }
      csrf = session.csrfToken;
      isFounder = session.isFounder === true;
      currentInstitution = session.institutionId || null;
      $("accountAdministratorOption").disabled = !isFounder;
      $("accountsPolicy").textContent = isFounder ? "Como fundador, você pode cadastrar administradores e funcionários, vinculando cada pessoa à escola correta. Professores usam os códigos gerados na aba Professores." : "Você pode cadastrar secretárias e coordenadores e gerenciar as instituições. Somente fundadores concedem acesso administrativo global. Professores são cadastrados na aba Professores.";
      await loadSchools();
      window.AlunoTecSelect?.enhanceMarked();
      reset();
      await Promise.all([loadAccounts(), integrations()]);
    } catch (error) {
      $("accountFeedback").textContent = error.message;
    }
  })();
})();
