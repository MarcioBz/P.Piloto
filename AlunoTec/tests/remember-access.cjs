/* O e-mail é uma preferência local; senhas ficam fora de storage e backups. */
const {
  test
} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const {
  storageClass
} = require("./helpers/backend-dom.cjs");
const rules = require("../shared/backend-state.js");
function memory(options = {}) {
  const Storage = storageClass();
  const storage = new Storage();
  const saved = [];
  const window = {
    isSecureContext: true,
    PasswordCredential: class {
      constructor(value) {
        Object.assign(this, value);
      }
    }
  };
  const navigator = {
    credentials: {
      store: async value => {
        saved.push(value);
      },
      get: async () => options.credential || null
    }
  };
  const context = {
    window,
    navigator,
    localStorage: options.blocked ? {
      getItem() {
        throw new Error("Bloqueado");
      },
      setItem() {
        throw new Error("Bloqueado");
      },
      removeItem() {
        throw new Error("Bloqueado");
      }
    } : storage
  };
  vm.runInNewContext(fs.readFileSync(require.resolve("../login/remember-access.js"), "utf8"), context);
  return {
    api: window.AlunoTecRememberAccess,
    storage,
    saved,
    window
  };
}
test("Lembrar acesso guarda somente o e-mail e usa o gerenciador nativo para a senha", async () => {
  const ui = memory({
    credential: {
      id: "teste@example.invalid",
      password: "senha-ficticia"
    }
  });
  ui.api.save({
    email: "teste@example.invalid",
    password: "senha-ficticia",
    remember: true
  });
  const fields = {
    email: {
      value: ""
    },
    password: {
      value: ""
    },
    remember: {
      checked: false
    }
  };
  assert.equal(ui.api.restore(fields).email, "teste@example.invalid");
  assert.equal(fields.email.value, "teste@example.invalid");
  assert.equal(fields.remember.checked, true);
  assert.equal(ui.saved.length, 1);
  assert.equal(ui.saved[0].password, "senha-ficticia");
  assert.ok(!JSON.stringify(ui.storage).includes("senha-ficticia"));
  assert.deepEqual(rules.snapshot(ui.storage), {});
  await ui.api.autofill(fields, "teste@example.invalid");
  assert.equal(fields.password.value, "senha-ficticia");
  ui.api.save({
    email: "teste@example.invalid",
    password: "senha-ficticia",
    remember: false
  });
  assert.equal(ui.api.read(), null);
  assert.equal(ui.saved.length, 1);
});
test("O preenchimento não usa uma senha de outra conta nem substitui a digitada", async () => {
  for (const [credential, value, expected] of [[{
    id: "outra@example.invalid",
    password: "senha-alheia"
  }, "", ""], [{
    id: "teste@example.invalid",
    password: "senha-salva"
  }, "digitada", "digitada"]]) {
    const ui = memory({
      credential
    });
    const fields = {
      email: {
        value: "teste@example.invalid"
      },
      password: {
        value
      },
      remember: {
        checked: true
      }
    };
    await ui.api.autofill(fields, "teste@example.invalid");
    assert.equal(fields.password.value, expected);
  }
});
test("Navegador sem gerenciador nativo ou armazenamento disponível não impede o login", () => {
  const blocked = memory({
    blocked: true
  });
  assert.doesNotThrow(() => blocked.api.save({
    email: "teste@example.invalid",
    password: "ficticia",
    remember: true
  }));
  assert.equal(blocked.api.restore({}), null);
  const unsupported = memory();
  delete unsupported.window.PasswordCredential;
  unsupported.api.save({
    email: "teste@example.invalid",
    password: "ficticia",
    remember: true
  });
  assert.equal(unsupported.api.read().email, "teste@example.invalid");
  assert.equal(unsupported.saved.length, 0);
});
test("A retomada verifica sessão, perfil e e-mail no servidor antes de abrir o painel", async () => {
  for (const [role, email, authenticated, accepted] of [["ADMINISTRADOR", "teste@example.invalid", true, true], ["SECRETARIA_ESCOLAR", "teste@example.invalid", true, true], ["COORDENADOR", "teste@example.invalid", true, true], ["ADMINISTRADOR", "outro@example.invalid", true, false], ["PROFESSOR", "teste@example.invalid", true, false], ["CONVIDADO", "teste@example.invalid", true, false], ["ADMINISTRADOR", "teste@example.invalid", false, false]]) {
    const Storage = storageClass();
    const queries = [];
    const window = {
      AlunoTecBackendState: rules
    };
    const location = {};
    const context = {
      window,
      document: {
        currentScript: {
          src: "http://127.0.0.1:3000/shared/backend-auth.js"
        }
      },
      URL,
      location,
      localStorage: new Storage(),
      sessionStorage: new Storage(),
      fetch: async path => {
        queries.push(path);
        const data = path === "/api/session" ? {
          authenticated,
          role,
          profile: {
            id: "conta",
            email
          },
          institutionId: "escola",
          scopeKey: "school:escola"
        } : {
          revision: 0,
          state: {}
        };
        return {
          ok: true,
          json: async () => data
        };
      }
    };
    vm.runInNewContext(fs.readFileSync(require.resolve("../shared/backend-auth.js"), "utf8"), context);
    assert.equal(await window.AlunoTecAuth.resume({
      email: "teste@example.invalid"
    }), accepted);
    assert.equal(Boolean(location.href), accepted);
    if (!accepted) assert.deepEqual(queries, ["/api/session"]);
  }
});
