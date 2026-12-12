/* Fonte em memória dos painéis gerais. Todos os dados são recebidos da API;
   nenhuma chave escolar do navegador é consultada ou gravada. */
(() => {
  "use strict";

  const keys = new Set(["alunotec_turmas_v2", "alunotec_frequencia_v1", "alunotec_alunos_remanejamentos_v1", "alunotec_institution_v1", "alunotecSchoolYear"]);
  function createSource(utilities) {
    let data = {};
    let ready = false;
    const indexes = new Map();
    function read(key, fallback) {
      if (!keys.has(key) || data[key] == null) return fallback;
      if (key === "alunotecSchoolYear") return data[key];
      try {
        return JSON.parse(data[key]);
      } catch {
        return fallback;
      }
    }
    function index(options = {}) {
      const year = String(options.year || options.date?.slice(0, 4) || read("alunotecSchoolYear", new Date().getFullYear()));
      if (!indexes.has(year)) indexes.set(year, utilities().createStudentIndex(read("alunotec_turmas_v2", {}), read("alunotec_alunos_remanejamentos_v1", []), year));
      return indexes.get(year);
    }
    const students = Object.freeze({
      createIndex: (...args) => utilities().createStudentIndex(...args),
      info: (student, options) => index(options).describe(student, options),
      label: (student, options) => utilities().studentMarkup(index(options).describe(student, options))
    });
    return Object.freeze({
      read,
      students,
      get ready() {
        return ready;
      },
      getItem: key => keys.has(key) ? data[key] ?? null : null,
      // O seletor muda apenas o contexto da consulta; nenhuma gravação é enviada.
      setItem(key, value) {
        if (key === "alunotecSchoolYear" && /^\d{4}$/.test(String(value))) data[key] = String(value);
      },
      replace(next) {
        data = Object.fromEntries(Object.entries(next || {}).filter(([key, value]) => keys.has(key) && typeof value === "string"));
        indexes.clear();
        ready = true;
      },
      clear() {
        data = {};
        indexes.clear();
        ready = false;
      }
    });
  }
  const api = Object.freeze({
    createSource
  });
  if (typeof module !== "undefined" && module.exports) module.exports = api;else window.AlunoTecTeacherOverviewData = api;
})();
