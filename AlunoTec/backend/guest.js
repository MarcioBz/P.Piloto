"use strict";

// A projeção pública é construída no servidor, a partir da escola da sessão.
// Nenhum dado pessoal do snapshot ou dos diários é devolvido ao visitante.
function parse(value, fallback) {
  try {
    return JSON.parse(value || "null") || fallback;
  } catch {
    return fallback;
  }
}
function overview(session, state) {
  const catalog = parse(state.alunotec_turmas_v2, {});
  const base = Array.isArray(catalog.base) ? catalog.base : [];
  const electives = Array.isArray(catalog.electives) ? catalog.electives : [];
  const pupils = new Set();
  for (const item of base) for (const pupil of Array.isArray(item.students) ? item.students : []) {
    if (pupil.status !== "inactive") pupils.add(String(pupil.id));
  }
  const calls = Object.values(parse(state.alunotec_frequencia_v1, {}));
  const totals = {
    present: 0,
    absent: 0,
    justified: 0
  };
  for (const call of calls) for (const item of Object.values(call?.students || {})) {
    const status = typeof item === "string" ? item : item?.status;
    if (["present", "presente", "P"].includes(status)) totals.present++;
    if (["absent", "ausente", "falta", "F"].includes(status)) totals.absent++;
    if (["justified", "justificado", "justificada", "J"].includes(status)) totals.justified++;
  }
  return {
    institution: {
      id: session.institution_id,
      name: session.institution_name,
      inep: session.institution_inep
    },
    students: pupils.size,
    classes: base.length,
    electives: electives.length,
    attendance: totals
  };
}
module.exports = {
  overview
};
