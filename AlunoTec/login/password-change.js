/* A sessão com senha inicial só permite trocar a senha ou sair. A API
   mantém essa regra mesmo se alguém tentar abrir uma aba diretamente. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const dialog = $("initialPasswordDialog");
  if (!dialog) return;
  let activeSession = null;
  let pending = null;
  let resolveChange;
  let rejectChange;
  let busy = false;
  async function api(path, options = {}) {
    const response = await fetch(path, { credentials: "same-origin", cache: "no-store", ...options,
      headers: { "Content-Type": "application/json", ...(activeSession?.csrfToken ? { "X-CSRF-Token": activeSession.csrfToken } : {}) } });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || "Não foi possível atualizar sua senha.");
    return result;
  }
  function complete(session) {
    if (!session.passwordChangeRequired) return Promise.resolve(session);
    if (pending) return pending;
    activeSession = session;
    $("initialPasswordForm").reset();
    $("initialPasswordError").textContent = "";
    pending = new Promise((resolve, reject) => { resolveChange = resolve; rejectChange = reject; });
    dialog.showModal();
    $("initialCurrentPassword").focus();
    return pending;
  }
  dialog.addEventListener("cancel", event => event.preventDefault());
  $("initialPasswordForm").addEventListener("submit", async event => {
    event.preventDefault();
    if (busy || !$("initialPasswordForm").reportValidity()) return;
    if ($("initialNewPassword").value !== $("initialConfirmPassword").value) {
      $("initialPasswordError").textContent = "As novas senhas não coincidem.";
      return;
    }
    busy = true;
    $("saveInitialPassword").disabled = true;
    try {
      await api("/api/account/change-password", { method: "POST", body: JSON.stringify({
        currentPassword: $("initialCurrentPassword").value, newPassword: $("initialNewPassword").value,
      }) });
      const verified = await api("/api/session");
      if (!verified.authenticated || verified.passwordChangeRequired) throw new Error("Entre novamente para confirmar a troca da senha.");
      $("initialPasswordForm").reset();
      dialog.close();
      const done = resolveChange;
      pending = null;
      done(verified);
    } catch (error) { $("initialPasswordError").textContent = error.message; }
    finally { busy = false; $("saveInitialPassword").disabled = false; }
  });
  $("cancelInitialPassword").addEventListener("click", async () => {
    if (busy) return;
    try {
      await api("/api/auth/logout", { method: "POST", body: "{}" });
      $("initialPasswordForm").reset();
      dialog.close();
      sessionStorage.removeItem("alunotecSession");
      const cancel = rejectChange;
      pending = null;
      cancel(new Error("Acesso encerrado. A senha inicial ainda precisa ser trocada."));
    } catch (error) { $("initialPasswordError").textContent = error.message; }
  });
  window.AlunoTecPasswordChange = Object.freeze({ complete });
  document.addEventListener("DOMContentLoaded", async () => {
    if (new URL(location.href).searchParams.get("trocar-senha") !== "1") return;
    try {
      const session = await api("/api/session");
      if (!session.authenticated || !session.passwordChangeRequired) return;
      const verified = await complete(session);
      sessionStorage.setItem("alunotecSession", JSON.stringify({ mode: "server", role: verified.role,
        profile: verified.profile, name: verified.profile.name, institutionId: verified.institutionId }));
      location.href = window.AlunoTecPermissions.routeFor(verified.role, "dashboard");
    } catch { /* Sem sessão, a tela normal de entrada permanece disponível. */ }
  });
})();
