"use strict";

/* Leitura geral da escola para os painéis docentes. A projeção não contém
   contas, senhas, telefones, documentos, configurações ou cadernos privados. */
function parse(value, fallback) {
  if (value && typeof value === "object") return value;
  try {
    return JSON.parse(value || "null") ?? fallback;
  } catch {
    return fallback;
  }
}
function pick(value, keys) {
  return Object.fromEntries(keys.filter(key => value?.[key] != null && ["string", "number", "boolean"].includes(typeof value[key])).map(key => [key, value[key]]));
}
const movementFields = ["id", "studentId", "sourceClassId", "sourceClassName", "destinationClassId", "destinationClassName", "type", "date", "active", "status", "cancelled", "alunoId", "idAluno", "student_id", "fromClassId", "turmaOrigemId", "origemId", "toClassId", "turmaDestinoId", "destinoId", "classToId", "data", "movedAt", "createdAt", "dataRemanejamento"];
function movements(value) {
  if (Array.isArray(value)) return value.filter(item => item && typeof item === "object").map(item => pick(item, movementFields));
  if (!value || typeof value !== "object") return [];
  return Object.fromEntries(Object.entries(value).map(([key, items]) => [key, movements(items)]));
}
function schoolOverview(session, state) {
  const catalog = parse(state.alunotec_turmas_v2, {});
  const classes = Object.fromEntries(["base", "electives"].map(type => [type, (Array.isArray(catalog[type]) ? catalog[type] : []).filter(item => item && typeof item === "object").map(item => ({
    ...pick(item, ["id", "name", "year", "date", "grade", "shift", "status", "capacity"]),
    students: (Array.isArray(item.students) ? item.students : []).filter(student => student && typeof student === "object").map(student => ({
      ...pick(student, ["id", "studentId", "name", "status", "grade", "linkedAt", "frequencyClassId", "attendanceClassId", "sourceStudentId", "originStudentId", "originClassId", "originClassName", "originBaseClassId", "originBaseClassName"]),
      ...(student.transferHistory ? {
        transferHistory: movements(student.transferHistory)
      } : {})
    }))
  }))]));
  const rawCalls = parse(state.alunotec_frequencia_v1, {});
  const calls = Object.fromEntries(Object.entries(rawCalls).filter(([, call]) => call && typeof call === "object").map(([id, call]) => [id, {
    ...pick(call, ["id", "classId", "className", "date", "year", "type", "shift", "updatedAt"]),
    students: Object.fromEntries(Object.entries(call.students || {}).filter(([, entry]) => entry && typeof entry === "object").map(([studentId, entry]) => [studentId, pick(entry, ["id", "studentId", "studentName", "name", "status", "originStudentId", "originClassId", "originClassName"])]))
  }]));
  const year = /^\d{4}$/.test(String(state.alunotecSchoolYear || "")) ? String(state.alunotecSchoolYear) : String(new Date().getFullYear());
  return {
    institution: {
      id: session.institution_id,
      name: session.institution_name,
      inep: session.institution_inep
    },
    state: {
      alunotec_turmas_v2: JSON.stringify(classes),
      alunotec_frequencia_v1: JSON.stringify(calls),
      alunotec_alunos_remanejamentos_v1: JSON.stringify(movements(parse(state.alunotec_alunos_remanejamentos_v1, []))),
      alunotec_institution_v1: JSON.stringify({
        schoolName: session.institution_name,
        inep: session.institution_inep
      }),
      alunotecSchoolYear: year
    }
  };
}
module.exports = {
  schoolOverview
};
