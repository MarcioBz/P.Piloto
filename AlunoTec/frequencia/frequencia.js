/* ==========================================================
   ALUNOTEC | MAPA DE EDIÇÃO — LÓGICA DE FREQUÊNCIA
   Ordem aproximada: chaves/helpers; turmas e remanejamentos; montagem
   da chamada e estatísticas; alertas/anexos; calendário; gravação e
   edição; conexão e eventos. Os IDs vêm de frequencia.html. As chaves
   de armazenamento conectam esta tela às telas de Turmas e Alunos.
   Para editar uma ação, pesquise o nome da função com Ctrl+F.
========================================================== */

(() => {
  "use strict";
  if (window.AlunoTecAccess?.canUseCurrentPage?.() === false) return;


  const KEYS = {
    classes: "alunotec_turmas_v2",
    year: "alunotecSchoolYear",
    remaps: "alunotec_alunos_remanejamentos_v1",
    attendance: "alunotec_frequencia_v1",
    alerts: "alunotec_frequencia_alertas_v1",
    activities: "alunotec_turmas_activity_v1",
    dismissedAlerts: "alunotec_frequencia_alertas_ocultos_v1",
  };

  // $: Executa a etapa correspondente.
  const $ = (id) => document.getElementById(id);
  const attendanceCore = window.AlunoTecAttendance;
  const attendanceSync = window.AlunoTecAttendanceSync;
  let saving = false;
  let syncing = false;
  let loadedCall = null;
  let loadedCallKey = "";
  let classes = [],
    classType = "base",
    roster = [],
    draft = {},
    toastTimer,
    attachmentUrl = null;
  const editingRows = new Set();
  const dirtyRows = new Set();
  const collator = new Intl.Collator("pt-BR", {
    sensitivity: "base",
    numeric: true,
  });

  // read: Lê a etapa correspondente.
  const read = (key, fallback) => {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
      return fallback;
    }
  };
  // write: Grava a etapa correspondente.
  const write = (key, value) =>
    localStorage.setItem(key, JSON.stringify(value));
  // uid: Executa uid.
  const uid = () =>
    `freq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const esc = window.AlunoTecUtils.escapeHTML;
  // normalize: Normaliza a etapa correspondente.
  const normalize = (value) =>
    String(value ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  // isoDate: Executa iso data.
  const isoDate = (date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  // today: Obtém a etapa correspondente.
  const today = () => isoDate(new Date());

  /* ==========================================================
     DATAS, AVISOS E DADOS LOCAIS
     Centraliza formatação de datas, avisos e leitura dos registros salvos usados pela chamada.
  ========================================================== */
  // dateBR: Executa data br.
  function dateBR(value) {
    if (!value) return "";
    const [year, month, day] = value.split("-");
    return `${day}/${month}/${year}`;
  }
  // toast: Executa toast.
  function toast(message) {
    $("toast").textContent = message;
    $("toast").classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("toast").classList.remove("show"), 2800);
  }

  // calls: Executa calls.
  function calls() {
    const data = read(KEYS.attendance, {});
    return data && typeof data === "object" ? data : {};
  }
  // loadClasses: Carrega classes.
  function loadClasses() {
    const data = read(KEYS.classes, {});
    return ["base", "electives"].flatMap((type) => (Array.isArray(data?.[type]) ? data[type] : [])
      .filter((c) => c && c.id != null)
      .map((c) => ({
        ...c,
        type,
        id: String(c.id),
        students: Array.isArray(c.students) ? c.students : [],
      })));
  }
  // availableClasses: Executa available classes.
  function availableClasses(year, type = classType) {
    return classes.filter((c) => c.type === type && classSchoolYear(c) === String(year) &&
      !normalize(c.status).startsWith("inativ"))
      .sort((a, b) => collator.compare(a.name || "", b.name || ""));
  }
  // callClassType: Executa chamada turma type.
  function callClassType(call) {
    if (call.type === "elective" || call.type === "electives") return "electives";
    if (call.type === "base") return "base";
    return classes.find((item) => item.id === String(call.classId) &&
      (!call.year || classSchoolYear(item) === String(call.year)))?.type || "base";
  }
  // classSchoolYear: Executa turma escola ano letivo.
  function classSchoolYear(classItem) {
    return String(
      window.AlunoTecShell?.getClassYear?.(
        classItem?.id,
        classItem?.year || classItem?.date?.slice?.(0, 4),
      ) ||
        classItem?.year ||
        classItem?.date?.slice?.(0, 4) ||
        new Date().getFullYear(),
    );
  }
  // attendanceSchoolYear: Executa frequência escola ano letivo.
  function attendanceSchoolYear(call) {
    if (/^\d{4}$/.test(String(call?.year || ""))) return String(call.year);
    const dateYear = String(call?.date || "").slice(0, 4);
    if (/^\d{4}$/.test(dateYear)) return dateYear;
    const classItem = classes.find(
      (item) => String(item.id) === String(call?.classId),
    );
    return classItem
      ? classSchoolYear(classItem)
      : String(
          window.AlunoTecShell?.getClassYear?.(
            call?.classId,
            call?.year || call?.date?.slice?.(0, 4),
          ) ||
            call?.year ||
            call?.date?.slice?.(0, 4) ||
            "",
        );
  }
  // flattenRemaps: Executa flatten remaps.
  function flattenRemaps() {
    const raw = read(KEYS.remaps, []);
    if (Array.isArray(raw)) return raw;
    if (!raw || typeof raw !== "object") return [];
    for (const key of [
      "movements",
      "remanejamentos",
      "historico",
      "history",
      "items",
      "data",
    ]) {
      if (Array.isArray(raw[key])) return raw[key];
    }
    return Object.values(raw).flatMap((value) =>
      Array.isArray(value)
        ? value
        : value && typeof value === "object"
          ? [value]
          : [],
    );
  }
  // movementDateKey: Executa movement data chave.
  function movementDateKey(value) {
    const raw = String(value ?? "");
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return raw.slice(0, 10);
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    // part: Executa part.
    const part = (type) =>
      parts.find((item) => item.type === type)?.value || "";
    return `${part("year")}-${part("month")}-${part("day")}`;
  }
  // movementFields: Executa movement campos.
  function movementFields(item) {
    return {
      studentId: String(
        item.studentId ?? item.alunoId ?? item.idAluno ?? item.student_id ?? "",
      ),
      destinationId: String(
        item.destinationClassId ??
          item.toClassId ??
          item.turmaDestinoId ??
          item.destinoId ??
          item.classToId ??
          "",
      ),
      sourceId: String(item.sourceClassId ?? item.fromClassId ?? item.turmaOrigemId ?? item.origemId ?? ""),
      date: movementDateKey(
        item.date ??
          item.data ??
          item.movedAt ??
          item.createdAt ??
          item.dataRemanejamento ??
          "0000-00-00",
      ),
      cancelled: item.status === "Cancelado" || item.cancelled === true || item.active === false,
    };
  }
  // effectiveClassFor: Executa effective turma for.
  function effectiveClassFor(student, source, date) {
    const links = window.AlunoTecStudents?.info(student, {
      classId: source.id, year: classSchoolYear(source), date,
    });
    if (source.type === "electives") {
      const raw = links?.history || [
        ...(Array.isArray(student.transferHistory) ? student.transferHistory.map(event => ({ ...event, type: event.type || "elective" })) : []),
        ...flattenRemaps(),
      ];
      const history = raw.filter(event => ["elective", "electives"].includes(event.type))
        .map(movementFields).filter(event => !event.cancelled && event.sourceId && event.destinationId &&
          (!event.studentId || event.studentId === String(student.id)))
        .sort((a, b) => a.date.localeCompare(b.date));
      // Restringe o histórico à eletiva desta matrícula, mesmo com o mesmo ID em várias eletivas.
      const related = new Set([source.id]);
      let expanded = true;
      while (expanded) {
        expanded = false;
        history.forEach(event => {
          if (!related.has(event.sourceId) && !related.has(event.destinationId)) return;
          for (const id of [event.sourceId, event.destinationId]) {
            if (!related.has(id)) { related.add(id); expanded = true; }
          }
        });
      }
      const changes = history.filter(event => related.has(event.sourceId) && related.has(event.destinationId));
      let destination = changes[0]?.sourceId || source.id;
      changes.filter(event => event.date <= date).forEach(event => { destination = event.destinationId; });
      return String(destination);
    }
    if (links?.current.id) return links.current.id;
    const direct =
      student.frequencyClassId ??
      student.attendanceClassId ??
      student.turmaFrequenciaId;
    if (direct) return String(direct);
    let destination = source.id;
    flattenRemaps()
      .filter(item => !["elective", "electives"].includes(item.type))
      .map(movementFields)
      .filter(
        (item) =>
          item.studentId === String(student.id) &&
          item.destinationId &&
          !item.cancelled &&
          item.date <= date,
      )
      .sort((a, b) => a.date.localeCompare(b.date))
      .forEach((item) => {
        destination = item.destinationId;
      });
    return String(destination);
  }

  /* ==========================================================
     FILTROS
     Sincroniza seletores personalizados com os campos nativos correspondentes.
  ========================================================== */
  // setupCustomSelect: Executa setup custom select.
  function setupCustomSelect(select) {
    if (select.dataset.customReady) return;
    select.dataset.customReady = "true";
    const wrap = document.createElement("div");
    wrap.className = "custom-select native-hidden";
    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "custom-select-trigger";
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    trigger.innerHTML = `<span class="select-label"></span><svg class="select-chevron" aria-hidden="true"><use href="#i-chevron-down"></use></svg>`;

    const menu = document.createElement("div");
    menu.className = "custom-select-menu";
    menu.hidden = true;
    menu.setAttribute("role", "listbox");
    wrap.append(trigger, menu);

    trigger.addEventListener("click", () => {
      const open = wrap.classList.toggle("open");
      menu.hidden = !open;
      trigger.setAttribute("aria-expanded", String(open));
    });
    menu.addEventListener("click", (event) => {
      const option = event.target.closest("[data-value]");
      if (!option) return;
      select.value = option.dataset.value;
      menu.hidden = true;
      wrap.classList.remove("open");
      trigger.setAttribute("aria-expanded", "false");
      refreshCustomSelect(select);
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    select.addEventListener("change", () => refreshCustomSelect(select));
    refreshCustomSelect(select);
  }

  // refreshCustomSelect: Atualiza custom select.
  function refreshCustomSelect(select) {
    if (!select?.dataset.customReady) return;
    const wrap = select.parentElement;
    const trigger = wrap.querySelector(".custom-select-trigger");
    const menu = wrap.querySelector(".custom-select-menu");
    trigger.disabled = select.disabled;
    trigger.querySelector(".select-label").textContent =
      select.options[select.selectedIndex]?.textContent || "Selecione";
    menu.innerHTML = [...select.options]
      .map(
        (option) =>
          `<button type="button" role="option" aria-selected="${option.selected}" class="custom-select-option ${option.selected ? "selected" : ""}" data-value="${esc(option.value)}">${esc(option.textContent)}</button>`,
      )
      .join("");
  }

  /* ==========================================================
     TURMA E LISTA
     Localiza a turma, a chamada do dia e os estudantes que devem aparecer na tabela.
  ========================================================== */
  // selectedClass: Executa selected turma.
  function selectedClass() {
    return classes.find((c) => c.id === $("classSelect").value && c.type === classType &&
      classSchoolYear(c) === localStorage.getItem(KEYS.year));
  }
  // callId: Executa chamada id.
  function callId(classId, date, shift) {
    return attendanceCore.key({ year: localStorage.getItem(KEYS.year), classId, date, shift });
  }

  // isAttendanceDate: Confere frequência data.
  function isAttendanceDate(value, year = localStorage.getItem(KEYS.year)) {
    return attendanceCore.validDate(value, year);
  }
  // attendanceDateForYear: Executa frequência data for ano letivo.
  function attendanceDateForYear(year) {
    year = String(year);
    if (today().slice(0, 4) === year) return today();
    const recorded = Object.values(calls()).filter(call => attendanceSchoolYear(call) === year &&
      isAttendanceDate(call?.date, year)).map(call => call.date).sort();
    return recorded.at(-1) || `${year}-01-01`;
  }
  // syncAttendanceDate: Sincroniza frequência data.
  function syncAttendanceDate() {
    const year = localStorage.getItem(KEYS.year);
    if (!isAttendanceDate($("attendanceDate").value, year)) $("attendanceDate").value = attendanceDateForYear(year);
    $("dateDisplay").textContent = dateBR($("attendanceDate").value);
  }

  // getRoster: Busca roster.
  function getRoster(classItem, date) {
    if (!classItem) return [];
    const students = [];
    classes.filter((source) => source.type === classItem.type && classSchoolYear(source) === classSchoolYear(classItem)).forEach((source) =>
      source.students.forEach((student) => {
        if (!student || student.status === "Inativo") return;
        if (source.type === "electives" && student.linkedAt && movementDateKey(student.linkedAt) > date) return;
        if (effectiveClassFor(student, source, date) !== classItem.id) return;
        const links = window.AlunoTecStudents?.info(student, {
          classId: source.id, year: classSchoolYear(source), date,
        });
        students.push({
          ...student,
          id: String(student.id),
          originStudentId: String(student.originStudentId || student.sourceStudentId ||
            links?.linked.find(item => item.type === "base")?.id || student.id),
          originClassId: links?.origin.id || source.id,
          originClassName: links?.origin.name || source.name,
          remanejado: links ? Boolean(links.baseRemapped ||
            (source.type === "electives" && links.electiveRemapped)) : source.id !== classItem.id,
        });
      }),
    );
    return [
      ...new Map(students.map((student) => [student.id, student])).values(),
    ].sort((a, b) => collator.compare(a.name || "", b.name || ""));
  }

  // monthlyAbsences: Executa monthly absences.
  function monthlyAbsences(studentId, date, classItem = selectedClass()) {
    const month = date.slice(0, 7);
    let absent = 0,
      justified = 0;
    Object.values(calls()).forEach((call) => {
      if (
        attendanceSchoolYear(call) !== localStorage.getItem(KEYS.year) ||
        (classItem && (callClassType(call) !== classItem.type ||
          (classItem.type === "electives" && String(call.classId) !== classItem.id))) ||
        !call.date?.startsWith(month)
      )
        return;
      const record = call.students?.[studentId];
      if (record?.status === "ausente") absent++;
      if (record?.status === "justificado") justified++;
    });
    return { absent, justified, total: absent + justified };
  }

  /* ==========================================================
     CHAMADA
     Renderiza os estudantes e liga os controles para marcar presença, ausência ou justificativa.
  ========================================================== */
  // attendanceIdentity: Executa frequência identity.
  function attendanceIdentity(student, classItem, date) {
    const links = window.AlunoTecStudents?.info(student, {
      classId: classItem.id, year: classSchoolYear(classItem), date,
    });
    // badge: Executa badge.
    const badge = value => `<span class="attendance-link-badge">${esc(value)}</span>`;
    const originName = student.originClassName || links?.origin.name;
    const electives = [...new Set((links?.electives || []).map(item => item.name).filter(Boolean))];
    return {
      name: `<span class="at-student-label"><span class="at-student-label-name">${esc(student.name || "Aluno sem nome")}</span>${student.remanejado ? '<span class="at-student-label-details"><span class="at-student-remapped">Remanejado</span></span>' : ""}</span>`,
      origin: originName ? badge(originName) : "—",
      electives: electives.length ? `<span class="attendance-link-list">${electives.map(badge).join("")}</span>` : "—",
    };
  }

  // render: Monta a etapa correspondente.
  function render() {
    classes = loadClasses();
    const classItem = selectedClass();
    renderClassBrowser(classItem);
    const showElectives = (classItem?.type || classType) === "base";
    const headers = ["Nº", "Aluno", "Turma de origem", ...(showElectives ? ["Eletiva"] : []), "Status", "Justificativa / anexo", "Ações"];
    $("attendanceTableHead").innerHTML = `<tr>${headers.map(label => `<th>${esc(label)}</th>`).join("")}</tr>`;
    const date = $("attendanceDate").value;
    const validDate = isAttendanceDate(date);
    const savedCall = classItem && validDate
      ? calls()[callId(classItem.id, date, $("shiftSelect").value)]
      : null;
    const key = classItem && validDate ? callId(classItem.id, date, $("shiftSelect").value) : "";
    if (!Object.keys(draft).length || key !== loadedCallKey) {
      loadedCall = savedCall ? attendanceCore.clone(savedCall) : null;
      loadedCallKey = key;
    }
    const previousDraft = draft;

    roster = validDate ? getRoster(classItem, date) : [];
    draft = {};
    roster.forEach((student) => {
      draft[student.id] = previousDraft[student.id]
        ? { ...previousDraft[student.id] }
        : savedCall?.students?.[student.id]
          ? { ...savedCall.students[student.id] }
          : { status: "" };
    });

    if (!classItem || !roster.length) {
      $("studentsTable").innerHTML =
        `<tr><td colspan="${headers.length}" class="empty-cell">${!classItem ? "Selecione uma turma para iniciar a chamada." : !validDate ? `Selecione uma data válida do ano letivo ${esc(localStorage.getItem(KEYS.year))}.` : "Não há alunos ativos nesta turma para a data selecionada."}</td></tr>`;
      $("tableSummary").textContent = classItem
        ? "0 alunos encontrados."
        : "Nenhum aluno carregado.";
      $("savedStatus").hidden = true;
      updateStats();
      return;
    }

    $("studentsTable").innerHTML = roster
      .map((student, index) => {
        const record = draft[student.id];
        const identity = attendanceIdentity(student, classItem, date);
        const saved = Boolean(savedCall?.students?.[student.id]);
        const editing = editingRows.has(student.id);
        const dirty = dirtyRows.has(student.id);
        const attachment = record.attachment
          ? `<div class="attachment-cell"><span class="attachment-info" title="${esc(record.attachment.name)}">${esc(record.attachment.name)}</span><button class="row-action view-attachment" type="button" data-view-attachment="${esc(record.attachment.id)}" data-attachment-name="${esc(record.attachment.name)}" data-attachment-type="${esc(record.attachment.type || "")}">Ver anexo</button></div>`
          : record.status === "justificado"
            ? `<span class="attachment-info">Justificada sem anexo</span>`
            : "—";

        let actions = "—";
        if (saved && editing && dirty) {
          actions = `<div class="row-actions"><button class="row-action save" type="button" data-row-action="save" data-student="${esc(student.id)}">Salvar</button><button class="row-action cancel" type="button" data-row-action="cancel" data-student="${esc(student.id)}">Cancelar</button></div>`;
        } else if (saved && editing) {
          actions = `<button class="row-action cancel" type="button" data-row-action="cancel" data-student="${esc(student.id)}">Cancelar</button>`;
        } else if (saved) {
          actions = `<button class="row-action" type="button" data-row-action="edit" data-student="${esc(student.id)}"><svg><use href="#i-edit"></use></svg>Editar</button>`;
        }

        const locked = saved && !editing ? "disabled" : "";
        return `<tr>
        <td>${index + 1}</td>
        <td>${identity.name}</td>
        <td>${identity.origin}</td>
        ${showElectives ? `<td>${identity.electives}</td>` : ""}
        <td><div class="status-actions">
          ${statusButton(student.id, "presente", "Presente", record.status, locked)}
          ${statusButton(student.id, "ausente", "Ausente", record.status, locked)}
          ${statusButton(student.id, "justificado", "Justificado", record.status, locked)}
        </div></td>
        <td>${attachment}</td><td>${actions}</td>
      </tr>`;
      })
      .join("");

    $("tableSummary").textContent =
      `${roster.length} aluno(s) · ${dateBR(date)}`;
    $("savedStatus").hidden = !savedCall;
    updateStats();
  }

  // statusButton: Executa situação botão.
  function statusButton(studentId, status, label, current, locked = "") {
    return attendanceCore.statusButton(studentId, status, label, current, locked);
  }

  /* ==========================================================
     RESUMO E ALERTAS
     Calcula os indicadores e identifica datas ou registros que precisam de atenção.
  ========================================================== */
  // updateStats: Atualiza stats.
  function updateStats() {
    const statuses = roster.map((student) => draft[student.id]?.status);
    const total = roster.length;
    const { present, absent, justified } = attendanceCore.summary(statuses.map(status => ({ status })));
    $("totalCount").textContent = total;
    $("presentCount").textContent = present;
    $("absentCount").textContent = absent;
    $("justifiedCount").textContent = justified;
    $("attendanceRate").textContent = total
      ? `${Math.round((present / total) * 100)}%`
      : "0%";
  }

  // registeredDates: Executa registered dates.
  function registeredDates() {
    const classItem = selectedClass();
    if (!classItem) return new Map();
    const selectedShift = $("shiftSelect").value || "Todos";
    const statuses = new Map();
    Object.values(calls())
      .filter(
        (call) =>
          attendanceSchoolYear(call) === localStorage.getItem(KEYS.year) &&
          callClassType(call) === classItem.type &&
          String(call.classId) === classItem.id &&
          String(call.shift || "Todos") === selectedShift,
      )
      .forEach((call) => {
        const students = getRoster(classItem, call.date);
        const complete =
          students.length > 0 &&
          students.every((student) =>
            Boolean(call.students?.[student.id]?.status),
          );
        if (complete || !statuses.has(call.date))
          statuses.set(call.date, complete ? "complete" : "partial");
      });

    const selectedDate = $("attendanceDate").value;
    if (selectedDate && selectedClass()?.id === classItem.id) {
      const students = getRoster(classItem, selectedDate);
      const hasDraft = students.some((student) =>
        Boolean(draft[student.id]?.status),
      );
      if (hasDraft && students.length) {
        statuses.set(
          selectedDate,
          students.every((student) => Boolean(draft[student.id]?.status))
            ? "complete"
            : "partial",
        );
      }
    }
    return statuses;
  }

  // weekStart: Executa week start.
  function weekStart(value) {
    const date = new Date(`${value}T12:00:00`);
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    return isoDate(date);
  }

  // calculateAlerts: Calcula alerts.
  function calculateAlerts(selectedYear = localStorage.getItem(KEYS.year)) {
    const students = new Map();
    const currentWeek = weekStart(today());

    Object.values(calls()).forEach((call) => {
      if (attendanceSchoolYear(call) !== String(selectedYear)) return;
      if (!call.date || call.date > today()) return;

      Object.entries(call.students || {}).forEach(([studentId, record]) => {
        if (
          !record ||
          !["ausente", "presente", "justificado"].includes(record.status)
        )
          return;

        const type = callClassType(call);
        const scopeId = type === "electives" ? `electives:${call.classId}:${studentId}` : studentId;
        if (!students.has(scopeId))
          students.set(scopeId, { studentId, type, days: new Map() });
        const student = students.get(scopeId);
        const day = student.days.get(call.date) || {
          date: call.date,
          absent: false,
          present: false,
          justified: false,
          name: "Aluno",
          className: "sua turma",
        };

        if (record.status === "ausente") day.absent = true;
        if (record.status === "presente") day.present = true;
        if (record.status === "justificado") day.justified = true;
        day.name = record.studentName || day.name;
        day.className =
          record.currentClassName || call.className || day.className;
        student.days.set(call.date, day);
      });
    });

    const alerts = [];
    students.forEach((student, scopeId) => {
      const days = [...student.days.values()].sort((a, b) =>
        a.date.localeCompare(b.date),
      );
      const absentDays = days.filter(
        (day) => day.absent && !day.present && !day.justified,
      );
      const weeklyAbsences = absentDays.filter(
        (day) => weekStart(day.date) === currentWeek,
      );

      let consecutiveStreak = [];
      days.forEach((day) => {
        if (day.absent && !day.present && !day.justified)
          consecutiveStreak.push(day);
        else consecutiveStreak = [];
      });

      const missedConsecutively = consecutiveStreak.length >= 3;
      const missedThisWeek = weeklyAbsences.length >= 3;
      if (!missedConsecutively && !missedThisWeek) return;

      const latestRelevantDay = [
        ...(missedConsecutively ? consecutiveStreak : []),
        ...weeklyAbsences,
      ]
        .sort((a, b) => a.date.localeCompare(b.date))
        .at(-1);
      const exampleDay = latestRelevantDay || days.at(-1);
      const reasons = [];
      if (missedConsecutively)
        reasons.push(`${consecutiveStreak.length} faltas consecutivas`);
      if (missedThisWeek)
        reasons.push(`${weeklyAbsences.length} faltas nesta semana`);

      alerts.push({
        signature: `${selectedYear}|${scopeId}|${missedThisWeek ? currentWeek : ""}|${missedConsecutively ? consecutiveStreak[0].date : ""}`,
        year: String(selectedYear),
        studentId: String(student.studentId),
        type: student.type,
        message: `${exampleDay.name} teve ${reasons.join(" e ")} em ${exampleDay.className}.`,
        date: exampleDay.date,
      });
    });

    return alerts;
  }

  /* ==========================================================
     NOTIFICAÇÕES E ANEXOS
     Apresenta avisos, prioridades e documentos associados às chamadas.
  ========================================================== */
  // clearNotifications: Limpa notifications.
  function clearNotifications() {
    const alerts = read(KEYS.alerts, []);
    const dismissed = new Set(read(KEYS.dismissedAlerts, []));
    alerts.forEach((alert) => {
      if (alert.signature) dismissed.add(alert.signature);
    });
    const years = window.AlunoTecShell?.getYears?.() || [
      localStorage.getItem(KEYS.year),
    ];
    years
      .flatMap((year) => calculateAlerts(year))
      .forEach((alert) => dismissed.add(alert.signature));
    write(KEYS.dismissedAlerts, [...dismissed]);
    write(KEYS.alerts, []);
    write(KEYS.activities, []);
    $("notificationList").innerHTML =
      `<div class="notice-empty">Nenhuma notificação por enquanto.</div>`;
    updateBell();
    toast("Notificações limpas.");
  }

  // retrieveAttachment: Executa retrieve attachment.
  function retrieveAttachment(id) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("alunotec-anexos-frequencia", 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("atestados")) {
          db.close();
          return reject(new Error("Armazenamento de anexos não encontrado."));
        }
        const tx = db.transaction("atestados", "readonly");
        const getRequest = tx.objectStore("atestados").get(id);
        getRequest.onsuccess = () => {
          const file = getRequest.result;
          db.close();
          resolve(file);
        };
        getRequest.onerror = () => {
          const error = getRequest.error;
          db.close();
          reject(error);
        };
      };
    });
  }

  // openAttachment: Abre attachment.
  async function openAttachment(button) {
    try {
      const file = await retrieveAttachment(button.dataset.viewAttachment);
      if (!file) return toast("O anexo não foi encontrado neste dispositivo.");
      if (attachmentUrl) URL.revokeObjectURL(attachmentUrl);
      attachmentUrl = URL.createObjectURL(file);
      const image = $("attachmentImage"),
        preview = $("attachmentPreview"),
        download = $("downloadAttachment");
      const type =
        file.type ||
        button.dataset.attachmentType ||
        "application/octet-stream";
      image.hidden = true;
      image.removeAttribute("src");
      preview.hidden = true;
      preview.removeAttribute("src");
      if (type.startsWith("image/")) {
        image.src = attachmentUrl;
        image.hidden = false;
      } else if (
        type === "application/pdf" ||
        button.dataset.attachmentName.toLowerCase().endsWith(".pdf")
      ) {
        preview.src = attachmentUrl;
        preview.hidden = false;
      } else {
        return toast(
          "Este tipo de anexo não pode ser visualizado. Baixe o arquivo para abri-lo.",
        );
      }
      download.href = attachmentUrl;
      download.download = button.dataset.attachmentName || "anexo";
      $("attachmentDialog").showModal();
    } catch {
      toast("Não foi possível abrir o anexo neste dispositivo.");
    }
  }

  /* ==========================================================
     CALENDÁRIO
     Seleciona o período, navega entre meses e apresenta os dias com registros.
  ========================================================== */
  // fillFutureCertificateDays: Executa fill future certificate days.
  async function fillFutureCertificateDays(
    studentId,
    startDate,
    numberOfDays,
    attachment,
  ) {
    if (!isAttendanceDate(startDate)) return 0;
    classes = loadClasses();
    const selected = selectedClass();
    if (!selected) return 0;
    const source = classes.find((item) => item.type === selected.type &&
      classSchoolYear(item) === classSchoolYear(selected) && item.students.some((student) =>
        String(student.id) === String(studentId) && effectiveClassFor(student, item, startDate) === selected.id));
    if (!source) return 0;

    const student = source.students.find(
      (item) => String(item.id) === String(studentId),
    );
    const callsData = calls();
    const before = attendanceCore.clone(callsData);
    const shift = $("shiftSelect").value || "Todos";
    let filled = 0;

    for (let offset = 1; offset < numberOfDays; offset++) {
      const date = new Date(`${startDate}T12:00:00`);
      date.setDate(date.getDate() + offset);
      const dateKey = isoDate(date);
      if (dateKey.slice(0, 4) !== classSchoolYear(source)) continue;
      const links = window.AlunoTecStudents?.info(student, {
        classId: source.id, year: classSchoolYear(source), date: dateKey,
      });
      const effectiveClassId = effectiveClassFor(student, source, dateKey);
      const targetClass = classes.find((item) => item.id === effectiveClassId &&
        item.type === source.type && classSchoolYear(item) === classSchoolYear(source));
      if (!targetClass) continue;

      const key = callId(targetClass.id, dateKey, shift);
      const call = callsData[key] || {
        id: key,
        year: classSchoolYear(targetClass),
        classId: targetClass.id,
        className: targetClass.name,
        type: targetClass.type,
        date: dateKey,
        shift,
        updatedAt: new Date().toISOString(),
        students: {},
      };
      if (call.students?.[studentId]?.status) continue;

      call.students ||= {};
      call.students[studentId] = {
        status: "justificado",
        attachment,
        studentId: String(studentId),
        originStudentId: String(student.originStudentId || student.sourceStudentId ||
          links?.linked.find(item => item.type === "base")?.id || studentId),
        studentName: student.name,
        originClassId: links?.origin.id || source.id,
        originClassName: links?.origin.name || source.name,
        currentClassId: targetClass.id,
        currentClassName: targetClass.name,
        certificateStartDate: startDate,
        certificateDays: numberOfDays,
        updatedAt: new Date().toISOString(),
      };
      call.updatedAt = new Date().toISOString();
      callsData[key] = call;
      filled++;
    }

    if (filled) await persistCalls(before, callsData);
    return filled;
  }

  // populateYears: Executa populate years.
  function populateYears() {
    classes = loadClasses();
    const years = window.AlunoTecShell?.getYears?.() || [
      String(new Date().getFullYear()),
    ];
    let selected = String(
      window.AlunoTecShell?.getYear?.() ||
        localStorage.getItem(KEYS.year) ||
        years[0],
    );
    if (!years.includes(selected)) selected = years[0];
    localStorage.setItem(KEYS.year, selected);
    $("selectedYear").textContent = selected;
    $("footerYear").textContent = selected;
    window.AlunoTecShell?.setYears(years.length ? years : [selected], selected);

    const previous = $("classSelect").value;
    const options = availableClasses(selected);
    $("baseClassCount").textContent = availableClasses(selected, "base").length;
    $("electiveClassCount").textContent = availableClasses(selected, "electives").length;
    document.querySelectorAll("[data-class-type]").forEach(button => {
      const active = button.dataset.classType === classType;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    $("classSelect").innerHTML =
      `<option value="">${options.length ? (classType === "electives" ? "Selecione uma eletiva" : "Selecione uma turma") : "Nenhuma turma disponível neste ano"}</option>` +
      options
        .map(
          (c) =>
            `<option value="${esc(c.id)}">${esc([c.name, c.grade].filter(Boolean).join(" · "))}</option>`,
        )
        .join("");
    if (options.some((c) => c.id === previous))
      $("classSelect").value = previous;
    $("classSelect").disabled = !options.length;
    syncAttendanceDate();
  }

  // renderClassBrowser: Monta turma browser.
  function renderClassBrowser(classItem) {
    const year = localStorage.getItem(KEYS.year);
    $("attendanceClassBrowser").hidden = Boolean(classItem);
    $("attendanceCallPanel").hidden = !classItem;
    $("attendanceBackToClasses").hidden = !classItem;
    if (classItem) {
      $("attendanceSelectedClassTitle").textContent = classItem.name || "Turma sem nome";
      $("attendanceSelectedClassSubtitle").textContent = [classItem.grade, classItem.shift, `Ano letivo ${year}`].filter(Boolean).join(" · ");
      return;
    }
    const options = availableClasses(year);
    $("attendanceClassesTitle").textContent = classType === "base" ? "Turmas da Base Comum" : "Turmas eletivas";
    $("attendanceClassCards").innerHTML = options.length ? window.AlunoTecUtils.renderClassGroups(options, item => {
      const count = getRoster(item, $("attendanceDate").value || attendanceDateForYear(year)).length;
      const description = [item.grade, item.shift, `${count} ${count === 1 ? "aluno" : "alunos"}`].filter(Boolean).join(" · ");
      return `<button class="attendance-class-card" type="button" data-attendance-class="${esc(item.id)}"
        aria-label="Abrir ${esc(item.name || "turma")}, ${count} ${count === 1 ? "aluno" : "alunos"}">
        <span class="attendance-card-icon"><svg aria-hidden="true"><use href="#${item.type === "electives" ? "i-capelo" : "i-users"}"></use></svg></span>
        <span class="attendance-card-copy"><strong>${esc(item.name || "Turma sem nome")}</strong><small>${esc(description)}</small></span>
        <svg class="attendance-card-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
      </button>`;
    }, "attendance-class-grid") : `<p class="attendance-classes-empty">${classType === "base" ? "Nenhuma turma da Base Comum" : "Nenhuma eletiva"} disponível neste ano letivo.</p>`;
  }

  /* ==========================================================
     EDIÇÃO E GRAVAÇÃO
     Salva alterações por estudante e persiste a chamada do dia selecionado.
  ========================================================== */
  // O modo local mantém o armazenamento original. Com a integração ativada,
  // Eletivas só atualiza o cache depois da confirmação da mesma API do professor.
  async function persistCalls(previous, next) {
    if (saving) throw new Error("Aguarde o salvamento em andamento.");
    saving = true;
    const main = document.querySelector(".main-area");
    if (main) main.inert = true;
    try {
      return await attendanceSync.commit(previous, next);
    } finally {
      saving = false;
      if (main) main.inert = false;
    }
  }

  // editSnapshot: Executa edit snapshot.
  function editSnapshot(key) {
    const previous = calls();
    if (key === loadedCallKey) {
      if (loadedCall) previous[key] = attendanceCore.clone(loadedCall);
      else delete previous[key];
    }
    return previous;
  }

  // saveStudentEdit: Salva aluno edit.
  async function saveStudentEdit(studentId) {
    if (saving) return;
    const classItem = selectedClass();
    if (!classItem) return;
    if (!isAttendanceDate($("attendanceDate").value)) return toast("Escolha uma data válida do ano letivo selecionado.");
    const key = callId(classItem.id, $("attendanceDate").value, $("shiftSelect").value);
    const before = editSnapshot(key);
    const data = attendanceCore.clone(before);
    const call = data[key];
    if (!call?.students?.[studentId]) return;
    call.students[studentId] = {
      ...call.students[studentId],
      ...draft[studentId],
      updatedAt: new Date().toISOString(),
    };
    call.id = key;
    call.year = classSchoolYear(classItem);
    call.updatedAt = new Date().toISOString();
    call.type = classItem.type;
    try {
      await persistCalls(before, data);
      addActivity(`Frequência de ${call.students[studentId].studentName || "aluno"} corrigida em ${classItem.name}, ${dateBR(call.date)}.`);
      editingRows.delete(studentId);
      dirtyRows.delete(studentId);
      draft = {};
      refreshAlerts();
      render();
      toast("Alteração da frequência salva.");
      window.dispatchEvent(new CustomEvent("alunotec:frequency-updated", {
        detail: { date: call.date, classId: classItem.id },
      }));
    } catch (error) {
      toast(error.message);
    }
  }

  // saveCall: Salva chamada.
  async function saveCall() {
    if (saving) return;
    const classItem = selectedClass();
    if (!classItem) return toast("Selecione uma turma.");
    if (!isAttendanceDate($("attendanceDate").value)) return toast("Escolha uma data válida do ano letivo selecionado.");
    const date = $("attendanceDate").value;
    const shift = $("shiftSelect").value;
    const key = callId(classItem.id, date, shift);
    const before = editSnapshot(key);
    const data = attendanceCore.clone(before);
    try {
      data[key] = attendanceCore.createCall({
        year: classSchoolYear(classItem),
        classId: classItem.id,
        className: classItem.name,
        type: classItem.type,
        date,
        shift,
        previous: before[key],
        roster,
        draft,
      });
      await persistCalls(before, data);
      editingRows.clear();
      dirtyRows.clear();
      draft = {};
      addActivity(`Chamada registrada em ${classItem.name}, ${dateBR(date)}.`);
      refreshAlerts();
      render();
      $("savedStatus").hidden = false;
      toast(classItem.type === "electives" && attendanceSync.remote ? "Chamada salva na fonte compartilhada." : "Chamada salva neste dispositivo.");
      window.dispatchEvent(new CustomEvent("alunotec:frequency-updated", {
        detail: { date, classId: classItem.id },
      }));
    } catch (error) {
      toast(error.message);
    }
  }

  /* ==========================================================
     HISTÓRICO, JUSTIFICATIVAS E CONEXÃO
     Consulta registros anteriores, controla justificativas e reflete o estado da rede.
  ========================================================== */
  // addActivity: Adiciona activity.
  function addActivity(message) {
    const activities = read(KEYS.activities, []);
    activities.unshift({
      id: uid(),
      message,
      date: new Date().toISOString(),
      read: false,
      source: "frequencia",
    });
    write(KEYS.activities, activities.slice(0, 100));
  }

  // refreshAlerts: Atualiza alerts.
  function refreshAlerts() {
    const previous = new Map(
      read(KEYS.alerts, []).map((alert) => [alert.signature, alert]),
    );
    const dismissed = new Set(read(KEYS.dismissedAlerts, []));
    const years = window.AlunoTecShell?.getYears?.() || [
      localStorage.getItem(KEYS.year),
    ];
    const active = years
      .flatMap((year) => calculateAlerts(year))
      .filter((alert) => !dismissed.has(alert.signature))
      .map((alert) => {
        const prior = previous.get(alert.signature);
        return {
          ...prior,
          ...alert,
          id: prior?.id || uid(),
          read: prior?.read === true && prior.message === alert.message && prior.date === alert.date,
          active: true,
          createdAt: prior?.createdAt || new Date().toISOString(),
        };
      });
    write(KEYS.alerts, active);
    updateBell();
  }

  // updateBell: Atualiza bell.
  function updateBell() {
    if (window.AlunoTecNotifications) { window.AlunoTecNotifications.update(); return; }
    const selectedYear = String(localStorage.getItem(KEYS.year) || "");
    const active = read(KEYS.alerts, []).filter(
      (alert) =>
        alert.active !== false &&
        String(alert.year || selectedYear) === selectedYear,
    );
    const unread = active.filter((alert) => !alert.read);
    $("activityBellCount").hidden = !unread.length;
    $("activityBellCount").textContent =
      unread.length > 99 ? "99+" : unread.length;
    $("activityBell").classList.toggle("urgent", active.length > 0);
    $("activityBell").setAttribute(
      "aria-label",
      active.length
        ? `Alerta de frequência: ${active.length} aluno(s) com faltas repetidas`
        : "Notificações",
    );
  }

  // openNotifications: Abre notifications.
  function openNotifications() {
    refreshAlerts();
    const selectedYear = String(localStorage.getItem(KEYS.year) || "");
    const storedAlerts = read(KEYS.alerts, []);
    const alerts = read(KEYS.alerts, [])
      .filter(
        (alert) =>
          alert.active !== false &&
          String(alert.year || selectedYear) === selectedYear,
      )
      .sort((a, b) => b.date.localeCompare(a.date));
    const activities = read(KEYS.activities, []).slice(0, 20);
    let html = `<div class="notice-section-title">Alertas de frequência</div>`;
    html += alerts.length
      ? alerts
          .map(
            (alert) =>
              `<article class="notice-item urgent"><span class="notice-dot"></span><div><p>${esc(alert.message)}</p><time>${dateBR(alert.date)}</time></div></article>`,
          )
          .join("")
      : `<div class="notice-empty">Nenhum alerta importante de frequência.</div>`;
    html += `<div class="notice-section-title">Alterações recentes</div>`;
    html += activities.length
      ? activities
          .map(
            (item) =>
              `<article class="notice-item"><span class="notice-dot" style="background:#328344"></span><div><p>${esc(item.message || "Atualização recente.")}</p><time>${new Date(item.date).toLocaleString("pt-BR")}</time></div></article>`,
          )
          .join("")
      : `<div class="notice-empty">Nenhuma alteração recente.</div>`;
    $("notificationList").innerHTML = html;
    write(
      KEYS.alerts,
      storedAlerts.map((alert) =>
        String(alert.year || selectedYear) === selectedYear
          ? { ...alert, read: true }
          : alert,
      ),
    );
    write(
      KEYS.activities,
      activities.map((item) => ({ ...item, read: true })),
    );
    updateBell();
    $("notificationDialog").showModal();
  }

  /* ==========================================================
     ARQUIVOS DE JUSTIFICATIVA
     Armazena e abre anexos relacionados à justificativa de ausência.
  ========================================================== */
  // storeAttachment: Armazena attachment.
  function storeAttachment(id, file) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("alunotec-anexos-frequencia", 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("atestados");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("atestados", "readwrite");
        tx.objectStore("atestados").put(file, id);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      };
    });
  }

  // saveJustification: Salva justification.
  async function saveJustification() {
    const studentId = $("justificationDialog").dataset.studentId;
    const days = Number($("certificateDays").value);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      return toast("Informe uma quantidade de dias entre 1 e 365.");
    }
    const startDate = $("attendanceDate").value || today();
    const file = $("certificateFile").files?.[0];
    let attachment = null;
    if (file) {
      const fileId = uid();
      try {
        await storeAttachment(fileId, file);
        attachment = {
          id: fileId,
          name: file.name,
          type: file.type,
          size: file.size,
        };
      } catch {
        return toast("Não foi possível guardar o anexo neste dispositivo.");
      }
    }
    draft[studentId] = {
      ...(draft[studentId] || {}),
      status: "justificado",
      attachment,
      certificateStartDate: startDate,
      certificateDays: days,
      updatedAt: new Date().toISOString(),
    };
    if (editingRows.has(studentId)) dirtyRows.add(studentId);
    let filled;
    try {
      filled = await fillFutureCertificateDays(
        studentId,
        startDate,
        days,
        attachment,
      );
    } catch (error) {
      toast(error.message);
      return;
    }
    if (filled)
      addActivity(
        `Atestado de ${days} dia(s) registrado para ${draft[studentId].studentName || "aluno"}; ${filled} dia(s) futuro(s) preenchido(s).`,
      );
    $("justificationDialog").close();
    render();
    toast(
      filled
        ? `Justificativa aplicada. ${filled} dia(s) futuro(s) preenchido(s) como justificado.`
        : file
          ? "Falta justificada com atestado."
          : "Falta justificada sem anexo.",
    );
  }

  /* ==========================================================
     CONEXÃO
     Verifica eventos de rede e atualiza o indicador visível na página.
  ========================================================== */
  // checkConnection: Confere connection.
  async function checkConnection() {
    const title = $("connectionTitle"),
      text = $("connectionSubtitle"),
      status = $("connectionStatus");
    let serverMode=false;
    try{serverMode=JSON.parse(sessionStorage.getItem("alunotecSession")||"null")?.mode==="server";}catch{}
    status.classList.add("checking");
    if (!navigator.onLine) {
      title.textContent = "Offline";
      text.textContent = serverMode ? "Alterações salvas aqui; serão sincronizadas quando a internet voltar" : "Dados salvos neste dispositivo";
      status.classList.remove("checking");
      status.classList.add("offline");
      return;
    }
    title.textContent = "Verificando";
    text.textContent = "Acesso à internet…";
    try {
      await fetch("https://www.gstatic.com/generate_204", {
        mode: "no-cors",
        cache: "no-store",
        signal: AbortSignal.timeout(4500),
      });
      title.textContent = "Online";
      text.textContent = serverMode ? (window.AlunoTecBackendClient?.status() || "Internet disponível • banco AlunoTec") : "Salvo neste dispositivo • Supabase pendente";
      status.classList.remove("offline", "checking");
    } catch {
      title.textContent = "Offline";
      text.textContent = serverMode ? "Sem internet; as alterações serão enviadas quando a conexão voltar" : "Dados salvos neste dispositivo";
      status.classList.remove("checking");
      status.classList.add("offline");
    }
  }

  /* ==========================================================
     INICIALIZAÇÃO E EVENTOS
     Prepara campos, renderização inicial e ações dos filtros, botões e menus.
  ========================================================== */
  // hasUnsavedAttendance: Verifica unsaved frequência.
  function hasUnsavedAttendance() {
    if (saving || editingRows.size || dirtyRows.size) return true;
    const classItem = selectedClass();
    if (!classItem) return false;
    const saved = calls()[callId(classItem.id, $("attendanceDate").value, $("shiftSelect").value)];
    return Object.entries(draft).some(([id, record]) =>
      !attendanceCore.equal(record, saved?.students?.[id] || { status: "" }));
  }

  // pullSharedAttendance: Executa pull shared frequência.
  async function pullSharedAttendance() {
    if (syncing || document.hidden || hasUnsavedAttendance()) return;
    syncing = true;
    try {
      const result = await attendanceSync.pull(localStorage.getItem(KEYS.year));
      if (result.changed) {
        draft = {};
        refreshAlerts();
        render();
        window.dispatchEvent(new CustomEvent("alunotec:frequency-updated"));
      }
      if (result.conflicts.length) toast("Há chamadas locais em conflito. O histórico foi preservado; revise a migração no serviço compartilhado.");
    } catch (error) {
      if ([401, 403].includes(error.status) || error.code === "FORBIDDEN") {
        const main = document.querySelector(".main-area");
        if (main) main.inert = true;
      }
      toast(error.message);
    } finally {
      syncing = false;
    }
  }

  // initialize: Inicializa a etapa correspondente.
  async function initialize() {
    // Em instalação conectada, confirma o perfil antes de ler a lista local.
    try {
      await attendanceSync.authorize();
      const result = await attendanceSync.pull(window.AlunoTecShell.getYear());
      if (result.conflicts.length) toast("O histórico local foi preservado. Revise os conflitos antes de ativar a integração.");
    } catch (error) {
      const main = document.querySelector(".main-area");
      if (main) {
        const message = document.createElement("p");
        message.textContent = error.message;
        main.replaceChildren(message);
      }
      return;
    }
    $("attendanceDate").value = today();
    $("dateDisplay").textContent = dateBR(today());
    populateYears();
    document.addEventListener("alunotec:yearchange", (event) => {
      const year = String(event.detail?.year || "");
      if (!year) return;
      localStorage.setItem(KEYS.year, year);
      populateYears();
      resetForFilterChange();
      refreshAlerts();
      render();
      pullSharedAttendance();
    });
    setupCustomSelect($("shiftSelect"));
    $("attendanceClassCards").addEventListener("click", event => {
      const button = event.target.closest("[data-attendance-class]");
      if (!button || !availableClasses(localStorage.getItem(KEYS.year)).some(item => item.id === button.dataset.attendanceClass)) return;
      $("classSelect").value = button.dataset.attendanceClass;
      resetForFilterChange();
      $("datePickerButton").focus();
    });
    $("attendanceBackToClasses").addEventListener("click", () => {
      $("classSelect").value = "";
      resetForFilterChange();
      $("attendanceClassCards").querySelector("button")?.focus();
    });
    document.querySelectorAll("[data-class-type]").forEach(button => {
      button.addEventListener("click", () => {
        if (!["base", "electives"].includes(button.dataset.classType) || button.dataset.classType === classType) return;
        classType = button.dataset.classType;
        $("classSelect").value = "";
        populateYears(); resetForFilterChange();
      });
    });

    document.addEventListener("click", (event) => {
      document.querySelectorAll(".custom-select.open").forEach((wrap) => {
        if (!wrap.contains(event.target)) {
          wrap.classList.remove("open");
          wrap.querySelector(".custom-select-menu").hidden = true;
          wrap
            .querySelector(".custom-select-trigger")
            .setAttribute("aria-expanded", "false");
        }
      });
    });

    $("classSelect").addEventListener("change", resetForFilterChange);
    $("shiftSelect").addEventListener("change", resetForFilterChange);

    $("datePickerButton").setAttribute("aria-haspopup", "dialog");
    $("datePickerButton").setAttribute("aria-controls", "at-calendar-dialog");
    $("datePickerButton").addEventListener("click", () => {
      const year = String(localStorage.getItem(KEYS.year));
      window.AlunoTecCalendar.open({
        title: "Data da chamada", trigger: $("datePickerButton"),
        value: $("attendanceDate").value,
        min: `${year}-01-01`, max: `${year}-12-31`,
        marks: registeredDates(), callLabel: "Preenchida", partialLabel: "Pendente",
        onSelect(value) {
          if (value && !isAttendanceDate(value)) return;
          $("attendanceDate").value = value;
          $("dateDisplay").textContent = value ? dateBR(value) : "Selecione a data";
          resetForFilterChange();
        }
      });
    });

    $("studentsTable").addEventListener("click", (event) => {
      const attachmentButton = event.target.closest("[data-view-attachment]");
      if (attachmentButton) {
        openAttachment(attachmentButton);
        return;
      }
      const action = event.target.closest("[data-row-action]");
      if (action) {
        const id = action.dataset.student;
        if (action.dataset.rowAction === "edit") {
          editingRows.add(id);
          render();
        } else if (action.dataset.rowAction === "save") {
          saveStudentEdit(id);
        } else if (action.dataset.rowAction === "cancel") {
          const classItem = selectedClass();
          const key = callId(
            classItem.id,
            $("attendanceDate").value,
            $("shiftSelect").value,
          );
          const saved = calls()[key]?.students?.[id];
          if (saved) draft[id] = { ...saved };
          editingRows.delete(id);
          dirtyRows.delete(id);
          render();
        }
        return;
      }

      const button = event.target.closest(".status-button");
      if (!button || button.disabled) return;
      const id = button.dataset.student;
      if (button.dataset.status === "justificado") {
        $("certificateFile").value = "";
        $("certificateDays").value = "1";
        $("selectedFileName").textContent = "Nenhum arquivo selecionado";
        $("justificationDialog").dataset.studentId = id;
        $("justificationDialog").showModal();
        return;
      }
      draft[id] = {
        ...(draft[id] || {}),
        status: button.dataset.status,
        attachment: null,
        updatedAt: new Date().toISOString(),
      };
      if (editingRows.has(id)) dirtyRows.add(id);
      render();
    });

    $("markAllButton").addEventListener("click", () => {
      const remaining = roster.filter((student) => !draft[student.id]?.status);
      if (!remaining.length) return toast("Todos os alunos já estão marcados.");
      remaining.forEach((student) => {
        draft[student.id] = {
          ...(draft[student.id] || {}),
          status: "presente",
          attachment: null,
        };
      });
      render();
      toast(
        `${remaining.length} aluno(s) restante(s) marcado(s) como presente(s).`,
      );
    });

    $("saveButton").addEventListener("click", saveCall);
    $("certificateFile").addEventListener("change", (event) => {
      $("selectedFileName").textContent =
        event.target.files?.[0]?.name || "Nenhum arquivo selecionado";
    });
    $("saveJustificationButton").addEventListener("click", saveJustification);

    if (!window.AlunoTecNotifications) $("activityBell").addEventListener("click", openNotifications);
    $("closeNotificationDialog").addEventListener("click", () =>
      $("notificationDialog").close(),
    );
    $("closeAttachmentDialog").addEventListener("click", () =>
      $("attachmentDialog").close(),
    );
    $("closeAttachmentButton").addEventListener("click", () =>
      $("attachmentDialog").close(),
    );
    $("attachmentDialog").addEventListener("close", () => {
      if (attachmentUrl) URL.revokeObjectURL(attachmentUrl);
      attachmentUrl = null;
      $("attachmentImage").removeAttribute("src");
      $("attachmentPreview").removeAttribute("src");
    });
    document
      .querySelectorAll("[data-close-dialog]")
      .forEach((button) =>
        button.addEventListener("click", () =>
          $(button.dataset.closeDialog).close(),
        ),
      );

    window.addEventListener("focus", pullSharedAttendance);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) pullSharedAttendance(); });
    window.addEventListener("alunotec:attendance-cache", () => {
      if (saving || syncing || hasUnsavedAttendance()) return;
      draft = {};
      render();
      refreshAlerts();
    });
    // Atualização automática das chamadas do professor, sem apagar rascunhos.
    if (window.AlunoTecTeacherService.enabled) setInterval(pullSharedAttendance, 30000);
    window.addEventListener("online", () => { checkConnection(); pullSharedAttendance(); });
    window.addEventListener("offline", checkConnection);
    window.addEventListener("storage", (event) => {
      if (
        [KEYS.classes, KEYS.remaps, KEYS.attendance, KEYS.activities].includes(
          event.key,
        )
      ) {
        if (hasUnsavedAttendance()) {
          toast("Há dados alterados em outra aba. Salve ou descarte seu rascunho antes de atualizar.");
          return;
        }
        editingRows.clear();
        dirtyRows.clear();
        draft = {};
        populateYears();
        render();
        refreshAlerts();
      }
    });

    $("clearNotificationsButton").addEventListener("click", clearNotifications);
    $("connectionStatus").addEventListener("click", checkConnection);

    window.AlunoTecFrequencia = {
      storageKey: KEYS.attendance,
      getFrequencyClass(studentId, originClassId, date = today()) {
        const source = classes.find((c) => c.id === String(originClassId));
        const student = source?.students.find(
          (s) => String(s.id) === String(studentId),
        );
        return source && student
          ? effectiveClassFor(student, source, date)
          : String(originClassId);
      },
      getStudentAttendance(studentId) {
        return Object.values(calls()).flatMap((call) => {
          const record = call.students?.[studentId];
          return record
            ? [
                {
                  date: call.date,
                  classId: call.classId,
                  status: record.status,
                },
              ]
            : [];
        });
      },
    };

    refreshAlerts();
    render();
    checkConnection();
  }

  /* ==========================================================
     FILTRO FINAL
     Remove combinações inválidas quando o usuário muda a turma ou a data.
  ========================================================== */
  // resetForFilterChange: Reinicia for filtro change.
  function resetForFilterChange() {
    editingRows.clear();
    dirtyRows.clear();
    draft = {};
    render();
  }

  document.addEventListener("DOMContentLoaded", initialize);
})();
