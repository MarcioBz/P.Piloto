/* Acesso docente pelo código individual conferido no servidor. */
(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const service = window.AlunoTecTeacherService;
  const form = $("teacherLoginForm");
  const dialog = $("teacherLoginDialog");
  const open = $("teacherLoginOpen");
  const close = $("teacherLoginClose");
  if (!form || !dialog || !open || !close) return;
  const code = $("teacherLoginCode");
  const submit = $("teacherLoginSubmit");
  const error = $("teacherLoginError");
  let busy = false;
  $("teacherLoginNotice").textContent = "O código é individual e permite acessar somente suas turmas vinculadas.";
  open.addEventListener("click", () => {
    if (dialog.open) return;
    error.hidden = true;
    dialog.showModal();
    open.setAttribute("aria-expanded", "true");
    code.focus();
  });
  close.addEventListener("click", () => {
    if (!busy) dialog.close();
  });
  dialog.addEventListener("cancel", event => {
    if (busy) event.preventDefault();
  });
  dialog.addEventListener("close", () => {
    code.value = "";
    error.hidden = true;
    open.setAttribute("aria-expanded", "false");
    open.focus();
  });
  for (const input of [code]) input.addEventListener("input", () => {
    if (!busy) error.hidden = true;
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy) return;
    if (!/^\d{5}$/.test(code.value)) {
      error.textContent = "Informe o código individual de exatamente 5 dígitos.";
      error.hidden = false;
      return;
    }
    if (!service.enabled) {
      error.textContent = "Abra o AlunoTec pelo servidor da escola para validar o acesso.";
      error.hidden = false;
      return;
    }
    busy = true;
    $("teacherLoginSubmitText").textContent = "ENTRANDO…";
    close.disabled = true;
    code.disabled = true;
    submit.disabled = true;
    form.setAttribute("aria-busy", "true");
    try {
      let verified = await window.AlunoTecAuth.teacherLogin({
        code: code.value
      });
      code.value = "";
      if (verified?.authenticated !== true || verified.role !== "PROFESSOR" || !verified.profile?.id) throw new Error("O serviço não confirmou uma conta de professor.");
      if (verified.passwordChangeRequired) verified = await window.AlunoTecPasswordChange.complete(verified);
      sessionStorage.setItem("alunotecSession", JSON.stringify({
        mode: "server",
        role: verified.role,
        profile: verified.profile,
        name: verified.profile.name || "Professor",
        institutionId: verified.institutionId || null,
        startedAt: new Date().toISOString()
      }));
      location.href = new URL("professores/area.html?secao=inicio", location.href).href;
    } catch (problem) {
      code.value = "";
      error.textContent = problem.message || "Não foi possível entrar. Confira o cadastro com a administração.";
      error.hidden = false;
    } finally {
      busy = false;
      $("teacherLoginSubmitText").textContent = "ENTRAR";
      close.disabled = false;
      code.disabled = false;
      submit.disabled = false;
      form.setAttribute("aria-busy", "false");
    }
  });
})();
