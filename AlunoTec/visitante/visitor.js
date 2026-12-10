/* Esta tela nunca lê dados escolares do localStorage nem recebe alunos individuais. */
(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  let csrf = "";
  async function request(path, options = {}) {
    const response = await fetch(path, {
      credentials: "same-origin",
      cache: "no-store",
      ...options,
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrf
      }
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Não foi possível consultar os indicadores.");
    return data;
  }
  $("visitorLogout").addEventListener("click", async () => {
    try {
      await request("/api/auth/logout", {
        method: "POST",
        body: "{}"
      });
      sessionStorage.removeItem("alunotecSession");
      location.href = "../index.html";
    } catch (error) {
      $("visitorStatus").textContent = error.message;
    }
  });
  (async () => {
    try {
      const session = await request("/api/session");
      if (!session.authenticated || session.role !== "CONVIDADO") {
        location.href = "../index.html";
        return;
      }
      csrf = session.csrfToken;
      const data = await request("/api/guest/overview");
      $("visitorInstitution").textContent = `${data.institution.name} · INEP ${data.institution.inep}`;
      const reports = new URLSearchParams(location.search).get("secao") === "relatorios";
      document.title = $("visitorTitle").textContent = reports ? "Relatórios" : "Início";
      document.querySelectorAll("nav a")[reports ? 1 : 0].setAttribute("aria-current", "page");
      for (const [label, count] of [["Alunos", data.students], ["Turmas", data.classes], ["Eletivas", data.electives]]) {
        const card = document.createElement("article");
        const title = document.createElement("span");
        title.textContent = label;
        const total = document.createElement("strong");
        total.textContent = String(count);
        card.append(title, total);
        $("visitorMetrics").append(card);
      }
      for (const [label, count] of [["Presenças", data.attendance.present], ["Faltas", data.attendance.absent], ["Justificadas", data.attendance.justified]]) {
        const group = document.createElement("div");
        const title = document.createElement("dt");
        title.textContent = label;
        const total = document.createElement("dd");
        total.textContent = String(count);
        group.append(title, total);
        $("visitorAttendance").append(group);
      }
      $("visitorMetrics").hidden = false;
      $("visitorReport").hidden = false;
      $("visitorStatus").textContent = "Consulta pública · Somente leitura";
    } catch (error) {
      $("visitorStatus").textContent = error.message;
    }
  })();
})();
