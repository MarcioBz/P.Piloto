/* Consulta e alteração explícita de credenciais, somente com sessão administrativa. */
(() => {
  "use strict";

  const dialog = document.createElement("dialog");
  dialog.id = "institutionCredentialDialog";
  dialog.className = "institution-dialog institution-access-dialog";
  dialog.setAttribute("aria-labelledby", "credentialDialogTitle");
  dialog.innerHTML = `<header class="institution-dialog-heading"><h2 id="credentialDialogTitle">Acessos da instituição</h2><button type="button" class="institution-close" data-close aria-label="Fechar acessos">×</button></header>
    <div class="institution-dialog-body"><p id="credentialSchool"></p><label class="management-field" for="credentialAccount">Selecione a conta<select id="credentialAccount" data-at-select><option value="">Selecione uma conta</option></select></label>
    <p class="institution-help">A senha ou o código só muda quando você confirma uma alteração. A consulta não gera outra credencial.</p>
    <section class="credential-card"><span id="credentialLabel">Senha ou código atual</span><output id="credentialValue" aria-live="polite">Selecione uma conta</output><div class="institution-row-actions"><button class="management-button secondary" id="credentialReveal" type="button" disabled>Mostrar</button><button class="management-button secondary" id="credentialCopy" type="button" disabled>Copiar</button></div></section>
    <p id="credentialFeedback" class="institution-help" role="status" aria-live="polite"></p></div>
    <footer class="institution-dialog-footer"><div class="institution-footer-actions"><button class="management-button secondary" type="button" data-done>Fechar</button><button class="management-button" id="credentialReset" type="button" disabled>Alterar credencial</button></div></footer>`;
  document.body.append(dialog);
  const $ = id => dialog.querySelector("#" + id);
  const select = $("credentialAccount");
  const roles = {
    SECRETARIA_ESCOLAR: "Secretária escolar",
    COORDENADOR: "Coordenação",
    AGENTE_EDUCACIONAL: "Agente educacional"
  };
  let school = null;
  let accounts = [];
  let csrf = "";
  let currentValue = null;
  let busy = false;
  let generation = 0;
  window.AlunoTecSelect?.enhance(select);
  async function api(path, options = {}) {
    const response = await fetch(path, {
      credentials: "same-origin",
      cache: "no-store",
      ...options,
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrf
      }
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Não foi possível concluir a operação.");
    return data;
  }
  const selected = () => accounts.find(item => item.id === select.value);
  function refresh() {
    const account = selected();
    select.disabled = busy;
    $("credentialReveal").disabled = busy || !account || !account.credentialUpdatedAt && !currentValue;
    $("credentialReset").disabled = busy || !account || account.status !== "active";
    $("credentialCopy").disabled = busy || !currentValue;
    $("credentialLabel").textContent = account?.role === "AGENTE_EDUCACIONAL" ? "Código atual do agente" : "Senha atual da conta";
    $("credentialReset").textContent = account?.role === "AGENTE_EDUCACIONAL" ? "Gerar novo código" : "Gerar nova senha";
    window.AlunoTecSelect?.refresh(select);
  }
  function clearValue() {
    currentValue = null;
    $("credentialValue").textContent = selected() ? "••••••••" : "Selecione uma conta";
    $("credentialReveal").textContent = "Mostrar";
  }
  select.addEventListener("change", () => {
    clearValue();
    const account = selected();
    $("credentialFeedback").textContent = account && !account.credentialUpdatedAt ? "A credencial antiga existe apenas como hash e não pode ser recuperada. Uma nova credencial só será criada se você confirmar a alteração." : "";
    refresh();
  });
  function close() {
    if (!busy) dialog.close();
  }
  dialog.querySelector("[data-close]").addEventListener("click", close);
  dialog.querySelector("[data-done]").addEventListener("click", close);
  dialog.addEventListener("cancel", event => {
    if (busy) event.preventDefault();
  });
  dialog.addEventListener("close", () => {
    generation++;
    clearValue();
    accounts = [];
    school = null;
    csrf = "";
  });
  async function open(institution, mode = "view") {
    if (dialog.open) return;
    const requestId = ++generation;
    school = institution;
    currentValue = null;
    select.replaceChildren(new Option("Carregando contas…", ""));
    select.value = "";
    accounts = [];
    busy = true;
    refresh();
    $("credentialDialogTitle").textContent = mode === "change" ? "Alterar senha ou código" : "Senhas e códigos da instituição";
    $("credentialSchool").textContent = `${institution.name} · INEP ${institution.inep}`;
    $("credentialFeedback").textContent = "Carregando contas…";
    clearValue();
    dialog.showModal();
    try {
      const session = await api("/api/session");
      if (!session.authenticated || session.role !== "ADMINISTRADOR") throw new Error("Somente administradores podem consultar os acessos.");
      csrf = session.csrfToken;
      const data = await api(`/api/institutions/${institution.inep}/accesses`);
      if (requestId !== generation || !dialog.open) return;
      accounts = data.accounts;
      select.replaceChildren(new Option("Selecione uma conta", ""));
      for (const account of accounts) select.add(new Option(`${roles[account.role]} · ${account.name}${account.status === "inactive" ? " · Inativa" : ""}`, account.id));
      select.value = "";
      $("credentialFeedback").textContent = "Escolha a conta para consultar ou alterar sua credencial.";
    } catch (error) {
      $("credentialFeedback").textContent = error.message;
    } finally {
      busy = false;
      refresh();
    }
  }
  async function operate(action) {
    const account = selected();
    if (!account || busy || !school) return;
    if (action === "reveal" && currentValue) {
      clearValue();
      refresh();
      return;
    }
    busy = true;
    refresh();
    if (action === "reset" && !(await window.AlunoTecDialog?.confirm({
      title: "Alterar credencial",
      message: `Gerar uma nova credencial para ${account.name}? A anterior deixará de funcionar e as sessões desse acesso serão encerradas.`,
      confirmLabel: "Gerar nova credencial"
    }))) {
      busy = false;
      refresh();
      return;
    }
    try {
      const result = await api(`/api/institutions/${school.inep}/accesses/${action}`, {
        method: "POST",
        body: JSON.stringify({
          accountId: account.id,
          role: account.role
        })
      });
      currentValue = result.value;
      account.credentialUpdatedAt = result.updatedAt;
      $("credentialValue").textContent = currentValue;
      $("credentialReveal").textContent = "Ocultar";
      $("credentialFeedback").textContent = action === "reset" ? "Credencial alterada. Essa é a versão atual e poderá ser consultada novamente por um administrador." : "Credencial atual. Nenhuma alteração foi realizada.";
    } catch (error) {
      $("credentialFeedback").textContent = error.message;
    } finally {
      busy = false;
      refresh();
    }
  }
  $("credentialReveal").addEventListener("click", () => operate("reveal"));
  $("credentialReset").addEventListener("click", () => operate("reset"));
  $("credentialCopy").addEventListener("click", async () => {
    if (!currentValue) return;
    try {
      await navigator.clipboard.writeText(currentValue);
      $("credentialFeedback").textContent = "Credencial copiada.";
    } catch {
      $("credentialFeedback").textContent = "Selecione a credencial para copiar.";
    }
  });
  window.AlunoTecInstitutionAccess = Object.freeze({
    open
  });
})();
