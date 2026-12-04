/* API real com SQLite e contas descartáveis. O .env e o banco do projeto
   não são copiados, lidos nem alterados por estes testes. */
const assert = require("node:assert/strict");
const { test, before, after } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { fork } = require("node:child_process");

let directory;
let child;
let origin;
let institution;
let teacher;
const admin = {};
const professor = {};
const email = "administrador-teste@example.invalid";
const password = crypto.randomBytes(24).toString("hex");

async function api(url, session = {}, method = "GET", body) {
  const response = await fetch(origin + url, {
    method,
    headers: {
      "Content-Type": "application/json", Origin: origin,
      ...(session.cookie ? { Cookie: session.cookie } : {}),
      ...(session.csrf ? { "X-CSRF-Token": session.csrf } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const cookie = response.headers.get("set-cookie");
  if (cookie) session.cookie = cookie.split(";")[0];
  const data = await response.json();
  if (data.csrfToken) session.csrf = data.csrfToken;
  return { status: response.status, data };
}

before(async () => {
  directory = fs.mkdtempSync(path.join(path.resolve(__dirname, "../.."), "api-check-"));
  fs.mkdirSync(path.join(directory, "backend"));
  fs.mkdirSync(path.join(directory, "shared"));
  for (const name of ["backend/server.js", "shared/backend-state.js"]) {
    fs.copyFileSync(path.resolve(__dirname, "..", name), path.join(directory, name));
  }
  fs.writeFileSync(path.join(directory, "runner.cjs"), `
    const http = require("node:http");
    const create = http.createServer;
    http.createServer = (...args) => {
      const server = create(...args);
      server.on("listening", () => process.send({ port: server.address().port }));
      return server;
    };
    require("./backend/server.js");
  `);
  child = fork(path.join(directory, "runner.cjs"), [], {
    silent: true,
    env: {
      ...process.env, HOST: "127.0.0.1", PORT: "0",
      ALUNOTEC_DB: path.join(directory, "dados-ficticios.sqlite"),
      ALUNOTEC_ADMIN_EMAIL: email, ALUNOTEC_ADMIN_PASSWORD: password,
      ALUNOTEC_CODE_SECRET: crypto.randomBytes(32).toString("hex"),
    },
  });
  child.stdout.resume();
  child.stderr.resume();
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("O servidor de teste não iniciou.")), 10000);
    child.once("message", message => { clearTimeout(timer); resolve(message.port); });
    child.once("exit", code => { clearTimeout(timer); reject(new Error(`O servidor de teste encerrou: ${code}`)); });
  });
  origin = `http://127.0.0.1:${port}`;
});

after(async () => {
  if (child && child.exitCode === null) {
    child.kill("SIGTERM");
    await new Promise(resolve => child.once("exit", resolve));
  }
  if (directory) fs.rmSync(directory, { recursive: true, force: true });
});

test("A API exige sessão e aceita o login administrativo do banco descartável", async () => {
  assert.equal((await api("/api/state")).status, 401);
  assert.equal((await api("/api/auth/login", admin, "POST", { email, password })).status, 200);
});

test("O cadastro da escola atualiza a sessão com sua identidade e escopo corretos", async () => {
  const result = await api("/api/institutions", admin, "POST", { name: "Escola de teste", inep: "12345678" });
  assert.equal(result.status, 201);
  institution = result.data.institution;
  const verified = await api("/api/session", admin);
  assert.equal(verified.data.institutionId, institution.id);
  assert.equal(verified.data.scopeKey, `school:${institution.id}`);
});

test("A cópia mantém os cadastros e recusa a inclusão do perfil e das preferências pessoais", async () => {
  const payload = {
    alunotec_turmas_v2: JSON.stringify({ base: [], electives: [{ id: "eletiva-teste", name: "Robótica", year: "2026", status: "Ativa", students: [{ id: "aluno-teste", name: "Aluno fictício" }] }] }),
    alunotec_matriculas_v1: "matrícula fictícia preservada",
    "alunotec.profile.v1": '{"name":"Nome de outro usuário"}',
    alunotec_accessibility_v1: '{"textSize":130}',
  };
  const saved = await api("/api/state", admin, "PUT", { expectedRevision: 0, state: payload });
  assert.equal(saved.status, 200);
  const loaded = await api("/api/state", admin);
  assert.equal(loaded.data.state.alunotec_turmas_v2, payload.alunotec_turmas_v2);
  assert.equal(loaded.data.state.alunotec_matriculas_v1, payload.alunotec_matriculas_v1);
  assert.equal(loaded.data.state["alunotec.profile.v1"], undefined);
  assert.equal(loaded.data.state.alunotec_accessibility_v1, undefined);
});

test("Uma gravação desatualizada continua sendo recusada sem substituir a cópia atual", async () => {
  assert.equal((await api("/api/state", admin, "PUT", { expectedRevision: 0, state: {} })).status, 409);
  assert.equal((await api("/api/state", admin)).data.revision, 1);
});

test("O cadastro de professores e o código individual continuam ligados à escola e às eletivas", async () => {
  const result = await api("/api/teachers", admin, "POST", {
    name: "Professor fictício", subject: "Informática", year: "2026", status: "active", terms: { "2": ["eletiva-teste"] },
  });
  assert.equal(result.status, 201);
  teacher = result.data.teacher;
  assert.match(teacher.code, /^\d{5}$/);
  assert.equal((await api("/api/teacher/login", professor, "POST", { code: teacher.code })).status, 200);
  const classes = await api("/api/teacher/classes?year=2026&semester=2", professor);
  assert.equal(classes.data.classes.length, 1);
  assert.equal((await api("/api/state", professor)).status, 403);
});

test("Sair encerra a sessão do servidor, sem apagar os cadastros armazenados", async () => {
  const account = {};
  await api("/api/auth/login", account, "POST", { email, password });
  assert.equal((await api("/api/auth/logout", account, "POST", {})).status, 200);
  assert.equal((await api("/api/session", account)).data.authenticated, false);
  assert.equal((await api("/api/state", admin)).data.revision, 1);
});
