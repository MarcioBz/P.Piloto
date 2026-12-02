/* Registros fictícios para validar os arquivos exportados. */
function annualRows() {
  return Array.from({ length: 12 }, (_, index) => index + 1).filter(month => month !== 4).flatMap(month => {
    const date = `2026-${String(month).padStart(2, "0")}-14`;
    const present = 6 + month % 4;
    return Array.from({ length: 10 }, (_, index) => ({
      callId: `call-${month}`, date, year: "2026", type: "base", shift: "Integral",
      studentId: `test-${index}`, personId: `test-${index}`, studentName: `Aluno fictício ${index + 1}`,
      systemId: "base-1", systemName: "Turma de teste A", originId: "base-1", originName: "Turma de teste A",
      status: index < present ? "presente" : index < 9 ? "ausente" : "justificado",
    }));
  });
}
const filters = { year: "2026", start: "2026-01-01", end: "2026-12-31", shift: "", classId: "" };
function dataFor(rows = annualRows()) {
  const classes = [{ id: "base-1", year: "2026", name: "Turma de teste A", type: "base", students: [] }];
  return { rows, classes, classById: new Map(classes.map(item => [item.id, item])), movements: [] };
}
const meta = {
  school: "Escola de Teste - Validação de Exportação",
  reportTitle: "Visão geral",
  filters: "Ano letivo 2026 | 01/01/2026 a 31/12/2026 | Turno: Todos | Turma: Todas as turmas",
  summary: "Registros fictícios usados exclusivamente para testar os gráficos e a paginação.",
  generated: "Teste automatizado - dados fictícios",
};
module.exports = { annualRows, dataFor, filters, meta };
