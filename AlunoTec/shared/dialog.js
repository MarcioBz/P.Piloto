/* Confirmações do AlunoTec: texto seguro, foco e fechamento consistentes. */
(() => {
  "use strict";

  let active = null;
  function confirmAction({
    title = "Confirmar ação",
    message,
    confirmLabel = "Confirmar",
    cancelLabel = "Cancelar"
  }) {
    if (active) return active;
    const previous = document.activeElement;
    const dialog = document.createElement("dialog");
    dialog.className = "at-confirm-dialog";
    dialog.setAttribute("aria-labelledby", "atConfirmTitle");
    dialog.setAttribute("aria-describedby", "atConfirmMessage");
    dialog.innerHTML = '<header><h2 id="atConfirmTitle"></h2></header><div class="at-confirm-body"><p id="atConfirmMessage"></p></div><footer><button type="button" data-cancel></button><button type="button" data-confirm></button></footer>';
    dialog.querySelector("h2").textContent = title;
    dialog.querySelector("p").textContent = message;
    const cancel = dialog.querySelector("[data-cancel]");
    const accept = dialog.querySelector("[data-confirm]");
    cancel.textContent = cancelLabel;
    accept.textContent = confirmLabel;
    active = new Promise(resolve => {
      let settled = false;
      function finish(value) {
        if (settled) return;
        settled = true;
        if (dialog.open) dialog.close();
        dialog.remove();
        active = null;
        previous?.focus();
        resolve(value);
      }
      cancel.addEventListener("click", () => finish(false));
      accept.addEventListener("click", () => finish(true));
      dialog.addEventListener("cancel", event => {
        event.preventDefault();
        finish(false);
      });
      dialog.addEventListener("close", () => finish(false));
    });
    document.body.append(dialog);
    dialog.showModal();
    cancel.focus();
    return active;
  }
  window.AlunoTecDialog = Object.freeze({
    confirm: confirmAction
  });
})();
