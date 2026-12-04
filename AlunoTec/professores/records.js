/* Regras dos registros do professor. Os vínculos e a autorização são
   confirmados pela API; este módulo não consulta cadastros do navegador. */
(() => {
  "use strict";
  const attendance = typeof module !== "undefined" && module.exports
    ? require("../shared/attendance-core.js") : window.AlunoTecAttendance;
  // text: Executa text.
  const text = value => String(value ?? "").trim();
  // number: Executa number.
  const number = value => Number(value);
  const periods = [1, 2, 3, 4];
  // fail: Interrompe a etapa correspondente.
  const fail = message => { throw new Error(message); };

  // scope: Define a etapa correspondente.
  function scope(value) {
    const result = {
      year: text(value.year),
      semester: text(value.semester),
      bimester: number(value.bimester),
      classId: text(value.classId),
    };
    if (!/^\d{4}$/.test(result.year) || !["1", "2"].includes(result.semester) ||
      !periods.includes(result.bimester) || !result.classId) fail("Escolha ano, semestre, bimestre e turma válidos.");
    return result;
  }

  // checkRecord: Confere registro.
  function checkRecord(record, selected, teacherId) {
    if (!record || text(record.classId) !== selected.classId ||
      text(record.year) !== selected.year || number(record.bimester) !== selected.bimester ||
      text(record.teacherId) !== text(teacherId) || !text(record.id) ||
      !Number.isInteger(record.revision) || record.revision < 1) {
      fail("O serviço retornou um registro fora do professor, turma ou bimestre autorizado.");
    }
  }

  // validateWorkbook: Valida workbook.
  function validateWorkbook(data, selected, teacherId) {
    selected = scope(selected);
    if (!data || text(data.class?.id) !== selected.classId ||
      text(data.scope?.year) !== selected.year || text(data.scope?.semester) !== selected.semester ||
      number(data.scope?.bimester) !== selected.bimester ||
      !Array.isArray(data.students) || !Array.isArray(data.attendance) ||
      !Array.isArray(data.diary) || !Array.isArray(data.grades)) {
      fail("Os dados da eletiva não correspondem ao período solicitado.");
    }
    const ids = new Set();
    for (const student of data.students) {
      if (!text(student.id) || !text(student.name) || ids.has(String(student.id)) ||
        ["__proto__", "constructor", "prototype"].includes(String(student.id))) fail("A lista de alunos contém identificação inválida ou repetida.");
      ids.add(String(student.id));
    }
    const callIds = new Set();
    for (const call of [...data.attendance, ...(data.selectedAttendance ? [data.selectedAttendance] : [])]) {
      attendance.validateCall(call, { remote: true });
      if (!periods.includes(Number(call.bimester))) fail("A chamada ainda não foi vinculada a um bimestre pelo serviço.");
      if (call.source === "teacher" && text(call.teacherId) !== text(teacherId)) fail("A chamada pertence a outro professor.");
      if (text(call.classId) !== selected.classId || text(call.year) !== selected.year || call.type !== "electives") {
        fail("A chamada recebida pertence a outra turma ou ano.");
      }
    }
    for (const call of data.attendance) {
      if (number(call.bimester) !== selected.bimester || callIds.has(call.id)) fail("Há chamadas repetidas ou de outro bimestre.");
      callIds.add(call.id);
    }
    const diaryIds = new Set();
    for (const entry of data.diary) {
      if (diaryIds.has(entry.id)) fail("Há registros repetidos no diário.");
      diaryIds.add(entry.id);
      checkRecord(entry, selected, teacherId);
      if (!attendance.validDate(entry.date, selected.year) ||
        !entry.signature || text(entry.signature.teacherId) !== text(teacherId) ||
        !text(entry.signature.name)) fail("O diário não tem data ou assinatura confirmada pelo serviço.");
    }
    const graded = new Set();
    for (const grade of data.grades) {
      checkRecord(grade, selected, teacherId);
      if (!text(grade.studentId) || graded.has(String(grade.studentId)) ||
        !attendance.validDate(grade.recordedDate, selected.year)) fail("As notas têm alunos repetidos ou data inválida.");
      graded.add(String(grade.studentId));
      numericGrade(grade.assessmentGrade);
      numericGrade(grade.bimesterGrade);
    }
    return data;
  }

  // numericGrade: Executa numeric nota.
  function numericGrade(value) {
    if (value === null || value === undefined || text(value) === "") return null;
    const raw = text(value).replace(",", ".");
    if (!/^\d+(\.\d{1,2})?$/.test(raw)) fail("Informe notas numéricas de 0 a 10, com até duas casas decimais.");
    const grade = Number(raw);
    if (!Number.isFinite(grade) || grade < 0 || grade > 10) fail("As notas devem ficar entre 0 e 10.");
    return grade;
  }

  // diaryPayload: Executa diary dados enviados.
  function diaryPayload(selected, values, previous = null) {
    selected = scope(selected);
    if (previous?.canEdit === false) fail("Este registro do diário está bloqueado para edição.");
    if (!text(values.id)) fail("O diário precisa de um identificador estável.");
    if (!attendance.validDate(values.date, selected.year)) fail("Escolha uma data da aula dentro do ano letivo.");
    if (!text(values.content) || !text(values.activities) || !text(values.signature)) {
      fail("Preencha conteúdo, atividades realizadas e assinatura do professor.");
    }
    for (const key of ["content", "activities", "observations"]) {
      if (text(values[key]).length > 20000) fail("O texto do diário excede o limite de 20.000 caracteres.");
    }
    return {
      ...selected,
      id: text(values.id),
      expectedRevision: previous?.revision ?? null,
      date: values.date,
      content: text(values.content),
      activities: text(values.activities),
      observations: text(values.observations),
      signature: text(values.signature),
    };
  }

  // gradeChanges: Executa nota changes.
  function gradeChanges(selected, teacherId, students, rows, previous, recordedDate) {
    selected = scope(selected);
    if (!attendance.validDate(recordedDate, selected.year)) fail("Escolha uma data de lançamento dentro do ano letivo.");
    const roster = new Set(students.map(student => String(student.id)));
    const ids = new Set();
    const changes = [];
    for (const row of rows) {
      const studentId = text(row.studentId);
      if (!roster.has(studentId) || ids.has(studentId)) fail("As notas contêm um aluno fora da turma ou repetido.");
      ids.add(studentId);
      const old = previous.find(item => String(item.studentId) === studentId);
      const values = {
        assessmentGrade: numericGrade(row.assessmentGrade),
        bimesterGrade: numericGrade(row.bimesterGrade),
        observations: text(row.observations),
      };
      if (values.observations.length > 20000) fail("As observações excedem 20.000 caracteres.");
      const before = old ? {
        assessmentGrade: old.assessmentGrade ?? null,
        bimesterGrade: old.bimesterGrade ?? null,
        observations: text(old.observations),
      } : { assessmentGrade: null, bimesterGrade: null, observations: "" };
      if (attendance.equal(values, before)) continue;
      if (old?.canEdit === false) fail("Uma das notas foi bloqueada para edição pelo serviço.");
      changes.push({
        ...selected,
        id: old?.id || [selected.year, selected.classId, teacherId, selected.bimester, studentId].map(encodeURIComponent).join("|"),
        studentId,
        ...values,
        recordedDate,
        expectedRevision: old?.revision ?? null,
      });
    }
    return changes;
  }

  // report: Gera a etapa correspondente.
  function report(data, selected, profile) {
    validateWorkbook(data, selected, profile.id);
    const students = new Map(data.students.map(student => [String(student.id), {
      id: String(student.id), name: student.name, records: [],
    }]));
    for (const call of data.attendance) {
      for (const [id, record] of Object.entries(call.students)) {
        if (!students.has(id)) students.set(id, { id, name: record.studentName || "Aluno", records: [] });
        students.get(id).records.push({ date: call.date, status: record.status });
      }
    }
    return {
      version: 1,
      scope: scope(selected),
      class: { id: data.class.id, name: data.class.name, status: data.class.status || "Ativa" },
      teacher: { id: profile.id, name: profile.name, subject: profile.subject },
      attendance: [...students.values()].map(student => ({
        id: student.id,
        name: student.name,
        ...attendance.summary(student.records),
      })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
      diary: attendance.clone(data.diary),
      grades: attendance.clone(data.grades),
    };
  }

  const api = Object.freeze({ scope, validateWorkbook, checkRecord, numericGrade, diaryPayload, gradeChanges, report });
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
    return;
  }
  window.AlunoTecTeacherRecords = api;
})();
