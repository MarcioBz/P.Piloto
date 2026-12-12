"use strict";

const crypto = require("node:crypto");
const normalizeEmail = value => String(value || "").trim().toLowerCase();
const validEmail = value => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value) && value.length <= 254;
function createAccounts(db) {
  // Migração aditiva: preserva as contas, códigos, senhas e registros existentes.
  if (db.dialect !== "postgres") {
    const columns = new Set(db.prepare("PRAGMA table_info(users)").all().map(item => item.name));
    for (const [name, definition] of Object.entries({
      display_name: "TEXT NOT NULL DEFAULT ''",
      institution_id: "TEXT REFERENCES institutions(id)",
      teacher_id: "TEXT REFERENCES teachers(id) ON DELETE CASCADE",
      status: "TEXT NOT NULL DEFAULT 'active'",
      password_ready: "INTEGER NOT NULL DEFAULT 1",
      admin_authorized: "INTEGER NOT NULL DEFAULT 0 CHECK(admin_authorized IN (0,1))",
      must_change_password: "INTEGER NOT NULL DEFAULT 0",
      temporary_expires_at: "INTEGER"
    })) {
      if (!columns.has(name)) db.exec(`ALTER TABLE users ADD COLUMN ${name} ${definition}`);
    }
    db.exec("CREATE UNIQUE INDEX IF NOT EXISTS users_teacher_identity ON users(teacher_id) WHERE teacher_id IS NOT NULL;");
  }
  async function save({
    id,
    name,
    email,
    role,
    institutionId = null,
    teacherId = null,
    status = "active",
    preservePasswordOnEmailChange = false,
    updateInstitution = false
  }) {
    email = normalizeEmail(email);
    name = String(name || "").trim();
    if (!validEmail(email) || !name || name.length > 160) {
      throw Object.assign(new Error("Informe o nome da pessoa e um e-mail válido."), {
        status: 400
      });
    }
    const existing = id ? await db.prepare("SELECT * FROM users WHERE id=?").get(id) : teacherId ? await db.prepare("SELECT * FROM users WHERE teacher_id=?").get(teacherId) : null;
    const duplicate = await db.prepare("SELECT id FROM users WHERE email=? COLLATE NOCASE").get(email);
    if (duplicate && duplicate.id !== existing?.id) {
      throw Object.assign(new Error("Esse e-mail já pertence a outra conta. Use um e-mail individual."), {
        status: 409
      });
    }
    if (existing) {
      const changedEmail = normalizeEmail(existing.email) !== email;
      const changedInstitution = updateInstitution && existing.institution_id !== institutionId;
      await db.prepare("UPDATE users SET display_name=?,email=?,status=?,password_ready=CASE WHEN ? THEN 0 ELSE password_ready END WHERE id=?").run(name, email, status, changedEmail && !preservePasswordOnEmailChange ? 1 : 0, existing.id);
      if (changedInstitution) await db.prepare("UPDATE users SET institution_id=? WHERE id=?").run(institutionId, existing.id);
      if (changedEmail || changedInstitution) await db.prepare("DELETE FROM sessions WHERE user_id=? OR (? IS NOT NULL AND teacher_id=?)").run(existing.id, existing.teacher_id, existing.teacher_id);
      return {
        id: existing.id,
        created: false,
        emailChanged: changedEmail,
        institutionChanged: changedInstitution
      };
    }
    const salt = crypto.randomBytes(16).toString("hex");
    const randomHash = crypto.scryptSync(crypto.randomBytes(32), salt, 64).toString("hex");
    id = crypto.randomUUID();
    // A criação administrativa é chamada somente pelo bootstrap protegido ou
    // por uma rota que já exigiu administrador autenticado e CSRF válido.
    await db.prepare(`INSERT INTO users(id,email,password_hash,password_salt,role,created_at,display_name,institution_id,teacher_id,status,password_ready,admin_authorized)
      VALUES(?,?,?,?,?,?,?,?,?,?,0,?)`).run(id, email, randomHash, salt, role, new Date().toISOString(), name, institutionId, teacherId, status, role === "ADMINISTRADOR" ? 1 : 0);
    return {
      id,
      created: true
    };
  }
  const forTeacher = async id => await db.prepare("SELECT id,email,display_name,status FROM users WHERE teacher_id=?").get(id);
  const list = async (institutionId, {
    includeAdministrators = false,
    allInstitutions = false
  } = {}) => await db.prepare(`SELECT id,email,display_name AS name,role,status,password_ready AS passwordReady,must_change_password AS mustChangePassword,teacher_id AS teacherId,institution_id AS institutionId
    FROM users WHERE (role<>'ADMINISTRADOR' AND (?=1 OR institution_id=?)) OR (role='ADMINISTRADOR' AND admin_authorized=1 AND ?=1) ORDER BY display_name,email`).all(allInstitutions ? 1 : 0, institutionId, includeAdministrators ? 1 : 0);
  return {
    save,
    forTeacher,
    list
  };
}
module.exports = {
  createAccounts,
  normalizeEmail,
  validEmail
};
