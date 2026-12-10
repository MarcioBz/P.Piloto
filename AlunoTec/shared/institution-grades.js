/* Anos oferecidos vêm da instituição da sessão, nunca de uma escola escolhida no navegador. */
(() => {
  "use strict";

  let years = [];
  let request = null;
  function apply() {
    const allowed = value => !years.length || years.includes(String(value));
    for (const input of document.querySelectorAll('input[name="registration.grade"], input[name="registration.nextGrade"]')) {
      const enabled = allowed(input.value) || input.checked;
      input.disabled = !enabled;
      const label = input.closest(".enrollment-choice");
      if (label) label.hidden = !enabled;
    }
    const select = document.getElementById("classGradeSelect");
    const value = document.getElementById("classGrade")?.value || "";
    for (const option of select?.querySelectorAll("[data-value]") || []) {
      const grade = String(option.dataset.value || "").match(/^([1-9])/)?.[1];
      const enabled = !grade || allowed(grade) || option.dataset.value === value;
      option.hidden = !enabled;
      option.disabled = !enabled;
    }
  }
  async function refresh() {
    if (request || window.AlunoTecAccess?.session()?.mode !== "server") return request;
    request = (async () => {
      const response = await fetch("/api/institution/context", {
        credentials: "same-origin",
        cache: "no-store"
      });
      if (!response.ok) return;
      const result = await response.json();
      years = Array.isArray(result.institution?.schoolYears) ? result.institution.schoolYears : [];
      apply();
    })().catch(() => {}).finally(() => {
      request = null;
    });
    return request;
  }
  const form = document.getElementById("registrationPanel");
  const classes = document.getElementById("classGradeSelect");
  if (form) new MutationObserver(apply).observe(form, {
    childList: true,
    subtree: true
  });
  if (classes) new MutationObserver(apply).observe(classes, {
    attributes: true,
    attributeFilter: ["class"],
    childList: true,
    subtree: true
  });
  window.addEventListener("alunotec:permissions-ready", refresh);
  window.AlunoTecInstitutionGrades = Object.freeze({
    apply,
    refresh
  });
  refresh();
})();
