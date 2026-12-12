/* Cálculo único dos indicadores de Início, também usado na projeção pública.
   Recebe os registros no servidor ou na fonte autorizada, sem persistir dados. */
(function (root) {
  "use strict";

  function referenceDay() {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Fortaleza",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(new Date());
    const value = type => parts.find(item => item.type === type).value;
    return `${value("year")}-${value("month")}-${value("day")}`;
  }
  function summarize(savedClasses, attendance, year, today = referenceDay()) {
    year = String(year);
    const classes = Array.isArray(savedClasses?.base) ? savedClasses.base : [];
    // classYear: Executa turma ano letivo.
    const classYear = item => String(item?.year || item?.date?.slice?.(0, 4) || today.slice(0, 4));
    const classYears = new Map(classes.map(item => [String(item?.id ?? ""), classYear(item)]));
    const calls = Object.values(attendance && typeof attendance === "object" ? attendance : {}).filter(call => {
      if (!call) return false;
      const callYear = call.year || call.date?.slice?.(0, 4) || classYears.get(String(call.classId ?? ""));
      return String(callYear || "") === year;
    });
    return classes.filter(item => item && item.id != null && classYear(item) === year && !String(item.status || "").toLowerCase().startsWith("inativ")).map(item => {
      const records = calls.filter(call => String(call.classId) === String(item.id));
      const latest = records.slice().sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))[0];
      const studentRecords = Object.values(latest?.students || {}).filter(record => record && typeof record === "object" && record.status);
      const present = studentRecords.filter(record => record.status === "presente").length;
      const absent = studentRecords.filter(record => record.status === "ausente").length;
      const justified = studentRecords.filter(record => record.status === "justificado").length;
      return {
        id: String(item.id),
        name: String(item.name || "Turma sem nome"),
        total: studentRecords.length,
        present,
        absent,
        justified,
        status: latest?.date === today ? "completed" : records.length ? "pending" : "not-started",
        shift: latest?.shift || item.shift || "Não informado",
        date: latest?.date || ""
      };
    });
  }
  const api = Object.freeze({
    summarize,
    referenceDay
  });
  if (typeof module !== "undefined" && module.exports) module.exports = api;else root.AlunoTecDashboardData = api;
})(typeof window !== "undefined" ? window : globalThis);
