/* O visitante escolhe explicitamente uma instituição, com as mesmas opções visuais dos demais acessos. */
(() => {
  "use strict";

  const dialog = document.createElement("dialog");
  dialog.id = "guestInstitutionDialog";
  dialog.className = "teacher-login-dialog at-auth-dialog at-guest-dialog";
  dialog.setAttribute("aria-labelledby", "guestTitle");
  dialog.setAttribute("aria-describedby", "guestIntro");
  dialog.innerHTML = `<button class="access-modal-close" type="button" aria-label="Fechar escolha de instituição"><svg class="icon" aria-hidden="true"><use href="#icon-close" /></svg></button>
    <div class="access-modal-icon" aria-hidden="true"><svg class="icon"><use href="#icon-guest" /></svg></div>
    <div class="access-modal-header"><span>ACESSO VISITANTE</span><h2 id="guestTitle">Escolha uma instituição</h2><p id="guestIntro">Consulte os indicadores públicos da escola em modo de leitura.</p></div>
    <form id="guestSchoolForm">
      <div class="modal-field"><label for="guestSchool">Instituição</label><div class="at-auth-school-select"><svg class="icon at-auth-school-icon" aria-hidden="true"><use href="#icon-building" /></svg><select id="guestSchool" data-at-select required disabled><option value="">Selecione uma instituição</option></select></div></div>
      <p id="guestMessage" class="at-auth-status" role="status" aria-live="polite"></p>
      <button type="submit" id="guestEnter" class="primary-button institutional-submit at-auth-submit" disabled><span id="guestEnterText">Entrar como visitante</span><svg class="icon" aria-hidden="true"><use href="#icon-arrow" /></svg></button>
      <div class="institutional-info"><svg class="icon" aria-hidden="true"><use href="#icon-shield" /></svg><p>Acesso de <strong>Visitante</strong> para consulta. As informações da instituição permanecem protegidas contra alterações.</p></div>
    </form>`;
  document.body.append(dialog);
  const select = dialog.querySelector("select");
  const message = dialog.querySelector("#guestMessage");
  const enter = dialog.querySelector("#guestEnter");
  const close = dialog.querySelector("button");
  let busy = false;
  let generation = 0;
  const selector = window.AlunoTecSelect;
  selector?.enhance(select);
  function refresh() {
    enter.disabled = busy || select.disabled || !select.value;
    selector?.refresh(select);
  }
  function status(text, state = "ready") {
    message.textContent = text;
    message.dataset.state = state;
  }
  close.addEventListener("click", () => {
    if (!busy) dialog.close();
  });
  dialog.addEventListener("cancel", event => {
    if (busy) event.preventDefault();
  });
  dialog.addEventListener("close", () => {
    generation++;
    selector?.close();
    select.value = "";
    refresh();
  });
  select.addEventListener("change", () => {
    status(select.value ? "Instituição selecionada. Você pode entrar como visitante." : "Escolha a escola para continuar.");
    refresh();
  });
  async function open() {
    if (dialog.open) return;
    const current = ++generation;
    select.disabled = true;
    select.replaceChildren(new Option("Carregando instituições…", ""));
    select.value = "";
    refresh();
    status("Carregando instituições…", "loading");
    dialog.showModal();
    try {
      const response = await fetch("/api/public/institutions", {
        cache: "no-store",
        credentials: "same-origin"
      });
      const result = await response.json();
      if (current !== generation || !dialog.open) return;
      if (!response.ok) throw new Error(result.message || "Não foi possível consultar as escolas.");
      select.replaceChildren(new Option(result.institutions.length ? "Selecione uma instituição" : "Nenhuma instituição disponível", ""));
      for (const school of result.institutions) select.add(new Option(`${school.name} · INEP ${school.inep}`, school.id));
      select.value = "";
      select.disabled = !result.institutions.length;
      status(result.institutions.length ? "Escolha a escola para continuar." : "Ainda não há instituições disponíveis. A administração precisa cadastrar uma escola.", result.institutions.length ? "ready" : "empty");
      refresh();
      if (!select.disabled) (selector?.registry.get(select)?.button || select).focus();
    } catch (error) {
      if (current !== generation || !dialog.open) return;
      status(error.message, "error");
      refresh();
    }
  }
  dialog.querySelector("form").addEventListener("submit", async event => {
    event.preventDefault();
    if (busy || select.disabled || !select.value || !event.target.reportValidity()) return;
    busy = true;
    close.disabled = true;
    select.disabled = true;
    dialog.querySelector("#guestEnterText").textContent = "ENTRANDO…";
    refresh();
    status("Entrando como visitante…", "loading");
    try {
      await window.AlunoTecAuth.guestLogin({
        institutionId: select.value
      });
    } catch (error) {
      status(error.message, "error");
    } finally {
      busy = false;
      close.disabled = false;
      select.disabled = false;
      dialog.querySelector("#guestEnterText").textContent = "Entrar como visitante";
      refresh();
    }
  });
  window.AlunoTecGuest = Object.freeze({
    open
  });
})();
