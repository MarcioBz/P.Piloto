/* Acesso docente por e-mail previamente cadastrado e senha individual. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const service = window.AlunoTecTeacherService;
  const form = $("teacherLoginForm");
  const dialog = $("teacherLoginDialog");
  const open = $("teacherLoginOpen");
  const close = $("teacherLoginClose");
  if (!form || !dialog || !open || !close) return;
  const email = $("teacherLoginEmail");
  const password = $("teacherLoginPassword");
  const submit = $("teacherLoginSubmit");
  const error = $("teacherLoginError");
  let busy = false;
  $("teacherLoginNotice").textContent = "Somente professores cadastrados pela administração podem entrar. A senha inicial é enviada ao e-mail do cadastro.";
  open.addEventListener("click", () => {
    if (dialog.open) return;
    error.hidden = true;
    dialog.showModal();
    open.setAttribute("aria-expanded", "true");
    email.focus();
  });
  close.addEventListener("click", () => { if (!busy) dialog.close(); });
  dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  dialog.addEventListener("close", () => {
    password.value = "";
    error.hidden = true;
    open.setAttribute("aria-expanded", "false");
    open.focus();
  });
  for (const input of [email, password]) input.addEventListener("input", () => { if (!busy) error.hidden = true; });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()) || password.value.length < 8) {
      error.textContent = "Informe o e-mail cadastrado e uma senha de pelo menos oito caracteres.";
      error.hidden = false;
      return;
    }
    if (!service.enabled) {
      error.textContent = "Abra o AlunoTec pelo servidor da escola para validar o acesso.";
      error.hidden = false;
      return;
    }
    busy = true;
    email.disabled = true;
    password.disabled = true;
    submit.disabled = true;
    form.setAttribute("aria-busy", "true");
    try {
      let verified = await window.AlunoTecAuth.teacherLogin({ email: email.value.trim().toLowerCase(), password: password.value });
      password.value = "";
      if (verified?.authenticated !== true || verified.role !== "PROFESSOR" || !verified.profile?.id) throw new Error("O serviço não confirmou uma conta de professor.");
      if (verified.passwordChangeRequired) verified = await window.AlunoTecPasswordChange.complete(verified);
      sessionStorage.setItem("alunotecSession", JSON.stringify({ mode: "server", role: verified.role,
        profile: verified.profile, name: verified.profile.name || "Professor", institutionId: verified.institutionId || null,
        startedAt: new Date().toISOString() }));
      location.href = new URL("professores/area.html?secao=inicio", location.href).href;
    } catch (problem) {
      password.value = "";
      error.textContent = problem.message || "Não foi possível entrar. Confira o cadastro com a administração.";
      error.hidden = false;
    } finally {
      busy = false;
      email.disabled = false;
      password.disabled = false;
      submit.disabled = false;
      form.setAttribute("aria-busy", "false");
    }
  });
})();
