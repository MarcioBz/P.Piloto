"use strict";

const crypto = require("node:crypto");
const { createCredentialVault } = require("./credentials.js");
const {
  createAccounts,
  normalizeEmail
} = require("./accounts.js");
const {
  createMailer
} = require("./mailer.js");
const {
  createRecovery
} = require("./recovery.js");
const {
  transaction: databaseTransaction,
  advisoryLock
} = require("./database.js");
const {
  createAudit,
  changes
} = require("./audit.js");
const {
  sharedState,
  sameState
} = require("../shared/backend-state.js");
function createServices({
  db,
  secret,
  env = process.env,
  adminRegistry,
  mailerOverride = null,
  cloudOverride = null
}) {
  const accounts = createAccounts(db);
  const audit = createAudit(db);
  const credentials = createCredentialVault(db, secret);
  const mailer = mailerOverride || createMailer(env);
  const recovery = createRecovery({
    db,
    mailer,
    secret,
    onPasswordChanged: (user, password) => credentials.rememberStaff(user.id, password),
    allowUser: user => user.role !== "ADMINISTRADOR" || Boolean(user.admin_authorized)
  });
  // No modo central, as próprias tabelas são PostgreSQL. Não existe uma
  // segunda cópia em SQLite nem envio de snapshots entre bancos diferentes.
  const cloud = cloudOverride || {
    configured: false,
    status: () => db.dialect === "postgres" ? db.status() : {
      configured: false,
      connected: false,
      centralized: false,
      project: null,
      lastError: "Modo local. Configure DATABASE_URL para centralizar o banco."
    }
  };
  const locks = new Map();
  const limits = new Map();
  async function inviteAccount(id, {
    onlyIfPending = false
  } = {}) {
    return await databaseTransaction(db, async () => {
      await advisoryLock(db, "account-invitation:" + id);
      const account = await db.prepare("SELECT * FROM users WHERE id=? AND status='active'").get(id);
      if (!account) return {
        status: "pending",
        message: "Conta inativa ou não encontrada."
      };
      if (account.role === "ADMINISTRADOR" && !account.admin_authorized) return {
        status: "pending",
        message: "Esta conta administrativa ainda não foi autorizada."
      };
      if (onlyIfPending && account.password_ready) return {
        status: "ready",
        message: "A conta já possui senha."
      };
      if (!mailer.enabled) return {
        status: "pending",
        message: "Conta cadastrada. O envio da senha aguarda a configuração do Gmail remetente."
      };
      const password = ["SECRETARIA_ESCOLAR", "COORDENADOR"].includes(account.role) ? await reserveStaffPassword() : crypto.randomBytes(18).toString("base64url");
      const salt = crypto.randomBytes(16).toString("hex");
      const hash = crypto.scryptSync(password, salt, 64).toString("hex");
      try {
        await mailer.send({
          to: account.email,
          subject: "AlunoTec — sua senha inicial",
          text: `Olá, ${account.display_name || "usuário"}.\n\nSua conta do AlunoTec foi cadastrada.\nE-mail: ${account.email}\nSenha inicial: ${password}\n\nEssa senha vale por 24 horas e deve ser trocada no primeiro acesso. Abra o endereço do AlunoTec informado pela escola e escolha seu perfil.\n\nSe você não reconhece o cadastro, procure a administração.`
        });
        await db.prepare("UPDATE users SET password_hash=?,password_salt=?,password_ready=1,must_change_password=1,temporary_expires_at=? WHERE id=?").run(hash, salt, Date.now() + 24 * 60 * 60 * 1000, id);
        await credentials.rememberStaff(id, password);
        await db.prepare("DELETE FROM sessions WHERE user_id=? OR (? IS NOT NULL AND teacher_id=?)").run(id, account.teacher_id, account.teacher_id);
        return {
          status: "sent",
          message: "Senha inicial enviada ao e-mail cadastrado. A troca será obrigatória no primeiro acesso."
        };
      } catch (error) {
        return {
          status: "pending",
          message: `Conta cadastrada; a senha não foi enviada. ${error.message}`
        };
      }
    });
  }
  // A reserva persistente impede repetir senhas iniciais entre pessoas e servidores.
  // Só o HMAC é reservado; cada senha é armazenada com scrypt e salt próprio.
  async function createStaff(person) {
    if (!["SECRETARIA_ESCOLAR", "COORDENADOR"].includes(person.role)) reject("Escolha Secretária escolar ou Coordenação.", 400);
    return await databaseTransaction(db, async () => {
      await advisoryLock(db, "staff-initial-password");
      const saved = await accounts.save({
        name: person.name,
        email: person.email,
        role: person.role,
        institutionId: person.institutionId,
        status: person.status === "inactive" ? "inactive" : "active"
      });
      const password = await issueStaffPassword(saved.id);
      return {
        id: saved.id,
        name: person.name,
        email: normalizeEmail(person.email),
        role: person.role,
        initialPassword: password
      };
    });
  }
  // Reserva uma senha numérica sem alterar credenciais durante consultas.
  async function reserveStaffPassword() {
    await advisoryLock(db, "staff-initial-password");
    for (let attempt = 0; attempt < 1000; attempt++) {
      const candidate = String(crypto.randomInt(0, 100000000)).padStart(8, "0");
      const fingerprint = crypto.createHmac("sha256", secret).update("staff-password:" + candidate).digest("hex");
      const reserved = await db.prepare("INSERT INTO initial_password_reservations(fingerprint,created_at) VALUES(?,?) ON CONFLICT DO NOTHING").run(fingerprint, new Date().toISOString());
      if (reserved.changes) return candidate;
    }
    reject("Não foi possível gerar uma senha exclusiva. Tente novamente.", 503);
  }
  async function issueStaffPassword(id) {
    return await databaseTransaction(db, async () => {
      const password = await reserveStaffPassword();
      const salt = crypto.randomBytes(16).toString("hex");
      const hash = crypto.scryptSync(password, salt, 64).toString("hex");
      await db.prepare("UPDATE users SET password_hash=?,password_salt=?,password_ready=1,must_change_password=0,temporary_expires_at=NULL WHERE id=?").run(hash, salt, id);
      await credentials.rememberStaff(id, password);
      await db.prepare("DELETE FROM sessions WHERE user_id=?").run(id);
      await db.prepare("DELETE FROM password_recovery WHERE user_id=?").run(id);
      return password;
    });
  }
  if (db.dialect !== "postgres") db.exec(`CREATE TABLE IF NOT EXISTS cloud_state_history (
    id TEXT PRIMARY KEY, scope_key TEXT NOT NULL, revision INTEGER NOT NULL,
    payload TEXT NOT NULL, archived_at TEXT NOT NULL
  ); CREATE TABLE IF NOT EXISTS audit_cloud_outbox (
    id TEXT PRIMARY KEY REFERENCES audit_events(id) ON DELETE CASCADE
  );`);
  const transaction = async operation => await databaseTransaction(db, operation);
  const lock = (scope, task) => {
    const previous = locks.get(scope) || Promise.resolve();
    const pending = previous.catch(() => {}).then(task);
    locks.set(scope, pending);
    return pending.finally(() => {
      if (locks.get(scope) === pending) locks.delete(scope);
    });
  };
  const localState = async scope => (await db.prepare("SELECT revision,payload,updated_at FROM app_state WHERE scope_key=?").get(scope)) || null;
  const stateObject = row => ({
    revision: Number(row?.revision || 0),
    state: row ? sharedState(typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload) : {},
    updatedAt: row?.updated_at || null
  });
  const storeState = async (scope, revision, state, date) => await db.prepare(`INSERT INTO app_state(scope_key,revision,payload,updated_at) VALUES(?,?,?,?)
    ON CONFLICT(scope_key) DO UPDATE SET revision=excluded.revision,payload=excluded.payload,updated_at=excluded.updated_at`).run(scope, revision, JSON.stringify(state), date);
  async function readUnlocked(scope) {
    let local = await localState(scope);
    if (!cloud.configured) return stateObject(local);
    let remote = await cloud.read(scope);
    if (!remote && local) {
      // A primeira conexão só publica automaticamente quando o escopo remoto
      // está vazio. O RPC impede que uma outra sessão seja sobrescrita.
      const events = await db.prepare("SELECT * FROM audit_events WHERE scope_key=? ORDER BY created_at LIMIT 1000").all(scope);
      const seeded = await cloud.write(scope, 0, stateObject(local).state, events, Number(local.revision));
      remote = {
        ...seeded,
        payload: stateObject(local).state
      };
    }
    if (remote) {
      if (!Number.isSafeInteger(Number(remote.revision)) || !remote.payload || typeof remote.payload !== "object" || Array.isArray(remote.payload)) {
        throw Object.assign(new Error("O Supabase retornou uma cópia inválida. A cópia local foi mantida."), {
          status: 503
        });
      }
      const state = sharedState(remote.payload);
      const old = stateObject(local);
      await transaction(async () => {
        if (local && !sameState(old.state, state)) {
          await db.prepare("INSERT INTO cloud_state_history(id,scope_key,revision,payload,archived_at) VALUES(?,?,?,?,?)").run(crypto.randomUUID(), scope, local.revision, local.payload, new Date().toISOString());
        }
        await storeState(scope, Number(remote.revision), state, remote.updated_at);
      });
      return {
        revision: Number(remote.revision),
        state,
        updatedAt: remote.updated_at
      };
    }
    return stateObject(null);
  }
  const readState = scope => lock(scope, async () => await readUnlocked(scope));
  function writeState(session, expectedRevision, incoming, filterState) {
    return lock(session.scope_key, async () => await transaction(async () => {
      await advisoryLock(db, "school-state:" + session.scope_key);
      const current = await readUnlocked(session.scope_key);
      if (current.revision !== expectedRevision) throw Object.assign(new Error("O banco mudou desde a última leitura. Atualize antes de salvar."), {
        status: 409
      });
      const next = filterState ? filterState(current.state, incoming) : incoming;
      const descriptions = current.revision === 0 ? [{
        action: "school.imported",
        message: "sincronizou os cadastros iniciais da escola.",
        visibility: "school"
      }] : changes(current.state, next);
      const events = descriptions.map(details => audit.prepare(session, details));
      let result = {
        revision: current.revision + 1,
        updated_at: new Date().toISOString()
      };
      if (cloud.configured) result = await cloud.write(session.scope_key, expectedRevision, next, events);
      await transaction(async () => {
        await storeState(session.scope_key, result.revision, next, result.updated_at);
        for (const event of events) await audit.save(event);
      });
      return {
        revision: result.revision,
        updatedAt: result.updated_at
      };
    }));
  }
  let flushing = false;
  async function flushAudit() {
    if (!cloud.configured || flushing) return;
    flushing = true;
    try {
      const batch = await db.prepare("SELECT e.* FROM audit_cloud_outbox q JOIN audit_events e ON e.id=q.id LIMIT 100").all();
      if (!batch.length) return;
      await cloud.sendEvents(batch);
      await transaction(async () => {
        for (const event of batch) await db.prepare("DELETE FROM audit_cloud_outbox WHERE id=?").run(event.id);
      });
    } catch {/* A fila persistente será tentada novamente sem perder a autoria. */} finally {
      flushing = false;
    }
  }
  const retry = setInterval(flushAudit, 30000);
  retry.unref();
  async function record(session, details) {
    const event = await transaction(async () => {
      const saved = await audit.append(session, details);
      if (cloud.configured) await db.prepare("INSERT OR IGNORE INTO audit_cloud_outbox(id) VALUES(?)").run(saved.id);
      return saved;
    });
    if (cloud.configured) setImmediate(flushAudit);
    return event;
  }
  const reject = (message, status = 400) => {
    throw Object.assign(new Error(message), {
      status
    });
  };
  function accountInScope(admin, account) {
    if (!account || account.role === "ADMINISTRADOR" && !account.admin_authorized) reject("Conta não encontrada.", 404);
    if (account.role === "ADMINISTRADOR" && !admin.isFounder) reject("Somente os fundadores podem gerenciar contas administrativas.", 403);
    if (admin.role !== "ADMINISTRADOR" && (!admin.institution_id || account.institution_id !== admin.institution_id)) reject("Conta não encontrada.", 404);
  }
  async function institutionForAccount(admin, body, existing = null) {
    if (admin.role !== "ADMINISTRADOR" && body.institutionId && body.institutionId !== admin.institution_id) reject("Você só pode cadastrar e gerenciar contas da sua escola.", 403);
    const id = admin.role === "ADMINISTRADOR" ? String(body.institutionId || existing?.institution_id || admin.institution_id || "") : admin.institution_id;
    if (!id) reject("Selecione a escola que será vinculada à conta. Se sua conta não tem escola, peça o vínculo a um fundador.");
    if (!(await db.prepare("SELECT id FROM institutions WHERE id=?").get(id))) reject("Escola não encontrada.", 404);
    return id;
  }
  function rate(req) {
    const key = req.socket.remoteAddress;
    const now = Date.now();
    const history = (limits.get(key) || []).filter(time => time > now - 15 * 60 * 1000);
    if (history.length >= 20) reject("Muitas solicitações de recuperação. Aguarde alguns minutos.", 429);
    history.push(now);
    limits.set(key, history);
  }
  async function route(req, res, url, helpers) {
    const {
      json,
      readBody,
      requireSession,
      requireAdmin
    } = helpers;
    const path = url.pathname;
    if (path === "/api/auth/recovery/status" && req.method === "GET") {
      json(res, 200, {
        available: mailer.enabled
      });
      return true;
    }
    if (path === "/api/auth/recovery" && req.method === "POST") {
      rate(req);
      const body = await readBody(req);
      json(res, 200, await recovery.issue(body.email));
      return true;
    }
    if (path === "/api/auth/reset-password" && req.method === "POST") {
      rate(req);
      json(res, 200, await recovery.reset(await readBody(req)));
      return true;
    }
    if (path === "/api/notifications" && req.method === "GET") {
      const session = await requireSession(req, res);
      if (!session) return true;
      let pending = false;
      if (cloud.configured) {
        try {
          const events = await cloud.events(session.scope_key);
          await transaction(async () => {
            for (const event of events) {
              if (event.scope_key === session.scope_key) await audit.save(event);
            }
          });
        } catch {
          pending = true;
        }
      }
      json(res, 200, {
        items: await audit.list(session),
        pending
      });
      return true;
    }
    if (["/api/notifications/read", "/api/notifications/dismiss"].includes(path) && req.method === "POST") {
      const session = await requireSession(req, res, true);
      if (!session) return true;
      const body = await readBody(req);
      await transaction(async () => await audit.receipt(session, body.ids, path.endsWith("dismiss")));
      json(res, 200, {
        ok: true,
        items: await audit.list(session)
      });
      return true;
    }
    if (path === "/api/account" && ["GET", "PATCH"].includes(req.method)) {
      const session = await requireSession(req, res, req.method === "PATCH");
      if (!session) return true;
      if (req.method === "PATCH") {
        const body = await readBody(req);
        if (session.role === "ADMINISTRADOR" && adminRegistry.allowed(session.email) && normalizeEmail(body.email) !== normalizeEmail(session.email)) reject("O e-mail deste administrador inicial é definido em backend/admin-emails.json.", 403);
        const saved = await accounts.save({
          id: session.account_id || undefined,
          name: body.name,
          email: body.email,
          role: session.role,
          institutionId: session.institution_id,
          teacherId: session.role === "PROFESSOR" ? session.id : null
        });
        if (!session.account_id) await db.prepare("UPDATE sessions SET user_id=? WHERE token_hash=?").run(saved.id, session.token_hash);
        if (session.role === "PROFESSOR") await db.prepare("UPDATE teachers SET name=? WHERE id=?").run(body.name.trim(), session.id);
        await record({
          ...session,
          account_name: body.name.trim(),
          email: normalizeEmail(body.email)
        }, {
          action: "account.updated",
          message: "atualizou os dados da própria conta.",
          visibility: "administration"
        });
        const delivery = saved.created || saved.emailChanged ? await inviteAccount(saved.id) : null;
        json(res, 200, {
          ok: true,
          name: body.name.trim(),
          email: normalizeEmail(body.email),
          delivery
        });
        return true;
      }
      json(res, 200, {
        name: session.account_name || session.teacher_name || session.institution_name || "Administrador",
        email: session.email || "",
        role: session.role,
        isFounder: session.isFounder
      });
      return true;
    }
    const staffPath = path.match(/^\/api\/institutions\/([^/]+)\/staff$/);
    if (path === "/api/accounts" && ["GET", "POST"].includes(req.method) || staffPath && req.method === "POST") {
      const admin = await requireAdmin(req, res, req.method === "POST");
      if (!admin) return true;
      if (req.method === "GET") {
        json(res, 200, {
          accounts: (await accounts.list(admin.institution_id, {
            includeAdministrators: admin.isFounder,
            allInstitutions: true
          })).map(account => ({
            ...account,
            initialAdministrator: account.role === "ADMINISTRADOR" && adminRegistry.allowed(account.email),
            isFounder: account.role === "ADMINISTRADOR" && adminRegistry.allowed(account.email)
          })),
          canCreateAdministrators: admin.isFounder
        });
        return true;
      }
      const body = await readBody(req);
      if (staffPath) {
        body.institutionId = decodeURIComponent(staffPath[1]);
        if (!["SECRETARIA_ESCOLAR", "COORDENADOR"].includes(body.role)) reject("Escolha um perfil de funcionário da escola.");
      }
      if (!["ADMINISTRADOR", "AGENTE_EDUCACIONAL", "SECRETARIA_ESCOLAR", "COORDENADOR"].includes(body.role)) reject("Escolha o perfil Administrativo ou Institucional. Professores são cadastrados na aba Professores.", 403);
      if (body.role === "ADMINISTRADOR" && !admin.isFounder) reject("Somente os fundadores podem cadastrar administradores.", 403);
      const institutionId = await institutionForAccount(admin, body);
      if (["SECRETARIA_ESCOLAR", "COORDENADOR"].includes(body.role)) {
        const credentials = await createStaff({
          ...body,
          institutionId
        });
        await record({
          ...admin,
          scope_key: "school:" + institutionId
        }, {
          action: "account.created",
          message: `cadastrou a conta de ${String(body.name).slice(0, 160)}.`,
          visibility: "administration"
        });
        json(res, 201, {
          credentials,
          message: "Conta cadastrada. Copie a senha de 8 dígitos; ela não será exibida novamente."
        });
        return true;
      }
      const saved = await accounts.save({
        name: body.name,
        email: body.email,
        role: body.role,
        institutionId,
        status: body.status === "inactive" ? "inactive" : "active"
      });
      await record({
        ...admin,
        scope_key: "school:" + institutionId
      }, {
        action: "account.created",
        message: `cadastrou a conta individual de ${String(body.name).slice(0, 160)}.`,
        visibility: "administration"
      });
      const delivery = await inviteAccount(saved.id);
      json(res, 201, {
        id: saved.id,
        message: delivery.message,
        delivery
      });
      return true;
    }
    const accountPath = path.match(/^\/api\/accounts\/([^/]+)$/);
    if (accountPath && req.method === "PATCH") {
      const admin = await requireAdmin(req, res, true);
      if (!admin) return true;
      const id = decodeURIComponent(accountPath[1]);
      const account = await db.prepare("SELECT * FROM users WHERE id=?").get(id);
      accountInScope(admin, account);
      const body = await readBody(req);
      if (account.role === "ADMINISTRADOR" && adminRegistry.allowed(account.email) && normalizeEmail(body.email) !== normalizeEmail(account.email)) reject("O e-mail deste administrador inicial é definido em backend/admin-emails.json.", 403);
      const nextRole = body.role || account.role;
      if (nextRole !== account.role) {
        if (!["SECRETARIA_ESCOLAR", "COORDENADOR"].includes(account.role) || !["SECRETARIA_ESCOLAR", "COORDENADOR"].includes(nextRole)) reject("O perfil deste acesso não pode ser convertido. Cadastre uma conta individual apropriada.", 403);
        await db.prepare("UPDATE users SET role=? WHERE id=?").run(nextRole, id);
        await db.prepare("DELETE FROM sessions WHERE user_id=?").run(id);
      }
      const status = body.status === "inactive" ? "inactive" : "active";
      if (id === admin.account_id && status === "inactive") reject("Sua própria conta deve permanecer ativa.");
      const founderAccount = account.role === "ADMINISTRADOR" && adminRegistry.allowed(account.email);
      const institutionId = founderAccount || account.teacher_id ? account.institution_id : await institutionForAccount(admin, body, account);
      if (account.teacher_id && body.institutionId && body.institutionId !== account.institution_id) reject("Altere o vínculo do professor pela gestão de professores da escola.");
      const saved = await accounts.save({
        id,
        name: body.name,
        email: body.email,
        status,
        institutionId,
        preservePasswordOnEmailChange: ["SECRETARIA_ESCOLAR", "COORDENADOR"].includes(account.role),
        updateInstitution: admin.role === "ADMINISTRADOR" && !founderAccount && !account.teacher_id
      });
      if (status === "inactive") await db.prepare("DELETE FROM sessions WHERE user_id=?").run(id);
      if (account.teacher_id) await db.prepare("UPDATE teachers SET name=?,status=?,updated_at=? WHERE id=?").run(body.name.trim(), status, new Date().toISOString(), account.teacher_id);
      await record(admin, {
        action: "account.updated",
        message: `atualizou a conta de ${String(body.name).slice(0, 160)}.`,
        visibility: "administration"
      });
      const delivery = saved.emailChanged && status === "active" && !["SECRETARIA_ESCOLAR", "COORDENADOR"].includes(account.role) ? await inviteAccount(saved.id) : null;
      json(res, 200, {
        ok: true,
        delivery,
        message: delivery?.message || "Conta atualizada."
      });
      return true;
    }
    const invitePath = path.match(/^\/api\/accounts\/([^/]+)\/send-password$/);
    if (invitePath && req.method === "POST") {
      const admin = await requireAdmin(req, res, true);
      if (!admin) return true;
      const account = await db.prepare("SELECT * FROM users WHERE id=?").get(decodeURIComponent(invitePath[1]));
      accountInScope(admin, account);
      const delivery = await inviteAccount(account.id);
      await record(admin, {
        action: "account.password-sent",
        message: `solicitou o envio de senha inicial para a conta de ${account.display_name}.`,
        visibility: "administration"
      });
      json(res, delivery.status === "sent" ? 200 : 503, {
        delivery,
        message: delivery.message
      });
      return true;
    }
    if (path === "/api/account/change-password" && req.method === "POST") {
      const session = await requireSession(req, res, true);
      if (!session) return true;
      rate(req);
      const body = await readBody(req);
      const account = session.account_id ? await db.prepare("SELECT * FROM users WHERE id=?").get(session.account_id) : null;
      const old = String(body.currentPassword || "");
      const next = String(body.newPassword || "");
      if (!account || old.length > 256 || next.length < 8 || next.length > 256 || old === next) reject("Confira a senha atual e escolha uma senha nova de 8 a 256 caracteres.");
      const expected = Buffer.from(account.password_hash, "hex");
      const actual = crypto.scryptSync(old, account.password_salt, 64);
      if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) reject("A senha atual não confere.");
      const salt = crypto.randomBytes(16).toString("hex");
      const hash = crypto.scryptSync(next, salt, 64).toString("hex");
      await transaction(async () => {
        await db.prepare("UPDATE users SET password_hash=?,password_salt=?,must_change_password=0,temporary_expires_at=NULL WHERE id=?").run(hash, salt, account.id);
        await credentials.rememberStaff(account.id, next);
        await db.prepare("DELETE FROM sessions WHERE user_id=? AND token_hash<>?").run(account.id, session.token_hash);
      });
      await record(session, {
        action: "account.password-changed",
        message: "trocou a senha inicial da própria conta.",
        visibility: "administration"
      });
      json(res, 200, {
        changed: true
      });
      return true;
    }
    if (path === "/api/integrations/status" && req.method === "GET") {
      if (!(await requireAdmin(req, res))) return true;
      json(res, 200, {
        supabase: cloud.status(),
        gmail: mailer.status()
      });
      return true;
    }
    if (path === "/api/integrations/check" && req.method === "POST") {
      const admin = await requireAdmin(req, res, true);
      if (!admin) return true;
      if (db.dialect !== "postgres") reject("Configure DATABASE_URL e migre o banco antes de testar a conexão central.", 503);
      await db.check();
      json(res, 200, {
        supabase: cloud.status()
      });
      return true;
    }
    if (path === "/api/integrations/test-email" && req.method === "POST") {
      const admin = await requireAdmin(req, res, true);
      if (!admin) return true;
      await mailer.send({
        to: admin.email,
        subject: "AlunoTec — teste de envio",
        text: "O envio de e-mails do AlunoTec foi configurado. Esta mensagem confirma que o Gmail aceitou o envio de teste."
      });
      json(res, 200, {
        accepted: true
      });
      return true;
    }
    return false;
  }
  return {
    accounts,
    audit,
    recovery,
    mailer,
    cloud,
    readState,
    writeState,
    record,
    route,
    inviteAccount,
    credentials,
    createStaff,
    issueStaffPassword,
    close: () => clearInterval(retry)
  };
}
module.exports = {
  createServices
};
