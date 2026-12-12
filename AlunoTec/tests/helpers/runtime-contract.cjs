/* API real com SQLite e contas descartáveis. O .env e o banco do projeto
   não são copiados, lidos nem alterados por estes testes. */
const assert = require("node:assert/strict");
const {
  test,
  before,
  after
} = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const {
  fork,
  spawnSync
} = require("node:child_process");
const {
  DatabaseSync
} = require("node:sqlite");
function registerRuntimeTests(mode) {
  let directory;
  let postgresFixture;
  let centralDatabase;
  let application;
  const ROOT = path.resolve(__dirname, "../..");
  let child;
  let serverErrors = "";
  let origin;
  let institution;
  let institutionalCode;
  let teacher;
  const admin = {};
  const professor = {};
  const email = "administrador-teste@example.invalid";
  const password = crypto.randomBytes(24).toString("hex");
  const teacherEmail = "professor-teste@example.invalid";
  const teacherPassword = "senha-docente-apenas-de-teste";
  const institutionalEmail = "institucional-teste@example.invalid";

  // Define credenciais apenas no banco descartável do cenário. O envio real
  // não é usado: Gmail e Supabase ficam explicitamente vazios neste processo.
  async function fixturePassword(email, password, initial = false) {
    if (centralDatabase) {
      const salt = crypto.randomBytes(16).toString("hex");
      await centralDatabase.prepare("UPDATE users SET password_hash=?,password_salt=?,password_ready=1,must_change_password=?,temporary_expires_at=? WHERE email=?").run(crypto.scryptSync(password, salt, 64).toString("hex"), salt, initial ? 1 : 0, initial ? Date.now() + 86400000 : null, email);
      return;
    }
    const fixture = new DatabaseSync(path.join(directory, "dados-ficticios.sqlite"));
    const salt = crypto.randomBytes(16).toString("hex");
    fixture.prepare("UPDATE users SET password_hash=?,password_salt=?,password_ready=1,must_change_password=?,temporary_expires_at=? WHERE email=?").run(crypto.scryptSync(password, salt, 64).toString("hex"), salt, initial ? 1 : 0, initial ? Date.now() + 86400000 : null, email);
    fixture.close();
  }
  async function api(url, session = {}, method = "GET", body) {
    const response = await fetch(origin + url, {
      method,
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        ...(session.cookie ? {
          Cookie: session.cookie
        } : {}),
        ...(session.csrf ? {
          "X-CSRF-Token": session.csrf
        } : {})
      },
      ...(body === undefined ? {} : {
        body: JSON.stringify(body)
      })
    });
    const cookie = response.headers.get("set-cookie");
    if (cookie) session.cookie = cookie.split(";")[0];
    const data = await response.json();
    if (data.csrfToken) session.csrf = data.csrfToken;
    return {
      status: response.status,
      data
    };
  }
  before(async () => {
    directory = fs.mkdtempSync(path.join(path.dirname(ROOT), "api-check-"));
    if (mode === "postgres") {
      const {
        createFixture
      } = require("./postgres-fixture.cjs");
      postgresFixture = await createFixture();
      centralDatabase = postgresFixture.db;
      const {
        startServer
      } = require(path.join(ROOT, "backend/server.js"));
      application = await startServer({
        database: centralDatabase,
        env: {
          HOST: "127.0.0.1",
          PORT: "0",
          ALUNOTEC_STORAGE: "postgres",
          ALUNOTEC_ADMIN_EMAIL: email,
          ALUNOTEC_ADMIN_PASSWORD: password,
          ALUNOTEC_CODE_SECRET: postgresFixture.secret,
          GMAIL_USER: "",
          GMAIL_APP_PASSWORD: "",
          SUPABASE_URL: "",
          SUPABASE_SECRET_KEY: ""
        },
        adminRegistry: {
          entries: [],
          allowed: value => String(value).toLowerCase() === email
        },
        installSignalHandlers: false
      });
      origin = `http://127.0.0.1:${application.server.address().port}`;
      return;
    }
    fs.mkdirSync(path.join(directory, "backend"));
    fs.mkdirSync(path.join(directory, "shared"));
    fs.mkdirSync(path.join(directory, "admin"));
    for (const name of ["index.html", "admin/dashboard.html", "shared/access.js", "shared/backend-auth.js", "backend/database.js", "backend/project-files.js", "backend/server.js", "backend/services.js", "backend/credentials.js", "backend/school-overview.js", "backend/public-reports.js", "shared/dashboard-data.js", "shared/utils.js", "relat/relat.js", "backend/accounts.js", "backend/audit.js", "backend/guest.js", "backend/institution-profiles.js", "login/guest-login.js", "inst/staff.js", "visitante/index.html", "visitante/visitor.js", "visitante/data.js", "visitante/reports.js", "backend/mailer.js", "backend/recovery.js", "backend/supabase.js", "backend/admin-registry.js", "shared/backend-state.js", "shared/permissions.js"]) {
      fs.mkdirSync(path.dirname(path.join(directory, name)), {
        recursive: true
      });
      fs.copyFileSync(path.join(ROOT, name), path.join(directory, name));
    }
    fs.mkdirSync(path.join(directory, "assets/images"), {
      recursive: true
    });
    fs.copyFileSync(path.join(ROOT, "assets/images/login-sala.webp"), path.join(directory, "assets/images/login-sala.webp"));
    fs.writeFileSync(path.join(directory, "runner.cjs"), `
    const http = require("node:http");
    const create = http.createServer;
    http.createServer = (...args) => {
      const server = create(...args);
      server.on("listening", () => process.send({ port: server.address().port }));
      return server;
    };
    require("./backend/server.js").startServer().catch(error => { console.error(error.message); process.exitCode = 1; });
  `);
    child = fork(path.join(directory, "runner.cjs"), [], {
      silent: true,
      env: {
        ...process.env,
        HOST: "127.0.0.1",
        PORT: "0",
        ALUNOTEC_STORAGE: "sqlite",
        DATABASE_URL: "",
        SUPABASE_URL: "",
        SUPABASE_SECRET_KEY: "",
        SUPABASE_SERVICE_ROLE_KEY: "",
        GMAIL_USER: "",
        GMAIL_APP_PASSWORD: "",
        ALUNOTEC_DB: path.join(directory, "dados-ficticios.sqlite"),
        ALUNOTEC_ADMIN_EMAIL: email,
        ALUNOTEC_ADMIN_PASSWORD: password,
        ALUNOTEC_CODE_SECRET: crypto.randomBytes(32).toString("hex")
      }
    });
    child.stdout.resume();
    child.stderr.on("data", chunk => {
      serverErrors += chunk.toString();
    });
    const port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("O servidor de teste não iniciou.")), 10000);
      child.once("message", message => {
        clearTimeout(timer);
        resolve(message.port);
      });
      child.once("exit", code => {
        clearTimeout(timer);
        reject(new Error(`O servidor de teste encerrou: ${code}`));
      });
    });
    origin = `http://127.0.0.1:${port}`;
  });
  after(async () => {
    if (application) await application.close();
    if (postgresFixture) await postgresFixture.close();
    if (child && child.exitCode === null) {
      child.kill("SIGTERM");
      await new Promise(resolve => child.once("exit", resolve));
    }
    if (directory) fs.rmSync(directory, {
      recursive: true,
      force: true
    });
  });
  test("A API exige sessão e aceita o login administrativo do banco descartável", async () => {
    assert.equal((await api("/api/state")).status, 401);
    assert.equal((await api("/api/auth/login", admin, "POST", {
      email,
      password
    })).status, 200, serverErrors);
  });
  test("A entrada e o painel administrativo são servidos como HTML, sem o erro de arquivo ausente", async () => {
    for (const address of ["/", "/index.html", "/admin/dashboard.html"]) {
      const response = await fetch(origin + address);
      assert.equal(response.status, 200, address);
      assert.match(response.headers.get("content-type"), /text\/html/);
      assert.match(await response.text(), /<!doctype html>/i);
    }
    const image = await fetch(origin + "/assets/images/login-sala.webp");
    assert.equal(image.status, 200);
    assert.equal(image.headers.get("content-type"), "image/webp");
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), fs.readFileSync(path.join(ROOT, "assets/images/login-sala.webp")));
  });
  test("O servidor não entrega o arquivo de credenciais nem os dados internos pela URL", async () => {
    for (const address of ["/backend/.env", "/backend/data/alunotec.sqlite", "/backend/admin-emails.json"]) {
      assert.equal((await fetch(origin + address)).status, 404, address);
    }
  });
  test("Uma cópia sem index.html informa a causa antes de abrir outro banco", {
    skip: mode === "postgres"
  }, () => {
    const entry = path.join(directory, "index.html");
    const contents = fs.readFileSync(entry);
    const databasePath = path.join(directory, "nao-deve-ser-criado.sqlite");
    fs.unlinkSync(entry);
    try {
      const result = spawnSync(process.execPath, [path.join(directory, "backend/server.js")], {
        timeout: 5000,
        encoding: "utf8",
        env: {
          ...process.env,
          ALUNOTEC_DB: databasePath
        }
      });
      assert.equal(result.status, 1);
      assert.match(result.stderr, /pasta do AlunoTec está incompleta/);
      assert.match(result.stderr, /index\.html/);
      assert.equal(fs.existsSync(databasePath), false);
    } finally {
      fs.writeFileSync(entry, contents);
    }
  });
  test("Uma segunda janela informa a porta ocupada e encerra sem ficar presa", {
    skip: mode === "postgres"
  }, () => {
    const result = spawnSync(process.execPath, [path.join(directory, "backend/server.js")], {
      timeout: 5000,
      encoding: "utf8",
      env: {
        ...process.env,
        HOST: "127.0.0.1",
        PORT: new URL(origin).port,
        ALUNOTEC_STORAGE: "sqlite",
        DATABASE_URL: "",
        ALUNOTEC_DB: path.join(directory, "segunda-janela.sqlite"),
        ALUNOTEC_ADMIN_EMAIL: email,
        ALUNOTEC_ADMIN_PASSWORD: password,
        ALUNOTEC_CODE_SECRET: crypto.randomBytes(32).toString("hex"),
        GMAIL_USER: "",
        GMAIL_APP_PASSWORD: "",
        SUPABASE_URL: "",
        SUPABASE_SECRET_KEY: "",
        SUPABASE_SERVICE_ROLE_KEY: ""
      }
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /já está em uso/);
    assert.doesNotMatch(result.stderr, /Unhandled 'error'/);
  });
  test("O cadastro da escola atualiza a sessão com sua identidade e escopo corretos", async () => {
    const result = await api("/api/institutions", admin, "POST", {
      name: "Escola de teste",
      inep: "12345678",
      contactName: "Agente de teste",
      email: institutionalEmail
    });
    assert.equal(result.status, 201);
    institution = result.data.institution;
    institutionalCode = result.data.accessCode;
    const verified = await api("/api/session", admin);
    assert.equal(verified.data.institutionId, institution.id);
    assert.equal(verified.data.scopeKey, `school:${institution.id}`);
  });
  test("A cópia mantém os cadastros e recusa a inclusão do perfil e das preferências pessoais", async () => {
    const payload = {
      alunotec_turmas_v2: JSON.stringify({
        base: [],
        electives: [{
          id: "eletiva-teste",
          name: "Robótica",
          year: "2026",
          status: "Ativa",
          students: [{
            id: "aluno-teste",
            name: "Aluno fictício"
          }]
        }]
      }),
      alunotec_matriculas_v1: "matrícula fictícia preservada",
      "alunotec.profile.v1": '{"name":"Nome de outro usuário"}',
      alunotec_accessibility_v1: '{"textSize":130}'
    };
    const saved = await api("/api/state", admin, "PUT", {
      expectedRevision: 0,
      state: payload
    });
    assert.equal(saved.status, 200);
    const loaded = await api("/api/state", admin);
    assert.equal(loaded.data.state.alunotec_turmas_v2, payload.alunotec_turmas_v2);
    assert.equal(loaded.data.state.alunotec_matriculas_v1, payload.alunotec_matriculas_v1);
    assert.equal(loaded.data.state["alunotec.profile.v1"], undefined);
    assert.equal(loaded.data.state.alunotec_accessibility_v1, undefined);
  });
  test("Uma gravação desatualizada continua sendo recusada sem substituir a cópia atual", async () => {
    assert.equal((await api("/api/state", admin, "PUT", {
      expectedRevision: 0,
      state: {}
    })).status, 409);
    assert.equal((await api("/api/state", admin)).data.revision, 1);
  });
  test("O cadastro de professores e o código individual continuam ligados à escola e às eletivas", async () => {
    const result = await api("/api/teachers", admin, "POST", {
      name: "Professor fictício",
      email: teacherEmail,
      subject: "Informática",
      year: "2026",
      status: "active",
      terms: {
        "2": ["eletiva-teste"]
      }
    });
    assert.equal(result.status, 201);
    teacher = result.data.teacher;
    assert.match(teacher.code, /^\d{5}$/);
    await fixturePassword(teacherEmail, teacherPassword);
    assert.equal((await api("/api/teacher/login", professor, "POST", {
      code: teacher.code
    })).status, 200);
    const classes = await api("/api/teacher/classes?year=2026&semester=2", professor);
    assert.equal(classes.data.classes.length, 1);
    assert.equal((await api("/api/state", professor)).status, 403);
  });
  test("Sair encerra a sessão do servidor, sem apagar os cadastros armazenados", async () => {
    const account = {};
    await api("/api/auth/login", account, "POST", {
      email,
      password
    });
    assert.equal((await api("/api/auth/logout", account, "POST", {})).status, 200);
    assert.equal((await api("/api/session", account)).data.authenticated, false);
    assert.equal((await api("/api/state", admin)).data.revision, 1);
  });
  test("Institucional edita alunos, turmas, matrícula e frequência sem alterar professores ou instituição", async () => {
    const agent = {};
    await fixturePassword(institutionalEmail, "senha-institucional-teste");
    const login = await api("/api/institution/login", agent, "POST", {
      inep: "12345678",
      code: institutionalCode
    });
    assert.equal(login.status, 200);
    assert.equal((await api("/api/teachers", agent)).status, 403);
    assert.equal((await api("/api/institutions", agent, "POST", {
      name: "Alteração proibida",
      inep: "87654321"
    })).status, 403);
    const before = (await api("/api/state", admin)).data;
    assert.equal((await api("/api/state", agent, "PUT", {
      expectedRevision: before.revision,
      state: {
        alunotec_professores_v1: "alteração proibida"
      }
    })).status, 403);
    const nextClasses = JSON.parse(before.state.alunotec_turmas_v2);
    nextClasses.base.push({
      id: "base-agent",
      name: "Turma institucional",
      year: "2026",
      students: []
    });
    assert.equal((await api("/api/state", agent, "PUT", {
      expectedRevision: before.revision,
      state: {
        alunotec_turmas_v2: JSON.stringify(nextClasses),
        alunotec_matriculas_v1: "matrícula atualizada",
        alunotec_frequencia_v1: "frequência atualizada"
      }
    })).status, 200);
    const after = (await api("/api/state", admin)).data;
    assert.equal(after.state.alunotec_matriculas_v1, "matrícula atualizada");
    assert.equal(JSON.parse(after.state.alunotec_turmas_v2).electives[0].id, "eletiva-teste");
    assert.equal((await api("/api/state", agent, "PUT", {
      expectedRevision: after.revision,
      state: {
        alunotec_frequencia_v1: "nova chamada"
      }
    })).status, 200);
    assert.equal((await api("/api/state", admin)).data.state.alunotec_matriculas_v1, "matrícula atualizada");
  });
  test("Professor recebe só seus registros e não altera os registros de outro professor da mesma turma", async () => {
    const second = await api("/api/teachers", admin, "POST", {
      name: "Outro professor fictício",
      email: "outro-professor@example.invalid",
      subject: "Informática",
      year: "2026",
      status: "active",
      terms: {
        "2": ["eletiva-teste"]
      }
    });
    assert.equal(second.status, 201);
    const other = {};
    await fixturePassword("outro-professor@example.invalid", teacherPassword);
    assert.equal((await api("/api/teacher/login", other, "POST", {
      code: second.data.teacher.code
    })).status, 200);
    const scope = {
      year: "2026",
      semester: "2",
      bimester: 4,
      classId: "eletiva-teste"
    };
    const diary = {
      ...scope,
      id: "diario-prof-1",
      date: "2026-12-04",
      content: "Conteúdo do professor",
      activities: "Atividade",
      signature: "Professor fictício",
      expectedRevision: null
    };
    assert.equal((await api("/api/teacher/classes/eletiva-teste/diary", professor, "POST", diary)).status, 200);
    const foreign = await api("/api/teacher/classes/eletiva-teste/workbook?year=2026&semester=2&bimester=4", other);
    assert.equal(foreign.status, 200);
    assert.deepEqual(foreign.data.diary, []);
    assert.equal((await api("/api/teacher/classes/eletiva-teste/diary", other, "POST", {
      ...diary,
      expectedRevision: 1
    })).status, 403);
    assert.equal((await api("/api/teacher/classes/nao-vinculada/workbook?year=2026&semester=2&bimester=4", professor)).status, 403);
    assert.equal((await api("/api/teachers", professor)).status, 403);
    assert.equal((await api("/api/state", professor, "PUT", {
      expectedRevision: 0,
      state: {}
    })).status, 403);
    const own = await api("/api/teacher/classes/eletiva-teste/workbook?year=2026&semester=2&bimester=4", professor);
    assert.equal(own.data.diary[0].content, "Conteúdo do professor");
  });
  test("Eletiva antiga sem campo de ano aparece no catálogo usando o ano da escola sem regravar o cadastro", async () => {
    const before = (await api("/api/state", admin)).data;
    const catalog = JSON.parse(before.state.alunotec_turmas_v2);
    catalog.electives.push({
      id: "eletiva-legada",
      name: "Eletiva antiga",
      status: "Ativa",
      students: []
    });
    assert.equal((await api("/api/state", admin, "PUT", {
      expectedRevision: before.revision,
      state: {
        ...before.state,
        alunotecSchoolYear: "2026",
        alunotec_turmas_v2: JSON.stringify(catalog)
      }
    })).status, 200);
    const listed = await api("/api/teachers", admin);
    assert.equal(listed.data.classes.electives.find(item => item.id === "eletiva-legada").year, "2026");
    const persisted = (await api("/api/state", admin)).data;
    assert.equal(JSON.parse(persisted.state.alunotec_turmas_v2).electives.find(item => item.id === "eletiva-legada").year, undefined);
  });
  test("Notificações exibem o login exato e marcar como lida não altera a caixa de outra conta", async () => {
    assert.equal((await api("/api/account", admin, "PATCH", {
      name: "Márcio de teste",
      email
    })).status, 200);
    const before = (await api("/api/state", admin)).data;
    const catalog = JSON.parse(before.state.alunotec_turmas_v2);
    catalog.electives.find(item => item.id === "eletiva-teste").students.push({
      id: "aluno-aviso",
      name: "Aluno do aviso"
    });
    assert.equal((await api("/api/state", admin, "PUT", {
      expectedRevision: before.revision,
      state: {
        ...before.state,
        alunotec_turmas_v2: JSON.stringify(catalog),
        alunotec_turmas_activity_v1: JSON.stringify([{
          actor: "Autor inventado",
          message: "Outra pessoa fez isso"
        }])
      }
    })).status, 200);
    const notices = (await api("/api/notifications", professor)).data.items;
    const added = notices.find(item => item.action === "student.added" && item.message.includes("Aluno do aviso"));
    assert.ok(added);
    assert.match(added.message, /^Márcio de teste, administrador, adicionou/);
    assert.equal(added.actor.email, email);
    assert.doesNotMatch(JSON.stringify(notices), /Autor inventado/);
    assert.equal((await api("/api/notifications/read", professor, "POST", {
      ids: [added.id]
    })).status, 200);
    assert.equal((await api("/api/notifications", professor)).data.items.find(item => item.id === added.id).read, true);
    assert.equal((await api("/api/notifications", admin)).data.items.find(item => item.id === added.id).read, false);
    assert.equal((await api("/api/notifications/dismiss", professor, "POST", {
      ids: [added.id]
    })).status, 200);
    assert.equal((await api("/api/notifications", admin)).data.items.some(item => item.id === added.id), true);
    assert.equal((await api("/api/notifications")).status, 401);
  });
  test("Códigos válidos de professor e agente liberam somente seus perfis cadastrados", async () => {
    assert.equal((await api("/api/teacher/login", {}, "POST", {
      code: teacher.code
    })).status, 200);
    assert.equal((await api("/api/institution/login", {}, "POST", {
      inep: "12345678",
      code: institutionalCode
    })).status, 200);
    assert.equal((await api("/api/accounts", {}, "POST", {
      name: "Cadastro sem sessão",
      email: "nao-autorizado@example.invalid",
      role: "ADMINISTRADOR"
    })).status, 401);
    assert.equal((await api("/api/accounts", professor)).status, 403);
    assert.equal((await api("/api/auth/login", {}, "POST", {
      email: "nao-cadastrado@example.invalid",
      password
    })).status, 401);
  });
  test("O fundador cadastra administradores; o administrador comum não cria outro administrador", async () => {
    const newEmail = "novo-administrador@example.invalid";
    const newPassword = "senha-novo-admin-ficticia";
    const payload = {
      name: "Novo administrador",
      email: newEmail,
      role: "ADMINISTRADOR"
    };
    assert.equal((await api("/api/accounts", professor, "POST", payload)).status, 403);
    assert.equal((await api("/api/accounts", admin, "POST", payload)).status, 201);
    await fixturePassword(newEmail, newPassword);
    const account = {};
    assert.equal((await api("/api/auth/login", account, "POST", {
      email: newEmail,
      password: newPassword
    })).status, 200);
    assert.equal((await api("/api/accounts", account)).status, 200);
    const another = {
      name: "Outro administrador",
      email: "outro-admin@example.invalid",
      role: "ADMINISTRADOR"
    };
    assert.equal((await api("/api/accounts", {
      cookie: account.cookie
    }, "POST", another)).status, 403);
    assert.equal((await api("/api/accounts", account, "POST", another)).status, 403);
    assert.equal((await api("/api/accounts", account, "POST", {
      name: "Agente da escola",
      email: "agente-do-novo-admin@example.invalid",
      role: "AGENTE_EDUCACIONAL"
    })).status, 201);
  });
  test("Senhas iniciais de contas administrativas continuam exigindo troca uma única vez", async () => {
    const initialEmail = "inicial-admin@example.invalid";
    assert.equal((await api("/api/accounts", admin, "POST", {
      name: "Admin inicial",
      email: initialEmail,
      role: "ADMINISTRADOR"
    })).status, 201);
    await fixturePassword(initialEmail, "senha-inicial-ficticia", true);
    const temporary = {};
    assert.equal((await api("/api/auth/login", temporary, "POST", {
      email: initialEmail,
      password: "senha-inicial-ficticia"
    })).data.passwordChangeRequired, true);
    assert.equal((await api("/api/state", temporary)).status, 403);
    assert.equal((await api("/api/account/change-password", temporary, "POST", {
      currentPassword: "errada",
      newPassword: "senha-pessoal-ficticia"
    })).status, 400);
    assert.equal((await api("/api/account/change-password", temporary, "POST", {
      currentPassword: "senha-inicial-ficticia",
      newPassword: "senha-pessoal-ficticia"
    })).status, 200);
    assert.equal((await api("/api/session", temporary)).data.passwordChangeRequired, false);
    assert.equal((await api("/api/state", temporary)).status, 200);
  });
  test("Gmail não configurado informa pendência real e arquivos do backend não são públicos", async () => {
    assert.equal((await api("/api/auth/recovery/status")).data.available, false);
    assert.equal((await api("/api/auth/recovery", {}, "POST", {
      email
    })).status, 503);
    const status = (await api("/api/integrations/status", admin)).data;
    assert.equal(status.gmail.configured, false);
    assert.equal(status.supabase.configured, mode === "postgres");
    assert.doesNotMatch(JSON.stringify(status), /ALUNOTEC_ADMIN_PASSWORD|password_hash|GMAIL_APP_PASSWORD/);
    assert.equal((await api("/backend/admin-emails.json")).status, 404);
    assert.equal((await api("/backend/.env")).status, 404);
  });
  if (mode === "postgres") {
    test("Dois servidores compartilham login, sessão, alterações e encerramento de acesso", async () => {
      const {
        startServer
      } = require(path.join(ROOT, "backend/server.js"));
      const second = await startServer({
        database: postgresFixture.otherDatabase(),
        env: {
          HOST: "127.0.0.1",
          PORT: "0",
          ALUNOTEC_STORAGE: "postgres",
          ALUNOTEC_ADMIN_EMAIL: email,
          ALUNOTEC_ADMIN_PASSWORD: password,
          ALUNOTEC_CODE_SECRET: postgresFixture.secret,
          GMAIL_USER: "",
          GMAIL_APP_PASSWORD: ""
        },
        adminRegistry: {
          entries: [],
          allowed: value => String(value).toLowerCase() === email
        },
        installSignalHandlers: false
      });
      const secondOrigin = `http://127.0.0.1:${second.server.address().port}`;
      const session = {};
      async function secondApi(url, method = "GET", body) {
        const response = await fetch(secondOrigin + url, {
          method,
          headers: {
            "Content-Type": "application/json",
            Origin: secondOrigin,
            ...(session.cookie ? {
              Cookie: session.cookie
            } : {}),
            ...(session.csrf ? {
              "X-CSRF-Token": session.csrf
            } : {})
          },
          ...(body === undefined ? {} : {
            body: JSON.stringify(body)
          })
        });
        const cookie = response.headers.get("set-cookie");
        if (cookie) session.cookie = cookie.split(";")[0];
        const data = await response.json();
        if (data.csrfToken) session.csrf = data.csrfToken;
        return {
          status: response.status,
          data
        };
      }
      try {
        assert.equal((await secondApi("/api/auth/login", "POST", {
          email,
          password
        })).status, 200);
        assert.equal((await api("/api/session", session)).data.authenticated, true);
        const health = await secondApi("/api/health");
        assert.equal(health.data.database, "supabase-postgres");
        assert.equal(health.data.centralized, true);
        assert.equal(health.data.cloudConnected, true);
        const sharedTeachers = (await secondApi("/api/teachers")).data.document.teachers;
        assert.equal(sharedTeachers.find(item => item.id === teacher.id).code, teacher.code);
        const current = (await api("/api/state", admin)).data;
        const results = await Promise.all([api("/api/state", admin, "PUT", {
          expectedRevision: current.revision,
          state: {
            ...current.state,
            alunotecSchoolYear: "2027"
          }
        }), secondApi("/api/state", "PUT", {
          expectedRevision: current.revision,
          state: {
            ...current.state,
            alunotecSchoolYear: "2028"
          }
        })]);
        assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
        const firstView = (await api("/api/state", admin)).data;
        const secondView = (await secondApi("/api/state")).data;
        assert.equal(firstView.revision, current.revision + 1);
        assert.deepEqual(firstView, secondView);
        assert.equal((await secondApi("/api/auth/logout", "POST", {})).status, 200);
        assert.equal((await api("/api/session", session)).data.authenticated, false);
      } finally {
        await second.close();
      }
    });
  }
  if (mode === "postgres") {
    test("Recuperação central conserva tentativas inválidas e permite um único uso concorrente", async () => {
      const {
        createRecovery
      } = require(path.join(ROOT, "backend/recovery.js"));
      const delivered = [];
      const recovery = createRecovery({
        db: centralDatabase,
        secret: postgresFixture.secret,
        mailer: {
          enabled: true,
          send: async message => {
            delivered.push(message);
          }
        }
      });
      const first = await recovery.issue(email);
      const firstCode = delivered.at(-1).text.match(/é: (\d{6})/)[1];
      const wrongCode = firstCode === "000000" ? "999999" : "000000";
      const password = "nova-senha-ficticia-central";
      for (let attempt = 0; attempt < 5; attempt++) {
        assert.equal((await api("/api/auth/reset-password", {}, "POST", {
          email: email,
          challengeId: first.challengeId,
          code: wrongCode,
          password
        })).status, 400);
      }
      assert.equal((await centralDatabase.prepare("SELECT attempts FROM password_recovery WHERE id=?").get(first.challengeId)).attempts, 5);
      assert.equal((await api("/api/auth/reset-password", {}, "POST", {
        email: email,
        challengeId: first.challengeId,
        code: firstCode,
        password
      })).status, 400);
      const next = await recovery.issue(email);
      const code = delivered.at(-1).text.match(/é: (\d{6})/)[1];
      const results = await Promise.all([0, 1].map(() => api("/api/auth/reset-password", {}, "POST", {
        email: email,
        challengeId: next.challengeId,
        code,
        password
      })));
      assert.deepEqual(results.map(result => result.status).sort(), [200, 400]);
      assert.equal((await api("/api/auth/login", {}, "POST", {
        email: email,
        password
      })).status, 200);
    });
  }
}
module.exports = {
  registerRuntimeTests
};
