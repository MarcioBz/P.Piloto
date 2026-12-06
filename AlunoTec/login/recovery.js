/* ==========================================================
   RECUPERAÇÃO DE SENHA POR E-MAIL
   O serviço da escola gera, envia e valida o código. O navegador
   mantém o desafio somente em memória e não cria uma sessão local.
========================================================== */
(() => {
  "use strict";

  // $: Executa a etapa correspondente.
  const $ = id => document.getElementById(id);
  const trigger = $("forgotPassword");
  const dialog = $("passwordRecoveryDialog");
  if (!trigger || !dialog) return;

  const requestForm = $("requestRecoveryForm");
  const resetForm = $("resetPasswordForm");
  const emailInput = $("recoveryEmail");
  const codeInput = $("recoveryCode");
  const passwordInput = $("recoveryNewPassword");
  const confirmInput = $("recoveryConfirmPassword");
  const requestButton = $("requestRecoveryCode");
  const resetButton = $("saveRecoveryPassword");
  const error = $("passwordRecoveryError");
  const inputs = [emailInput, codeInput, passwordInput, confirmInput];
  let generation = 0;
  let deliveryAvailable = null;
  let busy = false;
  let accountEmail = "";
  let challengeId = "";

  // provider: Executa provider.
  function provider() {
    const auth = window.AlunoTecAuth;
    return typeof auth?.forgotPassword === "function" &&
      typeof auth?.resetPassword === "function" ? auth : null;
  }

  // updateAvailability: Atualiza availability.
  function updateAvailability() {
    const available = Boolean(provider()) && deliveryAvailable !== false;
    const notice = $("passwordRecoveryAvailability");
    notice.hidden = available;
    notice.textContent = available ? "" :
      "A administração precisa configurar o Gmail de envio para liberar a recuperação por e-mail.";
    requestButton.disabled = busy || !available;
    resetButton.disabled = busy || !available;
    $("changeRecoveryEmail").disabled = busy;
  }

  // showError: Exibe erro.
  function showError(text = "") {
    error.textContent = text;
    error.hidden = !text;
  }

  // showStep: Exibe step.
  function showStep(step) {
    requestForm.hidden = step !== "email";
    resetForm.hidden = step !== "code";
    $("passwordRecoverySuccess").hidden = step !== "success";
  }

  // clearSecrets: Limpa secrets.
  function clearSecrets() {
    codeInput.value = "";
    passwordInput.value = "";
    confirmInput.value = "";
  }

  // clearState: Limpa estado.
  function clearState() {
    generation++;
    busy = false;
    accountEmail = "";
    challengeId = "";
    emailInput.value = "";
    clearSecrets();
    for (const input of inputs) input.disabled = false;
    showStep("email");
    showError();
    $("recoverySentNotice").textContent = "";
    updateAvailability();
  }

  // setBusy: Define busy.
  function setBusy(value) {
    busy = value;
    for (const input of inputs) input.disabled = value;
    requestButton.textContent = value ? "Enviando…" : "Enviar código por e-mail";
    resetButton.textContent = value ? "Salvando…" : "Salvar nova senha";
    requestForm.setAttribute("aria-busy", String(value));
    resetForm.setAttribute("aria-busy", String(value));
    updateAvailability();
  }

  // active: Executa active.
  const active = token => dialog.open && token === generation;

  // open: Abre a etapa correspondente.
  function open() {
    if (dialog.open) return;
    clearState();
    emailInput.value = $("email")?.value.trim() || "";
    dialog.showModal();
    trigger.setAttribute("aria-expanded", "true");
    emailInput.focus();
  }

  trigger.addEventListener("click", open);
  $("closePasswordRecovery").addEventListener("click", () => dialog.close());
  $("returnFromRecovery").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    clearState();
    trigger.setAttribute("aria-expanded", "false");
    trigger.focus();
  });
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (
      event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom
    ) {
      dialog.close();
    }
  });

  requestForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy || !requestForm.reportValidity()) return;
    const auth = provider();
    if (!auth) {
      updateAvailability();
      return;
    }

    const token = generation;
    const email = emailInput.value.trim().toLowerCase();
    showError();
    setBusy(true);

    try {
      const response = await auth.forgotPassword({ email, delivery: "email_code" });
      if (!active(token)) return;
      if (
        response?.accepted !== true ||
        response.delivery !== "email_code" ||
        typeof response.challengeId !== "string" ||
        !response.challengeId || response.challengeId.length > 256
      ) {
        throw new Error("O serviço não confirmou a solicitação de um código por e-mail.");
      }

      accountEmail = email;
      challengeId = response.challengeId;
      clearSecrets();
      $("recoverySentNotice").textContent =
        `Se ${email} estiver cadastrado, você receberá um código. Confira também o spam.`;
      showStep("code");
    } catch (problem) {
      if (active(token)) showError(problem?.message || "Não foi possível solicitar o código. Tente novamente.");
    } finally {
      if (active(token)) {
        setBusy(false);
        if (!resetForm.hidden) codeInput.focus();
      }
    }
  });

  codeInput.addEventListener("input", () => {
    codeInput.value = codeInput.value.replace(/\D/g, "").slice(0, 6);
    showError();
  });

  $("changeRecoveryEmail").addEventListener("click", () => {
    if (busy) return;
    challengeId = "";
    accountEmail = "";
    clearSecrets();
    showStep("email");
    showError();
    emailInput.focus();
  });

  resetForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy || !resetForm.reportValidity()) return;
    const auth = provider();
    if (!auth || !challengeId) {
      showError("Solicite um novo código para continuar.");
      return;
    }
    if (!/^\d{6}$/.test(codeInput.value)) {
      showError("Informe os seis dígitos recebidos por e-mail.");
      codeInput.focus();
      return;
    }
    if (passwordInput.value.length < 8) {
      showError("Use uma senha com pelo menos oito caracteres.");
      passwordInput.focus();
      return;
    }
    if (passwordInput.value !== confirmInput.value) {
      showError("As senhas não coincidem.");
      confirmInput.focus();
      return;
    }

    const token = generation;
    const payload = {
      email: accountEmail,
      challengeId,
      code: codeInput.value,
      password: passwordInput.value,
    };
    showError();
    setBusy(true);

    try {
      const response = await auth.resetPassword(payload);
      if (!active(token)) return;
      if (response?.changed !== true) {
        throw new Error("O serviço não confirmou a alteração da senha.");
      }

      clearSecrets();
      challengeId = "";
      if ($("email")) $("email").value = accountEmail;
      if ($("password")) $("password").value = "";
      showStep("success");
    } catch (problem) {
      if (active(token)) showError(problem?.message || "Não foi possível alterar a senha. Confira o código recebido.");
    } finally {
      if (active(token)) {
        setBusy(false);
        if (!$("passwordRecoverySuccess").hidden) $("returnFromRecovery").focus();
      }
    }
  });

  // Abrir a janela não concede acesso: somente os envios dependem do serviço.
  document.addEventListener("DOMContentLoaded", () => {
    trigger.disabled = false;
    trigger.title = "Recuperar senha por e-mail";
    updateAvailability();
    const check = window.AlunoTecAuth?.recoveryStatus;
    if (typeof check === "function") check().then(result => {
      deliveryAvailable = result.available === true;
      updateAvailability();
    }).catch(() => { deliveryAvailable = false; updateAvailability(); });
  });
})();
