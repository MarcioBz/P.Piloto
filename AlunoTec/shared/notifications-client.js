/* Caixa da conta autenticada. A autoria vem da API e marcar/limpar um
   aviso altera somente a leitura dessa conta, sem apagar o histórico. */
(() => {
  "use strict";
  if (window.AlunoTecAccess?.session()?.mode !== "server") return;
  let items = [];
  let csrf = "";
  let requestId = 0;
  let pending = null;
  let message = "";
  const active = () => window.AlunoTecAccess.session();
  const localKey = () => `alunotec_backend_alert_receipts_${active().role}:${active().profile?.id}`;
  const localReceipts = () => {
    try { return JSON.parse(localStorage.getItem(localKey()) || '{"read":[],"dismissed":[]}'); }
    catch { return { read: [], dismissed: [] }; }
  };
  const identity = item => String(item.signature || item.id || "");
  function update() {
    window.AlunoTecNotifications?.update();
    window.dispatchEvent(new CustomEvent("alunotec:notifications-updated"));
  }
  async function api(path, options = {}) {
    const response = await fetch(path, { credentials: "same-origin", cache: "no-store", ...options,
      headers: { "Content-Type": "application/json", ...(csrf ? { "X-CSRF-Token": csrf } : {}) } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.message || "Não foi possível atualizar as notificações.");
    return body;
  }
  function refresh() {
    if (pending) return pending;
    const version = ++requestId;
    pending = (async () => {
      try {
        const session = await api("/api/session");
        const cached = active();
        if (!session.authenticated || session.role !== cached.role || String(session.profile?.id) !== String(cached.profile?.id)) {
          items = [];
          update();
          window.AlunoTecAccess.verifyServerSession?.().catch(() => {});
          return;
        }
        csrf = session.csrfToken || "";
        const result = await api("/api/notifications");
        if (version !== requestId) return;
        items = Array.isArray(result.items) ? result.items : [];
        message = result.pending ? "A cópia local dos avisos foi mantida; aguardando o Supabase." : "";
      } catch (error) { message = error.message; }
      finally { update(); }
    })().finally(() => { pending = null; });
    return pending;
  }
  async function change(ids, dismiss = false) {
    if (!csrf) await refresh();
    requestId++;
    const result = await api(dismiss ? "/api/notifications/dismiss" : "/api/notifications/read", { method: "POST", body: JSON.stringify({ ids }) });
    items = result.items || items;
    update();
  }
  function localAlerts(source) {
    const receipts = localReceipts();
    return source.filter(item => !receipts.dismissed.includes(identity(item))).map(item => ({ ...item, read: receipts.read.includes(identity(item)) }));
  }
  function markLocal(alerts, dismiss = false) {
    const receipts = localReceipts();
    const ids = alerts.map(identity);
    receipts.read = [...new Set([...receipts.read, ...ids])];
    if (dismiss) receipts.dismissed = [...new Set([...receipts.dismissed, ...ids])];
    localStorage.setItem(localKey(), JSON.stringify(receipts));
    update();
  }
  window.AlunoTecNotificationFeed = Object.freeze({ items: () => items, refresh, change, localAlerts, markLocal, status: () => message });
  window.addEventListener("focus", refresh);
  window.addEventListener("online", refresh);
  window.addEventListener("alunotec:permissions-ready", refresh);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  setInterval(() => { if (!document.hidden) refresh(); }, 20000);
  refresh();
})();
