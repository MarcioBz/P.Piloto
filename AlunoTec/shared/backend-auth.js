/* Liga os formulários de entrada à sessão autenticada do servidor Node.js. */
(() => {
  "use strict";

  const script = document.currentScript;
  const root = new URL("../", script.src);
  const rules = window.AlunoTecBackendState;
  const dataKey = rules.isSharedKey;

  /** Faz uma chamada autenticada à API e apresenta a mensagem segura do servidor. */
  async function request(path, options = {}) {
    const response = await fetch(path, {
      credentials: "same-origin",
      cache: "no-store",
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || "O servidor não concluiu o acesso.");
    return result;
  }

  /** Abre a página inicial para o papel recebido na autenticação. */
  async function enter(result, target) {
    let session = await request("/api/session");
    if (session.passwordChangeRequired) session = await window.AlunoTecPasswordChange.complete(session);
    const profile = session.profile || result.user || {};
    sessionStorage.setItem("alunotecSession", JSON.stringify({
      mode: "server",
      role: session.role,
      isFounder: session.isFounder === true,
      name: profile.name || profile.email || "Usuário",
      profile,
      institutionId: session.institutionId || null,
      startedAt: new Date().toISOString()
    }));
    if (session.role === "PROFESSOR") {
      location.href = new URL("professores/area.html?secao=inicio", root).href;
      return;
    }
    if (session.role === "CONVIDADO") {
      // A página de visita só usa a projeção pública da API; não lê o cache escolar.
      location.href = new URL("visitante/index.html", root).href;
      return;
    }
    const scope = rules.scopeFor(session);
    const previousScope = sessionStorage.getItem("alunotec_active_scope");
    const remote = await request("/api/state");
    const schoolAccount = session.role !== "ADMINISTRADOR";
    let synchronize = remote.revision === 0 && (!previousScope || previousScope === scope);
    if (schoolAccount) {
      // Contas escolares sempre recebem a cópia da própria instituição.
      // Um cache de outra escola nunca é reaproveitado após o login.
      rules.replaceState(localStorage, remote.state);
      synchronize = true;
    }
    if (!schoolAccount && remote.revision > 0 && confirm("Deseja carregar os dados da escola neste dispositivo? Os cadastros locais serão substituídos. Nome, foto e preferências pessoais serão mantidos.")) {
      rules.replaceState(localStorage, remote.state);
      synchronize = true;
    }
    // Uma troca de escola não apaga nem envia silenciosamente o cache anterior.
    const user = session.user || profile;
    sessionStorage.setItem(rules.metadataKey(user, scope, "revision"), String(remote.revision));
    sessionStorage.setItem(rules.metadataKey(user, scope, "sync"), String(synchronize));
    sessionStorage.setItem("alunotec_active_scope", String(scope));
    location.href = new URL(target, root).href;
  }

  /** Autentica a conta administrativa pelo e-mail e senha cadastrados no backend. */
  async function login({
    email,
    password,
    remember = false
  }) {
    const result = await request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email,
        password,
        remember
      })
    });
    await enter(result, "admin/dashboard.html");
  }

  /** Valida o INEP e o código que a administração gerou no cadastro da escola. */
  async function institutionalLogin({
    inep,
    code
  }) {
    const result = await request("/api/institution/login", {
      method: "POST",
      body: JSON.stringify({
        inep,
        code
      })
    });
    await enter(result, "admin/dashboard.html");
  }

  /** Valida o código individual do professor e abre a área de trabalho vinculada. */
  async function teacherLogin(code) {
    const result = await request("/api/teacher/login", {
      method: "POST",
      body: JSON.stringify({
        code
      })
    });
    await enter(result, "professores/area.html");
    return result;
  }

  /** Cada visitante escolhe uma escola antes de receber uma sessão somente de consulta. */
  async function guestLogin(payload = {}) {
    if (!payload.institutionId) {
      await window.AlunoTecGuest.open();
      return;
    }
    const result = await request("/api/guest/login", {
      method: "POST",
      body: JSON.stringify({
        institutionId: payload.institutionId
      })
    });
    await enter(result, "visitante/index.html");
  }
  window.AlunoTecAuth = Object.freeze({
    login,
    institutionalLogin,
    teacherLogin,
    guestLogin,
    requiresRegisteredAccounts: true,
    forgotPassword: payload => request("/api/auth/recovery", {
      method: "POST",
      body: JSON.stringify({
        email: payload.email
      })
    }),
    resetPassword: payload => request("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
    recoveryStatus: () => request("/api/auth/recovery/status")
  });
})();
