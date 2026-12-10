/* Área do professor: todos os dados vêm da sessão e da API autorizada.
   Ano/semestre escolhem atribuições; bimestre escolhe os registros. */
(() => {
  "use strict";

  if (window.AlunoTecAccess?.canUseCurrentPage?.() === false) return;
  if (window.AlunoTecPermissions && window.AlunoTecPermissions.teacherSection(location.search) !== "electives") return;
  // $: Executa a etapa correspondente.
  const $ = id => document.getElementById(id);
  const service = window.AlunoTecTeacherService;
  const core = window.AlunoTecAttendance;
  const records = window.AlunoTecTeacherRecords;
  const calendar = window.AlunoTecCalendar;
  const select = window.AlunoTecSelect;
  const esc = core.escapeHTML;
  const actions = {
    attendance: "Frequência",
    diary: "Diário",
    grades: "Notas",
    reports: "Relatórios"
  };
  const panels = {
    attendance: "portalAttendancePanel",
    diary: "portalDiaryPanel",
    grades: "portalGradesPanel",
    reports: "portalReportsPanel"
  };
  const state = {
    user: null,
    classes: [],
    workbook: null,
    classId: "",
    action: "attendance",
    year: String(window.AlunoTecShell.getYear()),
    semester: "1",
    bimester: 1,
    currentBimester: null,
    totalStudents: null,
    draft: {},
    dirty: false,
    busy: false,
    version: 0,
    editor: null,
    diaryId: "",
    operation: "",
    pendingCall: null,
    contextChange: false
  };
  // uuid: Executa uuid.
  const uuid = () => crypto.randomUUID();
  // today: Obtém a etapa correspondente.
  const today = () => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Fortaleza",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(new Date());
    // part: Executa part.
    const part = key => parts.find(item => item.type === key).value;
    return `${part("year")}-${part("month")}-${part("day")}`;
  };
  // dateBR: Executa data br.
  const dateBR = value => core.validDate(value) ? value.split("-").reverse().join("/") : "—";
  // defaultDate: Executa default data.
  const defaultDate = () => today().startsWith(state.year) ? today() : `${state.year}-01-01`;
  // scope: Define a etapa correspondente.
  const scope = () => records.scope(state);
  // inactive: Executa inactive.
  const inactive = item => /^(inativ|inactive)/i.test(String(item?.status || ""));
  // canWrite: Verifica a permissão de write.
  const canWrite = action => state.workbook && !inactive(state.workbook.class) && state.workbook.permissions?.[action] === true;
  // feedback: Executa feedback.
  const feedback = (message, error = false) => {
    $("portalWorkspaceMessage").textContent = message;
    $("portalWorkspaceMessage").classList.toggle("is-error", error);
  };
  // setProfile: Define perfil.
  function setProfile(profile = null) {
    document.querySelectorAll(".profile strong").forEach(item => {
      item.textContent = profile?.name || "Professor";
    });
    document.querySelectorAll(".profile small").forEach(item => {
      item.textContent = "Professor";
    });
    document.querySelectorAll(".profile .avatar").forEach(item => {
      item.textContent = String(profile?.name || "Professor").split(/\s+/).slice(0, 2).map(part => part[0]).join("");
    });
  }
  // closeWorkspace: Fecha workspace.
  function closeWorkspace() {
    state.version++;
    state.workbook = null;
    state.classId = "";
    state.draft = {};
    state.dirty = false;
    state.editor = null;
    state.operation = "";
    state.pendingCall = null;
    $("portalWorkspace").hidden = true;
    ["portalAttendanceRows", "portalAttendanceHistory", "portalDiaryList", "portalGradeRows", "portalReportInfo", "portalReportAttendance", "portalReportDiary", "portalReportGrades"].forEach(id => $(id).replaceChildren());
    $("portalDiaryForm").reset();
    $("portalClassTitle").textContent = "";
    $("portalClassInfo").textContent = "";
    feedback("");
  }
  // deny: Executa deny.
  function deny(message) {
    closeWorkspace();
    state.user = null;
    state.classes = [];
    $("portalName").textContent = "";
    $("portalSubjectMetric").textContent = "—";
    $("portalClasses").replaceChildren();
    $("teacherPortal").hidden = true;
    $("teacherPortalGuard").hidden = false;
    $("portalGuardTitle").textContent = "Acesso às minhas eletivas";
    $("portalGuardText").textContent = message;
    setProfile();
  }
  // accessError: Executa access erro.
  function accessError(error) {
    return [401, 403].includes(error.status) || error.code === "ACCESS";
  }
  // verify: Verifica a etapa correspondente.
  async function verify() {
    if (!service.enabled) {
      const error = new Error("O acesso individual aguarda a autenticação e o banco compartilhado da escola. Os códigos do cadastro local não liberam acesso às turmas.");
      error.code = "ACCESS";
      throw error;
    }
    const user = await service.session();
    if (user.authenticated !== true || user.role !== "PROFESSOR" || !user.profile?.id || inactive(user.profile)) {
      const error = new Error("Entre com seu e-mail cadastrado e sua senha individual de professor para acessar as eletivas autorizadas.");
      error.code = "ACCESS";
      throw error;
    }
    if (state.user && String(user.profile.id) !== String(state.user.profile.id)) {
      deny("A conta foi alterada. Entre novamente para carregar as atribuições corretas.");
      const error = new Error("A sessão de professor foi alterada.");
      error.code = "ACCESS";
      throw error;
    }
    if (user.features?.teacherElectives !== true || user.features?.sharedAttendance !== true) {
      const error = new Error("A escola ainda precisa preparar o serviço de Eletivas e migrar a frequência existente antes de liberar os registros do professor.");
      error.code = "ACCESS";
      throw error;
    }
    state.user = user;
    return user;
  }
  // mayLeave: Executa may leave.
  function mayLeave() {
    if (state.busy) return false;
    return !state.dirty || window.confirm("Há alterações não salvas. Deseja descartá-las e continuar?");
  }
  // setBusy: Define busy.
  function setBusy(busy) {
    state.busy = busy;
    $("portalWorkspace").setAttribute("aria-busy", String(busy));
    $("portalSemester").disabled = busy;
    $("portalBimester").disabled = busy;
    select.refreshAll();
    // Impede alterar turma, data ou formulário durante uma gravação em andamento.
    $("teacherPortal").inert = busy;
  }
  // dates: Executa dates.
  function dates() {
    for (const id of ["portalAttendanceDate", "portalDiaryDate", "portalGradeDate"]) {
      $(id).min = `${state.year}-01-01`;
      $(id).max = `${state.year}-12-31`;
      if (!core.validDate($(id).value, state.year)) $(id).value = defaultDate();
    }
    calendar.refresh();
  }
  // renderClasses: Monta classes.
  function renderClasses() {
    const profile = state.user.profile;
    setProfile(profile);
    $("portalClassCount").textContent = state.classes.length;
    $("portalStudentCount").textContent = state.totalStudents ?? state.classes.reduce((sum, item) => sum + Number(item.studentCount || 0), 0);
    $("portalBimesterMetric").textContent = state.currentBimester ? `${state.currentBimester}º bimestre` : "Não informado";
    $("portalSubjectMetric").textContent = profile.subject || "Não informada";
    $("portalName").textContent = `Professor(a) ${profile.name || ""}`;
    $("portalYear").textContent = `Ano letivo ${state.year} · ${state.semester}º semestre · Registros do ${state.bimester}º bimestre`;
    $("portalFeedback").textContent = state.classes.length ? "Escolha uma eletiva e a atividade desejada. O bimestre não altera as atribuições do semestre." : "Nenhuma eletiva atribuída neste semestre. Consulte a secretaria.";
    $("portalClasses").innerHTML = state.classes.map(item => `
      <article class="portal-class">
        <div class="portal-class-heading">
          <span class="portal-class-icon"><svg class="at-icon" aria-hidden="true"><use href="#at-icon-capelo"/></svg></span>
          <div class="portal-class-copy"><h3>${esc(item.name)}</h3><p>${esc(item.subject || profile.subject || "Disciplina não informada")}</p><p>${esc(item.studentCount || 0)} aluno(s)</p></div>
          <span class="portal-class-status ${inactive(item) ? "is-inactive" : ""}">${esc(item.status || "Ativa")}</span>
        </div>
        <div class="portal-class-actions">${Object.entries(actions).map(([action, label]) => `<button type="button" data-portal-class="${esc(item.id)}" data-action="${action}" aria-label="${esc(label)} de ${esc(item.name)}">${label}</button>`).join("")}</div>
      </article>`).join("");
  }
  // loadClasses: Carrega classes.
  async function loadClasses({
    choosePeriod = false
  } = {}) {
    const request = ++state.version;
    $("portalFeedback").textContent = "Carregando suas atribuições…";
    try {
      await verify();
      const result = await service.classes(state.year, state.semester);
      if (request !== state.version) return;
      if (!Array.isArray(result.classes) || result.classes.some(item => !item.id || !item.name || !Number.isInteger(item.studentCount) || item.studentCount < 0) || new Set(result.classes.map(item => String(item.id))).size !== result.classes.length) throw new Error("O serviço retornou uma lista de eletivas inválida.");
      state.classes = result.classes;
      state.totalStudents = Number.isInteger(result.totalStudents) && result.totalStudents >= 0 ? result.totalStudents : null;
      state.currentBimester = [1, 2, 3, 4].includes(Number(result.currentBimester)) ? Number(result.currentBimester) : null;
      if (choosePeriod && state.currentBimester) {
        state.bimester = state.currentBimester;
        $("portalBimester").value = String(state.bimester);
        select.refresh($("portalBimester"));
      }
      $("teacherPortalGuard").hidden = true;
      $("teacherPortal").hidden = false;
      renderClasses();
    } catch (error) {
      if (request === state.version) deny(error.message);
    }
  }
  // selectedCall: Executa selected chamada.
  function selectedCall() {
    const id = core.key({
      ...scope(),
      date: $("portalAttendanceDate").value,
      shift: $("portalAttendanceShift").value
    });
    return state.workbook.selectedAttendance?.id === id ? state.workbook.selectedAttendance : state.workbook.attendance.find(call => call.id === id) || null;
  }
  // canEditCall: Verifica a permissão de edit chamada.
  function canEditCall() {
    const call = selectedCall();
    return canWrite("attendance") && core.teacherMayEdit(call, state.user.profile.id) && (!call || Number(call.bimester) === state.bimester);
  }
  // renderAttendance: Monta frequência.
  function renderAttendance() {
    const data = state.workbook;
    const call = selectedCall();
    const editable = canEditCall();
    state.draft = core.draftFor(data.students, call);
    $("portalAttendanceDate").disabled = false;
    $("portalAttendanceShift").disabled = false;
    $("portalMarkAll").disabled = !editable || !data.students.length;
    $("portalSaveAttendance").disabled = !editable || !data.students.length;
    $("portalAttendanceNotice").textContent = call && Number(call.bimester) !== state.bimester ? `Esta data já tem chamada vinculada ao ${call.bimester}º bimestre. Selecione aquele período para consultá-la.` : !editable ? "Consulta: esta chamada está protegida ou a turma não permite lançamentos. Registros do agente educacional são preservados." : call ? "Chamada do professor carregada. As alterações usarão a revisão confirmada pelo servidor." : "Marque a presença ou ausência de todos os alunos e salve a chamada.";
    renderAttendanceRows();
    $("portalAttendanceHistory").innerHTML = data.attendance.length ? [...data.attendance].sort((a, b) => b.date.localeCompare(a.date)).map(item => `
      <button type="button" class="portal-history-button" data-call-date="${esc(item.date)}" data-call-shift="${esc(item.shift || "Todos")}">
        <strong>${dateBR(item.date)} · ${esc(item.shift || "Todos")}</strong>
        <span>${item.source === "teacher" ? "Professor" : "Agente educacional"} · ${Object.keys(item.students).length} aluno(s)</span>
      </button>`).join("") : '<p class="portal-muted">Nenhuma chamada registrada neste bimestre.</p>';
  }
  // renderAttendanceRows: Monta frequência rows.
  function renderAttendanceRows() {
    const editable = canEditCall();
    $("portalAttendanceRows").innerHTML = state.workbook.students.length ? state.workbook.students.map((student, index) => {
      const current = state.draft[student.id]?.status || "";
      // Justificativas e anexos são consultados; seu tratamento continua no fluxo do agente.
      const locked = !editable || current === "justificado";
      return `<tr><td>${index + 1}</td><td>${esc(student.name)}</td><td>${esc(student.originClassName || "—")}</td><td><div class="status-actions">
        ${core.statusButton(student.id, "presente", "Presente", current, locked)}
        ${core.statusButton(student.id, "ausente", "Ausente", current, locked)}
        ${current === "justificado" ? '<span class="portal-muted">Justificado</span>' : ""}
      </div></td></tr>`;
    }).join("") : '<tr><td colspan="4">Nenhum aluno autorizado para esta data.</td></tr>';
  }
  // newDiary: Executa new diary.
  function newDiary(entry = null, consult = false) {
    state.editor = entry;
    state.diaryId = entry?.id || uuid();
    $("portalDiaryElective").value = state.workbook.class.name;
    $("portalDiaryClass").value = state.workbook.class.groupName || state.workbook.class.name;
    $("portalDiaryBimester").value = `${state.bimester}º bimestre`;
    $("portalDiaryDate").value = entry?.date || defaultDate();
    $("portalDiaryContent").value = entry?.content || "";
    $("portalDiaryActivities").value = entry?.activities || "";
    $("portalDiaryObservations").value = entry?.observations || "";
    $("portalDiarySignature").value = entry?.signature?.name || state.user.profile.name || "";
    const locked = consult || !canWrite("diary") || entry?.canEdit === false;
    $("portalDiaryFields").disabled = locked;
    $("portalDiaryDate").disabled = locked;
    $("portalSaveDiary").hidden = locked;
    $("portalNewDiary").disabled = !canWrite("diary");
    calendar.refresh();
    state.dirty = false;
  }
  // diaryCards: Executa diary cards.
  function diaryCards(entries, interactive = false) {
    return entries.length ? [...entries].sort((a, b) => b.date.localeCompare(a.date)).map(entry => `
      <article class="portal-history-item"><strong>${dateBR(entry.date)} · ${entry.bimester}º bimestre</strong>
        <p><b>Conteúdo:</b> ${esc(entry.content)}</p><p><b>Atividades:</b> ${esc(entry.activities)}</p>
        <p><b>Observações:</b> ${esc(entry.observations || "—")}</p><small>Assinatura: ${esc(entry.signature.name)}</small>
        ${interactive ? `<div class="portal-history-actions"><button type="button" class="management-button secondary" data-diary-id="${esc(entry.id)}" data-diary-mode="consult">Consultar</button>${canWrite("diary") && entry.canEdit !== false ? `<button type="button" class="management-button secondary" data-diary-id="${esc(entry.id)}" data-diary-mode="edit">Editar</button>` : ""}</div>` : ""}
      </article>`).join("") : '<p class="portal-muted">Nenhum registro no bimestre selecionado.</p>';
  }
  // renderGrades: Monta grades.
  function renderGrades() {
    const data = state.workbook;
    $("portalSaveGrades").disabled = !canWrite("grades") || !data.students.length;
    $("portalGradeDate").disabled = !canWrite("grades");
    $("portalGradeRows").innerHTML = data.students.length ? data.students.map(student => {
      const grade = data.grades.find(item => String(item.studentId) === String(student.id));
      const disabled = !canWrite("grades") || grade?.canEdit === false ? "disabled" : "";
      return `<tr data-grade-student="${esc(student.id)}"><th scope="row">${esc(student.name)}</th>
        <td><input class="portal-grade-input" type="text" inputmode="decimal" data-grade-field="assessmentGrade" value="${esc(grade?.assessmentGrade ?? "")}" aria-label="Nota da avaliação de ${esc(student.name)}" ${disabled}></td>
        <td><input class="portal-grade-input" type="text" inputmode="decimal" data-grade-field="bimesterGrade" value="${esc(grade?.bimesterGrade ?? "")}" aria-label="Nota bimestral de ${esc(student.name)}" ${disabled}></td>
        <td><textarea class="portal-grade-input" data-grade-field="observations" rows="2" maxlength="20000" aria-label="Observações de ${esc(student.name)}" ${disabled}>${esc(grade?.observations || "")}</textarea></td>
        <td>${dateBR(grade?.recordedDate)}</td></tr>`;
    }).join("") : '<tr><td colspan="5">Nenhum aluno autorizado nesta turma.</td></tr>';
  }
  // renderReports: Monta reports.
  function renderReports() {
    const report = records.report(state.workbook, scope(), state.user.profile);
    $("portalReportInfo").innerHTML = `<p><strong>${esc(report.class.name)}</strong> · ${esc(report.class.status)}</p>
      <p>${esc(report.teacher.name)} · ${esc(report.teacher.subject || "Disciplina não informada")}</p><p>${state.year} · ${state.bimester}º bimestre</p>`;
    $("portalReportAttendance").innerHTML = report.attendance.length ? report.attendance.map(student => `<tr><th scope="row">${esc(student.name)}</th><td>${student.present}</td><td>${student.absent}</td><td>${student.justified}</td><td>${student.total ? `${student.rate.toFixed(1).replace(".", ",")}%` : "—"}</td></tr>`).join("") : '<tr><td colspan="5">Não há alunos ou chamadas neste período.</td></tr>';
    $("portalReportDiary").innerHTML = diaryCards(report.diary);
    const names = new Map(state.workbook.students.map(student => [String(student.id), student.name]));
    $("portalReportGrades").innerHTML = report.grades.length ? report.grades.map(grade => `<article class="portal-history-item"><strong>${esc(grade.studentName || names.get(String(grade.studentId)) || "Aluno do histórico")}</strong><p>Avaliação: ${esc(grade.assessmentGrade ?? "—")} · Nota bimestral: ${esc(grade.bimesterGrade ?? "—")}</p><p>${esc(grade.observations || "Sem observações.")}</p><small>${dateBR(grade.recordedDate)} · ${grade.bimester}º bimestre</small></article>`).join("") : '<p class="portal-muted">Nenhuma nota lançada neste bimestre.</p>';
  }
  // renderWorkspace: Monta workspace.
  function renderWorkspace() {
    const data = state.workbook;
    $("portalClassTitle").textContent = data.class.name;
    $("portalClassInfo").textContent = `${state.year} · ${state.semester}º semestre · ${state.bimester}º bimestre · ${data.students.length} aluno(s)`;
    for (const [action, id] of Object.entries(panels)) $(id).hidden = action !== state.action;
    document.querySelectorAll("[data-portal-tab]").forEach(button => {
      const selected = button.dataset.portalTab === state.action;
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
    });
    dates();
    renderAttendance();
    newDiary();
    $("portalDiaryList").innerHTML = diaryCards(data.diary, true);
    renderGrades();
    renderReports();
    state.dirty = false;
    $("portalWorkspace").hidden = false;
    select.refreshAll();
    calendar.refresh();
  }
  // openClass: Abre turma.
  async function openClass(id, action = state.action, focus = true) {
    if (state.busy || !Object.hasOwn(actions, action) || !state.classes.some(item => String(item.id) === String(id))) return;
    state.classId = String(id);
    state.action = action;
    state.workbook = null;
    state.dirty = false;
    state.operation = "";
    state.pendingCall = null;
    const request = ++state.version;
    $("portalWorkspace").hidden = true;
    $("portalFeedback").textContent = `Carregando ${actions[action].toLowerCase()}…`;
    try {
      await verify();
      const selected = scope();
      const date = $("portalAttendanceDate").value || defaultDate();
      const shift = $("portalAttendanceShift").value || "Todos";
      const result = await service.workbook(id, {
        ...selected,
        date,
        shift
      });
      if (request !== state.version) return;
      records.validateWorkbook(result, selected, state.user.profile.id);
      if (result.selectedAttendance && (result.selectedAttendance.date !== date || result.selectedAttendance.shift !== shift)) throw new Error("A chamada retornada não corresponde à data e ao turno selecionados.");
      result.requested = {
        date,
        shift
      };
      state.workbook = result;
      feedback("");
      renderWorkspace();
      renderClasses();
      if (focus) $("portalClassTitle").focus();
    } catch (error) {
      if (request !== state.version) return;
      if (accessError(error)) deny(error.message);else {
        closeWorkspace();
        $("portalFeedback").textContent = error.message;
      }
    }
  }
  // dirty: Executa dirty.
  function dirty() {
    state.dirty = true;
    state.operation = "";
    state.pendingCall = null;
    feedback("Há alterações não salvas.");
  }
  // A confirmação da API é obrigatória antes de apresentar o registro como salvo.
  async function save(task, success) {
    if (state.busy || !state.workbook) return;
    const selected = scope();
    const classId = state.classId;
    const action = state.action;
    let committed = false;
    setBusy(true);
    feedback("Salvando…");
    try {
      await verify();
      await task(selected);
      committed = true;
      state.dirty = false;
      setBusy(false);
      await openClass(classId, action, false);
      if (state.workbook) feedback(success);else $("portalFeedback").textContent = `${success} Não foi possível atualizar a consulta; abra a eletiva novamente.`;
    } catch (error) {
      if (accessError(error)) deny(error.message);else feedback(committed ? `${success} Reabra a eletiva para atualizar a consulta.` : error.message, !committed);
    } finally {
      setBusy(false);
    }
  }
  // saveAttendance: Salva frequência.
  function saveAttendance() {
    if (!state.workbook || !canEditCall()) return;
    save(async selected => {
      const previous = selectedCall();
      const call = state.pendingCall || core.createCall({
        ...selected,
        className: state.workbook.class.name,
        type: "electives",
        date: $("portalAttendanceDate").value,
        shift: $("portalAttendanceShift").value,
        roster: state.workbook.students,
        draft: state.draft,
        previous
      });
      state.pendingCall = call;
      state.operation ||= uuid();
      const result = await service.recordAttendance({
        semester: selected.semester,
        calls: [call],
        expectedRevisions: {
          [call.id]: previous?.revision ?? null
        },
        operationId: state.operation
      });
      if (result.committed !== true || !Array.isArray(result.calls) || result.calls.length !== 1) throw new Error("O servidor não confirmou o salvamento da chamada.");
      const confirmed = core.validateCall(result.calls[0], {
        remote: true
      });
      if (confirmed.id !== call.id || confirmed.source !== "teacher" || confirmed.type !== "electives" || String(confirmed.teacherId) !== String(state.user.profile.id) || Number(confirmed.bimester) !== selected.bimester || confirmed.revision <= (previous?.revision || 0)) throw new Error("O servidor retornou uma confirmação de chamada inválida.");
    }, "Chamada salva na fonte compartilhada de Frequência > Eletivas.");
  }
  // saveDiary: Salva diary.
  function saveDiary(event) {
    event.preventDefault();
    if (!canWrite("diary") || $("portalDiaryFields").disabled) return;
    save(async selected => {
      const payload = records.diaryPayload(selected, {
        id: state.diaryId,
        date: $("portalDiaryDate").value,
        content: $("portalDiaryContent").value,
        activities: $("portalDiaryActivities").value,
        observations: $("portalDiaryObservations").value,
        signature: $("portalDiarySignature").value
      }, state.editor);
      state.operation ||= uuid();
      const result = await service.saveDiary(selected.classId, {
        ...payload,
        operationId: state.operation
      });
      records.checkRecord(result.entry, selected, state.user.profile.id);
      if (!core.validDate(result.entry.date, selected.year) || result.entry.id !== payload.id || result.entry.revision <= (payload.expectedRevision || 0) || result.entry.signature?.teacherId !== state.user.profile.id || !result.entry.signature?.name) throw new Error("O servidor não confirmou a revisão e a assinatura do diário.");
    }, "Registro do diário salvo.");
  }
  // saveGrades: Salva grades.
  function saveGrades() {
    if (!canWrite("grades")) return;
    save(async selected => {
      const rows = [...$("portalGradeRows").querySelectorAll("[data-grade-student]")].map(row => ({
        studentId: row.dataset.gradeStudent,
        ...Object.fromEntries([...row.querySelectorAll("[data-grade-field]")].map(input => [input.dataset.gradeField, input.value]))
      }));
      const changes = records.gradeChanges(selected, state.user.profile.id, state.workbook.students, rows, state.workbook.grades, $("portalGradeDate").value);
      if (!changes.length) throw new Error("Não há notas alteradas para salvar.");
      state.operation ||= uuid();
      const result = await service.saveGrades(selected.classId, {
        ...selected,
        grades: changes,
        operationId: state.operation
      });
      if (result.committed !== true || !Array.isArray(result.grades) || result.grades.length !== changes.length) throw new Error("O servidor não confirmou todas as notas do lançamento.");
      const ids = new Set();
      for (const grade of result.grades) {
        records.checkRecord(grade, selected, state.user.profile.id);
        const sent = changes.find(item => item.id === grade.id);
        if (!sent || ids.has(grade.id) || grade.studentId !== sent.studentId || grade.revision <= (sent.expectedRevision || 0)) throw new Error("O servidor retornou uma confirmação de notas inválida.");
        if (!core.validDate(grade.recordedDate, selected.year)) throw new Error("A confirmação das notas tem data inválida.");
        records.numericGrade(grade.assessmentGrade);
        records.numericGrade(grade.bimesterGrade);
        ids.add(grade.id);
      }
    }, "Notas salvas para a turma e o bimestre selecionados.");
  }
  // revalidate: Executa revalidate.
  async function revalidate() {
    if (state.busy || document.hidden || !state.user) return;
    const request = state.version;
    try {
      await verify();
      const result = await service.classes(state.year, state.semester);
      if (request !== state.version) return;
      if (!Array.isArray(result.classes) || state.classId && !result.classes.some(item => String(item.id) === state.classId)) {
        const error = new Error("A atribuição desta eletiva foi alterada. Reabra a área do professor.");
        error.code = "ACCESS";
        throw error;
      }
      if (state.classId && !state.dirty) await openClass(state.classId, state.action, false);
    } catch (error) {
      if (request === state.version && accessError(error)) deny(error.message);else if (request === state.version) feedback("Não foi possível verificar a sessão. Os rascunhos permanecem nesta página; a gravação exige conexão e autorização.", true);
    }
  }
  // initialize: Inicializa a etapa correspondente.
  function initialize() {
    const current = today();
    state.semester = Number(current.slice(5, 7)) <= 6 ? "1" : "2";
    $("portalSemester").value = state.semester;
    for (const id of ["portalSemester", "portalBimester", "portalAttendanceShift"]) select.enhance($(id));
    dates();
    setProfile();
    $("portalClasses").addEventListener("click", event => {
      const button = event.target.closest("[data-portal-class]");
      if (button && mayLeave()) openClass(button.dataset.portalClass, button.dataset.action);
    });
    $("portalTabs").addEventListener("click", event => {
      const button = event.target.closest("[data-portal-tab]");
      if (button && button.dataset.portalTab !== state.action && mayLeave()) openClass(state.classId, button.dataset.portalTab, false);
    });
    $("portalTabs").addEventListener("keydown", event => {
      const tabs = [...$("portalTabs").querySelectorAll("[data-portal-tab]")];
      const index = tabs.indexOf(event.target);
      const target = {
        ArrowRight: (index + 1) % tabs.length,
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1
      }[event.key];
      if (target != null) {
        event.preventDefault();
        tabs[target].focus();
        tabs[target].click();
      }
    });
    $("closePortalWorkspace").addEventListener("click", () => {
      if (mayLeave()) closeWorkspace();
    });
    for (const [id, property] of [["portalSemester", "semester"], ["portalBimester", "bimester"]]) {
      $(id).addEventListener("change", async () => {
        if (!mayLeave()) {
          $(id).value = String(state[property]);
          select.refresh($(id));
          return;
        }
        const oldClass = state.classId;
        const action = state.action;
        state[property] = property === "bimester" ? Number($(id).value) : $(id).value;
        closeWorkspace();
        if (property === "semester") await loadClasses();else {
          renderClasses();
          if (oldClass) await openClass(oldClass, action);
        }
      });
    }
    document.addEventListener("alunotec:yearchange", async () => {
      if (state.contextChange) return;
      if (!mayLeave()) {
        state.contextChange = true;
        window.AlunoTecShell.setYears([], state.year, false);
        state.contextChange = false;
        return;
      }
      state.year = String(window.AlunoTecShell.getYear());
      closeWorkspace();
      dates();
      await loadClasses({
        choosePeriod: true
      });
    });
    for (const id of ["portalAttendanceDate", "portalAttendanceShift"]) {
      $(id).addEventListener("change", () => {
        if (!state.workbook || state.busy) return;
        const old = state.workbook.requested || {};
        if (!mayLeave()) {
          $("portalAttendanceDate").value = old.date || defaultDate();
          $("portalAttendanceShift").value = old.shift === "Todos" ? "" : old.shift || "";
          calendar.refresh();
          select.refreshAll();
          return;
        }
        openClass(state.classId, "attendance", false);
      });
    }
    $("portalAttendanceRows").addEventListener("click", event => {
      const button = event.target.closest("[data-status]");
      if (!button || button.disabled || state.busy || !canEditCall() || !["presente", "ausente"].includes(button.dataset.status)) return;
      const id = button.dataset.student;
      if (!Object.hasOwn(state.draft, id) || state.draft[id].status === "justificado") return;
      state.draft[id] = {
        ...state.draft[id],
        status: button.dataset.status
      };
      dirty();
      renderAttendanceRows();
    });
    $("portalMarkAll").addEventListener("click", () => {
      if (state.busy || !canEditCall()) return;
      for (const item of Object.values(state.draft)) if (!item.status) item.status = "presente";
      dirty();
      renderAttendanceRows();
    });
    $("portalSaveAttendance").addEventListener("click", saveAttendance);
    $("portalAttendanceHistory").addEventListener("click", event => {
      const button = event.target.closest("[data-call-date]");
      if (!button || !mayLeave()) return;
      $("portalAttendanceDate").value = button.dataset.callDate;
      $("portalAttendanceShift").value = button.dataset.callShift === "Todos" ? "" : button.dataset.callShift;
      openClass(state.classId, "attendance", false);
    });
    $("portalNewDiary").addEventListener("click", () => {
      if (mayLeave() && canWrite("diary")) {
        newDiary();
        feedback("");
      }
    });
    $("portalDiaryList").addEventListener("click", event => {
      const button = event.target.closest("[data-diary-id]");
      if (!button || !mayLeave()) return;
      const entry = state.workbook.diary.find(item => item.id === button.dataset.diaryId);
      if (entry) {
        newDiary(entry, button.dataset.diaryMode === "consult");
        feedback("");
        $("portalDiaryContent").focus();
      }
    });
    $("portalDiaryForm").addEventListener("input", dirty);
    $("portalDiaryForm").addEventListener("submit", saveDiary);
    $("portalGradeRows").addEventListener("input", dirty);
    $("portalGradeDate").addEventListener("input", dirty);
    $("portalSaveGrades").addEventListener("click", saveGrades);
    window.addEventListener("beforeunload", event => {
      if (state.dirty || state.busy) {
        event.preventDefault();
        event.returnValue = "";
      }
    });
    window.addEventListener("focus", revalidate);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) revalidate();
    });
    loadClasses({
      choosePeriod: true
    });
  }
  // Vincula antes da inicialização automática do calendário compartilhado.
  calendar.bind({
    input: $("portalAttendanceDate"),
    title: "Data da aula",
    marks: () => new Map((state.workbook?.attendance || []).filter(call => call.shift === ($("portalAttendanceShift").value || "Todos")).map(call => [call.date, "complete"]))
  });
  document.addEventListener("DOMContentLoaded", initialize);
})();
