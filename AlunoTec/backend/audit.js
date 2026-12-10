"use strict";

const crypto = require("node:crypto");
const roles = {
  ADMINISTRADOR: "administrador",
  SECRETARIA_ESCOLAR: "secretária escolar",
  COORDENADOR: "coordenador",
  AGENTE_EDUCACIONAL: "institucional",
  PROFESSOR: "professor"
};
const parse = (value, fallback) => {
  try {
    return JSON.parse(value || "null") ?? fallback;
  } catch {
    return fallback;
  }
};
const equal = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const compact = value => String(value || "").trim().slice(0, 160);

// A descrição é calculada a partir dos cadastros gravados, nunca de uma
// mensagem de notificação fornecida pelo navegador.
function changes(before, after) {
  const result = [];
  const add = (action, message, classIds = [], targetId = "", visibility = "classes") => {
    result.push({
      action,
      message,
      classIds,
      targetId,
      visibility
    });
  };
  const collect = snapshot => {
    const catalog = parse(snapshot.alunotec_turmas_v2, {});
    const classes = new Map();
    const students = new Map();
    for (const type of ["base", "electives"]) {
      for (const item of Array.isArray(catalog[type]) ? catalog[type] : []) {
        if (!item || typeof item !== "object" || item.id == null) continue;
        classes.set(String(item.id), {
          ...item,
          type
        });
        for (const student of Array.isArray(item.students) ? item.students : []) {
          if (!student || typeof student !== "object" || student.id == null) continue;
          const key = type + ":" + String(student.id);
          const list = students.get(key) || [];
          list.push({
            ...student,
            classId: String(item.id),
            className: compact(item.name)
          });
          students.set(key, list);
        }
      }
    }
    return {
      classes,
      students
    };
  };
  const old = collect(before);
  const current = collect(after);
  for (const [id, item] of current.classes) {
    const previous = old.classes.get(id);
    const label = item.type === "electives" ? "eletiva" : "turma";
    const header = ({
      students,
      ...rest
    }) => rest;
    if (!previous) add("class.created", `cadastrou a ${label} ${compact(item.name)}.`, [id], id);else if (!equal(header(previous), header(item))) add("class.updated", `atualizou a ${label} ${compact(item.name)}.`, [id], id);
  }
  for (const [id, item] of old.classes) {
    if (!current.classes.has(id)) add("class.deleted", `excluiu a turma ${compact(item.name)}.`, [id], id);
  }
  for (const key of new Set([...old.students.keys(), ...current.students.keys()])) {
    const previous = old.students.get(key) || [];
    const next = current.students.get(key) || [];
    const removed = previous.filter(item => !next.some(now => now.classId === item.classId));
    const added = next.filter(item => !previous.some(old => old.classId === item.classId));
    const name = compact(next[0]?.name || previous[0]?.name || "aluno");
    if (removed.length && added.length) {
      add("student.moved", `remanejou ${name} de ${removed.map(item => item.className).join(", ")} para ${added.map(item => item.className).join(", ")}.`, [...removed, ...added].map(item => item.classId), key);
    } else {
      for (const item of added) add("student.added", `adicionou ${name} à turma ${item.className}.`, [item.classId], key);
      for (const item of removed) add("student.removed", `retirou ${name} da turma ${item.className}.`, [item.classId], key);
    }
    for (const item of next) {
      const matched = previous.find(old => old.classId === item.classId);
      if (matched && !equal(matched, item)) add("student.updated", `atualizou o cadastro de ${name} na turma ${item.className}.`, [item.classId], key);
    }
  }
  const oldCalls = parse(before.alunotec_frequencia_v1, {});
  const calls = parse(after.alunotec_frequencia_v1, {});
  for (const [id, call] of Object.entries(calls)) {
    if (!call || typeof call !== "object") continue;
    if (!equal(call, oldCalls[id])) {
      const classId = String(call.classId || "");
      const name = compact(current.classes.get(classId)?.name || call.className || "selecionada");
      add("attendance.updated", `${oldCalls[id] ? "atualizou" : "registrou"} a chamada da turma ${name}${call.date ? " em " + compact(call.date) : ""}.`, [classId], id);
    }
  }
  if (before.alunotec_matriculas_v1 !== after.alunotec_matriculas_v1 && after.alunotec_matriculas_v1) {
    add("enrollment.updated", "atualizou polos, matrículas ou fichas de alunos.", [], "", "school");
  }
  // Importações grandes geram um resumo sem inundar a caixa de notificações.
  if (result.length > 100) return [{
    action: "school.batch",
    message: `atualizou os cadastros escolares (${result.length} alterações).`,
    classIds: [...new Set(result.flatMap(item => item.classIds))],
    visibility: "school"
  }];
  return result;
}
function createAudit(db) {
  if (db.dialect !== "postgres") {
    db.exec(`CREATE TABLE IF NOT EXISTS audit_events (
    id TEXT PRIMARY KEY, scope_key TEXT NOT NULL, actor_id TEXT NOT NULL,
    actor_name TEXT NOT NULL, actor_role TEXT NOT NULL, actor_email TEXT NOT NULL,
    action TEXT NOT NULL, message TEXT NOT NULL, class_ids TEXT NOT NULL DEFAULT '[]',
    target_teacher TEXT NOT NULL DEFAULT '', visibility TEXT NOT NULL DEFAULT 'school', created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS audit_scope_date ON audit_events(scope_key,created_at);
  CREATE TABLE IF NOT EXISTS notification_receipts (
    event_id TEXT NOT NULL REFERENCES audit_events(id) ON DELETE CASCADE,
    account_key TEXT NOT NULL, read_at TEXT, dismissed_at TEXT, PRIMARY KEY(event_id,account_key)
  );`);
  }
  function prepare(session, details) {
    const event = {
      id: crypto.randomUUID(),
      scope_key: details.scope || session.scope_key,
      actor_id: String(session.id),
      actor_name: compact(session.account_name || session.teacher_name || session.institution_name || "Administrador"),
      actor_role: session.role,
      actor_email: compact(session.email),
      action: details.action,
      message: String(details.message).slice(0, 2000),
      class_ids: JSON.stringify([...new Set((details.classIds || []).filter(Boolean).map(String))]),
      target_teacher: details.teacherId || "",
      visibility: details.visibility || "school",
      created_at: new Date().toISOString()
    };
    return event;
  }
  async function save(event) {
    const fields = ["id", "scope_key", "actor_id", "actor_name", "actor_role", "actor_email", "action", "message", "class_ids", "target_teacher", "visibility", "created_at"];
    await db.prepare(`INSERT OR IGNORE INTO audit_events(id,scope_key,actor_id,actor_name,actor_role,actor_email,action,message,class_ids,target_teacher,visibility,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(...fields.map(field => event[field]));
  }
  async function append(session, details) {
    const event = prepare(session, details);
    await save(event);
    return event;
  }
  async function allowed(session, row) {
    if (session.scope_key !== row.scope_key) return false;
    if (session.role === "ADMINISTRADOR") return true;
    if (row.visibility === "administration") return row.actor_id === session.id;
    if (session.role !== "PROFESSOR" || row.visibility === "school" || row.target_teacher === session.id) return true;
    const teacher = await db.prepare("SELECT assignments FROM teachers WHERE id=?").get(session.id);
    const ids = new Set(Object.values(parse(teacher?.assignments, {})).flatMap(terms => Object.values(terms).flat()));
    return parse(row.class_ids, []).some(id => ids.has(id));
  }
  async function list(session) {
    const key = `${session.role}:${session.id}`;
    const rows = await db.prepare(`SELECT e.*,r.read_at,r.dismissed_at FROM audit_events e
      LEFT JOIN notification_receipts r ON r.event_id=e.id AND r.account_key=?
      WHERE e.scope_key=? ORDER BY e.created_at DESC,e.rowid DESC LIMIT 1000`).all(key, session.scope_key);
    const visible = [];
    for (const row of rows) {
      if (!row.dismissed_at && (await allowed(session, row))) visible.push(row);
      if (visible.length === 200) break;
    }
    return visible.map(row => ({
      id: row.id,
      date: row.created_at,
      read: Boolean(row.read_at),
      action: row.action,
      message: `${row.actor_name}, ${roles[row.actor_role] || row.actor_role}, ${row.message}`,
      actor: {
        id: row.actor_id,
        name: row.actor_name,
        role: row.actor_role,
        email: row.actor_email
      },
      classIds: parse(row.class_ids, [])
    }));
  }
  async function receipt(session, ids, dismiss = false) {
    if (!Array.isArray(ids) || ids.length > 200 || ids.some(id => typeof id !== "string" || id.length > 80)) {
      throw Object.assign(new Error("Selecione notificações válidas."), {
        status: 400
      });
    }
    const now = new Date().toISOString();
    for (const id of new Set(ids)) {
      const event = await db.prepare("SELECT * FROM audit_events WHERE id=?").get(id);
      if (!event || !(await allowed(session, event))) continue;
      await db.prepare(`INSERT INTO notification_receipts(event_id,account_key,read_at,dismissed_at) VALUES(?,?,?,?)
        ON CONFLICT(event_id,account_key) DO UPDATE SET read_at=excluded.read_at,
        dismissed_at=COALESCE(excluded.dismissed_at,notification_receipts.dismissed_at)`).run(id, `${session.role}:${session.id}`, now, dismiss ? now : null);
    }
  }
  return {
    append,
    prepare,
    save,
    list,
    receipt,
    allowed
  };
}
module.exports = {
  changes,
  createAudit
};
