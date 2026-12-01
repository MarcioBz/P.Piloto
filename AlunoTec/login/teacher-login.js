/* ==========================================================
   LOGIN DO PROFESSOR
   Abre o formulário existente em um pop-up e mantém a autenticação
   exclusivamente no serviço configurado pela escola.
========================================================== */
(() => {
  "use strict";

  const service = window.AlunoTecTeacherService;
  const form = document.getElementById("teacherLoginForm");
  const dialog = document.getElementById("teacherLoginDialog");
  const openButton = document.getElementById("teacherLoginOpen");
  const closeButton = document.getElementById("teacherLoginClose");

  if (!form || !dialog || !openButton || !closeButton) return;

  const code = document.getElementById("teacherLoginCode");
  const button = document.getElementById("teacherLoginSubmit");
  const error = document.getElementById("teacherLoginError");
  const notice = document.getElementById("teacherLoginNotice");
  let busy = false;

  notice.textContent = service.enabled
    ? "Use o código fornecido pela secretaria. As turmas são verificadas pelo serviço da escola."
    : "Acesso ainda não ativado. A escola precisa conectar seu serviço de autenticação e banco compartilhado.";

  code.disabled = !service.enabled;
  button.disabled = !service.enabled;

  openButton.addEventListener("click", () => {
    if (dialog.open) return;
    error.hidden = true;
    dialog.showModal();
    openButton.setAttribute("aria-expanded", "true");
    (service.enabled ? code : closeButton).focus();
  });

  function close() {
    if (!busy && dialog.open) dialog.close();
  }

  closeButton.addEventListener("click", close);

  // O clique no fundo fecha somente quando fica fora do cartão.
  dialog.addEventListener("click", event => {
    if (event.target !== dialog || busy) return;
    const bounds = dialog.getBoundingClientRect();
    if (
      event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom
    ) {
      close();
    }
  });

  dialog.addEventListener("cancel", event => {
    if (busy) event.preventDefault();
  });

  dialog.addEventListener("close", () => {
    code.value = "";
    error.hidden = true;
    openButton.setAttribute("aria-expanded", "false");
    openButton.focus();
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy || !service.enabled) return;

    if (!/^\d{5}$/.test(code.value)) {
      error.textContent = "Digite os 5 dígitos do código individual.";
      error.hidden = false;
      code.focus();
      return;
    }

    busy = true;
    button.disabled = true;
    error.hidden = true;
    form.setAttribute("aria-busy", "true");

    try {
      await window.AlunoTecAuth.teacherLogin(code.value);
      code.value = "";
      location.href = new URL("professores/area.html", location.href).href;
    } catch (problem) {
      code.value = "";
      error.textContent = problem.message || "Não foi possível entrar. Confira seu código com a secretaria.";
      error.hidden = false;
    } finally {
      busy = false;
      button.disabled = !service.enabled;
      form.setAttribute("aria-busy", "false");
    }
  });
})();
