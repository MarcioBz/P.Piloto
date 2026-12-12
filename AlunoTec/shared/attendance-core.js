/* ==========================================================
   FREQUÊNCIA | MODELO COMPARTILHADO
   As telas do agente e do professor usam os mesmos identificadores,
   estados, botões, totais e estrutura de chamada.
========================================================== */
(() => {
  "use strict";
  const statuses = Object.freeze(["presente", "ausente", "justificado"]);
  const storageKey = "alunotec_frequencia_v1";
  // text: Executa text.
  const text = value => String(value ?? "");
  // clone: Executa clone.
  const clone = value => JSON.parse(JSON.stringify(value));
  // object: Executa object.
  const object = value => value && typeof value === "object" && !Array.isArray(value);
  // escapeHTML: Protege html.
  const escapeHTML = value => text(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);

  // fail: Interrompe a etapa correspondente.
  function fail(message, code = "INVALID_ATTENDANCE") {
    const error = new Error(message);
    error.code = code;
    throw error;
  }

  // validDate: Valida data.
  function validDate(value, year) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text(value))) return false;
    if (year && value.slice(0, 4) !== text(year)) return false;
    const date = new Date(`${value}T12:00:00`);
    return !Number.isNaN(date.getTime()) &&
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}` === value;
  }

  // key: Executa chave.
  function key({ year, classId, date, shift }) {
    return `${year}|${classId}|${date}|${shift || "Todos"}`;
  }

  // validateCall: Valida chamada.
  function validateCall(value, { remote = false } = {}) {
    if (!object(value) || !/^\d{4}$/.test(text(value.year)) ||
      !text(value.classId) || !validDate(value.date, value.year) ||
      value.id !== key(value) || !object(value.students)) {
      fail("A chamada recebida tem identificação ou data inválida.");
    }
    if (value.type && !["base", "electives"].includes(value.type)) fail("Tipo de turma inválido.");
    for (const [id, record] of Object.entries(value.students)) {
      if (!id || ["__proto__", "constructor", "prototype"].includes(id) ||
        !object(record) || !statuses.includes(record.status)) {
        fail("A chamada contém um aluno ou status inválido.");
      }
    }
    if (value.bimester != null && ![1, 2, 3, 4].includes(Number(value.bimester))) {
      fail("Bimestre da chamada inválido.");
    }
    if (remote && (!Number.isInteger(value.revision) || value.revision < 1 ||
      !["teacher", "agent"].includes(value.source) ||
      (value.source === "teacher" && !text(value.teacherId)))) {
      fail("O servidor não confirmou a revisão e a autoria da chamada.");
    }
    return value;
  }

  // validateDocument: Valida document.
  function validateDocument(value) {
    if (!object(value)) fail("O histórico de frequência está inválido. Nenhum dado foi substituído.");
    return value;
  }

  // createCall: Cria chamada.
  function createCall(input) {
    if (!Array.isArray(input.roster) || !input.roster.length) fail("Não há alunos para registrar.");
    const previous = input.previous || {};
    const students = clone(previous.students || {});
    const seen = new Set();
    for (const student of input.roster) {
      const id = text(student.id);
      if (!id || seen.has(id) || ["__proto__", "constructor", "prototype"].includes(id)) fail("A lista contém alunos sem identificação ou repetidos.");
      seen.add(id);
      const record = input.draft?.[id];
      if (!statuses.includes(record?.status)) fail("Marque a frequência de todos os alunos antes de salvar.");
      students[id] = {
        ...record,
        studentId: id,
        originStudentId: text(student.originStudentId || id),
        studentName: text(student.name),
        originClassId: text(student.originClassId || input.classId),
        originClassName: text(student.originClassName || input.className),
        currentClassId: text(input.classId),
        currentClassName: text(input.className),
      };
    }
    const call = {
      ...previous,
      id: key(input),
      year: text(input.year),
      classId: text(input.classId),
      className: text(input.className),
      type: input.type || "electives",
      date: input.date,
      shift: input.shift || "Todos",
      updatedAt: input.now || new Date().toISOString(),
      students,
    };
    if (input.bimester != null) call.bimester = Number(input.bimester);
    return validateCall(call);
  }

  // draftFor: Executa draft for.
  function draftFor(roster, call) {
    return Object.fromEntries(roster.map(student => [text(student.id),
      clone(call?.students?.[student.id] || { status: "" })]));
  }

  // summary: Executa resumo.
  function summary(records) {
    const list = Array.isArray(records) ? records : Object.values(records || {});
    // count: Executa contagem.
    const count = status => list.filter(record => record?.status === status).length;
    const present = count("presente");
    const absent = count("ausente");
    const justified = count("justificado");
    const total = present + absent + justified;
    return { present, absent, justified, total, rate: total ? present / total * 100 : 0 };
  }

  // statusButton: Executa situação botão.
  function statusButton(studentId, status, label, current, locked = "") {
    if (!statuses.includes(status)) fail("Status de frequência inválido.");
    const icon = status === "presente" ? "i-check" : status === "ausente" ? "i-x" : "i-file";
    return `<button type="button" class="status-button ${current === status ? "selected" : ""}" data-status="${status}" data-student="${escapeHTML(studentId)}" aria-pressed="${current === status}" ${locked ? "disabled" : ""}><span class="status-button-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#${icon}"></use></svg></span><span class="status-button-label">${escapeHTML(label)}</span></button>`;
  }

  // teacherMayEdit: Executa professor may edit.
  function teacherMayEdit(call, teacherId) {
    return !call || (call.source === "teacher" && call.protectedByAgent !== true &&
      text(call.teacherId) === text(teacherId) && call.canEdit !== false);
  }

  // stable: Executa stable.
  function stable(value) {
    if (Array.isArray(value)) return value.map(stable);
    if (!object(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(name => [name, stable(value[name])]));
  }
  // equal: Executa equal.
  const equal = (a, b) => JSON.stringify(stable(a ?? null)) === JSON.stringify(stable(b ?? null));

  // mergeShared: Combina shared.
  function mergeShared(local, incoming) {
    const result = clone(validateDocument(local));
    const conflicts = [];
    if (!Array.isArray(incoming)) fail("O histórico compartilhado retornou uma lista inválida.");
    for (const item of incoming) {
      const call = validateCall(item, { remote: true });
      const previous = result[call.id];
      if (!previous) {
        result[call.id] = clone(call);
        continue;
      }
      if (equal(previous, call)) continue;
      // Registros do agente e históricos locais não são substituídos pelo professor.
      if (!previous.revision ||
        (call.source === "teacher" && (previous.source !== "teacher" || previous.protectedByAgent)) ||
        call.revision === previous.revision) {
        conflicts.push(call.id);
        continue;
      }
      if (call.revision > previous.revision) result[call.id] = clone(call);
    }
    return { calls: result, conflicts };
  }

  const api = Object.freeze({
    storageKey, statuses, clone, escapeHTML, validDate, key,
    validateCall, validateDocument, createCall, draftFor,
    summary, statusButton, teacherMayEdit, equal, mergeShared,
  });
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
    return;
  }
  window.AlunoTecAttendance = api;
})();
