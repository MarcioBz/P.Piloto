"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const { sharedState } = require("../shared/backend-state.js");

try { process.loadEnvFile(path.join(__dirname, ".env")); } catch (error) { if (error.code !== "ENOENT") throw error; }

const ROOT = path.resolve(__dirname, "..");
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "127.0.0.1";
const DB_PATH = path.resolve(process.env.ALUNOTEC_DB || path.join(__dirname, "data", "alunotec.sqlite"));
const SESSION_DAYS = 7;
const MAX_BODY = 20 * 1024 * 1024;
fs.mkdirSync(path.join(__dirname,"data"), { recursive:true });
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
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
const attempts = new Map();
const MAX_LOGIN_FAILURES = 8;
const LOCKOUT_MS = 15 * 60 * 1000;
let codeSecret = process.env.ALUNOTEC_CODE_SECRET;
if (!codeSecret) {
  const secretPath = path.join(__dirname, "data", "code.key");
  try { codeSecret = fs.readFileSync(secretPath, "utf8").trim(); }
  catch { codeSecret = crypto.randomBytes(32).toString("hex"); fs.writeFileSync(secretPath, codeSecret, { mode:0o600, flag:"wx" }); }
}

// json: Executa json.
function json(res, status, value, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers });
  res.end(JSON.stringify(value));
}
// fail: Devolve erro em JSON com código HTTP e mensagem para a interface.
function fail(res, status, message) { json(res, status, { message }); }
// hash: Gera o resumo SHA-256 usado para não guardar o identificador da sessão em texto puro.
function hash(value) { return crypto.createHash("sha256").update(value).digest("hex"); }
// token: Cria um segredo aleatório para sessão e proteção CSRF.
function token() { return crypto.randomBytes(32).toString("base64url"); }
// safeEqual: Compara segredos em tempo constante para reduzir vazamento por tempo de resposta.
function safeEqual(a, b) {
  const left = Buffer.from(String(a)); const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
/** Executa uma gravação SQLite em transação e desfaz a operação em caso de erro. */
function atomic(operation) {
  db.exec("BEGIN IMMEDIATE");
  try { const result=operation(); db.exec("COMMIT"); return result; }
  catch(error) { db.exec("ROLLBACK"); throw error; }
}
// readBody: Lê e interpreta o JSON recebido e rejeita solicitações malformadas ou grandes demais.
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", chunk => { data += chunk; if (Buffer.byteLength(data) > MAX_BODY) { reject(Object.assign(new Error("O arquivo enviado excede 20 MB."), { status: 413 })); req.destroy(); } });
    req.on("end", () => { try { resolve(JSON.parse(data || "{}")); } catch { reject(Object.assign(new Error("O corpo da solicitação não contém JSON válido."), { status: 400 })); } });
    req.on("error", reject);
  });
}
// cookieMap: Converte o cabeçalho de cookies em pares nome e valor.
function cookieMap(header = "") {
  return Object.fromEntries(header.split(";").map(part => part.trim().split(/=(.*)/s).slice(0, 2)).filter(([key, value]) => key && value));
}
// currentSession: Resolve a sessão do cookie e deriva o perfil e o escopo dos dados do banco.
function currentSession(req) {
  const cookies = cookieMap(req.headers.cookie);
  const raw = cookies.alunotec_session;
  if (!raw) return null;
  const session = db.prepare(`SELECT s.token_hash, s.csrf_hash, s.csrf_token, s.expires_at,
    COALESCE(u.id, t.id, i.id) AS id, COALESCE(u.email, t.name, i.inep) AS email,
    CASE WHEN u.id IS NOT NULL THEN u.role WHEN t.id IS NOT NULL THEN 'PROFESSOR' WHEN i.id IS NOT NULL THEN 'AGENTE_EDUCACIONAL' ELSE NULL END AS role,
    i.id AS institution_id, i.inep AS institution_inep, i.name AS institution_name,
    t.name AS teacher_name, t.subject AS teacher_subject, t.status AS teacher_status,
    CASE WHEN i.id IS NOT NULL THEN 'school:' || i.id ELSE 'admin:' || u.id END AS scope_key
    FROM sessions s LEFT JOIN users u ON u.id=s.user_id LEFT JOIN institutions i ON i.id=s.institution_id
    LEFT JOIN teachers t ON t.id=s.teacher_id
    WHERE s.token_hash=?`).get(hash(raw));
  if (!session || session.expires_at < Date.now()) {
    if (session) db.prepare("DELETE FROM sessions WHERE token_hash=?").run(session.token_hash);
    return null;
  }
  return session;
}
// requireSession: Exige sessão válida e, nas gravações, valida origem e proteção CSRF.
function requireSession(req, res, mutation = false) {
  const session = currentSession(req);
  if (!session) { fail(res, 401, "Entre com uma conta administrativa para continuar."); return null; }
  if (session.role === "PROFESSOR" && session.teacher_status !== "active") {
    db.prepare("DELETE FROM sessions WHERE token_hash=?").run(session.token_hash);
    fail(res, 401, "Esta conta de professor foi desativada."); return null;
  }
  if (mutation) {
    const origin = req.headers.origin;
    if (origin && origin !== `http://${req.headers.host}` && origin !== `https://${req.headers.host}`) { fail(res, 403, "Origem não autorizada."); return null; }
    if (!safeEqual(hash(req.headers["x-csrf-token"] || ""), session.csrf_hash)) { fail(res, 403, "Token de segurança inválido. Atualize a página e tente novamente."); return null; }
  }
  return session;
}
// requireAdmin: Restringe cadastros e operações administrativas ao administrador autenticado.
function requireAdmin(req, res, mutation = false) {
  const session = requireSession(req, res, mutation);
  if (!session) return null;
  if (session.role !== "ADMINISTRADOR") { fail(res, 403, "Somente a administração pode executar esta operação."); return null; }
  return session;
}
// throttleKey: Executa throttle chave.
function throttleKey(req, identity) { return `${req.socket.remoteAddress || "unknown"}:${identity}`; }
// isLocked: Confere locked.
function isLocked(req, identity) { return (attempts.get(throttleKey(req, identity))?.until || 0) > Date.now(); }
// recordFailure: Registra failure.
function recordFailure(req, identity) {
  const key = throttleKey(req, identity); const current = attempts.get(key) || { count:0, until:0 };
  current.count += 1; if (current.count >= MAX_LOGIN_FAILURES) current.until = Date.now() + LOCKOUT_MS;
  attempts.set(key, current);
}
// clearFailures: Limpa failures.
function clearFailures(req, identity) { attempts.delete(throttleKey(req, identity)); }
// hashPassword: Executa hash senha.
function hashPassword(password, salt) { return crypto.scryptSync(password, salt, 64).toString("hex"); }
// makeSession: Cria sessão.
function makeSession(req, res, { userId = null, institutionId = null, teacherId = null, role, email, name = "" }) {
  const sessionToken = token(); const csrfToken = token();
  const expiresAt = Date.now() + SESSION_DAYS * 86400000;
  db.prepare("INSERT INTO sessions(token_hash,user_id,institution_id,teacher_id,csrf_hash,csrf_token,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?)")
    .run(hash(sessionToken), userId, institutionId, teacherId, hash(csrfToken), csrfToken, expiresAt, new Date().toISOString());
  const secure = req.socket.encrypted || process.env.ALUNOTEC_COOKIE_SECURE === "true" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `alunotec_session=${sessionToken}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_DAYS * 86400}${secure}`);
  return { authenticated:true, user:{ id:userId || teacherId || institutionId, email, role, name }, csrfToken };
}

