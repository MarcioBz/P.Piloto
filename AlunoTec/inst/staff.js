/* Editor de equipe: várias contas independentes, senhas iniciais na confirmação e consulta protegida pelo administrador. */
(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  if (!$("institutionForm")) return;
  const initialIds = new Set();
  let sequence = 0;
  function addCoordinator(person = {}, focus = false) {
    const row = document.createElement("div");
    row.className = "institution-coordinator-row";
    row.dataset.staffId = person.id || "";
    const number = ++sequence;
    row.innerHTML = `<label class="management-field" for="coordinatorName${number}">Nome completo<input id="coordinatorName${number}" data-staff-name maxlength="160" autocomplete="off"></label><label class="management-field" for="coordinatorEmail${number}">E-mail para login<input id="coordinatorEmail${number}" data-staff-email type="email" maxlength="254" autocomplete="off"></label><button type="button" class="management-button secondary">Remover</button>`;
    row.querySelector("[data-staff-name]").value = person.name || "";
    row.querySelector("[data-staff-email]").value = person.email || "";
    row.querySelector("button").addEventListener("click", () => row.remove());
    $("institutionCoordinators").append(row);
    if (focus) row.querySelector("input").focus();
  }
  function reset(staff = []) {
    initialIds.clear();
    const active = staff.filter(person => person.status !== "inactive");
    const secretaries = active.filter(person => person.role === "SECRETARIA_ESCOLAR");
    const secretary = secretaries[0];
    $("staffSecretary").dataset.staffId = secretary?.id || "";
    $("newSecretaryName").value = secretary?.name || "";
    $("newSecretaryEmail").value = secretary?.email || "";
    $("institutionCoordinators").replaceChildren();
    if (secretary) initialIds.add(secretary.id);
    const coordinators = active.filter(person => person.role === "COORDENADOR");
    for (const person of coordinators) {
      initialIds.add(person.id);
      addCoordinator(person);
    }
    if (!coordinators.length) addCoordinator();
    $("institutionExistingStaffNote").hidden = !active.length;
    $("institutionExistingStaffNote").textContent = "Remover um profissional desativa o acesso dele. Alterar nome, e-mail ou anos da escola preserva a senha." + (secretaries.length > 1 ? " Há outras contas de secretaria; elas continuam disponíveis em Contas de acesso." : "");
  }
  function drafts() {
    const people = [];
    const emails = new Set();
    function add(name, email, role, id) {
      name = name.trim();
      email = email.trim().toLowerCase();
      if (!name && !email) return;
      if (!name || !email) throw new Error("Informe nome e e-mail de cada profissional que deseja cadastrar.");
      if (emails.has(email)) throw new Error("Use um e-mail diferente para cada profissional.");
      emails.add(email);
      people.push({
        ...(id ? {
          id
        } : {}),
        name,
        email,
        role
      });
    }
    add($("newSecretaryName").value, $("newSecretaryEmail").value, "SECRETARIA_ESCOLAR", $("staffSecretary").dataset.staffId);
    for (const row of $("institutionCoordinators").children) add(row.querySelector("[data-staff-name]").value, row.querySelector("[data-staff-email]").value, "COORDENADOR", row.dataset.staffId);
    return people;
  }
  function removedStaffIds(people) {
    const kept = new Set(people.map(person => person.id));
    return [...initialIds].filter(id => !kept.has(id));
  }
  function showCredentials(items = []) {
    const container = $("staffCredentials");
    container.replaceChildren();
    for (const person of items) {
      const card = document.createElement("section");
      card.className = "agent-code-card";
      const title = document.createElement("h3");
      title.textContent = `${person.name} · ${window.AlunoTecPermissions.label(person.role)}`;
      const email = document.createElement("p");
      email.textContent = person.email;
      const password = document.createElement("output");
      password.textContent = person.initialPassword;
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
      card.append(title, email, password, copy);
      container.append(card);
    }
  }
  $("addCoordinator").addEventListener("click", () => addCoordinator({}, true));
  reset();
  window.AlunoTecInstitutionStaff = Object.freeze({
    reset,
    drafts,
    removedStaffIds,
    showCredentials,
    addCoordinator
  });
})();
