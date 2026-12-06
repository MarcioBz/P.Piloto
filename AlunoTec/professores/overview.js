/* Início e Relatórios do professor. Não consulta a cópia geral da escola:
   cada caderno é validado pela API e pelas regras dos registros docentes. */
(() => {
  "use strict";

  const permissions = window.AlunoTecPermissions;
  const view = permissions?.teacherSection(location.search);
  if (!permissions || view === "electives" || window.AlunoTecAccess?.canUseCurrentPage?.() === false) return;

  const $ = id => document.getElementById(id);
  const service = window.AlunoTecTeacherService;
  const records = window.AlunoTecTeacherRecords;
  const escape = window.AlunoTecAttendance.escapeHTML;
  const select = window.AlunoTecSelect;
  const month = Number(new Intl.DateTimeFormat("en", { timeZone: "America/Fortaleza", month: "numeric" }).format(new Date()));
  const state = {
    year: String(window.AlunoTecShell.getYear()),
    semester: month <= 6 ? "1" : "2",
    bimester: Math.min(4, Math.ceil(month / 3)),
    request: 0,
  };

  function metric(icon, title, value) {
    return `<article class="portal-metric"><span class="at-metric-icon"><svg class="at-metric-glyph" viewBox="0 0 24 24" aria-hidden="true"><use href="#at-icon-metric-${icon}"></use></svg></span><div><small>${escape(title)}</small><strong>${escape(value)}</strong></div></article>`;
  }

  function reportCard(report) {
    const grades = new Map(report.grades.map(item => [String(item.studentId), item]));
    const rows = report.attendance.map(student => {
      const grade = grades.get(student.id);
      const rate = student.total ? `${student.rate.toFixed(1).replace(".", ",")}%` : "—";
      return `<tr><th scope="row">${escape(student.name)}</th><td>${student.present}</td><td>${student.absent}</td><td>${student.justified}</td><td>${rate}</td><td>${escape(grade?.assessmentGrade ?? "—")}</td><td>${escape(grade?.bimesterGrade ?? "—")}</td></tr>`;
    }).join("");
    const diary = report.diary.map(entry => `<article class="portal-history-item"><strong>${escape(entry.date.split("-").reverse().join("/"))}</strong><p>${escape(entry.content)}</p><p>${escape(entry.activities)}</p>${entry.observations ? `<p>${escape(entry.observations)}</p>` : ""}<small>${escape(entry.signature.name)}</small></article>`).join("");
    return `<section class="overview-report"><h3>${escape(report.class.name)}</h3>
      <div class="portal-table-wrap"><table><caption>Frequência e notas · ${state.bimester}º bimestre</caption><thead><tr><th>Aluno</th><th>Presenças</th><th>Faltas</th><th>Justificadas</th><th>Frequência</th><th>Avaliação</th><th>Nota bimestral</th></tr></thead><tbody>${rows || '<tr><td colspan="7">Nenhum aluno neste período.</td></tr>'}</tbody></table></div>
      <h4>Diário de Classe</h4><div class="portal-history">${diary || '<p class="portal-muted">Nenhum registro neste bimestre.</p>'}</div></section>`;
  }

  function render(reports, profile) {
    // Reutiliza a identificação do menu existente, sem mostrar o perfil administrativo.
    document.querySelectorAll(".profile strong").forEach(item => { item.textContent = profile.name || "Professor"; });
    document.querySelectorAll(".profile small").forEach(item => { item.textContent = "Área do professor"; });
    document.querySelectorAll(".profile .avatar").forEach(item => {
      item.textContent = String(profile.name || "Professor").split(/\s+/).slice(0, 2).map(part => part[0]).join("");
    });
    const ids = new Set(reports.flatMap(report => report.attendance.map(student => student.id)));
    const totals = reports.flatMap(report => report.attendance).reduce((sum, item) => ({
      present: sum.present + item.present, total: sum.total + item.total,
    }), { present: 0, total: 0 });
    const rate = totals.total ? `${Math.round(totals.present / totals.total * 100)}%` : "—";
    $("overviewMetrics").innerHTML = metric("linked", "Turmas vinculadas", reports.length) +
      metric("students", "Alunos nas minhas turmas", ids.size) +
      metric("calendar", "Bimestre selecionado", `${state.bimester}º`) +
      metric("rate", "Frequência no período", rate);
    $("overviewContext").textContent = `${profile.name} · ${state.year} · ${state.semester}º semestre · ${state.bimester}º bimestre`;
    $("overviewTitle").textContent = view === "reports" ? "Relatórios das minhas eletivas" : "Minhas turmas";
    if (!reports.length) {
      $("overviewContent").innerHTML = '<p class="portal-empty">Nenhuma eletiva vinculada neste ano e semestre. Confira a atribuição com a administração.</p>';
    } else if (view === "reports") {
      $("overviewContent").innerHTML = reports.map(reportCard).join("");
    } else {
      $("overviewContent").innerHTML = `<div class="portal-classes">${reports.map(report => `<article class="portal-class"><div class="portal-class-heading"><span class="portal-class-icon"><svg class="at-icon" aria-hidden="true"><use href="#at-icon-capelo"></use></svg></span><div class="portal-class-copy"><h3>${escape(report.class.name)}</h3><p>${report.attendance.length} aluno(s) · ${escape(report.teacher.subject || "Disciplina não informada")}</p></div></div><p class="portal-muted">${report.diary.length} registro(s) de diário · ${report.grades.length} nota(s) no bimestre</p></article>`).join("")}</div><div class="portal-form-actions overview-actions"><a class="management-button" href="area.html">Acessar eletivas</a></div>`;
    }
  }

  async function load() {
    const request = ++state.request;
    const year = state.year;
    const semester = state.semester;
    const bimester = state.bimester;
    $("overviewContent").replaceChildren();
    $("overviewMetrics").replaceChildren();
    $("overviewFeedback").textContent = "Carregando suas turmas…";
    $("teacherOverview").hidden = false;
    $("teacherOverview").setAttribute("aria-busy", "true");
    $("teacherPortalGuard").hidden = true;
    try {
      const session = await service.session();
      if (session.authenticated !== true || session.role !== "PROFESSOR" || !session.profile?.id) {
        throw new Error("Entre com o e-mail cadastrado e a senha individual do professor para consultar suas turmas.");
      }
      const result = await service.classes(year, semester);
      if (!Array.isArray(result.classes)) throw new Error("O serviço retornou uma lista de turmas inválida.");
      const reports = await Promise.all(result.classes.map(async item => {
        const scope = { year, semester, bimester, classId: String(item.id) };
        const workbook = await service.workbook(item.id, scope);
        return records.report(workbook, scope, session.profile);
      }));
      // Uma resposta do filtro anterior nunca substitui o período atual.
      if (request !== state.request) return;
      render(reports, session.profile);
      $("overviewFeedback").textContent = view === "reports" ? "Relatórios disponíveis para consulta na tela." : "";
    } catch (error) {
      if (request !== state.request) return;
      $("overviewFeedback").textContent = error.message || "Não foi possível consultar suas turmas. Tente novamente.";
    } finally {
      if (request === state.request) $("teacherOverview").setAttribute("aria-busy", "false");
    }
  }

  $("overviewSemester").value = state.semester;
  $("overviewBimester").value = String(state.bimester);
  for (const [id, property] of [["overviewSemester", "semester"], ["overviewBimester", "bimester"]]) {
    select?.enhance($(id));
    $(id).addEventListener("change", () => {
      state[property] = property === "bimester" ? Number($(id).value) : $(id).value;
      load();
    });
  }
  document.addEventListener("alunotec:yearchange", () => {
    state.year = String(window.AlunoTecShell.getYear());
    load();
  });
  load();
})();
