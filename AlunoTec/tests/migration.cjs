/* Migração completa em bancos fictícios. Nenhuma conexão externa é usada. */
const {
  test,
  before,
  after,
  beforeEach
} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const {
  DatabaseSync
} = require("node:sqlite");
const {
  startServer
} = require("../backend/server.js");
const {
  createAccounts
} = require("../backend/accounts.js");
const {
  createAudit
} = require("../backend/audit.js");
const {
  readSnapshot,
  migrateSnapshot
} = require("../backend/migrate.js");
const {
  createFixture
} = require("./helpers/postgres-fixture.cjs");
let directory;
let snapshot;
let sourceHash;
let sourceFile;
let fixture;
const secret = crypto.randomBytes(32).toString("hex");
const digest = file => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
before(async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "alunotec-migration-"));
  sourceFile = path.join(directory, "alunotec.sqlite");
  const app = await startServer({
    env: {
      HOST: "127.0.0.1",
      PORT: "0",
      ALUNOTEC_STORAGE: "sqlite",
      ALUNOTEC_DB: sourceFile,
      ALUNOTEC_ADMIN_EMAIL: "migracao@example.invalid",
      ALUNOTEC_ADMIN_PASSWORD: "senha-ficticia-de-migracao",
      ALUNOTEC_CODE_SECRET: secret,
      GMAIL_USER: "",
      GMAIL_APP_PASSWORD: ""
    },
    adminRegistry: {
      entries: [],
      allowed: () => true
    },
    installSignalHandlers: false
  });
  await app.close();
  const source = new DatabaseSync(sourceFile);
  const date = new Date().toISOString();
  source.prepare("INSERT INTO institutions(id,inep,name,code_hash,code_nonce,created_at,updated_at) VALUES(?,?,?,?,?,?,?)").run("school", "12345678", "Escola fictícia", "hash-ficticio", "nonce-ficticio", date, date);
  source.prepare("INSERT INTO teachers(id,institution_id,name,subject,code_hash,code_cipher,code_nonce,code_tag,status,assignments,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").run("teacher", "school", "Professor fictício", "Informática", "hash-docente", "cipher-ficticio", "nonce-docente", "tag-ficticia", "active", '{"2026":{"2":["elective"]}}', date, date);
  const account = await createAccounts(source).save({
    name: "Professor fictício",
    email: "professor@example.invalid",
    role: "PROFESSOR",
    institutionId: "school",
    teacherId: "teacher"
  });
  source.prepare("INSERT INTO sessions(token_hash,user_id,institution_id,teacher_id,csrf_hash,csrf_token,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?)").run("token-ficticio", account.id, "school", "teacher", "csrf-hash-ficticio", "csrf-ficticio", Date.now() + 86400000, date);
  source.prepare("INSERT INTO app_state(scope_key,revision,payload,updated_at) VALUES(?,?,?,?)").run("school:school", 3, '{"alunotecSchoolYear":"2026"}', date);
  source.prepare("INSERT INTO teacher_workbooks(id,institution_id,class_id,year,semester,bimester,attendance,diary,grades,revision,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)").run("workbook", "school", "elective", "2026", "2", 1, '[{"id":"attendance-ficticia"}]', '[{"id":"diary-ficticio"}]', '[{"id":"grade-ficticia"}]', 2, date);
  const event = await createAudit(source).append({
    id: account.id,
    account_name: "Professor fictício",
    role: "PROFESSOR",
    email: "professor@example.invalid",
    scope_key: "school:school"
  }, {
    action: "teacher.created",
    message: "registrou uma atividade fictícia."
  });
  source.prepare("INSERT INTO notification_receipts(event_id,account_key,read_at,dismissed_at) VALUES(?,?,?,NULL)").run(event.id, "PROFESSOR:" + account.id, date);
  source.close();
  fs.writeFileSync(path.join(directory, "code.key"), secret);
  sourceHash = digest(sourceFile);
  snapshot = readSnapshot(sourceFile, path.join(directory, "code.key"));
  fixture = await createFixture({
    initialized: false
  });
});
beforeEach(async () => {
  await fixture.engine.exec("DROP SCHEMA IF EXISTS alunotec CASCADE; DROP TABLE IF EXISTS public.alunotec_school_state; DROP TABLE IF EXISTS public.alunotec_audit_events;");
});
after(async () => {
  if (fixture) await fixture.close();
  if (directory) fs.rmSync(directory, {
    recursive: true,
    force: true
  });
});
test("A migração mantém contas, hashes, sessões, registros docentes e a chave central sem alterar o SQLite", async () => {
  const result = await migrateSnapshot(fixture.db, snapshot);
  assert.equal(result.alreadyImported, false);
  for (const [table, rows] of Object.entries(snapshot.records)) {
    assert.equal((await fixture.db.prepare('SELECT count(*) AS total FROM "' + table + '"').get()).total, rows.length, table);
  }
  const user = await fixture.db.prepare("SELECT password_hash,password_salt FROM users WHERE email=?").get("migracao@example.invalid");
  const original = snapshot.records.users.find(row => row.email === "migracao@example.invalid");
  assert.equal(user.password_hash, original.password_hash);
  assert.equal(user.password_salt, original.password_salt);
  assert.equal((await fixture.db.prepare("SELECT value FROM app_metadata WHERE key='code_secret'").get()).value, secret);
  assert.equal((await fixture.db.prepare("SELECT value FROM app_metadata WHERE key='migration_complete'").get()).value, "1");
  assert.equal(digest(sourceFile), sourceHash);
});
test("Repetir a mesma migração não substitui alterações feitas depois no banco central", async () => {
  await migrateSnapshot(fixture.db, snapshot);
  await fixture.db.prepare("UPDATE users SET display_name=? WHERE email=?").run("Nome atualizado no banco central", "migracao@example.invalid");
  const result = await migrateSnapshot(fixture.db, snapshot);
  assert.equal(result.alreadyImported, true);
  assert.equal((await fixture.db.prepare("SELECT display_name FROM users WHERE email=?").get("migracao@example.invalid")).display_name, "Nome atualizado no banco central");
});
test("Um conflito reverte a importação inteira e preserva o registro remoto", async () => {
  await fixture.db.exec(fs.readFileSync(path.resolve(__dirname, "../backend/supabase-central-schema.sql"), "utf8"));
  await fixture.db.prepare("INSERT INTO app_metadata(key,value) VALUES('code_secret',?)").run(secret);
  await fixture.db.prepare("INSERT INTO app_state(scope_key,revision,payload,updated_at) VALUES(?,?,?,?)").run("school:school", 10, '{"alunotecSchoolYear":"2030"}', new Date().toISOString());
  await assert.rejects(migrateSnapshot(fixture.db, snapshot), /registro diferente/);
  assert.equal((await fixture.db.prepare("SELECT count(*) AS total FROM users").get()).total, 0);
  assert.equal((await fixture.db.prepare("SELECT revision FROM app_state WHERE scope_key=?").get("school:school")).revision, 10);
  assert.equal((await fixture.db.prepare("SELECT count(*) AS total FROM migration_log").get()).total, 0);
});
test("Os dados das duas tabelas antigas são importados sem apagar as tabelas public", async () => {
  await fixture.engine.exec(`CREATE TABLE public.alunotec_school_state(scope_key text PRIMARY KEY,revision bigint,payload jsonb,updated_at timestamptz);
    CREATE TABLE public.alunotec_audit_events(id text PRIMARY KEY,scope_key text,actor_id text,actor_name text,actor_role text,actor_email text,action text,message text,class_ids text,target_teacher text,visibility text,created_at timestamptz);`);
  await fixture.engine.query("INSERT INTO public.alunotec_school_state VALUES($1,$2,$3,$4)", ["school:remote-only", 2, '{"alunotecSchoolYear":"2025"}', new Date().toISOString()]);
  await migrateSnapshot(fixture.db, snapshot);
  assert.equal((await fixture.db.prepare("SELECT revision FROM app_state WHERE scope_key=?").get("school:remote-only")).revision, 2);
  assert.equal((await fixture.engine.query("SELECT count(*) AS total FROM public.alunotec_school_state")).rows[0].total, 1);
  assert.equal(digest(sourceFile), sourceHash);
});
