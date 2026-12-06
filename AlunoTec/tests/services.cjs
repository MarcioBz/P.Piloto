/* Serviços reais sobre SQLite descartável e transportes controlados.
   Nenhuma conta, mensagem ou projeto real do usuário é acessado. */
const {
  test
} = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const {
  DatabaseSync
} = require("node:sqlite");
const {
  EventEmitter
} = require("node:events");
const {
  createAccounts
} = require("../backend/accounts.js");
const {
  createRecovery
} = require("../backend/recovery.js");
const {
  createAudit,
  changes
} = require("../backend/audit.js");
const {
  createMailer
} = require("../backend/mailer.js");
const {
  createSupabase
} = require("../backend/supabase.js");
const {
  createServices
} = require("../backend/services.js");
const {
  readAdminRegistry
} = require("../backend/admin-registry.js");
const {
  updateEnv,
  isPrivateSupabaseKey
} = require("../backend/configure.js");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
function database() {
  const db = new DatabaseSync(":memory:");
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE institutions(id TEXT PRIMARY KEY);
    CREATE TABLE teachers(id TEXT PRIMARY KEY,status TEXT,assignments TEXT);
    CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT UNIQUE COLLATE NOCASE,password_hash TEXT NOT NULL,password_salt TEXT NOT NULL,role TEXT,created_at TEXT);
    CREATE TABLE sessions(user_id TEXT,teacher_id TEXT);
    CREATE TABLE app_state(scope_key TEXT PRIMARY KEY,revision INTEGER,payload TEXT,updated_at TEXT);
    INSERT INTO institutions VALUES('escola');
    INSERT INTO teachers VALUES('prof','active','{"2026":{"2":["eletiva"]}}');`);
  return db;
}
async function recovery() {
  const db = database();
  const accounts = createAccounts(db);
  const sent = [];
  const mailer = {
    enabled: true,
    send: async message => {
      sent.push(message);
    }
  };
  let clock = 1800000000000;
  const api = createRecovery({
    db,
    mailer,
    secret: "segredo-apenas-do-teste",
    now: () => clock
  });
  const user = await accounts.save({
    name: "Professor de teste",
    email: "prof@example.invalid",
    role: "PROFESSOR",
    teacherId: "prof",
    institutionId: "escola"
  });
  return {
    db,
    accounts,
    sent,
    api,
    user,
    mailer,
    code: () => sent.at(-1).text.match(/é: (\d{6})/)[1],
    advance: ms => {
      clock += ms;
    }
  };
}
test("E-mails individuais não se duplicam e criar uma conta não inventa senha conhecida", async () => {
  const ui = await recovery();
  const row = ui.db.prepare("SELECT * FROM users WHERE id=?").get(ui.user.id);
  assert.equal(row.password_ready, 0);
  assert.equal(row.password_hash.length, 128);
  await assert.rejects(async () => await ui.accounts.save({
    name: "Outra pessoa",
    email: "PROF@example.invalid",
    role: "AGENTE_EDUCACIONAL",
    institutionId: "escola"
  }), /já pertence/);
  ui.db.close();
});
test("Recuperação envia seis dígitos, guarda somente hash, troca senha e revoga as sessões certas", async () => {
  const ui = await recovery();
  ui.db.prepare("INSERT INTO sessions VALUES(?,?)").run(ui.user.id, "prof");
  ui.db.prepare("INSERT INTO sessions VALUES(NULL,?)").run("prof");
  ui.db.prepare("INSERT INTO sessions VALUES(?,NULL)").run("outra-conta");
  const requested = await ui.api.issue("prof@example.invalid");
  assert.deepEqual(Object.keys(requested).sort(), ["accepted", "challengeId", "delivery"]);
  const code = ui.code();
  assert.match(code, /^\d{6}$/);
  const challenge = ui.db.prepare("SELECT * FROM password_recovery").get();
  assert.notEqual(challenge.code_hash, code);
  assert.doesNotMatch(JSON.stringify(requested), new RegExp(code));
  const result = await ui.api.reset({
    email: "prof@example.invalid",
    challengeId: requested.challengeId,
    code,
    password: "senha-nova-ficticia"
  });
  assert.equal(result.changed, true);
  const user = ui.db.prepare("SELECT * FROM users WHERE id=?").get(ui.user.id);
  assert.equal(user.password_ready, 1);
  assert.equal(crypto.scryptSync("senha-nova-ficticia", user.password_salt, 64).toString("hex"), user.password_hash);
  assert.equal(ui.db.prepare("SELECT COUNT(*) AS n FROM sessions").get().n, 1);
  await assert.rejects(async () => await ui.api.reset({
    email: user.email,
    challengeId: requested.challengeId,
    code,
    password: "outra-senha-ficticia"
  }), /já utilizado/);
  ui.db.close();
});
test("Código vence, limita tentativas e não revela endereço inexistente", async () => {
  const ui = await recovery();
  const missing = await ui.api.issue("nao-existe@example.invalid");
  assert.equal(missing.accepted, true);
  assert.equal(ui.sent.length, 0);
  const request = await ui.api.issue("prof@example.invalid");
  const code = ui.code();
  for (let i = 0; i < 5; i++) await assert.rejects(async () => await ui.api.reset({
    email: "prof@example.invalid",
    challengeId: request.challengeId,
    code: code === "999999" ? "888888" : "999999",
    password: "senha-ficticia-longa"
  }), /inválido/);
  await assert.rejects(async () => await ui.api.reset({
    email: "prof@example.invalid",
    challengeId: request.challengeId,
    code,
    password: "senha-ficticia-longa"
  }), /inválido/);
  const second = await ui.api.issue("prof@example.invalid");
  const secondCode = ui.code();
  ui.advance(10 * 60 * 1000 + 1);
  await assert.rejects(async () => await ui.api.reset({
    email: "prof@example.invalid",
    challengeId: second.challengeId,
    code: secondCode,
    password: "senha-ficticia-longa"
  }), /expirado/);
  ui.db.close();
});
test("Falha de Gmail invalida o desafio e o serviço desconfigurado não simula envio", async () => {
  const ui = await recovery();
  ui.mailer.send = async () => {
    throw new Error("Falha fictícia de entrega");
  };
  await assert.rejects(ui.api.issue("prof@example.invalid"), /Falha fictícia/);
  assert.ok(ui.db.prepare("SELECT consumed_at FROM password_recovery").get().consumed_at);
  ui.mailer.enabled = false;
  await assert.rejects(ui.api.issue("prof@example.invalid"), /Gmail/);
  ui.db.close();
});
test("SMTP usa TLS validado e considera envio confirmado só após o DATA ser aceito", async () => {
  const writes = [];
  let tlsOptions;
  class Socket extends EventEmitter {
    setEncoding() {}
    setTimeout() {}
    end() {}
    destroy() {}
    write(value) {
      writes.push(value);
      const reply = value.startsWith("EHLO") ? "250-falso\r\n250 AUTH PLAIN\r\n" : value.startsWith("AUTH PLAIN") ? "235 Autenticado\r\n" : value === "DATA\r\n" ? "354 Envie\r\n" : "250 Aceito\r\n";
      queueMicrotask(() => this.emit("data", reply));
    }
  }
  const mailer = createMailer({
    GMAIL_USER: "remetente@example.invalid",
    GMAIL_APP_PASSWORD: "senha-de-app-ficticia"
  }, options => {
    tlsOptions = options;
    const socket = new Socket();
    queueMicrotask(() => socket.emit("data", "220 SMTP de teste\r\n"));
    return socket;
  });
  assert.equal((await mailer.send({
    to: "destino@example.invalid",
    subject: "Teste de recuperação",
    text: "Código fictício: 000123"
  })).accepted, true);
  assert.equal(tlsOptions.host, "smtp.gmail.com");
  assert.equal(tlsOptions.port, 465);
  assert.equal(tlsOptions.rejectUnauthorized, true);
  assert.ok(writes.some(line => line.includes("Content-Transfer-Encoding: base64")));
  assert.equal(mailer.status().lastError, "");
  await assert.rejects(mailer.send({
    to: "destino@example.invalid\r\nBcc: outro",
    subject: "Teste",
    text: "x"
  }), /inválido/);
});
test("Auditoria identifica o autor confirmado e a leitura é individual, sem apagar avisos dos outros", async () => {
  const db = database();
  const audit = createAudit(db);
  const admin = {
    id: "admin",
    role: "ADMINISTRADOR",
    account_name: "Márcio",
    email: "marcio@example.invalid",
    scope_key: "school:escola"
  };
  const agent = {
    id: "agente",
    role: "AGENTE_EDUCACIONAL",
    scope_key: "school:escola"
  };
  const teacher = {
    id: "prof",
    role: "PROFESSOR",
    scope_key: "school:escola"
  };
  const other = {
    ...teacher,
    id: "outro"
  };
  const event = await audit.append(admin, {
    action: "student.moved",
    message: "remanejou um aluno para Robótica.",
    classIds: ["eletiva"],
    visibility: "classes"
  });
  const personal = await audit.list(teacher);
  assert.match(personal[0].message, /^Márcio, administrador, remanejou/);
  assert.equal(personal[0].actor.email, "marcio@example.invalid");
  assert.equal((await audit.list(other)).length, 0);
  await audit.receipt(teacher, [event.id], true);
  assert.equal((await audit.list(teacher)).length, 0);
  assert.equal((await audit.list(agent))[0].read, false);
  assert.equal((await audit.list(admin))[0].read, false);
  assert.equal((await audit.list({
    ...agent,
    scope_key: "school:outra"
  })).length, 0);
  db.close();
});
test("Remanejamento é derivado do cadastro e ignora mensagens e autores forjados no navegador", () => {
  const before = {
    alunotec_turmas_v2: JSON.stringify({
      base: [{
        id: "a",
        name: "Turma A",
        students: [{
          id: "aluno",
          name: "Aluno fictício"
        }]
      }, {
        id: "b",
        name: "Turma B",
        students: []
      }],
      electives: []
    })
  };
  const after = JSON.parse(JSON.stringify(before));
  const catalog = JSON.parse(after.alunotec_turmas_v2);
  catalog.base[1].students.push(catalog.base[0].students.pop());
  after.alunotec_turmas_v2 = JSON.stringify(catalog);
  after.alunotec_turmas_activity_v1 = JSON.stringify([{
    message: "Outra pessoa alterou",
    actor: "Autor falso"
  }]);
  const events = changes(before, after);
  assert.equal(events.length, 1);
  assert.equal(events[0].action, "student.moved");
  assert.match(events[0].message, /de Turma A para Turma B/);
  assert.doesNotMatch(JSON.stringify(events), /Autor falso|Outra pessoa/);
});
test("Supabase usa chave só no servidor e CAS recusa revisões concorrentes", async () => {
  const calls = [];
  const cloud = createSupabase({
    SUPABASE_URL: "https://projeto-ficticio.supabase.co",
    SUPABASE_SECRET_KEY: "sb_secret_apenas_teste"
  }, async (url, options) => {
    calls.push({
      url,
      options
    });
    return {
      ok: false,
      status: 409,
      json: async () => ({
        code: "40001"
      })
    };
  });
  await assert.rejects(cloud.write("school:escola", 3, {
    alunotec_turmas_v2: "{}"
  }), error => error.status === 409);
  assert.match(calls[0].url, /\/rpc\/alunotec_write_state$/);
  assert.equal(JSON.parse(calls[0].options.body).p_expected_revision, 3);
  assert.equal(calls[0].options.headers.apikey, "sb_secret_apenas_teste");
  assert.equal(calls[0].options.redirect, "error");
  assert.doesNotMatch(JSON.stringify(cloud.status()), /sb_secret/);
  const disabled = createSupabase({});
  assert.equal(disabled.configured, false);
  await assert.rejects(disabled.read("school:escola"), /Configure/);
});
test("Senha inicial é enviada só à conta registrada, vence em 24 horas e exige troca", async () => {
  const db = database();
  const sent = [];
  const services = createServices({
    db,
    secret: "segredo-teste",
    env: {},
    adminRegistry: {
      allowed: () => true
    },
    mailerOverride: {
      enabled: true,
      send: async item => {
        sent.push(item);
      }
    }
  });
  const account = await services.accounts.save({
    name: "Conta autorizada",
    email: "autorizada@example.invalid",
    role: "AGENTE_EDUCACIONAL",
    institutionId: "escola"
  });
  assert.equal((await services.inviteAccount(account.id)).status, "sent");
  assert.equal(sent[0].to, "autorizada@example.invalid");
  const password = sent[0].text.match(/Senha inicial: ([^\s]+)/)[1];
  assert.ok(password.length >= 20);
  const row = await db.prepare("SELECT * FROM users WHERE id=?").get(account.id);
  assert.notEqual(row.password_hash, password);
  assert.equal(row.must_change_password, 1);
  assert.equal(row.password_ready, 1);
  assert.ok(row.temporary_expires_at > Date.now() + 23 * 60 * 60 * 1000);
  assert.equal(crypto.scryptSync(password, row.password_salt, 64).toString("hex"), row.password_hash);
  assert.equal((await services.inviteAccount("id-inexistente")).status, "pending");
  assert.equal(sent.length, 1);
  services.close();
  db.close();
});
test("Fila e cópia local são preservadas em falha do Supabase; uma revisão concorrente é recusada", async () => {
  const db = database();
  let remote = null;
  let offline = false;
  const cloud = {
    configured: true,
    events: async () => [],
    sendEvents: async () => [],
    read: async () => remote,
    write: async (scope, expected, payload, events, seed) => {
      if (offline) throw Object.assign(new Error("Supabase fictício offline"), {
        status: 503
      });
      if (expected !== (remote?.revision || 0)) throw Object.assign(new Error("Revisão mudou"), {
        status: 409
      });
      remote = {
        revision: remote ? remote.revision + 1 : seed || 1,
        payload,
        updated_at: new Date().toISOString()
      };
      return remote;
    }
  };
  const services = createServices({
    db,
    secret: "segredo-teste",
    env: {},
    adminRegistry: {
      allowed: () => true
    },
    cloudOverride: cloud
  });
  const session = {
    id: "admin",
    account_name: "Administrador de teste",
    role: "ADMINISTRADOR",
    email: "admin@example.invalid",
    scope_key: "school:escola"
  };
  await services.writeState(session, 0, {
    alunotec_turmas_v2: "{}"
  });
  assert.equal(remote.revision, 1);
  offline = true;
  await assert.rejects(services.writeState(session, 1, {
    alunotec_turmas_v2: '{"base":[]}'
  }), /offline/);
  assert.equal(JSON.parse((await db.prepare("SELECT payload FROM app_state").get()).payload).alunotec_turmas_v2, "{}");
  offline = false;
  const races = await Promise.allSettled([services.writeState(session, 1, {
    alunotec_turmas_v2: '{"base":[]}'
  }), services.writeState(session, 1, {
    alunotec_turmas_v2: '{"electives":[]}'
  })]);
  assert.equal(races.filter(result => result.status === "fulfilled").length, 1);
  assert.equal(races.find(result => result.status === "rejected").reason.status, 409);
  services.close();
  db.close();
});
test("Lista no código identifica os administradores iniciais sem incluir o e-mail legado implicitamente", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "alunotec-registry-"));
  try {
    const file = path.join(directory, "admin-emails.json");
    fs.writeFileSync(file, JSON.stringify({
      administradores: [{
        nome: "Administrador permitido",
        email: "permitido@example.invalid"
      }]
    }));
    const registry = readAdminRegistry(file, "antigo@example.invalid");
    assert.equal(registry.allowed("PERMITIDO@example.invalid"), true);
    assert.equal(registry.allowed("antigo@example.invalid"), false);
    assert.equal(registry.allowed("fora@example.invalid"), false);
    fs.writeFileSync(file, JSON.stringify({
      administradores: [{
        nome: "Inválido",
        email: "sem-email"
      }]
    }));
    assert.throws(() => readAdminRegistry(file), /e-mail válido/);
  } finally {
    fs.rmSync(directory, {
      recursive: true,
      force: true
    });
  }
});
test("Assistente altera somente as conexões escolhidas, preservando configuração e escapes literais", () => {
  const original = '# Configuração preservada\r\nHOST=127.0.0.1\r\nALUNOTEC_ADMIN_PASSWORD="senha-ficticia"\r\nGMAIL_USER="antigo@example.invalid"\r\n';
  const result = updateEnv(original, {
    GMAIL_USER: "novo@example.invalid",
    GMAIL_APP_PASSWORD: "ficticio-$&-literal"
  });
  assert.ok(result.includes('ALUNOTEC_ADMIN_PASSWORD="senha-ficticia"\r\n'));
  assert.ok(result.includes('GMAIL_APP_PASSWORD="ficticio-$&-literal"\r\n'));
  assert.equal((result.match(/GMAIL_USER=/g) || []).length, 1);
  assert.throws(() => updateEnv(original, {
    GMAIL_USER: "x\nHOST=injetado"
  }), /inválida/);
});
test("O configurador recusa a chave pública e aceita os tipos privados atuais e antigos", () => {
  assert.equal(isPrivateSupabaseKey("sb_publishable_" + "x".repeat(32)), false);
  assert.equal(isPrivateSupabaseKey("um caminho de arquivo suficientemente longo"), false);
  assert.equal(isPrivateSupabaseKey("sb_secret_" + "x".repeat(32)), true);
  const jwt = role => "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify({
    role
  })).toString("base64url") + ".assinatura-ficticia";
  assert.equal(isPrivateSupabaseKey(jwt("anon")), false);
  assert.equal(isPrivateSupabaseKey(jwt("service_role")), true);
});
test("O diagnóstico distingue chave recusada, permissão e SQL ausente sem revelar a credencial", async () => {
  const secret = "sb_secret_credencial-ficticia-nunca-exibida";
  for (const [status, code, expected] of [[401, undefined, /recusou a chave de API/], [403, undefined, /não permitiu o acesso/], [404, "PGRST205", /Execute backend\/supabase-schema.sql/]]) {
    const cloud = createSupabase({
      SUPABASE_URL: "https://projeto-ficticio.supabase.co",
      SUPABASE_SECRET_KEY: secret
    }, async () => ({
      ok: false,
      status,
      json: async () => ({
        code,
        message: "Mensagem externa que não deve ser exibida: " + secret
      })
    }));
    await assert.rejects(cloud.read("escopo-de-teste"), expected);
    assert.equal(cloud.status().connected, false);
    assert.equal(cloud.status().lastError.includes(secret), false);
  }
});
