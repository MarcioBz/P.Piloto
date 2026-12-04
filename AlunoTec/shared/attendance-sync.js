/* Fonte compartilhada de chamadas. O cache do agente conserva o formato existente.
   Professores nunca carregam este cache: usam somente a API autorizada. */
(() => {
  "use strict";
  const core = typeof module !== "undefined" && module.exports
    ? require("./attendance-core.js") : window.AlunoTecAttendance;

  // create: Cria a etapa correspondente.
  function create({ service, storage, lock, notify = () => {}, operationId }) {
    let remote = false;
    const operations = new Map();
    // read: Lê a etapa correspondente.
    const read = () => {
      const raw = storage.getItem(core.storageKey);
      return raw === null ? {} : core.validateDocument(JSON.parse(raw));
    };
    // write: Grava a etapa correspondente.
    const write = data => {
      storage.setItem(core.storageKey, JSON.stringify(data));
      notify();
    };
    // failure: Executa failure.
    const failure = (message, code) => {
      const error = new Error(message);
      error.code = code;
      throw error;
    };
    // serial: Executa serial.
    const serial = task => lock ? lock(task) : task();

    // authorize: Executa authorize.
    async function authorize() {
      if (!service.enabled) { remote = false; return null; }
      const session = await service.session();
      if (!service.canRecordAttendance(session)) {
        failure("Este perfil não pode abrir a frequência do agente educacional.", "FORBIDDEN");
      }
      remote = session.features?.sharedAttendance === true;
      return session;
    }

    // pull: Executa pull.
    async function pull(year) {
      await authorize();
      if (!remote) return { shared: false, changed: false, conflicts: [] };
      const result = await service.attendance({ year, type: "electives" });
      if (result.ready !== true || !Array.isArray(result.calls)) {
        failure("A frequência compartilhada ainda não foi preparada no servidor.", "NOT_READY");
      }
      for (const call of result.calls) {
        core.validateCall(call, { remote: true });
        if (String(call.year) !== String(year) || call.type !== "electives") {
          failure("O serviço retornou chamadas fora do ano ou da aba Eletivas.", "INVALID_SCOPE");
        }
      }
      return serial(() => {
        const before = read();
        const merged = core.mergeShared(before, result.calls);
        const changed = !core.equal(before, merged.calls);
        if (changed) write(merged.calls);
        return { shared: true, changed, conflicts: merged.conflicts };
      });
    }

    // commit: Executa commit.
    async function commit(previous, next) {
      core.validateDocument(previous);
      core.validateDocument(next);
      const changes = Object.entries(next).filter(([id, call]) => !core.equal(previous[id], call));
      if (!changes.length) return read();
      return serial(async () => {
        let current = read();
        for (const [id] of changes) {
          if (!core.equal(current[id], previous[id])) {
            failure("A chamada foi alterada em outra aba. Reabra a data antes de salvar.", "CONFLICT");
          }
        }
        const electives = changes.filter(([, call]) => call.type === "electives");
        if (service.enabled && electives.length) await authorize();
        let confirmed = [];
        if (remote && electives.length) {
          const calls = electives.map(([, call]) => core.clone(core.validateCall(call)));
          const expectedRevisions = Object.fromEntries(electives.map(([id]) => [id, previous[id]?.revision ?? null]));
          const fingerprint = JSON.stringify({ calls, expectedRevisions });
          if (!operations.has(fingerprint)) operations.set(fingerprint, operationId());
          const response = await service.recordAttendance({
            calls,
            expectedRevisions,
            operationId: operations.get(fingerprint),
          });
          if (response.committed !== true || !Array.isArray(response.calls) || response.calls.length !== calls.length) {
            failure("O servidor não confirmou todas as chamadas. O histórico local foi mantido.", "INVALID_RECEIPT");
          }
          const ids = new Set();
          for (const call of response.calls) {
            core.validateCall(call, { remote: true });
            if (call.type !== "electives" || call.source !== "agent" || call.protectedByAgent !== true ||
              !calls.some(item => item.id === call.id) || ids.has(call.id) ||
              call.revision <= (previous[call.id]?.revision || 0)) {
              failure("A confirmação da frequência tem uma revisão inválida.", "INVALID_RECEIPT");
            }
            ids.add(call.id);
          }
          confirmed = response.calls;
          operations.delete(fingerprint);
          if (operations.size > 30) operations.clear();
        }
        current = read();
        for (const [id] of changes) {
          if (!core.equal(current[id], previous[id])) {
            failure("O servidor confirmou a chamada, mas outra aba alterou o cache. Atualize a página para conferir.", "CACHE_CONFLICT");
          }
        }
        const result = core.clone(current);
        for (const [id, raw] of changes) {
          const call = core.clone(raw);
          if (call.type === "electives") {
            call.source = "agent";
            call.protectedByAgent = true;
          }
          result[id] = confirmed.find(item => item.id === id) || call;
        }
        write(result);
        return result;
      });
    }

    return { authorize, pull, commit, get remote() { return remote; } };
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { create };
    return;
  }
  window.AlunoTecAttendanceSync = create({
    service: window.AlunoTecTeacherService,
    storage: window.localStorage,
    lock: navigator.locks?.request
      ? task => navigator.locks.request("alunotec-attendance-shared", task)
      : null,
    operationId: () => crypto.randomUUID(),
    notify: () => window.dispatchEvent(new Event("alunotec:attendance-cache")),
  });
})();
