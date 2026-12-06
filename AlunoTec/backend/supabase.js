"use strict";

// A chave elevada fica apenas no processo Node. Nenhum navegador recebe
// credenciais do Supabase ou permissão para escrever diretamente nas tabelas.
function createSupabase(env = process.env, transport = (...args) => fetch(...args)) {
  const rawURL = String(env.SUPABASE_URL || "").replace(/\/$/, "");
  const secret = String(env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || "");
  let endpoint = null;
  try {
    const url = new URL(rawURL);
    if (url.protocol === "https:" && /^[a-z0-9-]+\.supabase\.co$/.test(url.hostname) && url.pathname === "/" && !url.username && !url.password && !url.search && !url.hash) endpoint = url.origin;
  } catch { /* A interface informa configuração pendente, sem fingir conexão. */ }
  const configured = Boolean(endpoint && secret);
  let connected = false;
  let lastError = "";
  let lastSuccess = null;

  async function request(path, options = {}) {
    if (!configured) throw Object.assign(new Error("Configure a URL e a chave privada do Supabase no servidor."), { status: 503 });
    try {
      const response = await transport(endpoint + "/rest/v1/" + path, {
        ...options, redirect: "error", signal: AbortSignal.timeout(15000),
        headers: { apikey: secret, "Content-Type": "application/json",
          ...(secret.startsWith("sb_secret_") ? {} : { Authorization: "Bearer " + secret }), ...options.headers },
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        const conflict = payload?.code === "40001" || response.status === 409;
        const schema = ["42P01", "PGRST202", "PGRST205"].includes(payload?.code);
        let message = "O Supabase recusou a conexão. Confira a URL, a chave e as permissões no servidor.";
        if (conflict) {
          message = "A cópia do Supabase mudou. Atualize os dados antes de salvar.";
        } else if (schema) {
          message = "Execute backend/supabase-schema.sql no projeto Supabase antes de sincronizar.";
        } else if (response.status === 401) {
          message = "O Supabase recusou a chave de API. Copie a URL e a Secret key do mesmo projeto e atualize backend/.env. A chave de um projeto antigo ou excluído não funciona no projeto novo.";
        } else if (response.status === 403) {
          message = "O Supabase não permitiu o acesso às tabelas. Confira se está usando a Secret key do projeto e execute backend/supabase-schema.sql.";
        }
        throw Object.assign(new Error(message), { status: conflict ? 409 : 503 });
      }
      connected = true;
      lastError = "";
      lastSuccess = new Date().toISOString();
      return payload;
    } catch (error) {
      connected = false;
      lastError = error.status ? error.message : "Não foi possível alcançar o Supabase. Os dados locais foram preservados.";
      throw Object.assign(new Error(lastError), { status: error.status || 503 });
    }
  }

  async function read(scope) {
    const rows = await request("alunotec_school_state?scope_key=eq." + encodeURIComponent(scope) + "&select=revision,payload,updated_at");
    if (!Array.isArray(rows)) throw Object.assign(new Error("Resposta inválida do Supabase."), { status: 503 });
    return rows[0] || null;
  }

  async function write(scope, expectedRevision, payload, events = [], seedRevision = null) {
    const result = await request("rpc/alunotec_write_state", { method: "POST", body: JSON.stringify({
      p_scope: scope, p_expected_revision: expectedRevision, p_payload: payload,
      p_events: events, p_seed_revision: seedRevision,
    }) });
    const saved = Array.isArray(result) ? result[0] : result;
    if (!Number.isSafeInteger(saved?.revision)) throw Object.assign(new Error("O Supabase não confirmou a revisão gravada."), { status: 503 });
    return saved;
  }
  const events = scope => request("alunotec_audit_events?scope_key=eq." + encodeURIComponent(scope) + "&select=*&order=created_at.desc&limit=1000");
  const sendEvents = values => values.length ? request("alunotec_audit_events?on_conflict=id", {
    method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" }, body: JSON.stringify(values),
  }) : Promise.resolve([]);
  return { configured, read, write, events, sendEvents,
    status: () => ({ configured, connected, project: endpoint, lastSuccess, lastError }) };
}

module.exports = { createSupabase };
