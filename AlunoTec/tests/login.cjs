/* Verifica as ações reais dos scripts em um DOM controlado, sem autenticação fictícia. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const scripts = ['shared/access.js', 'login/login.js', 'login/teacher-login.js', 'login/recovery.js'];
// O login agora delega ao servidor; o teste não lê credenciais de produção.
const adminEmail = 'administrador-teste@example.invalid';
const flush = () => new Promise(resolve => setImmediate(resolve));
function setup({
  external = false,
  registeredAccounts = false,
  teacherEnabled = false,
  teacherLogin,
  recoverySend,
  recoveryReset
} = {}) {
  const elements = new Map();
  const documentEvents = new Map();
  const windowEvents = new Map();
  const values = new Map();
  const calls = [];
  let focused = '';
  class Element {
    constructor(id) {
      this.id = id;
      this.value = '';
      this.textContent = '';
      this.disabled = false;
      this.hidden = true;
      this.open = false;
      this.checked = false;
      this.type = id.toLowerCase().includes('password') ? 'password' : 'text';
      this.attributes = new Map();
      this.events = new Map();
      this.dataset = {};
      const classes = new Set();
      this.classList = {
        add: name => classes.add(name),
        remove: name => classes.delete(name),
        contains: name => classes.has(name),
        toggle: (name, force) => force ? classes.add(name) : classes.delete(name)
      };
    }
    addEventListener(name, callback) {
      if (!this.events.has(name)) this.events.set(name, []);
      this.events.get(name).push(callback);
    }
    setAttribute(name, value) {
      this.attributes.set(name, String(value));
    }
    getAttribute(name) {
      return this.attributes.get(name);
    }
    focus() {
      focused = this.id;
    }
    reportValidity() {
      return true;
    }
    reset() {}
    showModal() {
      this.open = true;
    }
    close() {
      this.open = false;
      this.emit('close');
    }
    getBoundingClientRect() {
      return {
        left: 10,
        top: 10,
        right: 400,
        bottom: 400
      };
    }
    async emit(name, details = {}) {
      const event = {
        target: this,
        defaultPrevented: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
        stopImmediatePropagation() {},
        ...details
      };
      for (const callback of this.events.get(name) || []) await callback(event);
      return event;
    }
    async click() {
      if (!this.disabled) await this.emit('click');
    }
  }
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) {
    elements.set(match[1], new Element(match[1]));
  }
  const get = id => elements.get(id) || null;
  const rememberEvent = (events, name, callback) => {
    if (!events.has(name)) events.set(name, []);
    events.get(name).push(callback);
  };
  const document = {
    currentScript: {
      src: 'https://school.example/shared/access.js'
    },
    body: new Element('body'),
    getElementById: get,
    querySelectorAll: () => [],
    querySelector: () => null,
    addEventListener: (name, callback) => rememberEvent(documentEvents, name, callback)
  };
  const location = {
    href: 'https://school.example/index.html'
  };
  const sessionStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
  const window = {
    AlunoTecTeacherService: {
      enabled: teacherEnabled
    },
    addEventListener: (name, callback) => rememberEvent(windowEvents, name, callback)
  };
  if (external) {
    window.AlunoTecAuth = {
      requiresRegisteredAccounts: registeredAccounts,
      login: async payload => calls.push({
        type: 'login',
        payload
      }),
      institutionalLogin: async payload => calls.push({
        type: 'institution',
        payload
      }),
      guestLogin: async payload => calls.push({
        type: 'guest',
        payload
      }),
      forgotPassword: async payload => {
        calls.push({
          type: 'recovery',
          payload
        });
        return recoverySend ? recoverySend(payload) : {
          accepted: true,
          delivery: 'email_code',
          challengeId: 'desafio-controlado-do-servico'
        };
      },
      resetPassword: async payload => {
        calls.push({
          type: 'reset',
          payload
        });
        return recoveryReset ? recoveryReset(payload) : {
          changed: true
        };
      },
      teacherLogin: teacherLogin || (async payload => {
        calls.push({
          type: 'teacher',
          payload
        });
        return {
          authenticated: true,
          role: 'PROFESSOR',
          profile: {
            id: 'prof-teste',
            name: 'Professor de teste'
          },
          institutionId: 'escola-teste'
        };
      })
    };
  }
  const navigator = {
    onLine: true
  };
  const context = vm.createContext({
    document,
    window,
    navigator,
    location,
    sessionStorage,
    URL,
    Map,
    Date,
    Error,
    setTimeout: callback => callback()
  });
  for (const file of scripts) {
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, {
      filename: file
    });
  }
  for (const callback of documentEvents.get('DOMContentLoaded') || []) callback();
  return {
    get,
    documentEvents,
    windowEvents,
    calls,
    values,
    location,
    navigator,
    focused: () => focused
  };
}
(async () => {
  const local = setup();
  assert.equal(local.get('loginButtonText').textContent, 'Entrar no AlunoTec');
  assert.equal(local.get('loginButton').disabled, true);
  assert.equal(local.get('institutionalLogin').disabled, true);
  assert.equal(local.get('localAccessNotice').hidden, false);
  assert.equal(local.get('localLogin').hidden, false);
  await local.get('guestLogin').click();
  await flush();
  assert.equal(JSON.parse(local.values.get('alunotecSession')).role, 'CONVIDADO');
  assert.equal(local.get('loginButton').disabled, true);
  assert.equal(local.get('institutionalLogin').disabled, true);
  assert.equal(local.get('forgotPassword').disabled, false);
  assert.equal(local.get('guestLogin').disabled, false);
  await local.get('localLogin').click();
  assert.equal(JSON.parse(local.values.get('alunotecSession')).role, 'LOCAL');
  console.log('PASS Entradas locais e convidado preservam os bloqueios das contas não configuradas.');
  const registered = setup({
    external: true,
    registeredAccounts: true
  });
  assert.equal(registered.get('localLogin').hidden, true);
  await registered.get('localLogin').click();
  assert.equal(registered.values.size, 0);
  console.log('PASS O modo central mantém oculta a entrada local sem liberar outro acesso.');
  const unavailable = setup();
  await unavailable.get('teacherLoginOpen').click();
  assert.equal(unavailable.get('teacherLoginDialog').open, true);
  assert.equal(unavailable.focused(), 'teacherLoginCode');
  unavailable.get('teacherLoginCode').value = '1234';
  await unavailable.get('teacherLoginForm').emit('submit');
  assert.match(unavailable.get('teacherLoginError').textContent, /5 dígitos/);
  unavailable.get('teacherLoginCode').value = '12345';
  await unavailable.get('teacherLoginCode').emit('input');
  assert.equal(unavailable.get('teacherLoginError').hidden, true);
  await unavailable.get('teacherLoginForm').emit('submit');
  assert.match(unavailable.get('teacherLoginError').textContent, /servidor/);
  assert.equal(unavailable.calls.length, 0);
  assert.equal(unavailable.values.size, 0);
  await unavailable.get('teacherLoginClose').click();
  assert.equal(unavailable.get('teacherLoginCode').value, '');
  assert.equal(unavailable.focused(), 'teacherLoginOpen');
  console.log('PASS Acesso docente exige o código individual; sem servidor, não simula autenticação.');
  const online = setup({
    external: true,
    teacherEnabled: true
  });
  assert.equal(online.get('loginButton').disabled, false);
  await online.get('togglePassword').click();
  assert.equal(online.get('password').type, 'text');
  assert.equal(online.get('eyeIcon').getAttribute('href'), '#icon-eye-off');
  await online.get('togglePassword').click();
  assert.equal(online.get('password').type, 'password');
  online.get('email').value = adminEmail;
  online.get('password').value = 'senha-de-teste';
  await online.get('loginForm').emit('submit');
  await flush();
  assert.equal(online.calls[0].type, 'login');
  assert.equal(online.calls[0].payload.requestedRole, undefined);
  assert.equal(online.get('loginButtonText').textContent, 'Entrar no AlunoTec');
  await online.get('institutionalLogin').click();
  assert.equal(online.get('institutionalModal').classList.contains('active'), true);
  online.get('institutionalEmail').value = '12345678';
  online.get('institutionalPassword').value = '12345';
  await online.get('institutionalForm').emit('submit');
  assert.equal(online.calls.at(-1).type, 'institution');
  await online.get('closeInstitutionalModal').click();
  assert.equal(online.get('institutionalModal').classList.contains('active'), false);
  console.log('PASS Senha, envio principal e formulário institucional reutilizam os métodos existentes.');
  await online.get('teacherLoginOpen').click();
  online.get('teacherLoginCode').value = '1234';
  await online.get('teacherLoginForm').emit('submit');
  assert.equal(online.calls.some(call => call.type === 'teacher'), false);
  online.get('teacherLoginCode').value = '12345';
  await online.get('teacherLoginForm').emit('submit');
  assert.equal(online.calls.at(-1).payload.code, '12345');
  assert.equal(online.location.href, 'https://school.example/professores/area.html?secao=inicio');
  assert.equal(JSON.parse(online.values.get('alunotecSession')).role, 'PROFESSOR');
  assert.doesNotMatch(online.values.get('alunotecSession'), /senha-docente-ficticia/);
  assert.equal(online.get('teacherLoginCode').value, '');
  console.log('PASS Professor entra por código cadastrado e não o guarda na sessão do navegador.');
  const denied = setup({
    external: true,
    teacherEnabled: true,
    teacherLogin: async () => {
      throw new Error('Acesso negado pelo serviço');
    }
  });
  await denied.get('teacherLoginOpen').click();
  denied.get('teacherLoginCode').value = '12345';
  await denied.get('teacherLoginForm').emit('submit');
  assert.equal(denied.get('teacherLoginError').textContent, 'Acesso negado pelo serviço');
  assert.equal(denied.location.href, 'https://school.example/index.html');
  assert.equal(denied.values.size, 0);
  console.log('PASS Recusa do serviço não cria sessão nem libera a área do professor.');
  online.navigator.onLine = false;
  for (const callback of online.windowEvents.get('offline') || []) callback();
  assert.equal(online.get('connectionStatus').classList.contains('offline'), true);
  assert.match(online.get('connectionText').textContent, /^Offline/);
  console.log('PASS Indicador de conexão reflete o estado offline.');
  const pending = setup();
  assert.equal(pending.get('forgotPassword').disabled, false);
  await pending.get('forgotPassword').click();
  assert.equal(pending.get('passwordRecoveryDialog').open, true);
  assert.equal(pending.get('requestRecoveryCode').disabled, true);
  assert.equal(pending.get('passwordRecoveryAvailability').hidden, false);
  assert.equal(pending.get('loginButton').disabled, true);
  assert.equal(pending.get('institutionalLogin').disabled, true);
  await pending.get('closePasswordRecovery').click();
  assert.equal(pending.get('passwordRecoveryDialog').open, false);
  console.log('PASS A recuperação abre sem serviço configurado e mantém o envio e as contas bloqueados.');
  const recovered = setup({
    external: true
  });
  await recovered.get('forgotPassword').click();
  recovered.get('recoveryEmail').value = 'Conta@Escola.Example';
  await recovered.get('requestRecoveryForm').emit('submit');
  assert.equal(recovered.calls.at(-1).payload.email, 'conta@escola.example');
  assert.equal(recovered.calls.at(-1).payload.delivery, 'email_code');
  assert.equal(recovered.get('resetPasswordForm').hidden, false);
  recovered.get('recoveryCode').value = '000123';
  recovered.get('recoveryNewPassword').value = 'nova-senha-de-teste';
  recovered.get('recoveryConfirmPassword').value = 'outra-senha-de-teste';
  await recovered.get('resetPasswordForm').emit('submit');
  assert.equal(recovered.calls.some(call => call.type === 'reset'), false);
  recovered.get('recoveryConfirmPassword').value = 'nova-senha-de-teste';
  await recovered.get('resetPasswordForm').emit('submit');
  assert.equal(recovered.calls.at(-1).payload.challengeId, 'desafio-controlado-do-servico');
  assert.equal(recovered.calls.at(-1).payload.code, '000123');
  assert.equal(recovered.get('passwordRecoverySuccess').hidden, false);
  assert.equal(recovered.get('recoveryCode').value, '');
  assert.equal(recovered.get('recoveryNewPassword').value, '');
  assert.equal(recovered.values.size, 0);
  console.log('PASS Código com zeros e nova senha são enviados ao serviço, sem criar sessão local.');
  const unconfirmed = setup({
    external: true,
    recoverySend: async () => ({
      accepted: true,
      delivery: 'link'
    })
  });
  await unconfirmed.get('forgotPassword').click();
  unconfirmed.get('recoveryEmail').value = 'conta@escola.example';
  await unconfirmed.get('requestRecoveryForm').emit('submit');
  assert.equal(unconfirmed.get('resetPasswordForm').hidden, true);
  assert.equal(unconfirmed.get('passwordRecoveryError').hidden, false);
  console.log('PASS Uma resposta que não confirma o código por e-mail não avança a recuperação.');
  const expired = setup({
    external: true,
    recoveryReset: async () => {
      throw new Error('Código inválido ou expirado.');
    }
  });
  await expired.get('forgotPassword').click();
  expired.get('recoveryEmail').value = 'conta@escola.example';
  await expired.get('requestRecoveryForm').emit('submit');
  expired.get('recoveryCode').value = '123456';
  expired.get('recoveryNewPassword').value = 'nova-senha-de-teste';
  expired.get('recoveryConfirmPassword').value = 'nova-senha-de-teste';
  await expired.get('resetPasswordForm').emit('submit');
  assert.equal(expired.get('passwordRecoverySuccess').hidden, true);
  assert.equal(expired.get('passwordRecoveryError').textContent, 'Código inválido ou expirado.');
  assert.equal(expired.values.size, 0);
  await expired.get('closePasswordRecovery').click();
  assert.equal(expired.get('recoveryCode').value, '');
  assert.equal(expired.get('recoveryNewPassword').value, '');
  console.log('PASS Recusa do serviço não confirma a troca; fechar limpa o código e a senha.');
  let resolveRequest;
  const deferred = new Promise(resolve => {
    resolveRequest = resolve;
  });
  const closed = setup({
    external: true,
    recoverySend: () => deferred
  });
  await closed.get('forgotPassword').click();
  closed.get('recoveryEmail').value = 'conta@escola.example';
  const sending = closed.get('requestRecoveryForm').emit('submit');
  await flush();
  await closed.get('closePasswordRecovery').click();
  resolveRequest({
    accepted: true,
    delivery: 'email_code',
    challengeId: 'resposta-tardia'
  });
  await sending;
  assert.equal(closed.get('passwordRecoveryDialog').open, false);
  await closed.get('forgotPassword').click();
  assert.equal(closed.get('resetPasswordForm').hidden, true);
  assert.equal(closed.get('recoveryEmail').value, '');
  console.log('PASS Resposta atrasada não reabre uma recuperação fechada.');
  const restarted = setup({
    external: true
  });
  await restarted.get('forgotPassword').click();
  restarted.get('recoveryEmail').value = 'conta@escola.example';
  await restarted.get('requestRecoveryForm').emit('submit');
  restarted.get('recoveryCode').value = '123456';
  restarted.get('recoveryNewPassword').value = 'nova-senha-de-teste';
  restarted.get('recoveryConfirmPassword').value = 'nova-senha-de-teste';
  await restarted.get('changeRecoveryEmail').click();
  assert.equal(restarted.get('requestRecoveryForm').hidden, false);
  assert.equal(restarted.get('recoveryCode').value, '');
  await restarted.get('resetPasswordForm').emit('submit');
  assert.equal(restarted.calls.some(call => call.type === 'reset'), false);
  console.log('PASS Solicitar outro código descarta o desafio anterior no navegador.');
  console.log('12 verificações do login e da recuperação aprovadas.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
