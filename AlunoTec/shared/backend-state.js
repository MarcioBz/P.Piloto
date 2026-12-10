/* Regras compartilhadas de identidade e cópia dos dados da escola.
   Funciona no navegador e no Node; não contém credenciais ou dados pessoais. */
(() => {
  "use strict";

  const permissions = typeof module !== "undefined" && module.exports ? require("./permissions.js") : window.AlunoTecPermissions;
  function isSharedKey(key) {
    return /^alunotec/i.test(key) && !/(session|token|secret|pending_sync|sync_state)/i.test(key) && !/^alunotec(?:\.profile(?:\.|$)|_accessibility_|_backend_)/i.test(key);
  }
  function sharedState(value) {
    return Object.fromEntries(Object.entries(value || {}).filter(([key, item]) => isSharedKey(key) && typeof item === "string"));
  }
  function sameState(left, right) {
    const first = sharedState(left);
    const second = sharedState(right);
    const keys = Object.keys(first);
    return keys.length === Object.keys(second).length && keys.every(key => first[key] === second[key]);
  }
  function writableState(role, value) {
    const data = sharedState(value);
    return permissions ? permissions.writableState(role, data) : data;
  }
  function readableState(role, value) {
    const data = sharedState(value);
    if (!["ADMINISTRADOR", "SECRETARIA_ESCOLAR", "COORDENADOR"].includes(permissions?.role(role))) delete data.alunotec_professores_v1;
    return data;
  }
  const restoreKey = "alunotec_backend_restore_journal_v1";
  function snapshot(storage) {
    return sharedState(Object.fromEntries(Object.keys(storage).map(key => [key, storage.getItem(key)])));
  }
  function writeState(storage, value) {
    Object.keys(storage).filter(isSharedKey).forEach(key => storage.removeItem(key));
    Object.entries(sharedState(value)).forEach(([key, item]) => storage.setItem(key, item));
  }
  function recoverRestore(storage) {
    const raw = storage.getItem(restoreKey);
    if (!raw) return false;
    const journal = JSON.parse(raw);
    if (journal.version !== 1 || !journal.before || typeof journal.before !== "object" || Array.isArray(journal.before) || Object.values(journal.before).some(item => typeof item !== "string")) {
      throw new Error("A cópia de recuperação precisa ser conferida antes de carregar outros dados.");
    }
    writeState(storage, journal.before);
    storage.removeItem(restoreKey);
    return true;
  }
  function replaceState(storage, incoming) {
    if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
      throw new Error("A cópia recebida não contém dados válidos. Os cadastros locais foram mantidos.");
    }
    // A cópia anterior é persistida antes de remover qualquer cadastro.
    // Uma interrupção ou falha de quota permite recuperar o estado anterior.
    const before = snapshot(storage);
    storage.setItem(restoreKey, JSON.stringify({
      version: 1,
      before
    }));
    try {
      writeState(storage, incoming);
      storage.removeItem(restoreKey);
    } catch (error) {
      recoverRestore(storage);
      throw error;
    }
  }
  function scopeFor(session) {
    if (session.scopeKey) return session.scopeKey;
    const institution = session.institutionId || session.user?.institutionId;
    return institution ? `school:${institution}` : `admin:${session.profile?.id || session.user?.id}`;
  }
  function metadataKey(user, scope, kind) {
    return `alunotec_backend_${kind}_${encodeURIComponent(`${user.id}:${scope}`)}`;
  }
  function profileIdentity(session) {
    if (session?.mode === "server") {
      const id = session.profile?.id || session.userId || "pending";
      return {
        key: `alunotec.profile.account.v1:${encodeURIComponent(`${session.role}:${id}`)}`,
        name: session.profile?.name || session.name || "Administrador"
      };
    }
    if (session?.role === "CONVIDADO") {
      return {
        key: "alunotec.profile.guest.v1",
        name: "Visitante"
      };
    }
    if (session?.mode === "local" && session.role === "LOCAL") {
      return {
        key: "alunotec.profile.v1",
        name: "Operador local"
      };
    }
    return {
      key: "alunotec.profile.anonymous.v1",
      name: "Usuário"
    };
  }
  const api = Object.freeze({
    isSharedKey,
    sharedState,
    sameState,
    writableState,
    readableState,
    snapshot,
    replaceState,
    recoverRestore,
    scopeFor,
    metadataKey,
    profileIdentity
  });
  if (typeof module !== "undefined" && module.exports) module.exports = api;else {
    window.AlunoTecBackendState = api;
    // O arquivo é executado antes dos controladores, para que eles leiam
    // uma cópia íntegra após uma restauração interrompida.
    try {
      recoverRestore(window.localStorage);
    } catch {/* Mantém o diário de recuperação para a próxima tentativa. */}
  }
})();
