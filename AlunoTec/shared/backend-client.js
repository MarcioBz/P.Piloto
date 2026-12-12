/* Cópia dos dados da escola. As ações manuais ficam em Dados e cópia de
   segurança; o salvamento normal não coloca um painel sobre as telas. */
(() => {
  "use strict";

  const page = document.body.dataset.appPage;
  const active = window.AlunoTecAccess?.session();
  if (!page || page === "teacher" || active?.mode === "local" || location.protocol === "file:") return;
  if (window.AlunoTecAccess?.canUseCurrentPage?.() === false) return;
  if (window.AlunoTecBackendClient) return;

  const rules = window.AlunoTecBackendState;
  let ready;
  let activeSave = null;
  const state = {
    csrf: "", user: null, scope: "", revision: 0,
    syncEnabled: false, paused: false, saving: false, changedAgain: false,
    timer: 0, retry: 0, message: "Verificando os dados da escola…",
  };
  const metadata = kind => rules.metadataKey(state.user, state.scope, kind);

  // O cartão pertence à página de cópias, sem posição fixa ou sobreposição.
  const panel = document.createElement("section");
  panel.id = "alunotecDbPanel";
  panel.className = "management-card at-backend-panel";
  panel.hidden = page !== "settings";
  panel.setAttribute("aria-labelledby", "alunotecDbTitle");
  panel.innerHTML = `
    <h2 id="alunotecDbTitle">Dados da escola</h2>
    <p data-user class="management-note"></p>
    <p data-status class="management-status" role="status" aria-live="polite"></p>
    <div data-actions class="management-actions" hidden>
      <button data-push class="management-button" type="button">Salvar cópia no servidor</button>
      <button data-pull class="management-button secondary" type="button">Carregar cópia da escola</button>
    </div>
    <p class="management-note">As alterações são salvas automaticamente depois da conexão. Use estas ações para conferir ou recuperar uma cópia.</p>`;
  if (page === "settings") document.querySelector(".management-main")?.append(panel);

  const notice = document.createElement("div");
  notice.className = "at-sync-notice";
  notice.hidden = true;
  notice.setAttribute("role", "status");
  const noticeText = document.createElement("span");
  const noticeLink = document.createElement("a");
  noticeLink.href = "../config/backup.html";
  noticeLink.textContent = "Revisar cópia";
  notice.append(noticeText, noticeLink);
  document.querySelector(".topbar")?.after(notice);

  function status(message, attention = false) {
    const administrator = window.AlunoTecPermissions?.canView(state.user?.role, "settings") !== false;
    noticeLink.href = administrator ? "../config/backup.html" : "../index.html";
    noticeLink.textContent = administrator ? "Revisar cópia" : "Reconectar à escola";
    state.message = message;
    panel.querySelector("[data-status]").textContent = message;
    notice.hidden = !attention;
    noticeText.textContent = attention ? message : "";
    window.dispatchEvent(new CustomEvent("alunotec:backend-status"));
  }

  async function api(url, options = {}) {
    const response = await fetch(url, {
      credentials: "same-origin", cache: "no-store", ...options,
      headers: {
        "Content-Type": "application/json",
        ...(state.csrf ? { "X-CSRF-Token": state.csrf } : {}),
        ...options.headers,
      },
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(result.message || `Falha HTTP ${response.status}`), { status: response.status });
    return result;
  }

  function rememberSync() {
    try {
      sessionStorage.setItem(metadata("revision"), String(state.revision));
      sessionStorage.setItem(metadata("sync"), String(state.syncEnabled));
    } catch { /* A falha dos metadados não pode desfazer um cadastro local. */ }
  }

  function scheduleSave() {
    if (!state.syncEnabled || state.paused || !state.user) return;
    try { sessionStorage.setItem(metadata("pending"), "true"); }
    catch { /* O dado principal já foi salvo no navegador. */ }
    if (state.saving) {
      state.changedAgain = true;
      return;
    }
    clearTimeout(state.timer);
    state.timer = setTimeout(saveChanges, 900);
  }

  function saveChanges() {
    if (activeSave) return activeSave;
    activeSave = performSave().finally(() => { activeSave = null; });
    return activeSave;
  }

  async function performSave() {
    if (!state.syncEnabled || !state.user) return false;
    state.saving = true;
    state.changedAgain = false;
    status("Salvando a cópia da escola…");
    try {
      const current = await api("/api/state");
      const local = rules.writableState(state.user.role, rules.snapshot(localStorage));
      const remote = rules.writableState(state.user.role, current.state);
      if (current.revision > 0 && rules.sameState(local, remote)) {
        state.revision = current.revision;
        rememberSync();
        sessionStorage.removeItem(metadata("pending"));
        status("Dados salvos na escola. A cópia deste dispositivo foi mantida.");
        return true;
      }
      if (current.revision !== state.revision) {
        state.syncEnabled = false;
        rememberSync();
        status("Outra sessão atualizou os dados da escola. Sua cópia neste dispositivo foi mantida. Confira as duas versões antes de continuar.", true);
        return false;
      }
      const saved = await api("/api/state", {
        method: "PUT",
        body: JSON.stringify({ expectedRevision: state.revision, state: local }),
      });
      state.revision = saved.revision;
      state.retry = 0;
      rememberSync();
      sessionStorage.removeItem(metadata("pending"));
      status("Dados salvos na escola. A cópia deste dispositivo foi mantida.");
      return true;
    } catch (error) {
      if (!navigator.onLine || error instanceof TypeError || error.status === 503) {
        status(error.status === 503 ? `${error.message} As alterações continuam neste dispositivo e serão reenviadas.` : "Sem conexão com o servidor. Os dados continuam salvos neste dispositivo e serão enviados quando a conexão voltar.", true);
        state.retry = Math.min(state.retry + 1, 6);
        clearTimeout(state.timer);
        state.timer = setTimeout(saveChanges, Math.min(60000, 2000 * 2 ** state.retry));
      } else {
        state.syncEnabled = false;
        rememberSync();
        status(`Sua cópia local foi mantida. ${error.message}`, true);
      }
      return false;
    } finally {
      state.saving = false;
      if (state.changedAgain && state.syncEnabled) scheduleSave();
    }
  }

  async function refresh({ initializeSchool = false } = {}) {
    clearTimeout(state.timer);
    state.syncEnabled = false;
    try {
      const session = await api("/api/auth/session");
      state.user = session.authenticated ? session.user : null;
      state.csrf = session.csrfToken || "";
      if (!state.user || state.user.role === "PROFESSOR") {
        panel.querySelector("[data-actions]").hidden = true;
        status("Entre pela tela de login para acessar os dados da escola.");
        return;
      }
      state.scope = rules.scopeFor(session);
      const remote = await api("/api/state");
      state.revision = remote.revision;
      const previousScope = sessionStorage.getItem("alunotec_active_scope");
      const savedRevision = sessionStorage.getItem(metadata("revision"));
      state.syncEnabled = sessionStorage.getItem(metadata("sync")) === "true";
      panel.querySelector("[data-actions]").hidden = false;
      panel.querySelector("[data-user]").textContent = session.user.institutionName
        ? `Escola: ${session.user.institutionName}`
        : "Cadastre a instituição para vincular os professores e o acesso do agente educacional.";
      if (state.syncEnabled && savedRevision !== null && Number(savedRevision) !== remote.revision) {
        const localCopy = rules.writableState(state.user.role, rules.snapshot(localStorage));
        const remoteCopy = rules.writableState(state.user.role, remote.state);
        // O envio da página anterior pode ter sido confirmado só no servidor.
        // Cópias idênticas dispensam conflito e não criam outra revisão.
        if (!rules.sameState(localCopy, remoteCopy)) {
          state.syncEnabled = false;
          rememberSync();
          status("A escola tem uma cópia mais recente. Os dados deste dispositivo foram mantidos; reconecte à escola para conferir as versões.", true);
          return;
        }
      }
      // Só cria a primeira cópia automaticamente se a origem não mudou.
      if (remote.revision === 0 && savedRevision === null && (initializeSchool || !previousScope || previousScope === state.scope)) {
        state.syncEnabled = true;
      }
      if (initializeSchool) state.syncEnabled = true;
      sessionStorage.setItem("alunotec_active_scope", state.scope);
      rememberSync();
      if (state.syncEnabled) {
        status("Salvamento automático conectado à escola.");
        scheduleSave();
      } else {
        status("Confira a cópia da escola antes de ativar o salvamento deste dispositivo.", true);
      }
    } catch (error) {
      status(`Não foi possível conectar à escola. Os dados deste dispositivo foram mantidos. ${error.message}`, true);
      if (error.status === 503 || error instanceof TypeError) {
        clearTimeout(state.timer);
        state.timer = setTimeout(() => { ready = refresh(); }, 5000);
      }
    }
  }

  // Foto, nome e acessibilidade não provocam gravações na cópia da escola.
  const originalSetItem = Storage.prototype.setItem;
  const originalRemoveItem = Storage.prototype.removeItem;
  const originalClear = Storage.prototype.clear;
  Storage.prototype.setItem = function(key, value) {
    originalSetItem.call(this, key, value);
    if (this === localStorage && rules.isSharedKey(String(key))) scheduleSave();
  };
  Storage.prototype.removeItem = function(key) {
    originalRemoveItem.call(this, key);
    if (this === localStorage && rules.isSharedKey(String(key))) scheduleSave();
  };
  Storage.prototype.clear = function() {
    const relevant = this === localStorage && Object.keys(localStorage).some(rules.isSharedKey);
    originalClear.call(this);
    if (relevant) scheduleSave();
  };

  panel.querySelector("[data-push]").addEventListener("click", async event => {
    const button = event.currentTarget;
    button.disabled = true;
    clearTimeout(state.timer);
    try {
      const latest = await api("/api/state");
      if (latest.revision > 0 && !(await window.AlunoTecDialog?.confirm({ title: "Salvar cópia na escola", message: "Salvar a cópia deste dispositivo sobre a cópia da escola? Baixe uma cópia de segurança se precisar preservar as duas versões.", confirmLabel: "Salvar na escola" }))) return;
      const saved = await api("/api/state", {
        method: "PUT", body: JSON.stringify({ expectedRevision: latest.revision,
          state: rules.writableState(state.user.role, rules.snapshot(localStorage)) }),
      });
      state.revision = saved.revision;
      state.syncEnabled = true;
      rememberSync();
      sessionStorage.removeItem(metadata("pending"));
      status("Cópia salva. As próximas alterações serão enviadas automaticamente.");
    } catch (error) {
      status(`A cópia deste dispositivo foi mantida. ${error.message}`, true);
    } finally { button.disabled = false; }
  });

  panel.querySelector("[data-pull]").addEventListener("click", async event => {
    const button = event.currentTarget;
    button.disabled = true;
    clearTimeout(state.timer);
    try {
      const remote = await api("/api/state");
      if (!(await window.AlunoTecDialog?.confirm({ title: "Carregar dados da escola", message: "Os cadastros deste dispositivo serão substituídos. Nome, foto e preferências de acessibilidade serão mantidos.", confirmLabel: "Carregar dados" }))) return;
      state.paused = true;
      rules.replaceState(localStorage, remote.state);
      state.revision = remote.revision;
      state.syncEnabled = true;
      rememberSync();
      sessionStorage.removeItem(metadata("pending"));
      status("Cópia da escola carregada. Atualizando a página…");
      setTimeout(() => location.reload(), 300);
    } catch (error) {
      status(`Não foi possível carregar a cópia. ${error.message}`, true);
    } finally {
      state.paused = false;
      button.disabled = false;
    }
  });

  window.addEventListener("storage", event => {
    if (!event.key || rules.isSharedKey(event.key)) scheduleSave();
  });
  window.addEventListener("online", () => {
    if (state.syncEnabled) scheduleSave();
    else refresh();
  });
  window.addEventListener("offline", () => {
    if (state.user) status("Sem rede. Os dados continuam salvos neste dispositivo.", true);
  });
  window.addEventListener("alunotec:institution-created", () => { ready = refresh({ initializeSchool: true }); });
  window.AlunoTecBackendClient = Object.freeze({
    status: () => state.message,
    enabled: () => Boolean(state.user && state.syncEnabled),
    syncNow: scheduleSave,
    // Usado antes de consultar/vincular eletivas: espera o envio real, em vez
    // de depender do temporizador que pode ser interrompido pela navegação.
    async flush() {
      await ready;
      if (!state.user || !state.syncEnabled) {
        const error = new Error("Confira a cópia da escola em Dados e cópia de segurança antes de vincular as eletivas.");
        error.code = "SYNC_REQUIRED";
        throw error;
      }
      do {
        clearTimeout(state.timer);
        const saved = await saveChanges();
        if (!state.syncEnabled || saved !== true) {
          const error = new Error(state.message);
          error.code = "SYNC_REQUIRED";
          throw error;
        }
      } while (state.changedAgain);
      return { synchronized: true, revision: state.revision, scope: state.scope };
    },
    async logout() {
      if (state.user && state.syncEnabled) await window.AlunoTecBackendClient.flush();
      if (!state.csrf) {
        const session = await api("/api/auth/session");
        state.csrf = session.csrfToken || "";
      }
      await api("/api/auth/logout", { method: "POST", body: "{}" });
      clearTimeout(state.timer);
      state.syncEnabled = false;
      state.user = null;
    },
  });
  ready = refresh();
})();