// makeCode: Cria código.
function makeCode() { return String(crypto.randomInt(0, 100000)).padStart(5, "0"); }
// protectCode: Executa protect código.
function protectCode(code) {
  const digest = crypto.createHmac("sha256", codeSecret).update(code).digest("hex");
  const key = crypto.createHash("sha256").update(codeSecret).digest();
  const nonce = crypto.randomBytes(12); const cipher = crypto.createCipheriv("aes-256-gcm", key, nonce);
  const encrypted = Buffer.concat([cipher.update(code, "utf8"), cipher.final()]);
  return { digest, cipher:encrypted.toString("base64url"), nonce:nonce.toString("base64url"), tag:cipher.getAuthTag().toString("base64url") };
}
// revealCode: Executa reveal código.
function revealCode(record) {
  const key = crypto.createHash("sha256").update(codeSecret).digest();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(record.code_nonce,"base64url"));
  decipher.setAuthTag(Buffer.from(record.code_tag,"base64url"));
  return Buffer.concat([decipher.update(Buffer.from(record.code_cipher,"base64url")),decipher.final()]).toString("utf8");
}
// unusedCode: Executa unused código.
function unusedCode() {
  for (let attempt = 0; attempt < 1000000; attempt++) {
    const code = makeCode(), { digest } = protectCode(code);
    if (!db.prepare("SELECT 1 FROM teachers WHERE code_hash=? UNION SELECT 1 FROM revoked_teacher_codes WHERE code_hash=? UNION SELECT 1 FROM institutions WHERE code_hash=?").get(digest, digest, digest)) return { code, ...protectCode(code) };
  }
  throw new Error("Não há códigos de cinco dígitos disponíveis.");
}
// schoolClasses: Executa escola classes.
function schoolClasses(institutionId) {
  const row = db.prepare("SELECT payload FROM app_state WHERE scope_key=?").get(`school:${institutionId}`);
  if (!row) return { base:[], electives:[] };
  try {
    const snapshot = JSON.parse(row.payload); const raw = snapshot.alunotec_turmas_v2;
    const classes = typeof raw === "string" ? JSON.parse(raw) : raw;
    return { base:Array.isArray(classes?.base)?classes.base:[], electives:Array.isArray(classes?.electives)?classes.electives:[] };
  } catch { return { base:[], electives:[] }; }
}
// readWorkbook: Lê workbook.
function readWorkbook(institutionId, classId, year, semester, bimester) {
  return db.prepare("SELECT * FROM teacher_workbooks WHERE institution_id=? AND class_id=? AND year=? AND semester=? AND bimester=?")
    .get(institutionId,classId,year,semester,bimester);
}
// teacherClassAccess: Executa professor turma access.
function teacherClassAccess(session, classId, year, semester) {
  const teacher = db.prepare("SELECT assignments,status FROM teachers WHERE id=? AND institution_id=?").get(session.id,session.institution_id);
  if (!teacher || teacher.status !== "active") return null;
  let assignments; try { assignments=JSON.parse(teacher.assignments); } catch { return null; }
  const permitted = assignments?.[year]?.[semester] || [];
  if (!permitted.includes(classId)) return null;
  const school = schoolClasses(session.institution_id);
  return school.electives.find(item => String(item.id) === classId && String(item.year || item.date?.slice(0,4) || "") === year) || null;
}
// mime: Executa mime.
function mime(file) {
  return ({ ".html":"text/html; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".css":"text/css; charset=utf-8", ".json":"application/json; charset=utf-8", ".png":"image/png", ".jpg":"image/jpeg", ".jpeg":"image/jpeg", ".svg":"image/svg+xml", ".ico":"image/x-icon", ".woff2":"font/woff2", ".pdf":"application/pdf" })[path.extname(file).toLowerCase()] || "application/octet-stream";
}
// serveStatic: Executa serve static.
function serveStatic(req, res, pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return fail(res, 400, "Caminho inválido."); }
  if (decoded === "/") decoded = "/index.html";
  const target = path.resolve(ROOT, `.${decoded}`);
  if (!target.startsWith(ROOT + path.sep) && target !== ROOT) return fail(res, 403, "Caminho não autorizado.");
  let file = target;
  try { if (fs.statSync(file).isDirectory()) file = path.join(file, "index.html"); } catch { return fail(res, 404, "Arquivo não encontrado."); }
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return fail(res, 404, "Arquivo não encontrado.");
  const relative=path.relative(ROOT,file).replace(/\\/g,"/");
  if (/^(?:backend\/(?:\.env$|data\/|.*\.(?:sqlite|key)$)|\.git\/)/i.test(relative) || path.basename(relative).startsWith(".")) return fail(res,404,"Arquivo não encontrado.");
  res.writeHead(200, { "Content-Type": mime(file), "X-Content-Type-Options":"nosniff", "Content-Security-Policy":"default-src 'self' https: data: blob:; script-src 'self' 'unsafe-inline' https:; style-src 'self' 'unsafe-inline' https:; connect-src 'self' https:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'" });
  fs.createReadStream(file).pipe(res);
}

// route: Atende API, autenticação, escolas, professores, registros e arquivos do site.
async function route(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const { pathname } = url;
  if (pathname.startsWith("/api/")) {
    if (pathname === "/api/health" && req.method === "GET") return json(res, 200, { ok: true, database: "sqlite", initialized: !!db.prepare("SELECT 1 FROM users LIMIT 1").get() });
    if (pathname === "/api/auth/login" && req.method === "POST") {
      const body = await readBody(req);
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      if (isLocked(req, "admin-login")) return fail(res, 429, "Muitas tentativas. Aguarde 15 minutos antes de tentar novamente.");
      const user = db.prepare("SELECT * FROM users WHERE email=?").get(email);
      const candidate = hashPassword(password, user?.password_salt || "alunotec-invalid-user-salt");
      if (!user || !safeEqual(candidate, user.password_hash)) { recordFailure(req, "admin-login"); return fail(res, 401, "E-mail ou senha inválidos."); }
      clearFailures(req, "admin-login");
      const school = db.prepare("SELECT id FROM institutions ORDER BY created_at DESC LIMIT 1").get();
      return json(res, 200, makeSession(req, res, { userId:user.id, institutionId:school?.id || null, role:user.role, email:user.email, name:"Administrador" }));
    }
    if (pathname === "/api/institution/login" && req.method === "POST") {
      const body = await readBody(req); const inep = String(body.inep || "").replace(/\D/g, ""); const code = String(body.code || "");
      const key = `institution-login:${inep}`;
      if (isLocked(req, key)) return fail(res, 429, "Muitas tentativas. Aguarde 15 minutos antes de tentar novamente.");
      const school = /^\d{8}$/.test(inep) && /^\d{5}$/.test(code) ? db.prepare("SELECT * FROM institutions WHERE inep=?").get(inep) : null;
      let matches = false;
      if (school) { const candidate = protectCode(code).digest; matches = safeEqual(candidate, school.code_hash); }
      if (!school || !matches) { recordFailure(req, key); return fail(res, 401, "INEP ou código inválido."); }
      clearFailures(req, key);
      return json(res, 200, makeSession(req, res, { institutionId:school.id, role:"AGENTE_EDUCACIONAL", email:school.inep, name:school.name }));
    }
    if (pathname === "/api/teacher/login" && req.method === "POST") {
      const body = await readBody(req); const code = String(body.code || "");
      if (!/^\d{5}$/.test(code)) return fail(res, 401, "Código inválido.");
      if (isLocked(req, "teacher-login")) return fail(res, 429, "Muitas tentativas. Aguarde 15 minutos antes de tentar novamente.");
      const encrypted = protectCode(code);
      const teacher = db.prepare(`SELECT t.*, i.inep, i.name AS institution_name FROM teachers t
        JOIN institutions i ON i.id=t.institution_id WHERE t.code_hash=? AND t.status='active'`).get(encrypted.digest);
      if (!teacher) { recordFailure(req, "teacher-login"); return fail(res, 401, "Código inválido ou inativo."); }
      clearFailures(req, "teacher-login");
      return json(res, 200, makeSession(req, res, { institutionId:teacher.institution_id, teacherId:teacher.id, role:"PROFESSOR", email:teacher.inep, name:teacher.name }));
    }
    if ((pathname === "/api/auth/session" || pathname === "/api/session") && req.method === "GET") {
      const session = currentSession(req);
      if (!session) return json(res, 200, { authenticated:false });
      const csrfToken = session.csrf_token;
      const profile = session.role === "PROFESSOR" ? { id:session.id,name:session.teacher_name,subject:session.teacher_subject,status:session.teacher_status } :
        session.role === "AGENTE_EDUCACIONAL" ? {id:session.institution_id,name:session.institution_name,inep:session.institution_inep} : {id:session.id,name:"Administrador"};
      const features=session.role === "PROFESSOR" ? {teacherElectives:true,sharedAttendance:true} : {};
      return json(res, 200, { authenticated:true, role:session.role, profile,features,
        institutionId:session.institution_id, scopeKey:session.scope_key,
        user:{id:session.id,email:session.email,role:session.role,profile,
        institutionId:session.institution_id, institutionName:session.institution_name,
        features }, csrfToken });
    }
    if ((pathname === "/api/auth/logout" || pathname === "/api/logout") && req.method === "POST") {
      const session = requireSession(req, res, true); if (!session) return;
      db.prepare("DELETE FROM sessions WHERE token_hash=?").run(session.token_hash);
      return json(res, 200, { ok:true }, { "Set-Cookie":"alunotec_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0" });
    }
    if (pathname === "/api/institutions" && req.method === "GET") {
      if (!requireAdmin(req, res)) return;
      const rows = db.prepare("SELECT id,inep,name,created_at,updated_at FROM institutions ORDER BY name COLLATE NOCASE").all();
      return json(res, 200, { institutions:rows });
    }
    if (pathname === "/api/institutions" && req.method === "POST") {
      const admin = requireAdmin(req, res, true); if (!admin) return;
      const body = await readBody(req); const name = String(body.name || "").trim(); const inep = String(body.inep || "").replace(/\D/g, "");
      if (name.length < 2 || name.length > 160 || !/^\d{8}$/.test(inep)) return fail(res, 400, "Informe o nome da escola e os 8 dígitos do INEP.");
      if (db.prepare("SELECT 1 FROM institutions WHERE inep=?").get(inep)) return fail(res, 409, "Já existe um cadastro para este INEP. Use a lista para atualizar a escola ou gerar outro código.");
      const codeRecord = unusedCode(); const id = crypto.randomUUID(); const now = new Date().toISOString();
      db.prepare("INSERT INTO institutions(id,inep,name,code_hash,code_nonce,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
        .run(id, inep, name, codeRecord.digest, codeRecord.nonce, now, now);
      const current=currentSession(req); if(current?.role==="ADMINISTRADOR")db.prepare("UPDATE sessions SET institution_id=? WHERE token_hash=?").run(id,current.token_hash);
      return json(res, 201, { institution:{id,inep,name,created_at:now,updated_at:now}, accessCode:codeRecord.code });
    }
    const schoolMatch = pathname.match(/^\/api\/institutions\/(\d{8})(?:\/(code))?$/);
    if (schoolMatch && req.method === "PATCH" && !schoolMatch[2]) {
      if (!requireAdmin(req, res, true)) return;
      const body = await readBody(req); const name = String(body.name || "").trim();
      if (name.length < 2 || name.length > 160) return fail(res, 400, "Informe um nome de escola válido.");
      const result = db.prepare("UPDATE institutions SET name=?,updated_at=? WHERE inep=?").run(name,new Date().toISOString(),schoolMatch[1]);
      if (!result.changes) return fail(res,404,"Escola não encontrada.");
      return json(res,200,{ok:true});
    }
    if (schoolMatch && req.method === "POST" && schoolMatch[2]) {
      if (!requireAdmin(req, res, true)) return;
      const school = db.prepare("SELECT id FROM institutions WHERE inep=?").get(schoolMatch[1]);
      if (!school) return fail(res,404,"Escola não encontrada.");
      const codeRecord = unusedCode();
      db.prepare("UPDATE institutions SET code_hash=?,code_nonce=?,updated_at=? WHERE id=?").run(codeRecord.digest,codeRecord.nonce,new Date().toISOString(),school.id);
      db.prepare("DELETE FROM sessions WHERE institution_id=? AND user_id IS NULL AND teacher_id IS NULL").run(school.id);
      return json(res,200,{accessCode:codeRecord.code});
    }
    if (pathname === "/api/teachers" && req.method === "GET") {
      const admin=requireAdmin(req,res);if(!admin)return;
      const school = admin.institution_id ? db.prepare("SELECT * FROM institutions WHERE id=?").get(admin.institution_id) : null;
      if (!school) return fail(res,404,"Cadastre a escola antes de incluir professores.");
      const teachers = db.prepare("SELECT * FROM teachers WHERE institution_id=? ORDER BY name COLLATE NOCASE").all(school.id).map(row => ({
        id:row.id,name:row.name,subject:row.subject,code:revealCode(row),status:row.status,
        assignments:JSON.parse(row.assignments),createdAt:row.created_at,updatedAt:row.updated_at,
      }));
      const revokedCodes = db.prepare("SELECT * FROM revoked_teacher_codes").all().map(revealCode);
      return json(res,200,{document:{version:1,revision:teachers.length,teachers,revokedCodes},classes:schoolClasses(school.id)});
    }
    if (pathname === "/api/teachers" && req.method === "POST") {
      const admin=requireAdmin(req,res,true);if(!admin)return;
      const body=await readBody(req); const school=admin.institution_id ? db.prepare("SELECT * FROM institutions WHERE id=?").get(admin.institution_id) : null;
      if (!school) return fail(res,404,"Cadastre a escola antes de incluir professores.");
      const name=String(body.name||"").trim(), subject=String(body.subject||"").trim(), year=String(body.year||"");
      const status=body.status === "inactive" ? "inactive":"active"; const terms=body.terms;
      if (!name||name.length>160||!subject||subject.length>160||!/^\d{4}$/.test(year)||!terms||typeof terms!=="object") return fail(res,400,"Confira nome, disciplina, ano e vínculos do professor.");
      const catalog=schoolClasses(school.id).electives; const assignments={};
      for (const [term,ids] of Object.entries(terms)) {
        if (!["1","2"].includes(term)||!Array.isArray(ids)) return fail(res,400,"Os semestres do professor são inválidos.");
        const valid=new Set(catalog.filter(item => String(item.year || item.date?.slice(0,4) || "")===year && !String(item.status||"").toLowerCase().startsWith("inativ")).map(item=>String(item.id)));
        if (ids.some(id=>!valid.has(String(id)))) return fail(res,400,"Escolha apenas eletivas ativas cadastradas para esse ano.");
        assignments[year] ||= {}; assignments[year][term]=[...new Set(ids.map(String))];
      }
      if (!Object.values(assignments[year]||{}).some(ids=>ids.length)) return fail(res,400,"Vincule pelo menos uma turma de eletiva.");
      const id=crypto.randomUUID(), codeRecord=unusedCode(), now=new Date().toISOString();
      db.prepare(`INSERT INTO teachers(id,institution_id,name,subject,code_hash,code_cipher,code_nonce,code_tag,status,assignments,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(id,school.id,name,subject,codeRecord.digest,codeRecord.cipher,codeRecord.nonce,codeRecord.tag,status,JSON.stringify(assignments),now,now);
      return json(res,201,{teacher:{id,name,subject,code:codeRecord.code,status,assignments,createdAt:now,updatedAt:now}});
    }
    const teacherStatus=pathname.match(/^\/api\/teachers\/([^/]+)\/status$/);
    if (teacherStatus && req.method === "PATCH") {
      const admin=requireAdmin(req,res,true); if(!admin)return; const body=await readBody(req); const id=decodeURIComponent(teacherStatus[1]);
      if (!["active","inactive"].includes(body.status)) return fail(res,400,"Status inválido.");
      const result=db.prepare("UPDATE teachers SET status=?,updated_at=? WHERE id=?").run(body.status,new Date().toISOString(),id);
      if(!result.changes)return fail(res,404,"Professor não encontrado.");
      if(body.status==="inactive")db.prepare("DELETE FROM sessions WHERE teacher_id=?").run(id);
      return json(res,200,{ok:true});
    }
    const teacherItem=pathname.match(/^\/api\/teachers\/([^/]+)$/);
    if (teacherItem && req.method === "PATCH") {
      if(!requireAdmin(req,res,true))return; const body=await readBody(req); const id=decodeURIComponent(teacherItem[1]);
      const existing=db.prepare("SELECT * FROM teachers WHERE id=?").get(id); if(!existing)return fail(res,404,"Professor não encontrado.");
      if(body.expectedUpdatedAt!==existing.updated_at)return fail(res,409,"O cadastro mudou em outra sessão. Atualize e tente novamente.");
      const name=String(body.name||"").trim(),subject=String(body.subject||"").trim(),year=String(body.year||"");
      if(!name||name.length>160||!subject||subject.length>160||!/^\d{4}$/.test(year)||!body.terms||typeof body.terms!=="object")return fail(res,400,"Confira nome, disciplina, ano e vínculos.");
      const assignments=JSON.parse(existing.assignments); const catalog=schoolClasses(existing.institution_id).electives;
      assignments[year] ||= {};
      for(const [term,ids] of Object.entries(body.terms)){
        if(!["1","2"].includes(term)||!Array.isArray(ids))return fail(res,400,"Semestre ou vínculo inválido.");
        const allowed=new Set(catalog.filter(item=>String(item.year||item.date?.slice(0,4)||"")===year).map(item=>String(item.id)));
        if(ids.some(item=>!allowed.has(String(item))))return fail(res,400,"Há uma eletiva inválida ou de outro ano.");
        assignments[year][term]=[...new Set(ids.map(String))];
      }
      const now=new Date().toISOString();db.prepare("UPDATE teachers SET name=?,subject=?,assignments=?,updated_at=? WHERE id=?").run(name,subject,JSON.stringify(assignments),now,id);
      return json(res,200,{ok:true,updatedAt:now});
    }
    if (teacherItem && req.method === "DELETE") {
      if(!requireAdmin(req,res,true))return; const id=decodeURIComponent(teacherItem[1]); const teacher=db.prepare("SELECT code_hash FROM teachers WHERE id=?").get(id);
      if(!teacher)return fail(res,404,"Professor não encontrado.");
      atomic(()=>{db.prepare("INSERT OR IGNORE INTO revoked_teacher_codes(code_hash,code_cipher,code_nonce,code_tag,created_at) VALUES(?,?,?,?,?)").run(teacher.code_hash,teacher.code_cipher,teacher.code_nonce,teacher.code_tag,new Date().toISOString());db.prepare("DELETE FROM teachers WHERE id=?").run(id);});
      return json(res,200,{ok:true});
    }
    if (pathname === "/api/teacher/classes" && req.method === "GET") {
      const session=requireSession(req,res);if(!session)return;if(session.role!=="PROFESSOR")return fail(res,403,"Esta rota é exclusiva do professor.");
      const year=String(url.searchParams.get("year")||""),semester=String(url.searchParams.get("semester")||"");
      if(!/^\d{4}$/.test(year)||!["1","2"].includes(semester))return fail(res,400,"Ano e semestre inválidos.");
      const teacher=db.prepare("SELECT assignments FROM teachers WHERE id=? AND status='active'").get(session.id);const assignments=JSON.parse(teacher?.assignments||"{}");
      const catalog=schoolClasses(session.institution_id).electives;const ids=assignments?.[year]?.[semester]||[];
      const classes=catalog.filter(item=>ids.includes(String(item.id))&&String(item.year||item.date?.slice(0,4)||"")===year).map(item=>({id:String(item.id),name:String(item.name||item.title||"Eletiva"),studentCount:Array.isArray(item.students)?item.students.length:0}));
      return json(res,200,{classes});
    }
    const teacherClass=pathname.match(/^\/api\/teacher\/classes\/([^/]+)$/);
    if (teacherClass && req.method === "GET") {
      const session=requireSession(req,res);if(!session)return;if(session.role!=="PROFESSOR")return fail(res,403,"Esta rota é exclusiva do professor.");
      const id=decodeURIComponent(teacherClass[1]),year=String(url.searchParams.get("year")||""),semester=String(url.searchParams.get("semester")||"");
      const classItem=teacherClassAccess(session,id,year,semester);if(!classItem)return fail(res,403,"Você não tem vínculo ativo com esta turma.");
      const students=(Array.isArray(classItem.students)?classItem.students:[]).filter(item=>item&&item.status!=="inactive").map(item=>({id:String(item.id),name:String(item.name||item.studentName||"Aluno")}));
      return json(res,200,{class:{id:String(classItem.id),name:String(classItem.name||"Eletiva"),status:classItem.status||"Ativa"},students});
    }
    const workbookPath=pathname.match(/^\/api\/teacher\/classes\/([^/]+)\/workbook$/);
    if(workbookPath&&req.method==="GET"){
      const session=requireSession(req,res);if(!session)return;if(session.role!=="PROFESSOR")return fail(res,403,"Esta rota é exclusiva do professor.");
      const classId=decodeURIComponent(workbookPath[1]),year=String(url.searchParams.get("year")||""),semester=String(url.searchParams.get("semester")||""),bimester=Number(url.searchParams.get("bimester"));
      const item=teacherClassAccess(session,classId,year,semester);if(!item)return fail(res,403,"Você não tem vínculo ativo com esta turma.");
      if(![1,2,3,4].includes(bimester))return fail(res,400,"Bimestre inválido.");
      const stored=readWorkbook(session.institution_id,classId,year,semester,bimester);
      const students=(Array.isArray(item.students)?item.students:[]).filter(student=>student&&student.status!=="inactive").map(student=>({id:String(student.id),name:String(student.name||"Aluno")}));
      const attendance=JSON.parse(stored?.attendance||"[]"),diary=JSON.parse(stored?.diary||"[]"),grades=JSON.parse(stored?.grades||"[]");
      const date=String(url.searchParams.get("date")||""),shift=String(url.searchParams.get("shift")||"Todos");
      const selectedAttendance=attendance.find(call=>call.date===date&&call.shift===shift)||null;
      return json(res,200,{class:{id:classId,name:String(item.name||"Eletiva"),status:item.status||"Ativa"},scope:{year,semester,bimester},students,attendance,selectedAttendance,diary,grades,
        permissions:{attendance:true,diary:true,grades:true}});
    }
    if(pathname==="/api/attendance"&&req.method==="GET"){
      const session=requireSession(req,res);if(!session)return;if(session.role!=="PROFESSOR")return fail(res,403,"Esta consulta é exclusiva do professor.");
      const classId=String(url.searchParams.get("classId")||""),year=String(url.searchParams.get("year")||""),semester=String(url.searchParams.get("semester")||""),bimester=Number(url.searchParams.get("bimester"));
      if(!teacherClassAccess(session,classId,year,semester))return fail(res,403,"Você não tem vínculo ativo com esta turma.");
      const stored=readWorkbook(session.institution_id,classId,year,semester,bimester);
      return json(res,200,{calls:JSON.parse(stored?.attendance||"[]")});
    }
    if(pathname==="/api/attendance"&&req.method==="POST"){
      const session=requireSession(req,res,true);if(!session)return;if(session.role!=="PROFESSOR")return fail(res,403,"Somente o professor vinculado pode registrar esta chamada.");
      const body=await readBody(req);if(!Array.isArray(body.calls)||body.calls.length!==1)return fail(res,400,"Envie uma chamada por operação.");
      const call=body.calls[0],year=String(call.year||""),semester=String(body.semester||""),classId=String(call.classId||""),bimester=Number(call.bimester);
      const item=teacherClassAccess(session,classId,year,semester);if(!item)return fail(res,403,"Você não tem vínculo ativo com esta turma.");
      if(call.type!=="electives"||!/^\d{4}-\d{2}-\d{2}$/.test(String(call.date))||![1,2,3,4].includes(bimester))return fail(res,400,"Chamada inválida para o período selecionado.");
      const stored=readWorkbook(session.institution_id,classId,year,semester,bimester);const calls=JSON.parse(stored?.attendance||"[]");
      const old=calls.find(entry=>entry.id===call.id)||null;const expected=body.expectedRevisions?.[call.id]??null;
      if((old?.revision??null)!==expected)return fail(res,409,"A chamada foi alterada em outra sessão. Atualize antes de salvar.");
      const roster=new Set((Array.isArray(item.students)?item.students:[]).map(student=>String(student.id)));
      if(!call.students||typeof call.students!=="object"||Object.keys(call.students).some(id=>!roster.has(id)))return fail(res,400,"A chamada inclui alunos fora da turma.");
      const saved={...call,teacherId:session.id,source:"teacher",revision:(old?.revision||0)+1,updatedAt:new Date().toISOString()};
      if(old)calls[calls.indexOf(old)]=saved;else calls.push(saved);
      const now=new Date().toISOString();db.prepare(`INSERT INTO teacher_workbooks(id,institution_id,class_id,year,semester,bimester,attendance,updated_at)
        VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(institution_id,class_id,year,semester,bimester) DO UPDATE SET attendance=excluded.attendance,revision=teacher_workbooks.revision+1,updated_at=excluded.updated_at`)
        .run(crypto.randomUUID(),session.institution_id,classId,year,semester,bimester,JSON.stringify(calls),now);
      return json(res,200,{committed:true,calls:[saved]});
    }
    const workbookDiary=pathname.match(/^\/api\/teacher\/classes\/([^/]+)\/diary$/);
    if(workbookDiary&&req.method==="POST"){
      const session=requireSession(req,res,true);if(!session)return;if(session.role!=="PROFESSOR")return fail(res,403,"Esta operação é exclusiva do professor.");
      const classId=decodeURIComponent(workbookDiary[1]),body=await readBody(req),year=String(body.year||""),semester=String(body.semester||""),bimester=Number(body.bimester);
      const item=teacherClassAccess(session,classId,year,semester);if(!item)return fail(res,403,"Você não tem vínculo ativo com esta turma.");
      if(![1,2,3,4].includes(bimester)||!/^\d{4}-\d{2}-\d{2}$/.test(String(body.date))||!body.content||!body.activities)return fail(res,400,"Preencha bimestre, data, conteúdo e atividades.");
      const stored=readWorkbook(session.institution_id,classId,year,semester,bimester),entries=JSON.parse(stored?.diary||"[]"),old=entries.find(entry=>entry.id===body.id)||null;
      if((old?.revision??null)!==(body.expectedRevision??null))return fail(res,409,"O registro do diário mudou em outra sessão.");
      const teacher=db.prepare("SELECT name FROM teachers WHERE id=?").get(session.id);const entry={year,semester,bimester,classId,id:String(body.id),teacherId:session.id,
        date:body.date,content:String(body.content).slice(0,20000),activities:String(body.activities).slice(0,20000),observations:String(body.observations||"").slice(0,20000),
        signature:{teacherId:session.id,name:teacher.name},revision:(old?.revision||0)+1,canEdit:true};
      if(old)entries[entries.indexOf(old)]=entry;else entries.push(entry);
      const now=new Date().toISOString();db.prepare(`INSERT INTO teacher_workbooks(id,institution_id,class_id,year,semester,bimester,diary,updated_at) VALUES(?,?,?,?,?,?,?,?)
        ON CONFLICT(institution_id,class_id,year,semester,bimester) DO UPDATE SET diary=excluded.diary,revision=teacher_workbooks.revision+1,updated_at=excluded.updated_at`)
        .run(crypto.randomUUID(),session.institution_id,classId,year,semester,bimester,JSON.stringify(entries),now);
      return json(res,200,{entry});
    }
    const workbookGrades=pathname.match(/^\/api\/teacher\/classes\/([^/]+)\/grades$/);
    if(workbookGrades&&req.method==="POST"){
      const session=requireSession(req,res,true);if(!session)return;if(session.role!=="PROFESSOR")return fail(res,403,"Esta operação é exclusiva do professor.");
      const classId=decodeURIComponent(workbookGrades[1]),body=await readBody(req),year=String(body.year||""),semester=String(body.semester||""),bimester=Number(body.bimester);
      const item=teacherClassAccess(session,classId,year,semester);if(!item)return fail(res,403,"Você não tem vínculo ativo com esta turma.");
      const roster=new Set((Array.isArray(item.students)?item.students:[]).map(student=>String(student.id)));const stored=readWorkbook(session.institution_id,classId,year,semester,bimester),grades=JSON.parse(stored?.grades||"[]");
      if(!Array.isArray(body.grades)||!body.grades.length||!/^\d{4}-\d{2}-\d{2}$/.test(String(body.grades[0].recordedDate||"")))return fail(res,400,"Informe notas e uma data válida.");
      const saved=[];
      for(const incoming of body.grades){
        if(!roster.has(String(incoming.studentId)))return fail(res,400,"Há um aluno fora da turma.");
        const old=grades.find(entry=>entry.id===incoming.id)||null;if((old?.revision??null)!==(incoming.expectedRevision??null))return fail(res,409,"Uma nota mudou em outra sessão.");
        // grade: Executa nota.
        const grade=value=>{if(value==null||String(value)==="")return null;const n=Number(String(value).replace(",","."));if(!Number.isFinite(n)||n<0||n>10)throw new Error("As notas devem ser números de 0 a 10.");return n;};
        const entry={...incoming,year,semester,bimester,classId,teacherId:session.id,assessmentGrade:grade(incoming.assessmentGrade),bimesterGrade:grade(incoming.bimesterGrade),
          observations:String(incoming.observations||"").slice(0,20000),revision:(old?.revision||0)+1,canEdit:true};
        if(old)grades[grades.indexOf(old)]=entry;else grades.push(entry);saved.push(entry);
      }
      const now=new Date().toISOString();db.prepare(`INSERT INTO teacher_workbooks(id,institution_id,class_id,year,semester,bimester,grades,updated_at) VALUES(?,?,?,?,?,?,?,?)
        ON CONFLICT(institution_id,class_id,year,semester,bimester) DO UPDATE SET grades=excluded.grades,revision=teacher_workbooks.revision+1,updated_at=excluded.updated_at`)
        .run(crypto.randomUUID(),session.institution_id,classId,year,semester,bimester,JSON.stringify(grades),now);
      return json(res,200,{committed:true,grades:saved});
    }
    if (pathname === "/api/state" && req.method === "GET") {
      const session = requireSession(req, res); if (!session) return;
      if(session.role==="PROFESSOR")return fail(res,403,"A área do professor usa somente as turmas e registros autorizados ao seu código.");
      const row = db.prepare("SELECT revision,payload,updated_at FROM app_state WHERE scope_key=?").get(session.scope_key);
      return json(res, 200, row ? { revision:row.revision, updatedAt:row.updated_at, state:sharedState(JSON.parse(row.payload)) } : { revision:0, updatedAt:null, state:{} });
    }
    if (pathname === "/api/state" && req.method === "PUT") {
      const session = requireSession(req, res, true); if (!session) return;
      if(session.role==="PROFESSOR")return fail(res,403,"O professor não pode substituir os dados gerais da escola.");
      const body = await readBody(req);
      if (!Number.isInteger(body.expectedRevision) || body.expectedRevision < 0 || !body.state || typeof body.state !== "object" || Array.isArray(body.state)) return fail(res, 400, "Informe a revisão esperada e o objeto de dados.");
      const encoded = JSON.stringify(sharedState(body.state));
      if (Buffer.byteLength(encoded) > MAX_BODY) return fail(res, 413, "Os dados excedem o limite de 20 MB.");
      const update = db.prepare(`UPDATE app_state SET revision=revision+1,payload=?,updated_at=? WHERE scope_key=? AND revision=?`);
      const insert = db.prepare("INSERT OR IGNORE INTO app_state(scope_key,revision,payload,updated_at) VALUES(?,1,?,?)");
      // transaction: Executa transaction.
      const transaction = () => atomic(() => {
        const current = db.prepare("SELECT revision FROM app_state WHERE scope_key=?").get(session.scope_key);
        if ((current?.revision || 0) !== body.expectedRevision) return null;
        if (current) update.run(encoded, new Date().toISOString(), session.scope_key, body.expectedRevision);
        else insert.run(session.scope_key, encoded, new Date().toISOString());
        return db.prepare("SELECT revision,updated_at FROM app_state WHERE scope_key=?").get(session.scope_key);
      });
      const result = transaction();
      if (!result) return fail(res, 409, "O banco mudou desde a última leitura. Baixe a versão atual e tente novamente.");
      return json(res, 200, { revision:result.revision, updatedAt:result.updated_at });
    }
    return fail(res, 404, "Rota de API não encontrada.");
  }
  if (req.method !== "GET" && req.method !== "HEAD") return fail(res, 405, "Método não permitido.");
  serveStatic(req, res, pathname);
}

const server = http.createServer((req, res) => {
  route(req, res).catch(error => {
    console.error("AlunoTec API:", error.message);
    if (!res.headersSent) fail(res, error.status || 500, error.status ? error.message : "O servidor não conseguiu concluir a solicitação.");
  });
});

// provisionAdmin: Cria a conta administrativa inicial a partir do arquivo protegido .env.
function provisionAdmin() {
  const email = String(process.env.ALUNOTEC_ADMIN_EMAIL || "").trim().toLowerCase();
  const password = String(process.env.ALUNOTEC_ADMIN_PASSWORD || "");
  if (!email && !password) return;
  if (!email || password.length < 8) throw new Error("Para criar o administrador inicial, defina ALUNOTEC_ADMIN_EMAIL e ALUNOTEC_ADMIN_PASSWORD com pelo menos 8 caracteres.");
  const existing = db.prepare("SELECT id FROM users WHERE email=?").get(email);
  if (existing) return;
  const salt = crypto.randomBytes(16).toString("hex");
  const passwordHash = crypto.scryptSync(password, salt, 64).toString("hex");
  db.prepare("INSERT INTO users(id,email,password_hash,password_salt,role,created_at) VALUES(?,?,?,?,?,?)")
    .run(crypto.randomUUID(), email, passwordHash, salt, "ADMINISTRADOR", new Date().toISOString());
  console.log(`Conta administrativa criada: ${email}`);
}

provisionAdmin();
server.listen(PORT, HOST, () => console.log(`AlunoTec em http://${HOST}:${PORT} (SQLite: ${DB_PATH})`));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { server.close(() => { db.close(); process.exit(0); }); });
