/* Fonte pública em memória. Não armazena nem lê cadastros deste dispositivo. */
(function (root) {
  "use strict";

  function createSource() {
    let current = null;
    let year = "";
    return Object.freeze({
      get ready() {
        return current !== null;
      },
      get institution() {
        return current?.institution;
      },
      get years() {
        return [...(current?.years || [])];
      },
      getItem(key) {
        if (key === "alunotecSchoolYear") return year;
        if (key !== "alunotec_turmas_v2" || !current) return null;
        const classes = current.classes;
        return JSON.stringify({
          base: classes.filter(item => item.type === "base"),
          electives: classes.filter(item => item.type === "electives")
        });
      },
      setItem(key, value) {
        if (key === "alunotecSchoolYear" && current?.years.includes(String(value))) year = String(value);
      },
      dashboardClasses(selectedYear) {
        return structuredClone(current?.dashboardByYear?.[selectedYear] || []);
      },
      replace(payload) {
        current = structuredClone(payload);
        if (!current.years.includes(year)) year = current.year;
      },
      clear() {
        current = null;
        year = "";
      }
    });
  }
  if (typeof module !== "undefined" && module.exports) module.exports = {
    createSource
  };else root.AlunoTecPublicData = Object.freeze({
    createSource
  });
})(typeof window !== "undefined" ? window : globalThis);
