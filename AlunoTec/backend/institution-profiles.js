"use strict";

const roles = ["SECRETARIA_ESCOLAR", "COORDENADOR"];
function reject(message, status = 400) {
  throw Object.assign(new Error(message), {
    status
  });
}
function schoolYears(value, required = false) {
  if (value === undefined && !required) return [];
  if (!Array.isArray(value) || !value.length || value.length > 9 || value.some(year => !/^[1-9]$/.test(String(year)))) {
    reject("Selecione pelo menos um ano escolar, do 1º ao 9º ano.");
  }
  return [...new Set(value.map(String))].sort();
}
function storedYears(value) {
  try {
    const years = JSON.parse(value || "[]");
    return Array.isArray(years) && years.length ? schoolYears(years) : [];
  } catch {
    return [];
  }
}
function schoolView(row) {
  if (!row) return null;
  const {
    school_years,
    ...school
  } = row;
  return {
    ...school,
    schoolYears: storedYears(school_years)
  };
}
function createInstitutionProfiles(db, services) {
  async function details(id) {
    const row = await db.prepare("SELECT id,inep,name,school_years,created_at,updated_at FROM institutions WHERE id=?").get(id);
    if (!row) reject("Instituição não encontrada.", 404);
    const staff = await db.prepare("SELECT id,display_name AS name,email,role,status FROM users WHERE institution_id=? AND role IN ('SECRETARIA_ESCOLAR','COORDENADOR') ORDER BY created_at,id").all(id);
    return {
      institution: schoolView(row),
      staff
    };
  }
  async function syncStaff(id, body) {
    if (body.staff !== undefined && (!Array.isArray(body.staff) || body.staff.length > 20)) reject("Cadastre até 20 profissionais por vez.");
    if (body.removedStaffIds !== undefined && (!Array.isArray(body.removedStaffIds) || body.removedStaffIds.length > 100)) reject("Confira os funcionários removidos.");
    const seen = new Set();
    const credentials = [];
    for (const person of body.staff || []) {
      if (!person || !roles.includes(person.role)) reject("Escolha Secretária escolar ou Coordenação.");
      if (!person.id) {
        credentials.push(await services.createStaff({
          name: person.name,
          email: person.email,
          role: person.role,
          institutionId: id
        }));
        continue;
      }
      if (seen.has(person.id)) reject("Um funcionário foi informado mais de uma vez.");
      seen.add(person.id);
      const existing = await db.prepare("SELECT id,role,status FROM users WHERE id=? AND institution_id=?").get(person.id, id);
      if (!existing || !roles.includes(existing.role) || existing.role !== person.role) reject("Funcionário não pertence à instituição e ao perfil informados.", 404);
      const saved = await services.accounts.save({
        id: existing.id,
        name: person.name,
        email: person.email,
        role: existing.role,
        status: existing.status
      });
      // Alterar nome ou anos da escola preserva a senha. E-mail novo recebe nova credencial.
      if (saved.emailChanged) credentials.push({
        id: existing.id,
        name: person.name,
        email: String(person.email).trim().toLowerCase(),
        role: existing.role,
        initialPassword: await services.issueStaffPassword(existing.id)
      });
    }
    for (const accountId of body.removedStaffIds || []) {
      if (seen.has(accountId)) reject("Não é possível manter e remover a mesma conta.");
      const account = await db.prepare("SELECT role FROM users WHERE id=? AND institution_id=?").get(accountId, id);
      if (!account || !roles.includes(account.role)) reject("Funcionário não encontrado nesta instituição.", 404);
      await db.prepare("UPDATE users SET status='inactive' WHERE id=?").run(accountId);
      await db.prepare("DELETE FROM sessions WHERE user_id=?").run(accountId);
    }
    return credentials;
  }
  return {
    details,
    syncStaff
  };
}

// Bloqueia novos cadastros fora dos anos oferecidos, sem excluir o histórico existente.
function assertAllowedGrades(before, after, years) {
  if (!years.length) return;
  const parse = value => {
    try {
      return JSON.parse(value || "{}");
    } catch {
      return {};
    }
  };
  const oldClasses = parse(before.alunotec_turmas_v2);
  const classes = parse(after.alunotec_turmas_v2);
  const oldEnrollments = parse(before.alunotec_matriculas_v1);
  const enrollments = parse(after.alunotec_matriculas_v1);
  function check(records, old, gradeOf) {
    const map = new Map((Array.isArray(old) ? old : []).map(item => [item.id, item]));
    for (const item of Array.isArray(records) ? records : []) {
      const grade = gradeOf(item);
      if (map.has(item.id) && gradeOf(map.get(item.id)) === grade) continue;
      if (!grade) reject("Informe um ano escolar válido para o novo cadastro.");
      if (!years.includes(grade)) reject(`O ${grade}º ano não está entre os anos atendidos pela instituição.`, 403);
    }
  }
  check(classes.base, oldClasses.base, item => String(item.grade || "").match(/^\s*([1-9])(?:[º°o\s]|$)/)?.[1] || "");
  check(enrollments.enrollments, oldEnrollments.enrollments, item => String(item.registration?.grade || ""));
}
module.exports = {
  createInstitutionProfiles,
  schoolYears,
  storedYears,
  schoolView,
  assertAllowedGrades
};
