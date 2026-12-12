"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const {
  sharedState,
  readableState,
  writableState
} = require("../shared/backend-state.js");
const permissions = require("../shared/permissions.js");
const institutionRules = require("./institution-profiles.js");
const {
  credentialSchema
} = require("./credentials.js");
const {
  createServices
} = require("./services.js");
const {
  readAdminRegistry
} = require("./admin-registry.js");
const {
  assertProjectFiles
} = require("./project-files.js");
const {
  openDatabase,
  codeSecretFor,
  transaction,
  advisoryLock
} = require("./database.js");
async function startServer(options = {}) {
  if (!options.env) {
    try {
      process.loadEnvFile(path.join(__dirname, ".env"));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  const env = options.env || process.env;
  const ROOT = path.resolve(__dirname, "..");
  assertProjectFiles(ROOT);
  const PORT = Number(env.PORT || 3000);
  const HOST = env.HOST || "127.0.0.1";
  const SESSION_DAYS = 7;
  const MAX_BODY = 20 * 1024 * 1024;
  const db = options.database || (await openDatabase(env));
  let databaseClosed = false;
  let services;
  let removeSignals = () => {};
  async function closeDatabase() {
    if (databaseClosed) return;
    databaseClosed = true;
    await db.close();
  }
  try {
    if (db.dialect !== "postgres") {
      db.exec(`PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL, password_salt TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'ADMINISTRADOR', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS institutions (
  id TEXT PRIMARY KEY, inep TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  code_hash TEXT NOT NULL, code_nonce TEXT NOT NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS teachers (
  id TEXT PRIMARY KEY, institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name TEXT NOT NULL, subject TEXT NOT NULL, code_hash TEXT NOT NULL UNIQUE,
  code_cipher TEXT NOT NULL, code_nonce TEXT NOT NULL, code_tag TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('active','inactive')),
  assignments TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS revoked_teacher_codes (
  code_hash TEXT PRIMARY KEY, code_cipher TEXT NOT NULL, code_nonce TEXT NOT NULL, code_tag TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS teacher_workbooks (
  id TEXT PRIMARY KEY, institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  class_id TEXT NOT NULL, year TEXT NOT NULL, semester TEXT NOT NULL, bimester INTEGER NOT NULL,
  attendance TEXT NOT NULL DEFAULT '[]', diary TEXT NOT NULL DEFAULT '[]', grades TEXT NOT NULL DEFAULT '[]',
  revision INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL,
  UNIQUE(institution_id,class_id,year,semester,bimester)
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  institution_id TEXT REFERENCES institutions(id) ON DELETE CASCADE,
  teacher_id TEXT REFERENCES teachers(id) ON DELETE CASCADE,
  csrf_hash TEXT NOT NULL, csrf_token TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS app_state (
  scope_key TEXT PRIMARY KEY, revision INTEGER NOT NULL,
  payload TEXT NOT NULL, updated_at TEXT NOT NULL
);`);
      db.exec("CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);");
    }
    await transaction(db, async () => {
      await advisoryLock(db, "profiles-schema-v2");
      if (db.dialect === "postgres") await db.exec("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS school_years text NOT NULL DEFAULT '[]'");else if (!db.prepare("PRAGMA table_info(institutions)").all().some(column => column.name === "school_years")) db.exec("ALTER TABLE institutions ADD COLUMN school_years TEXT NOT NULL DEFAULT '[]'");
      await db.exec(credentialSchema);
      // Atualização aditiva e idempotente, sem apagar contas, hashes ou dados escolares.
      if (db.dialect === "postgres") {
        await db.exec("ALTER TABLE sessions ADD COLUMN IF NOT EXISTS auth_method text NOT NULL DEFAULT 'password'");
      } else if (!db.prepare("PRAGMA table_info(sessions)").all().some(column => column.name === "auth_method")) {
        db.exec("ALTER TABLE sessions ADD COLUMN auth_method TEXT NOT NULL DEFAULT 'password'");
      }
      await db.exec(`CREATE TABLE IF NOT EXISTS initial_password_reservations (
        fingerprint TEXT PRIMARY KEY,
        created_at TEXT NOT NULL
      )`);
      await db.exec(`CREATE TABLE IF NOT EXISTS login_limits (
        identity TEXT PRIMARY KEY,
        failures INTEGER NOT NULL,
        expires_at BIGINT NOT NULL
      )`);
    });
    const MAX_LOGIN_FAILURES = 8;
    const LOCKOUT_MS = 15 * 60 * 1000;
    const codeSecret = await codeSecretFor(db, env);
    if (db.dialect === "postgres") {
      await transaction(db, async () => {
        await advisoryLock(db, "administrator-provisioning");
        await db.exec("ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_authorized integer NOT NULL DEFAULT 0 CHECK(admin_authorized IN (0,1))");
      });
    }
    const adminRegistry = options.adminRegistry || readAdminRegistry(path.join(__dirname, "admin-emails.json"), env.ALUNOTEC_ADMIN_EMAIL);
    services = createServices({
      db,
      secret: codeSecret,
      env,
      adminRegistry,
      mailerOverride: options.mailer || null
    });
    const institutionProfiles = institutionRules.createInstitutionProfiles(db, services);

    // json: Executa json.
    function json(res, status, value, headers = {}) {
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        ...headers
      });
      res.end(JSON.stringify(value));
    }
    // fail: Devolve erro em JSON com código HTTP e mensagem para a interface.
    function fail(res, status, message) {
      json(res, status, {
        message
      });
    }
    // hash: Gera o resumo SHA-256 usado para não guardar o identificador da sessão em texto puro.
    function hash(value) {
      return crypto.createHash("sha256").update(value).digest("hex");
    }
    // token: Cria um segredo aleatório para sessão e proteção CSRF.
    function token() {
      return crypto.randomBytes(32).toString("base64url");
    }
    // safeEqual: Compara segredos em tempo constante para reduzir vazamento por tempo de resposta.
    function safeEqual(a, b) {
      const left = Buffer.from(String(a));
      const right = Buffer.from(String(b));
      return left.length === right.length && crypto.timingSafeEqual(left, right);
    }
    /** Executa uma gravação SQLite em transação e desfaz a operação em caso de erro. */
    async function atomic(operation) {
      return await transaction(db, operation);
    }
    // readBody: Lê e interpreta o JSON recebido e rejeita solicitações malformadas ou grandes demais.
    function readBody(req) {
      return new Promise((resolve, reject) => {
        let data = "";
        req.on("data", chunk => {
          data += chunk;
          if (Buffer.byteLength(data) > MAX_BODY) {
            reject(Object.assign(new Error("O arquivo enviado excede 20 MB."), {
              status: 413
            }));
            req.destroy();
          }
        });
        req.on("end", () => {
          try {
            resolve(JSON.parse(data || "{}"));
          } catch {
            reject(Object.assign(new Error("O corpo da solicitação não contém JSON válido."), {
              status: 400
            }));
          }
        });
        req.on("error", reject);
      });
    }
    // cookieMap: Converte o cabeçalho de cookies em pares nome e valor.
    function cookieMap(header = "") {
      return Object.fromEntries(header.split(";").map(part => part.trim().split(/=(.*)/s).slice(0, 2)).filter(([key, value]) => key && value));
    }
    // currentSession: Resolve a sessão do cookie e deriva o perfil e o escopo dos dados do banco.
    async function currentSession(req) {
      const raw = cookieMap(req.headers.cookie).alunotec_session;
      if (!raw) return null;
      const session = await db.prepare(`SELECT s.*, s.user_id AS account_id,
        u.email, u.role AS account_role, u.status AS account_status, u.display_name,
        u.password_ready, u.must_change_password, u.temporary_expires_at, u.admin_authorized,
        u.institution_id AS assigned_institution_id,
        t.name AS teacher_name, t.subject AS teacher_subject, t.status AS teacher_status,
        t.institution_id AS teacher_institution_id,
        i.name AS institution_name, i.inep AS institution_inep
        FROM sessions s LEFT JOIN users u ON u.id=s.user_id
        LEFT JOIN teachers t ON t.id=s.teacher_id
        LEFT JOIN institutions i ON i.id=s.institution_id WHERE s.token_hash=?`).get(hash(raw));
      if (!session) return null;
      const method = session.auth_method;
      const password = method === "password";
      session.role = method === "guest" ? "CONVIDADO" : method === "teacher-code" ? "PROFESSOR" : method === "institution-code" ? "AGENTE_EDUCACIONAL" : permissions.role(session.account_role);
      const invalid = !["ADMINISTRADOR", "SECRETARIA_ESCOLAR", "COORDENADOR", "AGENTE_EDUCACIONAL", "PROFESSOR", "CONVIDADO"].includes(session.role) || session.expires_at <= Date.now() || !["password", "guest", "teacher-code", "institution-code"].includes(method) || session.account_id && session.account_status !== "active" || password && (!session.account_id || !session.password_ready || session.role === "ADMINISTRADOR" && !session.admin_authorized || session.must_change_password && session.temporary_expires_at && session.temporary_expires_at <= Date.now()) || !password && !session.institution_name || session.role === "PROFESSOR" && (session.teacher_status !== "active" || session.teacher_institution_id !== session.institution_id);
      if (invalid) {
        await db.prepare("DELETE FROM sessions WHERE token_hash=?").run(session.token_hash);
        return null;
      }
      // Mudanças de vínculo nunca transferem silenciosamente uma sessão antiga.
      if (password && session.role !== "ADMINISTRADOR" && session.institution_id !== session.assigned_institution_id) {
        await db.prepare("DELETE FROM sessions WHERE token_hash=?").run(session.token_hash);
        return null;
      }
      session.isFounder = session.role === "ADMINISTRADOR" && adminRegistry.allowed(session.email);
      session.id = session.teacher_id || session.account_id || session.institution_id;
      session.email = session.email || "";
      session.account_name = session.display_name || session.teacher_name || (session.role === "AGENTE_EDUCACIONAL" ? "Agente educacional · " + session.institution_name : permissions.label(session.role));
      session.must_change_password = password ? session.must_change_password : 0;
      session.scope_key = session.institution_id ? "school:" + session.institution_id : "admin:" + session.account_id;
      return session;
    }
    // requireSession: Exige sessão válida e, nas gravações, valida origem e proteção CSRF.
    async function requireSession(req, res, mutation = false) {
      const session = await currentSession(req);
      if (!session) {
        fail(res, 401, "Entre com uma conta administrativa para continuar.");
        return null;
      }
      if (session.role === "PROFESSOR" && session.teacher_status !== "active") {
        await db.prepare("DELETE FROM sessions WHERE token_hash=?").run(session.token_hash);
        fail(res, 401, "Esta conta de professor foi desativada.");
        return null;
      }
      if (session.must_change_password && !["/api/account/change-password", "/api/auth/logout", "/api/logout"].includes(new URL(req.url, "http://localhost").pathname)) {
        fail(res, 403, "Troque a senha inicial antes de acessar os dados da escola.");
        return null;
      }
      const pathname = new URL(req.url, "http://localhost").pathname;
      if (session.role === "CONVIDADO" && !["/api/auth/logout", "/api/logout", "/api/guest/overview", "/api/guest/school-overview", "/api/guest/reports"].includes(pathname)) {
        fail(res, 403, "O visitante pode consultar apenas as informações públicas da instituição selecionada.");
        return null;
      }
      if (mutation) {
        const origin = req.headers.origin;
        if (origin && origin !== `http://${req.headers.host}` && origin !== `https://${req.headers.host}`) {
          fail(res, 403, "Origem não autorizada.");
          return null;
        }
        if (!safeEqual(hash(req.headers["x-csrf-token"] || ""), session.csrf_hash)) {
          fail(res, 403, "Token de segurança inválido. Atualize a página e tente novamente.");
          return null;
        }
      }
      return session;
    }
    async function requireFounder(req, res, mutation = false) {
      const session = await requireAdmin(req, res, mutation);
      if (!session) return null;
      if (!session.isFounder) {
        fail(res, 403, "Somente os fundadores podem executar esta operação.");
        return null;
      }
      return session;
    }
    // requireAdmin: Restringe cadastros e operações administrativas ao administrador autenticado.
    async function requireAdmin(req, res, mutation = false) {
      const session = await requireSession(req, res, mutation);
      if (!session) return null;
      if (permissions.role(session.role) !== "ADMINISTRADOR") {
        fail(res, 403, "Somente a administração pode executar esta operação.");
        return null;
      }
      return session;
    }
    // A secretaria e a coordenação gerenciam professores somente na própria escola.
    async function requireSchoolManager(req, res, mutation = false) {
      const session = await requireSession(req, res, mutation);
      if (!session) return null;
      if (!["ADMINISTRADOR", "SECRETARIA_ESCOLAR", "COORDENADOR"].includes(session.role)) {
        fail(res, 403, "Seu perfil não pode gerenciar professores.");
        return null;
      }
      return session;
    }
    // Limite compartilhado entre os computadores que usam o mesmo banco.
    // O IP é resumido com o segredo do servidor; não é armazenado em texto puro.
    function throttleKey(req, identity) {
      return crypto.createHmac("sha256", codeSecret).update(`${req.socket.remoteAddress || "unknown"}:${identity}`).digest("hex");
    }
    async function isLocked(req, identity) {
      const key = throttleKey(req, identity);
      await advisoryLock(db, "login-limit:" + key);
      const entry = await db.prepare("SELECT failures,expires_at FROM login_limits WHERE identity=?").get(key);
      return Boolean(entry && entry.expires_at > Date.now() && entry.failures >= MAX_LOGIN_FAILURES);
    }
    async function recordFailure(req, identity) {
      const key = throttleKey(req, identity);
      const current = await db.prepare("SELECT failures,expires_at FROM login_limits WHERE identity=?").get(key);
      const active = current && current.expires_at > Date.now();
      await db.prepare(`INSERT INTO login_limits(identity,failures,expires_at) VALUES(?,?,?)
        ON CONFLICT(identity) DO UPDATE SET failures=excluded.failures,expires_at=excluded.expires_at`).run(key, active ? current.failures + 1 : 1, active ? current.expires_at : Date.now() + LOCKOUT_MS);
    }
    async function clearFailures(req, identity) {
      await db.prepare("DELETE FROM login_limits WHERE identity=?").run(throttleKey(req, identity));
    }
    // hashPassword: Executa hash senha.
    function hashPassword(password, salt) {
      return crypto.scryptSync(password, salt, 64).toString("hex");
    }
    // makeSession: Cria sessão.
    async function makeSession(req, res, {
      userId = null,
      institutionId = null,
      teacherId = null,
      role,
      email,
      name = "",
      remember = true,
      authMethod = "password"
    }) {
      const old = cookieMap(req.headers.cookie).alunotec_session;
      if (old) await db.prepare("DELETE FROM sessions WHERE token_hash=?").run(hash(old));
      const sessionToken = token();
      const csrfToken = token();
      const expiresAt = Date.now() + (remember ? SESSION_DAYS * 86400000 : 12 * 3600000);
      await db.prepare("INSERT INTO sessions(token_hash,user_id,institution_id,teacher_id,csrf_hash,csrf_token,expires_at,created_at,auth_method) VALUES(?,?,?,?,?,?,?,?,?)").run(hash(sessionToken), userId, institutionId, teacherId, hash(csrfToken), csrfToken, expiresAt, new Date().toISOString(), authMethod);
      const secure = req.socket.encrypted || env.ALUNOTEC_COOKIE_SECURE === "true" ? "; Secure" : "";
      res.setHeader("Set-Cookie", `alunotec_session=${sessionToken}; HttpOnly; SameSite=Strict; Path=/${remember ? `; Max-Age=${SESSION_DAYS * 86400}` : ""}${secure}`);
      return {
        authenticated: true,
        user: {
          id: userId || teacherId || institutionId,
          email,
          role,
          name,
          isFounder: role === "ADMINISTRADOR" && adminRegistry.allowed(email)
        },
        csrfToken
      };
    }

    // makeCode: Cria código.
    function makeCode() {
      return String(crypto.randomInt(0, 100000)).padStart(5, "0");
    }
    // protectCode: Executa protect código.
    function protectCode(code) {
      const digest = crypto.createHmac("sha256", codeSecret).update(code).digest("hex");
      const key = crypto.createHash("sha256").update(codeSecret).digest();
      const nonce = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv("aes-256-gcm", key, nonce);
      const encrypted = Buffer.concat([cipher.update(code, "utf8"), cipher.final()]);
      return {
        digest,
        cipher: encrypted.toString("base64url"),
        nonce: nonce.toString("base64url"),
        tag: cipher.getAuthTag().toString("base64url")
      };
    }
    // revealCode: Executa reveal código.
    function revealCode(record) {
      const key = crypto.createHash("sha256").update(codeSecret).digest();
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(record.code_nonce, "base64url"));
      decipher.setAuthTag(Buffer.from(record.code_tag, "base64url"));
      return Buffer.concat([decipher.update(Buffer.from(record.code_cipher, "base64url")), decipher.final()]).toString("utf8");
    }
    // unusedCode: Executa unused código.
    async function unusedCode() {
      await advisoryLock(db, "identifier-code-allocation");
      for (let attempt = 0; attempt < 1000000; attempt++) {
        const code = makeCode(),
          {
            digest
          } = protectCode(code);
        if (!(await db.prepare("SELECT 1 FROM teachers WHERE code_hash=? UNION SELECT 1 FROM revoked_teacher_codes WHERE code_hash=? UNION SELECT 1 FROM institutions WHERE code_hash=?").get(digest, digest, digest))) return {
          code,
          ...protectCode(code)
        };
      }
      throw new Error("Não há códigos de cinco dígitos disponíveis.");
    }
    // schoolClasses: Executa escola classes.
    async function schoolClasses(institutionId) {
      const row = await db.prepare("SELECT payload FROM app_state WHERE scope_key=?").get(`school:${institutionId}`);
      if (!row) return {
        base: [],
        electives: []
      };
      try {
        const snapshot = JSON.parse(row.payload);
        const raw = snapshot.alunotec_turmas_v2;
        const classes = typeof raw === "string" ? JSON.parse(raw) : raw;
        const fallbackYear = /^\d{4}$/.test(String(snapshot.alunotecSchoolYear || "")) ? String(snapshot.alunotecSchoolYear) : String(new Date().getFullYear());
        const normalize = item => ({
          ...item,
          year: String(item.year || item.date?.slice(0, 4) || fallbackYear)
        });
        return {
          base: (Array.isArray(classes?.base) ? classes.base : []).map(normalize),
          electives: (Array.isArray(classes?.electives) ? classes.electives : []).map(normalize)
        };
      } catch {
        return {
          base: [],
          electives: []
        };
      }
    }
    // readWorkbook: Lê workbook.
    async function readWorkbook(institutionId, classId, year, semester, bimester) {
      return await db.prepare("SELECT * FROM teacher_workbooks WHERE institution_id=? AND class_id=? AND year=? AND semester=? AND bimester=?").get(institutionId, classId, year, semester, bimester);
    }
    // teacherClassAccess: Executa professor turma access.
    async function teacherClassAccess(session, classId, year, semester) {
      const teacher = await db.prepare("SELECT assignments,status FROM teachers WHERE id=? AND institution_id=?").get(session.id, session.institution_id);
      if (!teacher || teacher.status !== "active") return null;
      let assignments;
      try {
        assignments = JSON.parse(teacher.assignments);
      } catch {
        return null;
      }
      const permitted = assignments?.[year]?.[semester] || [];
      if (!permitted.includes(classId)) return null;
      const school = await schoolClasses(session.institution_id);
      return school.electives.find(item => String(item.id) === classId && String(item.year || item.date?.slice(0, 4) || "") === year) || null;
    }
    // mime: Executa mime.
    function mime(file) {
      return {
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".png": "image/png",
        ".webp": "image/webp",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".svg": "image/svg+xml",
        ".ico": "image/x-icon",
        ".woff2": "font/woff2",
        ".pdf": "application/pdf"
      }[path.extname(file).toLowerCase()] || "application/octet-stream";
    }
    // serveStatic: Executa serve static.
    async function serveStatic(req, res, pathname) {
      let decoded;
      try {
        decoded = decodeURIComponent(pathname);
      } catch {
        return fail(res, 400, "Caminho inválido.");
      }
      if (decoded === "/") decoded = "/index.html";
      const page = permissions.pageForURL(new URL(decoded, "http://alunotec.local"));
      if (page) {
        const session = await currentSession(req);
        if (!session || session.must_change_password) {
          res.writeHead(302, {
            Location: "/index.html",
            "Cache-Control": "no-store"
          });
          return res.end();
        }
        if (!permissions.canVisit(session.role, page, decoded)) return fail(res, 403, "Seu perfil não pode acessar esta página.");
      }
      const target = path.resolve(ROOT, `.${decoded}`);
      if (!target.startsWith(ROOT + path.sep) && target !== ROOT) return fail(res, 403, "Caminho não autorizado.");
      let file = target;
      try {
        if (fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
      } catch {
        return fail(res, 404, "Arquivo não encontrado.");
      }
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return fail(res, 404, "Arquivo não encontrado.");
      const relative = path.relative(ROOT, file).replace(/\\/g, "/");
      if (/^(?:backend\/|\.git\/)/i.test(relative) || path.basename(relative).startsWith(".")) return fail(res, 404, "Arquivo não encontrado.");
      res.writeHead(200, {
        "Content-Type": mime(file),
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'self' https: data: blob:; script-src 'self' 'unsafe-inline' https:; style-src 'self' 'unsafe-inline' https:; connect-src 'self' https:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'"
      });
      fs.createReadStream(file).pipe(res);
    }

    // O formulário principal identifica a administração, secretaria e coordenação.
    // Professor e agente usam as rotas de código, sem escolher o próprio perfil.
    async function loginWithPassword(req, res, requiredRole = "") {
      const body = await readBody(req);
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      if (password.length > 256) return fail(res, 400, "A senha excede o tamanho permitido.");
      if (await isLocked(req, "account-login")) return fail(res, 429, "Muitas tentativas. Aguarde 15 minutos antes de tentar novamente.");
      const user = await db.prepare("SELECT * FROM users WHERE email=? COLLATE NOCASE").get(email);
      const candidate = hashPassword(password, user?.password_salt || "alunotec-invalid-user-salt");
      const teacher = user?.teacher_id ? await db.prepare("SELECT status,institution_id FROM teachers WHERE id=?").get(user.teacher_id) : null;
      const requestedRole = requiredRole;
      const role = permissions.role(user?.role);
      if (!["ADMINISTRADOR", "SECRETARIA_ESCOLAR", "COORDENADOR"].includes(role) || !user || user.status !== "active" || !user.password_ready || requestedRole && permissions.role(requestedRole) !== role || role === "ADMINISTRADOR" && !user.admin_authorized || user.teacher_id && teacher?.status !== "active" || user.must_change_password && user.temporary_expires_at && user.temporary_expires_at <= Date.now() || !safeEqual(candidate, user.password_hash)) {
        await recordFailure(req, "account-login");
        return fail(res, 401, "E-mail ou senha inválidos, conta não cadastrada ou senha inicial expirada.");
      }
      await clearFailures(req, "account-login");
      const assigned = role === "PROFESSOR" ? teacher?.institution_id : user.institution_id;
      const school = assigned ? {
        id: assigned
      } : role === "ADMINISTRADOR" ? await db.prepare("SELECT id FROM institutions ORDER BY created_at DESC LIMIT 1").get() : null;
      if (role !== "ADMINISTRADOR" && !school?.id) return fail(res, 401, "Esta conta não está vinculada a uma instituição ativa.");
      return json(res, 200, {
        ...(await makeSession(req, res, {
          userId: user.id,
          teacherId: user.teacher_id || null,
          institutionId: school?.id || null,
          role,
          email: user.email,
          name: user.display_name || permissions.label(role),
          remember: body.remember !== false
        })),
        passwordChangeRequired: Boolean(user.must_change_password)
      });
    }
    async function loginWithCode(req, res, method) {
      if (await isLocked(req, "account-login")) return fail(res, 429, "Muitas tentativas. Aguarde 15 minutos antes de tentar novamente.");
      const body = await readBody(req);
      const code = String(body.code || "");
      const inep = String(body.inep || "");
      const digest = protectCode(code).digest;
      let teacher = null;
      let school = null;
      if (/^\d{5}$/.test(code)) {
        if (method === "teacher-code") {
          teacher = await db.prepare("SELECT * FROM teachers WHERE code_hash=? AND status='active'").get(digest);
          if (teacher) school = await db.prepare("SELECT id,name FROM institutions WHERE id=?").get(teacher.institution_id);
        } else if (/^\d{8}$/.test(inep)) {
          school = await db.prepare("SELECT id,name FROM institutions WHERE inep=? AND code_hash=?").get(inep, digest);
        }
      }
      const account = teacher ? await db.prepare("SELECT id,status,email FROM users WHERE teacher_id=?").get(teacher.id) : school ? await db.prepare("SELECT id,status,email FROM users WHERE institution_id=? AND role='AGENTE_EDUCACIONAL' ORDER BY created_at LIMIT 1").get(school.id) : null;
      if (!school || account?.status === "inactive") {
        await recordFailure(req, "account-login");
        return fail(res, 401, "Credenciais inválidas ou acesso desativado.");
      }
      await clearFailures(req, "account-login");
      return json(res, 200, await makeSession(req, res, {
        userId: account?.id || null,
        institutionId: school.id,
        teacherId: teacher?.id || null,
        role: teacher ? "PROFESSOR" : "AGENTE_EDUCACIONAL",
        email: account?.email || "",
        name: teacher?.name || "Agente educacional · " + school.name,
        authMethod: method
      }));
    }

    // route: Atende API, autenticação, escolas, professores, registros e arquivos do site.
    async function route(req, res) {
      const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
      const {
        pathname
      } = url;
      if (pathname.startsWith("/api/")) {
        if (!["GET", "HEAD"].includes(req.method) && req.headers.origin && ![`http://${req.headers.host}`, `https://${req.headers.host}`].includes(req.headers.origin)) return fail(res, 403, "Origem não autorizada.");
        if (await services.route(req, res, url, {
          json,
          readBody,
          requireSession,
          requireAdmin,
          requireFounder
        })) return;
        if (pathname === "/api/public/institutions" && req.method === "GET") {
          return json(res, 200, {
            institutions: await db.prepare("SELECT id,name,inep FROM institutions ORDER BY name COLLATE NOCASE").all()
          });
        }
        if (pathname === "/api/guest/login" && req.method === "POST") {
          const body = await readBody(req);
          const school = await db.prepare("SELECT id,name FROM institutions WHERE id=?").get(String(body.institutionId || ""));
          if (!school) return fail(res, 400, "Escolha uma instituição cadastrada para continuar.");
          return json(res, 200, await makeSession(req, res, {
            institutionId: school.id,
            role: "CONVIDADO",
            name: "Visitante",
            authMethod: "guest"
          }));
        }
        // O professor consulta os relatórios gerais da escola, sem acesso ao
        // snapshot bruto ou às operações administrativas de escrita.
        if (pathname === "/api/teacher/school-overview" && req.method === "GET") {
          const session = await requireSession(req, res);
          if (!session) return;
          if (session.role !== "PROFESSOR") return fail(res, 403, "Esta consulta é exclusiva do professor.");
          const snapshot = await services.readState("school:" + session.institution_id);
          return json(res, 200, {
            ...require("./school-overview.js").schoolOverview(session, snapshot.state),
            revision: snapshot.revision
          });
        }
        // O escopo público vem exclusivamente da instituição validada na sessão.
        if (["/api/guest/school-overview", "/api/guest/reports"].includes(pathname) && req.method === "GET") {
          const session = await requireSession(req, res);
          if (!session) return;
          if (session.role !== "CONVIDADO") return fail(res, 403, "Esta consulta é exclusiva do visitante.");
          const snapshot = await services.readState(session.scope_key);
          const publicReports = require("./public-reports.js");
          const payload = pathname === "/api/guest/school-overview"
            ? publicReports.schoolOverview(session, snapshot.state)
            : publicReports.report(session, snapshot.state, new URL(req.url, "http://localhost").searchParams);
          return json(res, 200, payload);
        }
        if (pathname === "/api/guest/overview" && req.method === "GET") {
          const session = await requireSession(req, res);
          if (!session) return;
          if (session.role !== "CONVIDADO") return fail(res, 403, "Esta consulta é exclusiva do visitante.");
          const snapshot = await services.readState(session.scope_key);
          return json(res, 200, require("./guest.js").overview(session, snapshot.state));
        }
        if (pathname === "/api/health" && req.method === "GET") {
          const initialized = Boolean(await db.prepare("SELECT 1 FROM users LIMIT 1").get());
          return json(res, 200, {
            ok: true,
            database: db.dialect === "postgres" ? "supabase-postgres" : "sqlite",
            centralized: db.dialect === "postgres",
            cloudConnected: db.dialect === "postgres" && db.status().connected,
            initialized
          });
        }
        if (pathname === "/api/auth/login" && req.method === "POST") return await loginWithPassword(req, res);
        if (pathname === "/api/institution/login" && req.method === "POST") return await loginWithCode(req, res, "institution-code");
        if (pathname === "/api/teacher/login" && req.method === "POST") return await loginWithCode(req, res, "teacher-code");
        if ((pathname === "/api/auth/session" || pathname === "/api/session") && req.method === "GET") {
          const session = await currentSession(req);
          if (!session) return json(res, 200, {
            authenticated: false
          });
          const csrfToken = session.csrf_token;
          const profile = session.role === "PROFESSOR" ? {
            id: session.id,
            name: session.account_name,
            email: session.email,
            subject: session.teacher_subject,
            status: session.teacher_status
          } : session.role === "AGENTE_EDUCACIONAL" ? {
            id: session.id,
            name: session.account_name,
            email: session.email,
            inep: session.institution_inep
          } : {
            id: session.id,
            name: session.account_name,
            email: session.email
          };
          const features = session.role === "PROFESSOR" ? {
            teacherElectives: true,
            sharedAttendance: true
          } : {};
          return json(res, 200, {
            authenticated: true,
            role: session.role,
            isFounder: session.isFounder,
            profile,
            features,
            passwordChangeRequired: Boolean(session.must_change_password),
            institutionId: session.institution_id,
            scopeKey: session.scope_key,
            user: {
              id: session.id,
              email: session.email,
              role: session.role,
              isFounder: session.isFounder,
              profile,
              institutionId: session.institution_id,
              institutionName: session.institution_name,
              features
            },
            csrfToken
          });
        }
        if ((pathname === "/api/auth/logout" || pathname === "/api/logout") && req.method === "POST") {
          const session = await requireSession(req, res, true);
          if (!session) return;
          await db.prepare("DELETE FROM sessions WHERE token_hash=?").run(session.token_hash);
          return json(res, 200, {
            ok: true
          }, {
            "Set-Cookie": "alunotec_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"
          });
        }
        if (pathname === "/api/institutions" && req.method === "GET") {
          const admin = await requireAdmin(req, res);
          if (!admin) return;
          const rows = admin.role === "ADMINISTRADOR" ? await db.prepare("SELECT id,inep,name,school_years,created_at,updated_at FROM institutions ORDER BY name COLLATE NOCASE").all() : await db.prepare("SELECT id,inep,name,school_years,created_at,updated_at FROM institutions WHERE id=? ORDER BY name COLLATE NOCASE").all(admin.institution_id);
          return json(res, 200, {
            institutions: rows.map(institutionRules.schoolView),
            canCreateInstitutions: true
          });
        }
        if (pathname === "/api/institutions" && req.method === "POST") {
          const admin = await requireAdmin(req, res, true);
          if (!admin) return;
          const body = await readBody(req);
          const name = String(body.name || "").trim();
          const inep = String(body.inep || "").replace(/\D/g, "");
          if (name.length < 2 || name.length > 160 || !/^\d{8}$/.test(inep)) return fail(res, 400, "Informe o nome da escola e os 8 dígitos do INEP.");
          if (await db.prepare("SELECT 1 FROM institutions WHERE inep=?").get(inep)) return fail(res, 409, "Já existe um cadastro para este INEP. Use a lista para atualizar a escola ou gerar outro código.");
          const offeredYears = institutionRules.schoolYears(body.schoolYears);
          const codeRecord = await unusedCode();
          const id = crypto.randomUUID();
          const now = new Date().toISOString();
          let newAccount = null;
          let credentials = [];
          await atomic(async () => {
            await db.prepare("INSERT INTO institutions(id,inep,name,code_hash,code_nonce,created_at,updated_at,school_years) VALUES(?,?,?,?,?,?,?,?)").run(id, inep, name, codeRecord.digest, codeRecord.nonce, now, now, JSON.stringify(offeredYears));
            await services.credentials.put("institution", id, codeRecord.code);
            if (body.email) newAccount = await services.accounts.save({
              name: body.contactName,
              email: body.email,
              role: "AGENTE_EDUCACIONAL",
              institutionId: id
            });
            credentials = await institutionProfiles.syncStaff(id, body);
          });
          let selectedSession = null;
          if (!admin.institution_id) {
            await db.prepare("DELETE FROM sessions WHERE token_hash=?").run(admin.token_hash);
            selectedSession = await makeSession(req, res, {
              userId: admin.account_id,
              institutionId: id,
              role: admin.role,
              email: admin.email,
              name: admin.account_name
            });
          }
          await services.record({
            ...admin,
            scope_key: `school:${id}`
          }, {
            action: "institution.created",
            message: `cadastrou a instituição ${name}.`
          });
          const delivery = null;
          return json(res, 201, {
            ...(selectedSession || {}),
            selected: Boolean(selectedSession),
            institution: {
              id,
              inep,
              name,
              created_at: now,
              updated_at: now,
              schoolYears: offeredYears
            },
            accessCode: codeRecord.code,
            credentials,
            delivery
          });
        }
        const selectSchool = pathname.match(/^\/api\/institutions\/([^/]+)\/select$/);
        if (selectSchool && req.method === "POST") {
          const founder = await requireAdmin(req, res, true);
          if (!founder) return;
          const school = await db.prepare("SELECT id,name FROM institutions WHERE id=?").get(decodeURIComponent(selectSchool[1]));
          if (!school) return fail(res, 404, "Escola não encontrada.");
          // Rotaciona sessão e CSRF para impedir que rascunhos da escola anterior
          // sejam gravados na escola recém-selecionada por uma aba antiga.
          await db.prepare("DELETE FROM sessions WHERE token_hash=?").run(founder.token_hash);
          return json(res, 200, {
            ...(await makeSession(req, res, {
              userId: founder.account_id,
              institutionId: school.id,
              role: founder.role,
              email: founder.email,
              name: founder.account_name
            })),
            institutionId: school.id,
            scopeKey: "school:" + school.id
          });
        }
        const accessMatch = pathname.match(/^\/api\/institutions\/(\d{8})\/accesses(?:\/(reveal|reset))?$/);
        if (accessMatch && ["GET", "POST"].includes(req.method)) {
          const admin = await requireAdmin(req, res, req.method === "POST");
          if (!admin) return;
          const school = await db.prepare("SELECT id,name,inep FROM institutions WHERE inep=?").get(accessMatch[1]);
          if (!school) return fail(res, 404, "Instituição não encontrada.");
          if (req.method === "GET" && !accessMatch[2]) {
            const staff = await db.prepare(`SELECT u.id,u.display_name AS name,u.email,u.role,u.status,c.updated_at AS "credentialUpdatedAt" FROM users u LEFT JOIN credential_secrets c ON c.user_id=u.id WHERE u.institution_id=? AND u.role IN ('SECRETARIA_ESCOLAR','COORDENADOR') ORDER BY u.role,u.display_name,u.id`).all(school.id);
            const saved = await db.prepare("SELECT updated_at FROM credential_secrets WHERE institution_id=?").get(school.id);
            return json(res, 200, {
              institution: school,
              accounts: [{
                id: school.id,
                name: "Agente educacional",
                role: "AGENTE_EDUCACIONAL",
                status: "active",
                inep: school.inep,
                credentialUpdatedAt: saved?.updated_at || null
              }, ...staff]
            });
          }
          if (req.method !== "POST" || !accessMatch[2]) return fail(res, 405, "Operação não disponível.");
          const body = await readBody(req);
          const agent = body.role === "AGENTE_EDUCACIONAL" && body.accountId === school.id;
          const account = agent ? null : await db.prepare("SELECT id,display_name AS name,email,role,status FROM users WHERE id=? AND institution_id=? AND role IN ('SECRETARIA_ESCOLAR','COORDENADOR')").get(String(body.accountId || ""), school.id);
          if (!agent && !account) return fail(res, 404, "Conta não encontrada nesta instituição.");
          if (account && body.role !== account.role) return fail(res, 400, "O perfil da conta foi alterado. Reabra a janela.");
          let credential;
          if (accessMatch[2] === "reveal") {
            credential = await services.credentials.get(agent ? "institution" : "user", agent ? school.id : account.id);
            if (!credential) return fail(res, 409, "Essa credencial foi cadastrada antes do armazenamento protegido. Ela ficará disponível após uma alteração explícita.");
          } else {
            if (!agent && account.status !== "active") return fail(res, 409, "Ative a conta antes de alterar a senha.");
            if (agent) {
              const codeRecord = await unusedCode();
              await db.prepare("UPDATE institutions SET code_hash=?,code_nonce=?,updated_at=? WHERE id=?").run(codeRecord.digest, codeRecord.nonce, new Date().toISOString(), school.id);
              await services.credentials.put("institution", school.id, codeRecord.code);
              await db.prepare("DELETE FROM sessions WHERE institution_id=? AND auth_method='institution-code'").run(school.id);
              credential = {
                value: codeRecord.code
              };
            } else {
              credential = {
                value: await services.issueStaffPassword(account.id)
              };
              await db.prepare("DELETE FROM password_recovery WHERE user_id=?").run(account.id);
            }
          }
          await services.record({
            ...admin,
            scope_key: "school:" + school.id
          }, {
            action: accessMatch[2] === "reveal" ? "credential.viewed" : "credential.changed",
            message: `${accessMatch[2] === "reveal" ? "consultou" : "alterou"} a credencial de ${agent ? "Agente educacional" : account.name}.`,
            visibility: "administration"
          });
          return json(res, 200, {
            value: credential.value,
            updatedAt: credential.updatedAt || new Date().toISOString(),
            accountId: agent ? school.id : account.id
          });
        }
        const schoolMatch = pathname.match(/^\/api\/institutions\/(\d{8})(?:\/(code))?$/);
        if (schoolMatch && req.method === "DELETE" && !schoolMatch[2]) {
          const admin = await requireAdmin(req, res, true);
          if (!admin) return;
          const body = await readBody(req);
          if (body.confirmInep !== schoolMatch[1]) return fail(res, 400, "Confirme o INEP da instituição para excluir.");
          const school = await db.prepare("SELECT id,name FROM institutions WHERE inep=?").get(schoolMatch[1]);
          if (!school) return fail(res, 404, "Escola não encontrada.");
          await advisoryLock(db, "institution-policy:" + school.id);
          await services.record({
            ...admin,
            scope_key: "school:" + school.id
          }, {
            action: "institution.deleted",
            message: "excluiu a instituição " + school.name + ".",
            visibility: "administration"
          });
          const teachers = await db.prepare("SELECT * FROM teachers WHERE institution_id=?").all(school.id);
          for (const teacher of teachers) await db.prepare("INSERT INTO revoked_teacher_codes(code_hash,code_cipher,code_nonce,code_tag,created_at) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING").run(teacher.code_hash, teacher.code_cipher, teacher.code_nonce, teacher.code_tag, new Date().toISOString());
          await db.prepare("DELETE FROM sessions WHERE institution_id=? OR user_id IN (SELECT id FROM users WHERE institution_id=?)").run(school.id, school.id);
          // Preserva contas pessoais e hashes; funcionários desvinculados ficam inativos.
          await db.prepare("UPDATE users SET status=CASE WHEN role='ADMINISTRADOR' THEN status ELSE 'inactive' END,institution_id=NULL WHERE institution_id=?").run(school.id);
          await db.prepare("DELETE FROM app_state WHERE scope_key=?").run("school:" + school.id);
          await db.prepare("DELETE FROM cloud_state_history WHERE scope_key=?").run("school:" + school.id);
          await db.prepare("DELETE FROM institutions WHERE id=?").run(school.id);
          return json(res, 200, {
            deleted: true
          });
        }
        if (pathname === "/api/institution/context" && req.method === "GET") {
          const session = await requireSession(req, res);
          if (!session) return;
          const row = await db.prepare("SELECT id,name,inep,school_years FROM institutions WHERE id=?").get(session.institution_id);
          return json(res, 200, {
            institution: institutionRules.schoolView(row)
          });
        }
        if (schoolMatch && req.method === "GET" && !schoolMatch[2]) {
          if (!(await requireAdmin(req, res))) return;
          const row = await db.prepare("SELECT id FROM institutions WHERE inep=?").get(schoolMatch[1]);
          if (!row) return fail(res, 404, "Instituição não encontrada.");
          return json(res, 200, await institutionProfiles.details(row.id));
        }
        if (schoolMatch && req.method === "PATCH" && !schoolMatch[2]) {
          const admin = await requireAdmin(req, res, true);
          if (!admin) return;
          const body = await readBody(req);
          const identity = await db.prepare("SELECT id FROM institutions WHERE inep=?").get(schoolMatch[1]);
          if (!identity) return fail(res, 404, "Instituição não encontrada.");
          await advisoryLock(db, "institution-policy:" + identity.id);
          const school = await db.prepare("SELECT * FROM institutions WHERE inep=?").get(schoolMatch[1]);
          if (!school) return fail(res, 404, "Instituição não encontrada.");
          if (body.expectedUpdatedAt && body.expectedUpdatedAt !== school.updated_at) return fail(res, 409, "A instituição foi alterada por outra pessoa. Reabra a edição.");
          const name = String(body.name ?? school.name).trim();
          const inep = String(body.inep ?? school.inep);
          if (name.length < 2 || name.length > 160 || !/^\d{8}$/.test(inep)) return fail(res, 400, "Confira o nome da escola e o INEP de 8 dígitos.");
          const duplicate = await db.prepare("SELECT id FROM institutions WHERE inep=? AND id<>?").get(inep, school.id);
          if (duplicate) return fail(res, 409, "Outra instituição já usa esse INEP.");
          const years = body.schoolYears === undefined ? institutionRules.storedYears(school.school_years) : institutionRules.schoolYears(body.schoolYears, true);
          const updatedAt = new Date(Math.max(Date.now(), (Date.parse(school.updated_at) || 0) + 1)).toISOString();
          await db.prepare("UPDATE institutions SET name=?,inep=?,school_years=?,updated_at=? WHERE id=?").run(name, inep, JSON.stringify(years), updatedAt, school.id);
          const credentials = await institutionProfiles.syncStaff(school.id, body);
          await services.record({
            ...admin,
            scope_key: "school:" + school.id
          }, {
            action: "institution.updated",
            message: `atualizou a instituição ${name}.`
          });
          return json(res, 200, {
            ...(await institutionProfiles.details(school.id)),
            credentials
          });
        }
        if (schoolMatch && req.method === "POST" && schoolMatch[2]) {
          const admin = await requireAdmin(req, res, true);
          if (!admin) return;
          const school = await db.prepare("SELECT id FROM institutions WHERE inep=?").get(schoolMatch[1]);
          if (school && admin.role !== "ADMINISTRADOR" && school.id !== admin.institution_id) return fail(res, 404, "Escola não encontrada.");
          if (!school) return fail(res, 404, "Escola não encontrada.");
          const codeRecord = await unusedCode();
          await db.prepare("UPDATE institutions SET code_hash=?,code_nonce=?,updated_at=? WHERE id=?").run(codeRecord.digest, codeRecord.nonce, new Date().toISOString(), school.id);
          await services.credentials.put("institution", school.id, codeRecord.code);
          await db.prepare("DELETE FROM sessions WHERE institution_id=? AND auth_method='institution-code'").run(school.id);
          await services.record(admin, {
            action: "institution.code",
            message: "gerou um novo código de acesso institucional.",
            visibility: "administration"
          });
          return json(res, 200, {
            accessCode: codeRecord.code
          });
        }
        if (pathname === "/api/teachers" && req.method === "GET") {
          const admin = await requireSchoolManager(req, res);
          if (!admin) return;
          const school = admin.institution_id ? await db.prepare("SELECT * FROM institutions WHERE id=?").get(admin.institution_id) : null;
          if (!school) return fail(res, 404, admin.isFounder ? "Cadastre e selecione a escola antes de incluir professores." : "Peça a um fundador para vincular sua conta à escola antes de incluir professores.");
          await services.readState(admin.scope_key);
          const teachers = await Promise.all((await db.prepare("SELECT * FROM teachers WHERE institution_id=? ORDER BY name COLLATE NOCASE").all(school.id)).map(async row => ({
            id: row.id,
            name: row.name,
            email: (await services.accounts.forTeacher(row.id))?.email || "",
            subject: row.subject,
            code: revealCode(row),
            status: row.status,
            assignments: JSON.parse(row.assignments),
            createdAt: row.created_at,
            updatedAt: row.updated_at
          })));
          const revokedCodes = admin.role === "ADMINISTRADOR" ? (await db.prepare("SELECT * FROM revoked_teacher_codes").all()).map(revealCode) : [];
          return json(res, 200, {
            document: {
              version: 1,
              revision: teachers.length,
              teachers,
              revokedCodes
            },
            classes: await schoolClasses(school.id)
          });
        }
        if (pathname === "/api/teachers" && req.method === "POST") {
          const admin = await requireSchoolManager(req, res, true);
          if (!admin) return;
          const body = await readBody(req);
          if (body.institutionId && body.institutionId !== admin.institution_id) return fail(res, 403, "Cadastre o professor na escola selecionada e autorizada para sua conta.");
          const school = admin.institution_id ? await db.prepare("SELECT * FROM institutions WHERE id=?").get(admin.institution_id) : null;
          if (!school) return fail(res, 404, "Cadastre a escola antes de incluir professores.");
          await services.readState(admin.scope_key);
          const name = String(body.name || "").trim(),
            subject = String(body.subject || "").trim(),
            year = String(body.year || "");
          const status = body.status === "inactive" ? "inactive" : "active";
          const terms = body.terms;
          if (!name || name.length > 160 || !subject || subject.length > 160 || !/^\d{4}$/.test(year) || !terms || typeof terms !== "object") return fail(res, 400, "Confira nome, disciplina, ano e vínculos do professor.");
          const catalog = (await schoolClasses(school.id)).electives;
          const assignments = {};
          for (const [term, ids] of Object.entries(terms)) {
            if (!["1", "2"].includes(term) || !Array.isArray(ids)) return fail(res, 400, "Os semestres do professor são inválidos.");
            const valid = new Set(catalog.filter(item => String(item.year || item.date?.slice(0, 4) || "") === year && !String(item.status || "").toLowerCase().startsWith("inativ")).map(item => String(item.id)));
            if (ids.some(id => !valid.has(String(id)))) return fail(res, 400, "Escolha apenas eletivas ativas cadastradas para esse ano.");
            assignments[year] ||= {};
            assignments[year][term] = [...new Set(ids.map(String))];
          }
          if (!Object.values(assignments[year] || {}).some(ids => ids.length)) return fail(res, 400, "Vincule pelo menos uma turma de eletiva.");
          const id = crypto.randomUUID(),
            codeRecord = await unusedCode(),
            now = new Date().toISOString();
          let newAccount = null;
          await atomic(async () => {
            await db.prepare(`INSERT INTO teachers(id,institution_id,name,subject,code_hash,code_cipher,code_nonce,code_tag,status,assignments,created_at,updated_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, school.id, name, subject, codeRecord.digest, codeRecord.cipher, codeRecord.nonce, codeRecord.tag, status, JSON.stringify(assignments), now, now);
            if (body.email) newAccount = await services.accounts.save({
              name,
              email: body.email,
              role: "PROFESSOR",
              institutionId: school.id,
              teacherId: id,
              status
            });
          });
          await services.record(admin, {
            action: "teacher.created",
            message: `cadastrou o professor ${name} e suas atribuições.`,
            classIds: Object.values(assignments[year]).flat(),
            teacherId: id,
            visibility: "classes"
          });
          const delivery = null;
          return json(res, 201, {
            teacher: {
              id,
              name,
              email: body.email || "",
              subject,
              code: codeRecord.code,
              status,
              assignments,
              createdAt: now,
              updatedAt: now
            },
            delivery
          });
        }
        const teacherStatus = pathname.match(/^\/api\/teachers\/([^/]+)\/status$/);
        if (teacherStatus && req.method === "PATCH") {
          const admin = await requireSchoolManager(req, res, true);
          if (!admin) return;
          const body = await readBody(req);
          const id = decodeURIComponent(teacherStatus[1]);
          if (!["active", "inactive"].includes(body.status)) return fail(res, 400, "Status inválido.");
          const existing = await db.prepare("SELECT * FROM teachers WHERE id=? AND institution_id=?").get(id, admin.institution_id);
          if (!existing) return fail(res, 404, "Professor não encontrado.");
          const result = await db.prepare("UPDATE teachers SET status=?,updated_at=? WHERE id=?").run(body.status, new Date().toISOString(), id);
          if (!result.changes) return fail(res, 404, "Professor não encontrado.");
          if (body.status === "inactive") await db.prepare("DELETE FROM sessions WHERE teacher_id=?").run(id);
          await db.prepare("UPDATE users SET status=? WHERE teacher_id=?").run(body.status, id);
          await services.record(admin, {
            action: "teacher.status",
            message: `${body.status === "inactive" ? "desativou" : "ativou"} o cadastro do professor ${existing.name}.`,
            teacherId: id,
            visibility: "classes"
          });
          return json(res, 200, {
            ok: true
          });
        }
        const teacherItem = pathname.match(/^\/api\/teachers\/([^/]+)$/);
        if (teacherItem && req.method === "PATCH") {
          const admin = await requireSchoolManager(req, res, true);
          if (!admin) return;
          const body = await readBody(req);
          const id = decodeURIComponent(teacherItem[1]);
          const existing = await db.prepare("SELECT * FROM teachers WHERE id=? AND institution_id=?").get(id, admin.institution_id);
          if (!existing) return fail(res, 404, "Professor não encontrado.");
          if (body.expectedUpdatedAt !== existing.updated_at) return fail(res, 409, "O cadastro mudou em outra sessão. Atualize e tente novamente.");
          const name = String(body.name || "").trim(),
            subject = String(body.subject || "").trim(),
            year = String(body.year || "");
          if (!name || name.length > 160 || !subject || subject.length > 160 || !/^\d{4}$/.test(year) || !body.terms || typeof body.terms !== "object") return fail(res, 400, "Confira nome, disciplina, ano e vínculos.");
          await services.readState(admin.scope_key);
          const assignments = JSON.parse(existing.assignments);
          const catalog = (await schoolClasses(existing.institution_id)).electives;
          assignments[year] ||= {};
          for (const [term, ids] of Object.entries(body.terms)) {
            if (!["1", "2"].includes(term) || !Array.isArray(ids)) return fail(res, 400, "Semestre ou vínculo inválido.");
            const allowed = new Set(catalog.filter(item => String(item.year || item.date?.slice(0, 4) || "") === year).map(item => String(item.id)));
            if (ids.some(item => !allowed.has(String(item)))) return fail(res, 400, "Há uma eletiva inválida ou de outro ano.");
            assignments[year][term] = [...new Set(ids.map(String))];
          }
          const now = new Date().toISOString();
          let changedAccount = null;
          const nextStatus = ["active", "inactive"].includes(body.status) ? body.status : existing.status;
          await atomic(async () => {
            await db.prepare("UPDATE teachers SET name=?,subject=?,assignments=?,status=?,updated_at=? WHERE id=?").run(name, subject, JSON.stringify(assignments), nextStatus, now, id);
            const account = await services.accounts.forTeacher(id);
            if (body.email || account) changedAccount = await services.accounts.save({
              id: account?.id,
              name,
              email: body.email || account.email,
              role: "PROFESSOR",
              institutionId: existing.institution_id,
              teacherId: id,
              status: nextStatus
            });
            if (nextStatus === "inactive") await db.prepare("DELETE FROM sessions WHERE teacher_id=?").run(id);
          });
          await services.record(admin, {
            action: "teacher.updated",
            message: `atualizou o cadastro e os vínculos do professor ${name}.`,
            teacherId: id,
            classIds: Object.values(assignments[year]).flat(),
            visibility: "classes"
          });
          const delivery = null;
          return json(res, 200, {
            ok: true,
            updatedAt: now,
            delivery
          });
        }
        if (teacherItem && req.method === "DELETE") {
          const admin = await requireSchoolManager(req, res, true);
          if (!admin) return;
          const id = decodeURIComponent(teacherItem[1]);
          const teacher = await db.prepare("SELECT * FROM teachers WHERE id=? AND institution_id=?").get(id, admin.institution_id);
          if (!teacher) return fail(res, 404, "Professor não encontrado.");
          await atomic(async () => {
            await db.prepare("INSERT OR IGNORE INTO revoked_teacher_codes(code_hash,code_cipher,code_nonce,code_tag,created_at) VALUES(?,?,?,?,?)").run(teacher.code_hash, teacher.code_cipher, teacher.code_nonce, teacher.code_tag, new Date().toISOString());
            await db.prepare("DELETE FROM teachers WHERE id=?").run(id);
          });
          await services.record(admin, {
            action: "teacher.deleted",
            message: `excluiu o cadastro do professor ${teacher.name}.`,
            visibility: "administration"
          });
          return json(res, 200, {
            ok: true
          });
        }
        // Os vínculos usam o catálogo atual da escola, inclusive com Supabase.
        if (pathname.startsWith("/api/teacher/classes") || pathname === "/api/attendance") {
          const active = await currentSession(req);
          if (active?.role === "PROFESSOR") await services.readState(active.scope_key);
        }
        if (pathname === "/api/teacher/classes" && req.method === "GET") {
          const session = await requireSession(req, res);
          if (!session) return;
          if (session.role !== "PROFESSOR") return fail(res, 403, "Esta rota é exclusiva do professor.");
          const year = String(url.searchParams.get("year") || ""),
            semester = String(url.searchParams.get("semester") || "");
          if (!/^\d{4}$/.test(year) || !["1", "2"].includes(semester)) return fail(res, 400, "Ano e semestre inválidos.");
          const teacher = await db.prepare("SELECT assignments FROM teachers WHERE id=? AND status='active'").get(session.id);
          const assignments = JSON.parse(teacher?.assignments || "{}");
          const catalog = (await schoolClasses(session.institution_id)).electives;
          const ids = assignments?.[year]?.[semester] || [];
          const classes = catalog.filter(item => ids.includes(String(item.id)) && String(item.year || item.date?.slice(0, 4) || "") === year).map(item => ({
            id: String(item.id),
            name: String(item.name || item.title || "Eletiva"),
            studentCount: Array.isArray(item.students) ? item.students.length : 0
          }));
          return json(res, 200, {
            classes
          });
        }
        const teacherClass = pathname.match(/^\/api\/teacher\/classes\/([^/]+)$/);
        if (teacherClass && req.method === "GET") {
          const session = await requireSession(req, res);
          if (!session) return;
          if (session.role !== "PROFESSOR") return fail(res, 403, "Esta rota é exclusiva do professor.");
          const id = decodeURIComponent(teacherClass[1]),
            year = String(url.searchParams.get("year") || ""),
            semester = String(url.searchParams.get("semester") || "");
          const classItem = await teacherClassAccess(session, id, year, semester);
          if (!classItem) return fail(res, 403, "Você não tem vínculo ativo com esta turma.");
          const students = (Array.isArray(classItem.students) ? classItem.students : []).filter(item => item && item.status !== "inactive").map(item => ({
            id: String(item.id),
            name: String(item.name || item.studentName || "Aluno")
          }));
          return json(res, 200, {
            class: {
              id: String(classItem.id),
              name: String(classItem.name || "Eletiva"),
              status: classItem.status || "Ativa"
            },
            students
          });
        }
        const workbookPath = pathname.match(/^\/api\/teacher\/classes\/([^/]+)\/workbook$/);
        if (workbookPath && req.method === "GET") {
          const session = await requireSession(req, res);
          if (!session) return;
          if (session.role !== "PROFESSOR") return fail(res, 403, "Esta rota é exclusiva do professor.");
          const classId = decodeURIComponent(workbookPath[1]),
            year = String(url.searchParams.get("year") || ""),
            semester = String(url.searchParams.get("semester") || ""),
            bimester = Number(url.searchParams.get("bimester"));
          const item = await teacherClassAccess(session, classId, year, semester);
          if (!item) return fail(res, 403, "Você não tem vínculo ativo com esta turma.");
          if (![1, 2, 3, 4].includes(bimester)) return fail(res, 400, "Bimestre inválido.");
          const stored = await readWorkbook(session.institution_id, classId, year, semester, bimester);
          const students = (Array.isArray(item.students) ? item.students : []).filter(student => student && student.status !== "inactive").map(student => ({
            id: String(student.id),
            name: String(student.name || "Aluno")
          }));
          const attendance = JSON.parse(stored?.attendance || "[]").filter(entry => entry.source === "agent" || entry.teacherId === session.id);
          const diary = JSON.parse(stored?.diary || "[]").filter(entry => entry.teacherId === session.id);
          const grades = JSON.parse(stored?.grades || "[]").filter(entry => entry.teacherId === session.id);
          const date = String(url.searchParams.get("date") || ""),
            shift = String(url.searchParams.get("shift") || "Todos");
          const selectedAttendance = attendance.find(call => call.date === date && call.shift === shift) || null;
          return json(res, 200, {
            class: {
              id: classId,
              name: String(item.name || "Eletiva"),
              status: item.status || "Ativa"
            },
            scope: {
              year,
              semester,
              bimester
            },
            students,
            attendance,
            selectedAttendance,
            diary,
            grades,
            permissions: {
              attendance: true,
              diary: true,
              grades: true
            }
          });
        }
        if (pathname === "/api/attendance" && req.method === "GET") {
          const session = await requireSession(req, res);
          if (!session) return;
          if (session.role !== "PROFESSOR") return fail(res, 403, "Esta consulta é exclusiva do professor.");
          const classId = String(url.searchParams.get("classId") || ""),
            year = String(url.searchParams.get("year") || ""),
            semester = String(url.searchParams.get("semester") || ""),
            bimester = Number(url.searchParams.get("bimester"));
          if (!(await teacherClassAccess(session, classId, year, semester))) return fail(res, 403, "Você não tem vínculo ativo com esta turma.");
          const stored = await readWorkbook(session.institution_id, classId, year, semester, bimester);
          return json(res, 200, {
            calls: JSON.parse(stored?.attendance || "[]").filter(entry => entry.source === "agent" || entry.teacherId === session.id)
          });
        }
        if (pathname === "/api/attendance" && req.method === "POST") {
          const session = await requireSession(req, res, true);
          if (!session) return;
          if (session.role !== "PROFESSOR") return fail(res, 403, "Somente o professor vinculado pode registrar esta chamada.");
          const body = await readBody(req);
          if (!Array.isArray(body.calls) || body.calls.length !== 1) return fail(res, 400, "Envie uma chamada por operação.");
          const call = body.calls[0],
            year = String(call.year || ""),
            semester = String(body.semester || ""),
            classId = String(call.classId || ""),
            bimester = Number(call.bimester);
          const item = await teacherClassAccess(session, classId, year, semester);
          if (!item) return fail(res, 403, "Você não tem vínculo ativo com esta turma.");
          if (call.type !== "electives" || !/^\d{4}-\d{2}-\d{2}$/.test(String(call.date)) || ![1, 2, 3, 4].includes(bimester)) return fail(res, 400, "Chamada inválida para o período selecionado.");
          await advisoryLock(db, `workbook:${session.institution_id}:${classId}:${year}:${semester}:${bimester}`);
          const stored = await readWorkbook(session.institution_id, classId, year, semester, bimester);
          const calls = JSON.parse(stored?.attendance || "[]");
          const old = calls.find(entry => entry.id === call.id) || null;
          const expected = body.expectedRevisions?.[call.id] ?? null;
          if (old && (old.source === "agent" || old.protectedByAgent || old.teacherId !== session.id)) return fail(res, 403, "Esta chamada pertence ao agente ou a outro professor e foi preservada.");
          if ((old?.revision ?? null) !== expected) return fail(res, 409, "A chamada foi alterada em outra sessão. Atualize antes de salvar.");
          const roster = new Set((Array.isArray(item.students) ? item.students : []).map(student => String(student.id)));
          if (!call.students || typeof call.students !== "object" || Object.keys(call.students).some(id => !roster.has(id))) return fail(res, 400, "A chamada inclui alunos fora da turma.");
          const saved = {
            ...call,
            teacherId: session.id,
            source: "teacher",
            revision: (old?.revision || 0) + 1,
            updatedAt: new Date().toISOString()
          };
          if (old) calls[calls.indexOf(old)] = saved;else calls.push(saved);
          const now = new Date().toISOString();
          await db.prepare(`INSERT INTO teacher_workbooks(id,institution_id,class_id,year,semester,bimester,attendance,updated_at)
        VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(institution_id,class_id,year,semester,bimester) DO UPDATE SET attendance=excluded.attendance,revision=teacher_workbooks.revision+1,updated_at=excluded.updated_at`).run(crypto.randomUUID(), session.institution_id, classId, year, semester, bimester, JSON.stringify(calls), now);
          await services.record(session, {
            action: "attendance.updated",
            message: `registrou ou atualizou a chamada da eletiva ${String(item.name || "selecionada")} em ${call.date}.`,
            classIds: [classId],
            visibility: "classes"
          });
          return json(res, 200, {
            committed: true,
            calls: [saved]
          });
        }
        const workbookDiary = pathname.match(/^\/api\/teacher\/classes\/([^/]+)\/diary$/);
        if (workbookDiary && req.method === "POST") {
          const session = await requireSession(req, res, true);
          if (!session) return;
          if (session.role !== "PROFESSOR") return fail(res, 403, "Esta operação é exclusiva do professor.");
          const classId = decodeURIComponent(workbookDiary[1]),
            body = await readBody(req),
            year = String(body.year || ""),
            semester = String(body.semester || ""),
            bimester = Number(body.bimester);
          const item = await teacherClassAccess(session, classId, year, semester);
          if (!item) return fail(res, 403, "Você não tem vínculo ativo com esta turma.");
          if (![1, 2, 3, 4].includes(bimester) || !/^\d{4}-\d{2}-\d{2}$/.test(String(body.date)) || !body.content || !body.activities) return fail(res, 400, "Preencha bimestre, data, conteúdo e atividades.");
          await advisoryLock(db, `workbook:${session.institution_id}:${classId}:${year}:${semester}:${bimester}`);
          const stored = await readWorkbook(session.institution_id, classId, year, semester, bimester),
            entries = JSON.parse(stored?.diary || "[]"),
            old = entries.find(entry => entry.id === body.id) || null;
          if (old && old.teacherId !== session.id) return fail(res, 403, "O registro do diário pertence a outro professor.");
          if ((old?.revision ?? null) !== (body.expectedRevision ?? null)) return fail(res, 409, "O registro do diário mudou em outra sessão.");
          const teacher = await db.prepare("SELECT name FROM teachers WHERE id=?").get(session.id);
          const entry = {
            year,
            semester,
            bimester,
            classId,
            id: String(body.id),
            teacherId: session.id,
            date: body.date,
            content: String(body.content).slice(0, 20000),
            activities: String(body.activities).slice(0, 20000),
            observations: String(body.observations || "").slice(0, 20000),
            signature: {
              teacherId: session.id,
              name: teacher.name
            },
            revision: (old?.revision || 0) + 1,
            canEdit: true
          };
          if (old) entries[entries.indexOf(old)] = entry;else entries.push(entry);
          const now = new Date().toISOString();
          await db.prepare(`INSERT INTO teacher_workbooks(id,institution_id,class_id,year,semester,bimester,diary,updated_at) VALUES(?,?,?,?,?,?,?,?)
        ON CONFLICT(institution_id,class_id,year,semester,bimester) DO UPDATE SET diary=excluded.diary,revision=teacher_workbooks.revision+1,updated_at=excluded.updated_at`).run(crypto.randomUUID(), session.institution_id, classId, year, semester, bimester, JSON.stringify(entries), now);
          await services.record(session, {
            action: "diary.updated",
            message: `registrou ou atualizou o diário da eletiva ${String(item.name || "selecionada")} em ${entry.date}.`,
            classIds: [classId],
            visibility: "classes"
          });
          return json(res, 200, {
            entry
          });
        }
        const workbookGrades = pathname.match(/^\/api\/teacher\/classes\/([^/]+)\/grades$/);
        if (workbookGrades && req.method === "POST") {
          const session = await requireSession(req, res, true);
          if (!session) return;
          if (session.role !== "PROFESSOR") return fail(res, 403, "Esta operação é exclusiva do professor.");
          const classId = decodeURIComponent(workbookGrades[1]),
            body = await readBody(req),
            year = String(body.year || ""),
            semester = String(body.semester || ""),
            bimester = Number(body.bimester);
          const item = await teacherClassAccess(session, classId, year, semester);
          if (!item) return fail(res, 403, "Você não tem vínculo ativo com esta turma.");
          await advisoryLock(db, `workbook:${session.institution_id}:${classId}:${year}:${semester}:${bimester}`);
          const roster = new Set((Array.isArray(item.students) ? item.students : []).map(student => String(student.id)));
          const stored = await readWorkbook(session.institution_id, classId, year, semester, bimester),
            grades = JSON.parse(stored?.grades || "[]");
          if (!Array.isArray(body.grades) || !body.grades.length || !/^\d{4}-\d{2}-\d{2}$/.test(String(body.grades[0].recordedDate || ""))) return fail(res, 400, "Informe notas e uma data válida.");
          const saved = [];
          for (const incoming of body.grades) {
            if (!roster.has(String(incoming.studentId))) return fail(res, 400, "Há um aluno fora da turma.");
            const old = grades.find(entry => entry.id === incoming.id) || null;
            if ((old?.revision ?? null) !== (incoming.expectedRevision ?? null)) return fail(res, 409, "Uma nota mudou em outra sessão.");
            if (old && old.teacherId !== session.id) return fail(res, 403, "A nota pertence a outro professor.");
            // grade: Executa nota.
            const grade = value => {
              if (value == null || String(value) === "") return null;
              const n = Number(String(value).replace(",", "."));
              if (!Number.isFinite(n) || n < 0 || n > 10) throw new Error("As notas devem ser números de 0 a 10.");
              return n;
            };
            const entry = {
              ...incoming,
              year,
              semester,
              bimester,
              classId,
              teacherId: session.id,
              assessmentGrade: grade(incoming.assessmentGrade),
              bimesterGrade: grade(incoming.bimesterGrade),
              observations: String(incoming.observations || "").slice(0, 20000),
              revision: (old?.revision || 0) + 1,
              canEdit: true
            };
            if (old) grades[grades.indexOf(old)] = entry;else grades.push(entry);
            saved.push(entry);
          }
          const now = new Date().toISOString();
          await db.prepare(`INSERT INTO teacher_workbooks(id,institution_id,class_id,year,semester,bimester,grades,updated_at) VALUES(?,?,?,?,?,?,?,?)
        ON CONFLICT(institution_id,class_id,year,semester,bimester) DO UPDATE SET grades=excluded.grades,revision=teacher_workbooks.revision+1,updated_at=excluded.updated_at`).run(crypto.randomUUID(), session.institution_id, classId, year, semester, bimester, JSON.stringify(grades), now);
          await services.record(session, {
            action: "grades.updated",
            message: `lançou ou atualizou notas da eletiva ${String(item.name || "selecionada")} no ${bimester}º bimestre.`,
            classIds: [classId],
            visibility: "classes"
          });
          return json(res, 200, {
            committed: true,
            grades: saved
          });
        }
        if (pathname === "/api/state" && req.method === "GET") {
          const session = await requireSession(req, res);
          if (!session) return;
          if (session.role === "PROFESSOR") return fail(res, 403, "Consulte os indicadores gerais em Início e Relatórios ou use os cadernos autorizados ao seu código.");
          const result = await services.readState(session.scope_key);
          return json(res, 200, {
            ...result,
            provider: db.dialect === "postgres" ? "supabase" : "sqlite",
            state: readableState(session.role, result.state)
          });
        }
        if (pathname === "/api/state" && req.method === "PUT") {
          const session = await requireSession(req, res, true);
          if (!session) return;
          if (session.role === "PROFESSOR") return fail(res, 403, "O professor não pode substituir os dados gerais da escola.");
          const body = await readBody(req);
          if (!Number.isInteger(body.expectedRevision) || body.expectedRevision < 0 || !body.state || typeof body.state !== "object" || Array.isArray(body.state)) return fail(res, 400, "Informe a revisão esperada e o objeto de dados.");
          const incoming = sharedState(body.state);
          if (session.institution_id) await advisoryLock(db, "institution-policy:" + session.institution_id);
          const institution = await db.prepare("SELECT school_years FROM institutions WHERE id=?").get(session.institution_id);
          if (session.institution_id && !institution) return fail(res, 404, "A instituição não está mais disponível.");
          const offeredYears = institutionRules.storedYears(institution?.school_years);
          const result = await services.writeState(session, body.expectedRevision, incoming, (current, submitted) => {
            let next = submitted;
            if (permissions.role(session.role) !== "ADMINISTRADOR") {
              const forbidden = Object.keys(submitted).some(key => !permissions.canWriteKey(session.role, key) && submitted[key] !== current[key]);
              if (forbidden) throw Object.assign(new Error("Seu perfil não pode alterar o cadastro da instituição, professores ou configurações administrativas."), {
                status: 403
              });
              next = {
                ...current,
                ...writableState(session.role, submitted)
              };
            }
            institutionRules.assertAllowedGrades(current, next, offeredYears);
            if (Buffer.byteLength(JSON.stringify(next)) > MAX_BODY) throw Object.assign(new Error("Os dados excedem o limite de 20 MB."), {
              status: 413
            });
            return next;
          });
          return json(res, 200, result);
        }
        return fail(res, 404, "Rota de API não encontrada.");
      }
      if (req.method !== "GET" && req.method !== "HEAD") return fail(res, 405, "Método não permitido.");
      await serveStatic(req, res, pathname);
    }
    async function dispatch(req, res) {
      const pathname = new URL(req.url, "http://alunotec.local").pathname;
      // A recuperação confirma contadores de tentativas mesmo quando devolve
      // um erro de validação; suas transações são controladas pelo serviço.
      if (["/api/auth/recovery", "/api/auth/reset-password"].includes(pathname)) return await route(req, res);
      if (!pathname.startsWith("/api/") || db.dialect === "postgres" && ["GET", "HEAD"].includes(req.method)) return await route(req, res);
      let status = 200;
      let headers = {};
      let content = "";
      const pendingResponse = {
        headersSent: false,
        setHeader(name, value) {
          headers[String(name).toLowerCase()] = value;
        },
        getHeader(name) {
          return headers[String(name).toLowerCase()];
        },
        removeHeader(name) {
          delete headers[String(name).toLowerCase()];
        },
        writeHead(code, values = {}) {
          status = code;
          for (const [name, value] of Object.entries(values)) {
            headers[name.toLowerCase()] = value;
          }
          this.headersSent = true;
        },
        end(value = "") {
          content += value;
        }
      };
      await transaction(db, async () => await route(req, pendingResponse));
      res.writeHead(status, headers);
      res.end(content);
    }
    const server = http.createServer((req, res) => {
      dispatch(req, res).catch(error => {
        console.error("AlunoTec API:", error.code || "APP", error.message);
        if (!res.headersSent) fail(res, error.status || 500, error.status ? error.message : "O servidor não conseguiu concluir a solicitação.");
      });
    });

    // provisionAdmin: Cria a conta administrativa inicial a partir do arquivo protegido .env.
    async function provisionAdmin() {
      if (adminRegistry.entries.length) return;
      const email = String(env.ALUNOTEC_ADMIN_EMAIL || "").trim().toLowerCase();
      const password = String(env.ALUNOTEC_ADMIN_PASSWORD || "");
      if (!email && !password) return;
      if (!email || password.length < 8) throw new Error("Para criar o administrador inicial, defina ALUNOTEC_ADMIN_EMAIL e ALUNOTEC_ADMIN_PASSWORD com pelo menos 8 caracteres.");
      const existing = await db.prepare("SELECT id FROM users WHERE email=?").get(email);
      if (existing) {
        await db.prepare("UPDATE users SET admin_authorized=1 WHERE id=? AND role='ADMINISTRADOR'").run(existing.id);
        return;
      }
      const salt = crypto.randomBytes(16).toString("hex");
      const passwordHash = crypto.scryptSync(password, salt, 64).toString("hex");
      await db.prepare("INSERT INTO users(id,email,password_hash,password_salt,role,created_at) VALUES(?,?,?,?,?,?)").run(crypto.randomUUID(), email, passwordHash, salt, "ADMINISTRADOR", new Date().toISOString());
      await db.prepare("UPDATE users SET display_name=?,admin_authorized=1 WHERE email=?").run(String(env.ALUNOTEC_ADMIN_NAME || "Administrador").trim().slice(0, 160), email);
      console.log(`Conta administrativa criada: ${email}`);
    }
    const administratorStartupWarnings = [];
    await transaction(db, async () => {
      await advisoryLock(db, "administrator-provisioning");
      await provisionAdmin();
      for (const administrator of adminRegistry.entries) {
        let existing = await db.prepare("SELECT id,role,display_name FROM users WHERE email=? COLLATE NOCASE").get(administrator.email);
        if (existing && existing.role !== "ADMINISTRADOR") {
          administratorStartupWarnings.push(`A conta de ${administrator.email} usa outro perfil. Ela foi preservada; confira backend/admin-emails.json com a administração.`);
          continue;
        }
        // Uma conta administrativa no endereço atual já concluiu a correção.
        // Não procura novamente os endereços históricos nem troca sua senha.
        if (!existing) {
          const previousAccounts = [];
          for (const email of administrator.previousEmails || []) {
            const previous = await db.prepare("SELECT * FROM users WHERE email=? COLLATE NOCASE").get(email);
            if (previous) previousAccounts.push(previous);
          }
          // Verifica todos os candidatos antes de gravar. Um conflito legado
          // não pode renomear, promover ou fundir contas, nem parar a aplicação.
          if (previousAccounts.length > 1 || previousAccounts.some(account => account.role !== "ADMINISTRADOR")) {
            administratorStartupWarnings.push(`A correção do e-mail de ${administrator.name} ficou pendente por conflito com contas existentes. Nenhuma conta foi substituída; confira backend/admin-emails.json com a administração.`);
            continue;
          }
          if (previousAccounts.length === 1) {
            const previous = previousAccounts[0];
            await services.accounts.save({
              id: previous.id,
              name: previous.display_name || administrator.name,
              email: administrator.email,
              role: "ADMINISTRADOR",
              status: previous.status
            });
            // Somente uma troca real de endereço invalida a recuperação antiga.
            await db.prepare("DELETE FROM password_recovery WHERE user_id=?").run(previous.id);
            existing = await db.prepare("SELECT id,role,display_name FROM users WHERE id=?").get(previous.id);
          }
        }
        if (!existing) await services.accounts.save({
          name: administrator.name,
          email: administrator.email,
          role: "ADMINISTRADOR"
        });else if (!existing.display_name) await db.prepare("UPDATE users SET display_name=? WHERE id=?").run(administrator.name, existing.id);
        await db.prepare("UPDATE users SET admin_authorized=1 WHERE email=? COLLATE NOCASE AND role='ADMINISTRADOR'").run(administrator.email);
      }
    });
    async function sendPendingAdminPasswords() {
      const pending = await db.prepare("SELECT id FROM users WHERE role='ADMINISTRADOR' AND admin_authorized=1 AND status='active' AND password_ready=0").all();
      for (const user of pending) {
        if (services.mailer.enabled) await services.inviteAccount(user.id, {
          onlyIfPending: true
        });
      }
    }
    const pendingAdmin = !services.mailer.enabled && (await db.prepare("SELECT 1 FROM users WHERE role='ADMINISTRADOR' AND admin_authorized=1 AND password_ready=0 LIMIT 1").get());
    const onSignal = () => {
      server.close(async () => {
        services.close();
        await closeDatabase();
        process.exit(0);
      });
    };
    removeSignals = () => {
      process.removeListener("SIGINT", onSignal);
      process.removeListener("SIGTERM", onSignal);
    };
    if (options.installSignalHandlers !== false) {
      process.on("SIGINT", onSignal);
      process.on("SIGTERM", onSignal);
    }
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(PORT, HOST, resolve);
    }).catch(async error => {
      services.close();
      await closeDatabase();
      process.removeListener("SIGINT", onSignal);
      process.removeListener("SIGTERM", onSignal);
      throw new Error(error.code === "EADDRINUSE" ? `A porta ${PORT} já está em uso. Se o AlunoTec já estiver aberto, use http://${HOST}:${PORT}. Para reiniciar, encerre o servidor antigo com Ctrl+C na janela dele.` : "Não foi possível iniciar o AlunoTec. Confira a disponibilidade da porta e tente novamente.");
    });
    const port = server.address().port;
    console.log(`AlunoTec em http://${HOST}:${port}`);
    console.log(`Entrada do sistema: http://${HOST}:${port}/index.html`);
    for (const warning of administratorStartupWarnings) console.warn("Aviso de cadastro:", warning);
    console.log(db.dialect === "postgres" ? "Contas, sessões e dados: centralizados no Supabase." : "Modo local: as contas deste SQLite ainda não são compartilhadas entre computadores.");
    console.log("Mantenha esta janela aberta enquanto usa o sistema.");
    if (pendingAdmin) console.log("Há contas administrativas aguardando senha inicial. Configure a senha de app do Gmail para enviar os acessos cadastrados.");
    void sendPendingAdminPasswords().catch(() => console.error("O envio inicial ficou pendente. Confira a configuração do Gmail."));
    return {
      server,
      async close() {
        process.removeListener("SIGINT", onSignal);
        process.removeListener("SIGTERM", onSignal);
        await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
        services.close();
        await closeDatabase();
      }
    };
  } catch (error) {
    removeSignals();
    services?.close();
    await closeDatabase();
    throw error;
  }
}
if (require.main === module) {
  startServer().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
module.exports = {
  startServer
};
