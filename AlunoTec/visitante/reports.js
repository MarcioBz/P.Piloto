/* Os componentes dos relatórios são compartilhados; a API devolve somente totais.
   Nenhum cadastro ou histórico individual é montado no navegador do Visitante. */
(() => {
  "use strict";

  const root = document.getElementById("rp-dashboard");
  const $ = id => document.getElementById(`rp-${id}`);
  const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
  const number = value => Number(value).toLocaleString("pt-BR");
  const percent = value => value == null ? "—" : `${Number(value).toLocaleString("pt-BR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  })}%`;
  const dateLabel = value => /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split("-").reverse().join("/") : "—";
  let request;
  let source;
  let active = false;
  let bound = false;
  let revision = 0;
  let state = {
    action: "overview",
    stage: "catalog",
    classType: "base",
    data: null,
    draft: {}
  };
  const icon = name => window.AlunoTecPublicReportUI.iconHTML(name);
  const isClassReport = () => ["room", "system"].includes(state.action);
  function showStage(stage) {
    state.stage = root.dataset.stage = stage;
    $("catalog").hidden = stage !== "catalog";
    $("flow-nav").hidden = stage === "catalog";
    $("class-picker").hidden = stage !== "classes";
    $("workspace").hidden = stage !== "report";
    $("catalog-context").textContent = `Ano letivo ${source.getItem("alunotecSchoolYear")}`;
    root.querySelectorAll("[data-report]").forEach(button => {
      const selected = stage !== "catalog" && button.dataset.report === state.action;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
  }
  function renderClasses() {
    const {
      classes,
      filters
    } = state.data;
    if (!classes.some(item => item.type === state.classType)) state.classType = classes[0]?.type || "base";
    $("picker-title").textContent = state.action === "system" ? "Realidade do sistema" : "Realidade de sala";
    $("picker-description").textContent = state.action === "system" ? "Escolha a turma de origem registrada no sistema." : "Escolha a turma da chamada.";
    $("picker-year").textContent = `Ano letivo ${filters.year}`;
    root.querySelectorAll("[data-class-type]").forEach(button => {
      const type = button.dataset.classType;
      button.hidden = state.action === "system" && type === "electives";
      button.classList.toggle("is-active", type === state.classType);
      button.setAttribute("aria-pressed", String(type === state.classType));
      button.querySelector("span").textContent = number(classes.filter(item => item.type === type).length);
    });
    const visible = classes.filter(item => item.type === state.classType);
    $("picker-grid").innerHTML = window.AlunoTecUtils.renderClassGroups(visible, item => {
      const metadata = [item.grade, item.shift, `${number(item.students)} alunos`, item.historical ? "Histórico" : ""].filter(Boolean).join(" · ");
      return `<button type="button" class="rp-class-card" data-report-class="${escape(item.id)}" aria-label="Consultar ${escape(item.name)}">
        <span class="rp-class-symbol">${icon(item.type === "electives" ? "cap" : "users")}</span>
        <span class="rp-class-copy"><strong>${escape(item.name)}</strong><small>${escape(metadata)}</small></span>
        <span class="rp-class-arrow">${icon("chevron")}</span></button>`;
    }, "rp-class-grid");
    $("picker-empty").hidden = visible.length > 0;
    $("all-classes").disabled = !classes.length;
  }
  function renderMetrics(data) {
    const summary = data.summary;
    for (const [id, value] of Object.entries({
      rate: percent(summary.rate),
      students: number(summary.students),
      classes: number(data.monitoredClasses),
      absences: number(summary.absent),
      electives: number(data.activeElectives)
    })) $(id).textContent = value;
    $("rate-note").textContent = data.previous.rate == null || summary.rate == null ? "Sem comparação no período anterior" : `${percent(summary.rate - data.previous.rate).replace("%", " p.p.")} em relação ao período anterior`;
    $("absences-note").textContent = data.previous.records ? `${number(summary.absent - data.previous.absent)} em relação ao período anterior` : "Sem chamadas no período anterior";
    $("metrics").hidden = state.action !== "overview" || !summary.records;
    const series = [{
      key: "present",
      label: "Presenças",
      color: "#176c32"
    }, {
      key: "absent",
      label: "Faltas",
      color: "#e34e58"
    }, {
      key: "justified",
      label: "Justificadas",
      color: "#2f80d0"
    }];
    const ratio = key => summary.records ? summary[key] / summary.records * 100 : 0;
    $("donut-rate").textContent = percent(summary.rate);
    $("donut").style.background = summary.records ? `conic-gradient(#176c32 0 ${ratio("present")}%, #e34e58 ${ratio("present")}% ${ratio("present") + ratio("absent")}%, #2f80d0 ${ratio("present") + ratio("absent")}% 100%)` : "#edf1ed";
    $("donut").setAttribute("role", "img");
    $("donut").setAttribute("aria-label", `${summary.present} presenças, ${summary.absent} faltas e ${summary.justified} justificadas`);
    $("legend").innerHTML = series.map(item => `<li style="--legend-color:${item.color}"><strong>${item.label}</strong>${number(summary[item.key])} (${summary.records ? percent(ratio(item.key)) : "—"})</li>`).join("");
    $("day-date").textContent = data.lastDay.date ? `Último dia com chamada no filtro: ${dateLabel(data.lastDay.date)}` : "Nenhuma chamada nos filtros aplicados";
    const day = data.lastDay.summary;
    $("day-values").innerHTML = [["users", "Presentes", number(day.present)], ["close", "Faltas", number(day.absent)], ["list", "Justificadas", number(day.justified)], ["check", "Frequência", percent(day.rate)]].map(([name, label, value]) => `<div class="rp-day-stat">${icon(name)}<small>${label}</small><strong>${value}</strong></div>`).join("");
  }
  function renderReport() {
    const data = state.data;
    const {
      table,
      filters
    } = data;
    const classroom = data.classes.find(item => item.id === filters.classId);
    $("result-title").textContent = table.title;
    $("result-description").textContent = `Ano letivo ${filters.year} · ${dateLabel(filters.start)} a ${dateLabel(filters.end)}`;
    $("result-count").textContent = `${number(data.summary.calls)} chamadas`;
    $("class-context").hidden = !isClassReport();
    $("selected-class-name").textContent = classroom?.name || "Todas as turmas";
    $("selected-class-meta").textContent = classroom ? [classroom.grade, classroom.shift].filter(Boolean).join(" · ") : "Consulta consolidada";
    $("table-caption").textContent = table.title;
    $("table-head").innerHTML = `<tr>${table.headers.map(label => `<th scope="col">${escape(label)}</th>`).join("")}</tr>`;
    $("table-body").innerHTML = table.rows.map(row => `<tr>${row.map((value, index) => `<td>${index === table.rateIndex ? `<span class="rp-rate">${escape(value)}</span>` : escape(value)}</td>`).join("")}</tr>`).join("");
    $("empty").hidden = table.rows.length > 0;
    $("result-note").textContent = table.note;
    renderMetrics(data);
    const classChart = isClassReport();
    const evolution = $("evolution");
    const container = classChart ? $("class-evolution") : $("charts");
    if (evolution.parentElement !== container) container.prepend(evolution);
    $("class-evolution").hidden = !classChart;
    $("analysis-details").hidden = classChart || !data.summary.records;
    const chart = data.charts.find(item => item.type === "evolution");
    $("line-chart").innerHTML = chart ? window.AlunoTecPublicReportUI.evolutionSVG(chart) : '<p class="rp-muted">Nenhuma chamada neste período.</p>';
    $("evolution-legend").innerHTML = (chart?.series || []).map(item => `<li style="--series-color:${escape(item.color)}">${escape(item.label)}</li>`).join("");
    $("chart-period").textContent = `${dateLabel(filters.start)} a ${dateLabel(filters.end)}`;
    const comparison = state.action === "comparison";
    const query = $("chart-query");
    const queryParent = comparison ? $("comparison-controls") : evolution;
    if (query.parentElement !== queryParent) queryParent.prepend(query);
    query.hidden = !classChart && !comparison;
    query.classList.toggle("is-comparison", comparison);
    $("comparison-controls").hidden = !comparison;
    $("comparison-field").hidden = !comparison;
    $("comparison-reality").value = data.view;
    window.AlunoTecSelect?.refresh($("comparison-reality"));
    $("period-query").hidden = state.action !== "period";
    $("weekly-query").hidden = state.action !== "weekly";
    $("monthly-query").hidden = state.action !== "closing";
    $("start").value = filters.start;
    $("end").value = filters.end;
    $("weekly-date").value = filters.start;
    $("closing-month").value = filters.start.slice(0, 7);
    state.draft = {
      start: filters.start,
      end: filters.end
    };
    updateDates();
  }
  function updateDates() {
    for (const field of ["start", "end"]) $("chart-" + field + "-label").textContent = dateLabel(state.draft[field]);
    $("chart-range-error").hidden = true;
  }
  async function load(action, overrides = {}, stage = "report") {
    const token = ++revision;
    state.action = action;
    $("status").textContent = "Consultando os indicadores…";
    root.setAttribute("aria-busy", "true");
    const query = new URLSearchParams({
      action,
      year: source.getItem("alunotecSchoolYear"),
      ...overrides
    });
    try {
      const data = await request(`/api/guest/reports?${query}`);
      if (token !== revision || !active || !source.ready) return;
      if (data.institution.id !== source.institution.id) throw new Error("A instituição da consulta não corresponde ao acesso atual.");
      state.data = data;
      showStage(stage);
      if (stage === "classes") renderClasses();else renderReport();
      $("status").textContent = "Indicadores gerais · Somente consulta";
    } catch (error) {
      if (token === revision) $("status").textContent = error.message;
    } finally {
      if (token === revision) root.setAttribute("aria-busy", "false");
    }
  }
  function keepFilters() {
    const filters = state.data?.filters;
    return filters ? {
      start: filters.start,
      end: filters.end,
      classId: filters.classId,
      reality: state.data.view
    } : {};
  }
  function start(context) {
    if (active) return;
    active = true;
    ({
      request,
      source
    } = context);
    showStage("catalog");
    if (bound) return;
    bound = true;
    root.querySelectorAll("[data-report]").forEach(button => button.addEventListener("click", () => {
      state.classType = "base";
      const action = button.dataset.report;
      load(action, {}, ["room", "system"].includes(action) ? "classes" : "report");
    }));
    root.querySelectorAll("[data-class-type]").forEach(button => button.addEventListener("click", () => {
      state.classType = button.dataset.classType;
      renderClasses();
    }));
    $("picker-grid").addEventListener("click", event => {
      const button = event.target.closest("[data-report-class]");
      if (button) load(state.action, {
        ...keepFilters(),
        classId: button.dataset.reportClass
      });
    });
    $("all-classes").addEventListener("click", () => load(state.action, {
      ...keepFilters(),
      classId: ""
    }));
    $("change-class").addEventListener("click", () => {
      showStage("classes");
      renderClasses();
    });
    $("back-catalog").addEventListener("click", () => {
      revision++;
      root.setAttribute("aria-busy", "false");
      window.AlunoTecCalendar?.close();
      showStage("catalog");
      $("status").textContent = "";
    });
    $("period-query").addEventListener("submit", event => {
      event.preventDefault();
      load(state.action, {
        start: $("start").value,
        end: $("end").value
      });
    });
    $("chart-query").addEventListener("submit", event => {
      event.preventDefault();
      load(state.action, {
        ...keepFilters(),
        ...state.draft,
        reality: $("comparison-reality").value
      });
    });
    $("chart-year").addEventListener("click", () => {
      const year = source.getItem("alunotecSchoolYear");
      load(state.action, {
        ...keepFilters(),
        start: `${year}-01-01`,
        end: `${year}-12-31`
      });
    });
    root.querySelectorAll("[data-chart-date]").forEach(button => button.addEventListener("click", () => {
      const field = button.dataset.chartDate;
      const year = source.getItem("alunotecSchoolYear");
      window.AlunoTecCalendar.open({
        title: field === "start" ? "Data inicial" : "Data final",
        trigger: button,
        value: state.draft[field],
        min: `${year}-01-01`,
        max: `${year}-12-31`,
        onSelect(value) {
          state.draft[field] = value;
          updateDates();
        }
      });
    }));
    for (const id of ["start", "end", "weekly-date", "closing-month"]) {
      window.AlunoTecCalendar?.bind({
        input: $(id),
        title: $(id).previousElementSibling?.textContent || "Selecione a data"
      });
    }
    $("weekly-date").addEventListener("change", () => load(state.action, {
      anchor: $("weekly-date").value
    }));
    $("closing-month").addEventListener("change", () => load(state.action, {
      anchor: $("closing-month").value
    }));
    root.querySelectorAll("select[data-rp-select]").forEach(select => window.AlunoTecSelect?.enhance(select, {
      prefix: "rp"
    }));
    document.addEventListener("alunotec:yearchange", () => {
      if (!active) return;
      revision++;
      window.AlunoTecCalendar?.close();
      if (state.stage === "catalog") showStage("catalog");else load(state.action, {}, isClassReport() ? "classes" : "report");
    });
  }
  window.AlunoTecPublicReports = Object.freeze({
    start,
    refresh: () => active && state.stage !== "catalog" ? load(state.action, keepFilters(), state.stage) : Promise.resolve(),
    clear() {
      revision++;
      active = false;
      state.data = null;
      $("table-head").replaceChildren();
      $("table-body").replaceChildren();
      $("picker-grid").replaceChildren();
      $("line-chart").replaceChildren();
      window.AlunoTecCalendar?.close();
    }
  });
})();
