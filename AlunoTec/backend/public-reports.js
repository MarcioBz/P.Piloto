"use strict";

// Somente estas projeções agregadas saem do servidor para o Visitante.
// O modelo de cálculo é o mesmo dos relatórios administrativos.
const reports = require("../relat/relat.js");
const students = require("../shared/utils.js");
const dashboard = require("../shared/dashboard-data.js");
const actions = new Set(["overview", "room", "system", "weekly", "electives", "comparison", "period", "monthly", "closing"]);
function parse(value, fallback) {
  try {
    return JSON.parse(value || "null") || fallback;
  } catch {
    return fallback;
  }
}
function invalid(message) {
  return Object.assign(new Error(message), {
    status: 400
  });
}
function institution(session) {
  return {
    id: session.institution_id,
    name: session.institution_name,
    inep: session.institution_inep
  };
}
function read(state) {
  const catalog = parse(state.alunotec_turmas_v2, {});
  const calls = parse(state.alunotec_frequencia_v1, {});
  const movements = parse(state.alunotec_alunos_remanejamentos_v1, []);
  return {
    catalog,
    calls,
    data: reports.prepareData(catalog, calls, movements, students)
  };
}
function schoolOverview(session, state) {
  const {
    catalog,
    calls,
    data
  } = read(state);
  const today = dashboard.referenceDay();
  const years = [...new Set([today.slice(0, 4), ...data.classes.map(item => item.year), ...data.rows.map(item => item.year)])].filter(year => /^\d{4}$/.test(year)).sort((a, b) => Number(b) - Number(a));
  const preferred = String(state.alunotecSchoolYear || today.slice(0, 4));
  return {
    institution: institution(session),
    years,
    year: years.includes(preferred) ? preferred : years[0],
    // Metadados de turmas, sem a lista de alunos nem identificadores de pessoas.
    classes: data.classes.map(item => ({
      id: item.id,
      name: item.name,
      year: item.year,
      type: item.type,
      grade: item.grade,
      shift: item.shift
    })),
    dashboardByYear: Object.fromEntries(years.map(year => [year, dashboard.summarize(catalog, calls, year, today)]))
  };
}
function report(session, state, query) {
  const action = query.get("action") || "overview";
  if (!actions.has(action)) throw invalid("O Visitante consulta somente relatórios com indicadores gerais.");
  const {
    data
  } = read(state);
  const year = query.get("year") || String(state.alunotecSchoolYear || dashboard.referenceDay().slice(0, 4));
  if (!/^\d{4}$/.test(year)) throw invalid("Selecione um ano letivo válido.");
  const view = action === "comparison" ? query.get("reality") || "room" : ["room", "system", "weekly", "electives"].includes(action) ? action : "overview";
  if (action === "comparison" && !["room", "system"].includes(view)) throw invalid("Selecione uma realidade válida.");
  const mode = ["comparison", "period", "monthly", "closing"].includes(action) ? action : "default";
  const filters = reports.reportRange(data, year, action);
  const anchor = query.get("anchor");
  if (anchor && ["weekly", "closing"].includes(action)) {
    const date = action === "closing" ? `${anchor}-01` : anchor;
    if (reports.dateRangeError(date, date, year)) throw invalid("Selecione uma data válida neste ano letivo.");
    Object.assign(filters, reports.periodRange(action === "weekly" ? "week" : "month", date, year));
  }
  filters.start = query.get("start") || filters.start;
  filters.end = query.get("end") || filters.end;
  const dateError = reports.dateRangeError(filters.start, filters.end, year);
  if (dateError) throw invalid(dateError);
  filters.classId = query.get("classId") || "";
  const classes = reports.reportClasses(data, year, view);
  if (filters.classId && !classes.some(item => item.id === filters.classId)) throw invalid("A turma não pertence a esta consulta.");
  const rows = reports.filterRows(data, filters, view);
  const summary = reports.totals(rows);
  const before = reports.totals(reports.filterRows(data, reports.previousRange(filters), view));
  const table = reports.reportTable(data, filters, view, mode, rows);
  const day = rows.map(row => row.date).sort().at(-1) || "";
  return {
    institution: institution(session),
    action,
    view,
    mode,
    filters,
    classes,
    summary,
    previous: before,
    monitoredClasses: new Set(rows.map(row => view === "system" ? row.originId : row.systemId)).size,
    activeElectives: reports.activeElectives(data, filters).length,
    lastDay: {
      date: day,
      summary: reports.totals(rows.filter(row => row.date === day))
    },
    charts: reports.reportCharts(rows, filters, {
      view,
      mode
    }),
    // Lista explícita: não repassar rows, students, studentRefs nem o snapshot.
    table: {
      title: table.title,
      headers: table.headers,
      rows: table.rows,
      rateIndex: table.rateIndex,
      note: table.note
    }
  };
}
module.exports = {
  schoolOverview,
  report
};
