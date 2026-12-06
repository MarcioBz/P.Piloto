/* Cadastro administrativo e remetente independente, com banco e e-mails fictícios. */
const {
  test
} = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const vm = require("node:vm");
const {
  startServer
} = require("../backend/server.js");
const {
  createFixture
} = require("./helpers/postgres-fixture.cjs");
const {
  dom,
  drain
} = require("./helpers/backend-dom.cjs");
function initialRegistry() {
  const emails = ["primeiro@example.invalid", "segundo@example.invalid"];
  return {
    entries: emails.map((email, index) => ({
      email,
      name: "Administrador inicial " + index
    })),
    allowed: email => emails.includes(String(email).toLowerCase())
  };
}
test("Fundadores cadastram administradores; administradores criam institucionais e recuperam o próprio acesso", async () => {
  const fixture = await createFixture();
  const registry = initialRegistry();
  const messages = [];
  const waiting = new Map();
  const sender = "remetente-da-escola@example.invalid";
  const mailer = {
    enabled: true,
    status: () => ({
      configured: true,
      sender
    }),
    async send(message) {
      messages.push(message);
      waiting.get(message.to)?.(message);
    }
  };
  const delivered = email => messages.find(message => message.to === email) || new Promise(resolve => waiting.set(email, resolve));
  const initialPassword = message => message.text.match(/Senha inicial: ([^\n]+)/)[1];
  let app;
  try {
    const salt = crypto.randomBytes(16).toString("hex");
    const legacyPassword = "senha-legada-ficticia";
    await fixture.db.prepare("INSERT INTO users(id,email,password_hash,password_salt,role,created_at,display_name,password_ready) VALUES(?,?,?,?,?,?,?,1)").run("legado", "legado@example.invalid", crypto.scryptSync(legacyPassword, salt, 64).toString("hex"), salt, "ADMINISTRADOR", "data-ficticia", "Legado não autorizado");
    app = await startServer({
      database: fixture.db,
      env: {
        HOST: "127.0.0.1",
        PORT: "0",
        GMAIL_USER: sender
      },
      adminRegistry: registry,
      mailer,
      installSignalHandlers: false
    });
    await Promise.all(registry.entries.map(entry => delivered(entry.email)));
    await fixture.db.check();
    const origin = `http://127.0.0.1:${app.server.address().port}`;
    async function api(route, session = {}, method = "GET", body) {
      const response = await fetch(origin + route, {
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
    async function enter(email, password, session) {
      assert.equal((await api("/api/auth/login", session, "POST", {
        email,
        password
      })).status, 200);
    }
    const first = {};
    const firstEmail = registry.entries[0].email;
    const firstPassword = initialPassword(await delivered(firstEmail));
    await enter(firstEmail, firstPassword, first);
    assert.equal((await api("/api/account/change-password", first, "POST", {
      currentPassword: firstPassword,
      newPassword: "senha-pessoal-primeiro"
    })).status, 200);
    const school = await api("/api/institutions", first, "POST", {
      name: "Escola dos administradores",
      inep: "12345678"
    });
    assert.equal(school.status, 201);
    const thirdEmail = "terceiro@example.invalid";
    const payload = {
      name: "Terceiro administrador",
      email: thirdEmail,
      role: "ADMINISTRADOR"
    };
    assert.equal((await api("/api/accounts", {}, "POST", payload)).status, 401);
    assert.equal((await api("/api/accounts", {
      cookie: first.cookie
    }, "POST", payload)).status, 403);
    assert.equal((await api("/api/accounts", first, "POST", payload)).status, 201);
    const third = await fixture.db.prepare("SELECT * FROM users WHERE email=?").get(thirdEmail);
    assert.equal(third.admin_authorized, 1);
    assert.equal(registry.allowed(thirdEmail), false, "O novo administrador não depende da lista inicial.");
    const thirdSession = {};
    const thirdPassword = initialPassword(await delivered(thirdEmail));
    await enter(thirdEmail, thirdPassword, thirdSession);
    assert.equal((await api("/api/accounts", thirdSession)).status, 403);
    assert.equal((await api("/api/account/change-password", thirdSession, "POST", {
      currentPassword: thirdPassword,
      newPassword: "senha-pessoal-terceiro"
    })).status, 200);
    assert.equal((await api("/api/accounts", thirdSession, "POST", {
      name: "Quarto administrador",
      email: "quarto@example.invalid",
      role: "ADMINISTRADOR"
    })).status, 403);
    assert.equal((await api("/api/accounts", thirdSession, "POST", {
      name: "Agente da escola",
      email: "agente@example.invalid",
      role: "AGENTE_EDUCACIONAL"
    })).status, 201);
    const event = await fixture.db.prepare("SELECT actor_id,actor_email FROM audit_events WHERE action='account.created' AND actor_id=?").get(third.id);
    assert.equal(event.actor_email, thirdEmail);
    assert.equal((await api(`/api/accounts/${third.id}`, thirdSession, "PATCH", {
      ...payload,
      status: "inactive"
    })).status, 403);
    const previousMessages = messages.length;
    const recovery = await api("/api/auth/recovery", {}, "POST", {
      email: thirdEmail
    });
    assert.equal(recovery.status, 200);
    const recoveryMessage = messages[previousMessages];
    assert.equal(recoveryMessage.to, thirdEmail);
    assert.notEqual(recoveryMessage.to, sender);
    const code = recoveryMessage.text.match(/é: (\d{6})/u)[1];
    assert.equal((await api("/api/auth/reset-password", {}, "POST", {
      email: thirdEmail,
      challengeId: recovery.data.challengeId,
      code,
      password: "senha-recuperada-terceiro"
    })).status, 200);
    assert.equal((await api("/api/accounts", thirdSession)).status, 401);
    await enter(thirdEmail, "senha-recuperada-terceiro", thirdSession);

    // Outro backend com um remetente diferente usa os mesmos logins e senhas.
    const hashBeforeSenderChange = (await fixture.db.prepare("SELECT password_hash FROM users WHERE id=?").get(third.id)).password_hash;
    const messagesBeforeRestart = messages.length;
    const other = await startServer({
      database: fixture.otherDatabase(),
      env: {
        HOST: "127.0.0.1",
        PORT: "0",
        GMAIL_USER: "novo-remetente@example.invalid"
      },
      adminRegistry: registry,
      mailer: {
        ...mailer,
        status: () => ({
          configured: true,
          sender: "novo-remetente@example.invalid"
        })
      },
      installSignalHandlers: false
    });
    try {
      const otherOrigin = `http://127.0.0.1:${other.server.address().port}`;
      const shared = await fetch(otherOrigin + "/api/accounts", {
        headers: {
          Cookie: thirdSession.cookie
        }
      });
      assert.equal(shared.status, 200);
      await shared.json();
      assert.equal((await fixture.db.prepare("SELECT password_hash FROM users WHERE id=?").get(third.id)).password_hash, hashBeforeSenderChange);
      assert.equal(messages.length, messagesBeforeRestart);
    } finally {
      await other.close();
    }
    assert.equal((await api("/api/auth/login", {}, "POST", {
      email: "legado@example.invalid",
      password: legacyPassword
    })).status, 401);
    const beforeLegacyRecovery = messages.length;
    assert.equal((await api("/api/auth/recovery", {}, "POST", {
      email: "legado@example.invalid"
    })).status, 200);
    assert.equal(messages.length, beforeLegacyRecovery);
    const list = (await api("/api/accounts", first)).data.accounts;
    assert.equal(list.some(account => account.email === "legado@example.invalid"), false);
    assert.equal(list.some(account => account.email === thirdEmail), true);
    assert.equal((await api("/api/accounts/legado", first, "PATCH", {
      name: "Não promover",
      email: "legado@example.invalid",
      admin_authorized: 1
    })).status, 404);
    assert.equal((await api("/api/auth/login", {}, "POST", {
      email: sender,
      password: "senha-ficticia"
    })).status, 401);
    assert.equal((await api("/api/integrations/status", first)).data.gmail.sender, sender);
    assert.equal((await api(`/api/accounts/${third.id}`, first, "PATCH", {
      ...payload,
      status: "inactive"
    })).status, 200);
    assert.equal((await api("/api/accounts", thirdSession)).status, 401);
    assert.equal((await api("/api/auth/login", {}, "POST", {
      email: thirdEmail,
      password: "senha-recuperada-terceiro"
    })).status, 401);
  } finally {
    if (app) await app.close();
    await fixture.close();
  }
});
test("A atualização de uma estrutura antiga preserva a senha e autoriza somente os administradores iniciais", async () => {
  const fixture = await createFixture();
  let app;
  try {
    await fixture.db.exec("ALTER TABLE users DROP COLUMN admin_authorized");
    const email = initialRegistry().entries[0].email;
    await fixture.db.prepare("INSERT INTO users(id,email,password_hash,password_salt,role,created_at,password_ready) VALUES(?,?,?,?,?,?,1)").run("id-preservado", email, "hash-preservado", "salt-preservado", "ADMINISTRADOR", "data-preservada");
    app = await startServer({
      database: fixture.db,
      env: {
        HOST: "127.0.0.1",
        PORT: "0"
      },
      adminRegistry: initialRegistry(),
      installSignalHandlers: false
    });
    const row = await fixture.db.prepare("SELECT id,password_hash,password_ready,admin_authorized FROM users WHERE email=?").get(email);
    assert.equal(row.id, "id-preservado");
    assert.equal(row.password_hash, "hash-preservado");
    assert.equal(row.password_ready, 1);
    assert.equal(row.admin_authorized, 1);
  } finally {
    if (app) await app.close();
    await fixture.close();
  }
});
test("O formulário real permite escolher Administrativo e envia esse perfil à API", async () => {
  const ui = dom();
  ui.main.innerHTML = fs.readFileSync(require.resolve("../config/backup.html"), "utf8");
  const form = ui.document.getElementById("accountForm");
  form.reset = () => {};
  form.reportValidity = () => true;
  const requests = [];
  ui.window.AlunoTecAccess = {
    session: () => ({
      mode: "server"
    })
  };
  vm.runInNewContext(fs.readFileSync(require.resolve("../config/accounts.js"), "utf8"), {
    window: ui.window,
    document: ui.document,
    confirm: () => true,
    async fetch(url, options = {}) {
      requests.push({
        url,
        options
      });
      const data = url === "/api/session" ? {
        authenticated: true,
        role: "ADMINISTRADOR",
        isFounder: true,
        institutionId: "escola-ficticia",
        csrfToken: "csrf-ficticio"
      } : url === "/api/accounts" ? {
        accounts: []
      } : url === "/api/institutions" ? {
        institutions: [{
          id: "escola-ficticia",
          name: "Escola fictícia"
        }]
      } : {
        supabase: {},
        gmail: {}
      };
      return {
        ok: true,
        json: async () => data
      };
    }
  });
  await drain();
  const option = ui.document.getElementById("accountRole").children.find(item => item.getAttribute("value") === "ADMINISTRADOR");
  assert.equal(option.disabled, false);
  ui.document.getElementById("accountRole").value = "ADMINISTRADOR";
  ui.document.getElementById("accountName").value = "Nova administração";
  ui.document.getElementById("accountEmail").value = "nova@example.invalid";
  ui.document.getElementById("accountStatus").value = "active";
  for (const listener of form.events.get("submit") || []) await listener({
    preventDefault() {}
  });
  const sent = requests.find(request => request.url === "/api/accounts" && request.options.method === "POST");
  assert.equal(JSON.parse(sent.options.body).role, "ADMINISTRADOR");
  assert.equal(JSON.parse(sent.options.body).institutionId, "escola-ficticia");
  assert.equal(sent.options.headers["X-CSRF-Token"], "csrf-ficticio");
});
