/* Entrada local explícita. Contas online dependem de um provedor real. */
(() => {
  "use strict";

  const scriptURL = document.currentScript?.src || location.href;
  const baseURL = new URL("../", scriptURL);
  const sessionKey = "alunotecSession";
  const permissions = window.AlunoTecPermissions;
  const page = () => permissions?.logicalPage(document.body.dataset.appPage, location.search) || document.body.dataset.appPage;
  const currentRole = () => session()?.role || "";
  let verifiedRole = "";
  let verifiedId = "";
  let verification = null;
  function verifyServerSession() {
    if (verification) return verification;
    verifiedRole = "";
    verifiedId = "";
    if (permissions) document.documentElement?.classList?.add("at-access-verifying");
    verification = (async () => {
      const response = await fetch("/api/session", {
        credentials: "same-origin",
        cache: "no-store",
        ...(typeof AbortSignal !== "undefined" ? {
          signal: AbortSignal.timeout(12000)
        } : {})
      });
      const verified = await response.json();
      if (response.ok && verified.authenticated === true) {
        if (verified.passwordChangeRequired && document.body.dataset.appPage) {
          document.documentElement?.classList?.add("at-route-blocked");
          location.href = new URL("index.html?trocar-senha=1", baseURL).href;
          return verified;
        }
        verifiedRole = verified.role;
        verifiedId = String(verified.profile?.id || verified.user?.id || "");
        const active = session();
        const changed = Boolean(permissions) && active?.mode === "server" && (active.role !== verified.role || String(active.profile?.id || "") !== verifiedId || active.institutionId !== verified.institutionId);
        if (changed && ["SECRETARIA_ESCOLAR", "COORDENADOR", "AGENTE_EDUCACIONAL"].includes(verified.role) && window.AlunoTecBackendState) {
          const response = await fetch("/api/state", {
            credentials: "same-origin",
            cache: "no-store"
          });
          if (!response.ok) throw new Error("Não foi possível carregar a instituição autenticada.");
          const copy = await response.json();
          window.AlunoTecBackendState.replaceState(localStorage, copy.state);
          const rules = window.AlunoTecBackendState;
          const scope = rules.scopeFor(verified);
          sessionStorage.setItem(rules.metadataKey(verified.user, scope, "revision"), String(copy.revision));
          sessionStorage.setItem(rules.metadataKey(verified.user, scope, "sync"), "true");
          sessionStorage.setItem("alunotec_active_scope", scope);
        }
        if (permissions && active?.mode === "server") {
          sessionStorage.setItem(sessionKey, JSON.stringify({
            ...active,
            role: verified.role,
            name: verified.profile?.name || permissions.label(verified.role),
            isFounder: verified.isFounder === true,
            profile: verified.profile,
            institutionId: verified.institutionId || null
          }));
        }
        if (changed && permissions) document.documentElement?.classList?.add("at-route-blocked");
        applyPagePermissions();
        document.documentElement?.classList?.remove("at-access-verifying");
        if (changed && permissions && canUseCurrentPage() && typeof location.reload === "function") location.reload();
        window.dispatchEvent?.(new CustomEvent("alunotec:permissions-ready"));
      } else if (permissions && document.body.dataset.appPage) {
        location.href = new URL("index.html", baseURL).href;
      }
      return verified;
    })().finally(() => {
      verification = null;
    });
    return verification;
  }
  function canManageEnrollment() {
    const active = session();
    if (active?.mode === "local" && active.role === "LOCAL") return true;
    return active?.mode === "server" && (permissions ? permissions.canEdit(verifiedRole, "enrollment") : verifiedRole === "ADMINISTRADOR") && active.role === verifiedRole && Boolean(verifiedId) && String(active.profile?.id || "") === verifiedId;
  }
  function canViewEnrollment() {
    const active = session();
    if (active?.mode === "local" && active.role === "LOCAL") return true;
    return active?.mode === "server" && Boolean(verifiedId) && String(active.profile?.id || "") === verifiedId && permissions?.canView(verifiedRole, "enrollment") === true;
  }
  // session: Executa sessão.
  function session() {
    try {
      return JSON.parse(sessionStorage.getItem(sessionKey) || "null");
    } catch {
      return null;
    }
  }
  /** Aplica permissões de edição conforme a sessão e a página aberta. */
  const canEdit = () => {
    const active = session();
    if (permissions && active?.mode === "server" && (active.role !== verifiedRole || String(active.profile?.id || "") !== verifiedId)) return false;
    if (permissions) return permissions.canEdit(active?.role, page());
    if (active?.role === "CONVIDADO" || active?.role === "PROFESSOR") return false;
    if (active?.role === "AGENTE_EDUCACIONAL") return document.body.dataset.appPage === "frequency";
    return true;
  };
  const canExportReports = () => {
    const active = session();
    if (active?.mode === "server" && (active.role !== verifiedRole || String(active.profile?.id || "") !== verifiedId)) return false;
    return permissions?.canExportReports(currentRole()) === true;
  };
  const canUseCurrentPage = () => !document.body.dataset.appPage || !permissions || permissions.canVisit(currentRole(), page(), location.pathname || "");
  function applyPagePermissions() {
    if (!document.body.dataset.appPage) {
      document.title = "Login";
      return;
    }
    if (!permissions) return;
    document.title = permissions.titles[page()] || "Início";
    document.body.dataset.reportExport = String(canExportReports());
    document.body.dataset.atReadonly = String(!canEdit());
    if (document.body.dataset.appPage === "teacher") {
      const section = permissions.teacherSection(location.search);
      document.body.dataset.teacherView = section;
      document.body.dataset.skeletonPage = page();
      const heading = document.querySelector?.(".management-heading h1");
      if (heading) heading.textContent = document.title;
      const lead = document.querySelector?.(".management-heading .lead");
      if (lead && section !== "electives") lead.textContent = section === "home" ? "Acompanhe suas eletivas e os registros das turmas vinculadas ao seu perfil." : "Consulte frequência, diário e notas das suas eletivas no período selecionado.";
    }
    if (session()?.mode === "server" && !verifiedId) {
      document.documentElement?.classList?.add("at-access-verifying");
      return;
    }
    if (session() && !canUseCurrentPage()) {
      document.documentElement?.classList?.add("at-route-blocked");
      const route = permissions.routeFor(currentRole(), page()) || permissions.routeFor(currentRole(), "dashboard") || "index.html";
      const target = new URL(route, baseURL).href;
      if (typeof location.replace === "function") location.replace(target);else location.href = target;
    }
  }
  // enter: Inicia a etapa correspondente.
  function enter(role) {
    if (role === "LOCAL" && window.AlunoTecAuth?.requiresRegisteredAccounts === true) return;
    sessionStorage.setItem(sessionKey, JSON.stringify({
      mode: "local",
      role,
      name: role === "CONVIDADO" ? "Visitante local" : "Operador local",
      startedAt: new Date().toISOString()
    }));
    location.href = new URL("admin/dashboard.html", baseURL).href;
  }
  const externalAuth = Boolean(window.AlunoTecAuth);
  if (!externalAuth) {
    window.AlunoTecAuth = Object.freeze({
      guestLogin: async () => enter("CONVIDADO"),
      login: async () => {
        throw new Error("O serviço de contas online ainda não está configurado. Use a entrada local.");
      },
      institutionalLogin: async () => {
        throw new Error("O acesso institucional depende da configuração do serviço de contas.");
      },
      forgotPassword: async () => {
        throw new Error("A recuperação de senha ficará disponível quando o serviço de contas estiver configurado.");
      }
    });
  }
  window.AlunoTecAccess = Object.freeze({
    canEdit,
    session,
    canManageEnrollment,
    canViewEnrollment,
    canExportReports,
    canUseCurrentPage,
    verifyServerSession,
    enterLocal: () => enter("LOCAL")
  });
  if (!session() && document.body.dataset.appPage && location.protocol !== "file:") {
    document.documentElement?.classList?.add("at-access-verifying");
  }
  applyPagePermissions();
  // Turmas e o seletor de alunos também reutilizam o repositório de matrículas.
  // Verifica a conta antes das interações desses módulos, sem mudar o modo local.
  if (session()?.mode === "server") verifyServerSession().catch(() => {});
  const mutations = ["#newButton", "a[data-mutation]", "#addStudentButton", "#importStudentsButton", "#studentImportInput", "#newEnrollmentButton", "#enrollmentForm input", "#enrollmentForm select", "#continueEnrollmentButton", "[data-action='edit']", "[data-action='delete']", "[data-action='transfer']", "[data-student-action]", "[data-student-status] button", ".status-button", "[data-row-action]", "#markAllButton", "#saveButton", "#saveJustificationButton", "#restoreBackup", "#undoRestore", "#institutionForm button", "#institutionForm input", "#institutionForm select", "#newPoloButton", "[data-edit-polo]", "[data-remove-polo]", "#poloForm input", "#poloForm button", "#enrollmentForm textarea", "#saveEnrollmentButton", "#enrollmentForm .at-date-button"].join(",");
  // O Início também oferece atalhos: eles seguem a mesma regra do menu.
  function applyInternalLinks() {
    if (!permissions) return;
    document.querySelectorAll("a[href]").forEach(link => {
      const target = new URL(link.getAttribute("href"), location.href);
      if (target.origin !== location.origin) return;
      const destination = permissions.pageForURL(target);
      if (destination && !permissions.canView(currentRole(), destination)) {
        link.hidden = true;
        link.classList.add("at-forbidden-link");
      }
    });
  }
  // applyReadonly: Executa apply readonly.
  function applyReadonly() {
    applyInternalLinks();
    if (canEdit()) return;
    document.querySelectorAll(mutations).forEach(control => {
      const text = ["text", "email", "tel", "number", "date", "search"].includes(control.type) || control.tagName === "TEXTAREA";
      if (text && "readOnly" in control) control.readOnly = true;else if ("disabled" in control) control.disabled = true;
      control.setAttribute(text ? "aria-readonly" : "aria-disabled", "true");
      control.title = "Seu perfil permite somente consultar estes dados.";
    });
  }
  document.addEventListener("submit", event => {
    if (canEdit()) return;
    if (event.target.matches("#baseForm,#electiveForm,#studentForm,#transferForm,#institutionForm,#enrollmentForm,#poloForm")) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  document.addEventListener("click", event => {
    const control = event.target.closest(mutations);
    if (!canEdit() && control && !control.readOnly) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);

  // help: Executa help.
  function help() {
    let dialog = document.getElementById("at-help-dialog");
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "at-help-dialog";
      dialog.className = "at-app-dialog";
      dialog.innerHTML = document.body.dataset.appPage === "teacher" ? `<button class="at-dialog-close" type="button" aria-label="Fechar ajuda">×</button><h2>Área do professor</h2><p>Use o código individual fornecido pela secretaria. As turmas disponíveis dependem das atribuições do seu ano e semestre.</p><p>Para conferir seu código ou corrigir os vínculos de turmas, procure a secretaria da escola.</p>` : `<button class="at-dialog-close" type="button" aria-label="Fechar ajuda">×</button>
        <h2>Como usar o AlunoTec</h2>
        <p>Os dados do modo local ficam neste navegador. Faça cópias de segurança regularmente.</p>
        <ol><li>Cadastre as turmas e os alunos em <a href="${new URL("turmas/index.html", baseURL)}">Turmas</a>.</li>
        <li>Vincule os alunos às eletivas e confira a origem e os remanejamentos.</li>
        <li>Registre a chamada em <a href="${new URL("frequencia/frequencia.html", baseURL)}">Frequência</a>.</li>
        <li>Consulte e exporte os resultados em <a href="${new URL("relat/relat.html", baseURL)}">Relatórios</a>.</li>
        <li>Exporte ou restaure os dados pelo menu do perfil, em <a href="${new URL("config/backup.html", baseURL)}">Dados e cópia de segurança</a>.</li></ol>
        <p>O acesso por contas e a sincronização entre dispositivos precisam de um servidor configurado.</p>`;
      dialog.querySelector("button").addEventListener("click", () => dialog.close());
      dialog.addEventListener("click", event => {
        if (event.target !== dialog) return;
        const r = dialog.getBoundingClientRect();
        if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
      });
      document.body.append(dialog);
      applyInternalLinks();
    }
    dialog.showModal();
  }
  document.addEventListener("click", event => {
    if (event.target.closest(".support-card")) help();
  });
  document.addEventListener("DOMContentLoaded", async () => {
    if (session()?.mode === "server") {
      try {
        await verifyServerSession();
      } catch {
        location.href = new URL("index.html", baseURL).href;
        return;
      }
    }
    if (document.body.dataset.appPage && !session() && location.protocol !== "file:") {
      try {
        const response = await fetch("/api/session", {
          credentials: "same-origin",
          cache: "no-store"
        });
        const server = await response.json();
        if (server.authenticated === true) {
          const profile = server.profile || {};
          if (["SECRETARIA_ESCOLAR", "COORDENADOR", "AGENTE_EDUCACIONAL"].includes(server.role) && window.AlunoTecBackendState) {
            const response = await fetch("/api/state", {
              credentials: "same-origin",
              cache: "no-store"
            });
            if (!response.ok) throw new Error("Não foi possível carregar a instituição autenticada.");
            const copy = await response.json();
            const rules = window.AlunoTecBackendState;
            rules.replaceState(localStorage, copy.state);
            const scope = rules.scopeFor(server);
            sessionStorage.setItem(rules.metadataKey(server.user, scope, "revision"), String(copy.revision));
            sessionStorage.setItem(rules.metadataKey(server.user, scope, "sync"), "true");
            sessionStorage.setItem("alunotec_active_scope", scope);
          }
          sessionStorage.setItem(sessionKey, JSON.stringify({
            mode: "server",
            role: server.role,
            isFounder: server.isFounder === true,
            name: profile.name || "Usuário",
            profile,
            institutionId: server.institutionId || null,
            startedAt: new Date().toISOString()
          }));
          location.reload();
          return;
        }
      } catch {/* O servidor opcional pode estar indisponível no modo local. */}
      location.href = new URL("index.html", baseURL).href;
      return;
    }
    if (document.body.dataset.appPage && session()?.mode === "local" && location.protocol !== "file:" && externalAuth) {
      location.href = new URL("index.html", baseURL).href;
      return;
    }
    const localButton = document.getElementById("localLogin");
    // O HTML começa oculto para não deslocar o login durante a verificação.
    // A entrada local só aparece nas instalações em que ela já é permitida.
    if (localButton) localButton.hidden = window.AlunoTecAuth?.requiresRegisteredAccounts === true;
    localButton?.addEventListener("click", () => enter("LOCAL"));
    if (!document.body.dataset.appPage && !externalAuth) {
      ["email", "password", "remember", "togglePassword", "loginButton", "institutionalLogin", "forgotPassword"].forEach(id => {
        const control = document.getElementById(id);
        if (control) control.disabled = true;
      });
      const text = document.getElementById("loginButtonText");
      if (text) text.textContent = "CONTAS ONLINE NÃO CONFIGURADAS";
      const notice = document.getElementById("localAccessNotice");
      if (notice) notice.hidden = false;
    }
    if (document.body.dataset.appPage) {
      applyInternalLinks();
      const active = session();
      if (active?.mode === "server") {
        const label = permissions.label(active.role);
        document.querySelectorAll(".profile-text small, .dropdown-profile small").forEach(item => item.textContent = label);
      } else if (!externalAuth || active?.mode === "local") {
        document.querySelectorAll(".profile-text small, .dropdown-profile small").forEach(label => {
          label.textContent = canEdit() ? "Perfil local" : "Visualização local";
        });
      }
      if (document.body.dataset.appPage === "teacher") {
        const badge = document.createElement("p");
        badge.className = "at-mode-badge";
        badge.textContent = "Área do professor · acesso pelo serviço da escola";
        document.querySelector(".sidebar-bottom")?.prepend(badge);
        return;
      }
      const badge = document.createElement("p");
      badge.className = "at-mode-badge";
      badge.textContent = active?.mode === "server" ? `Modo compartilhado · ${active.role === "AGENTE_EDUCACIONAL" ? "dados da escola no servidor" : "conta autenticada"}` : canEdit() ? "Modo local · dados neste navegador" : "Visualização local · somente leitura";
      document.querySelector(".sidebar-bottom")?.prepend(badge);
      if (!canEdit()) {
        const banner = document.createElement("div");
        banner.className = "at-readonly-notice";
        banner.textContent = "Seu perfil permite somente consultar esta página.";
        document.querySelector(".topbar")?.after(banner);
        applyReadonly();
        new MutationObserver(applyReadonly).observe(document.body, {
          childList: true,
          subtree: true
        });
      }
    }
  });
})();
