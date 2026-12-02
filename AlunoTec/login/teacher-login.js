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
    : "Digite seu código individual de 5 dígitos. A entrada só será liberada após a escola ativar a autenticação e o banco compartilhado.";

  // O campo permanece utilizável enquanto a integração é preparada.
  // Digitar um código não autentica o professor nem libera suas turmas.
  code.disabled = false;
  button.disabled = false;

  openButton.addEventListener("click", () => {
    if (dialog.open) return;
    error.hidden = true;
    dialog.showModal();
    openButton.setAttribute("aria-expanded", "true");
    code.focus();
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

  code.addEventListener("input", () => {
    if (!busy) error.hidden = true;
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy) return;

    if (!/^\d{5}$/.test(code.value)) {
      error.textContent = "Digite os 5 dígitos do código individual.";
      error.hidden = false;
      code.focus();
      return;
    }

    // Sem provedor real, explica a pendência sem validar códigos locais,
    // criar sessão ou redirecionar para dados privados do professor.
    if (!service.enabled) {
      error.textContent = "Não é possível validar o código ainda. O serviço de autenticação da escola precisa ser configurado para liberar a entrada.";
      error.hidden = false;
      return;
    }

    busy = true;
    code.disabled = true;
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
      code.disabled = false;
      button.disabled = false;
      form.setAttribute("aria-busy", "false");
    }
  });
})();
