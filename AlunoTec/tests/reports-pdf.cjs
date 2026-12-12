/* PDFs com gráficos vetoriais; os testes não alteram cadastros ou chamadas. */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const model = require("../relat/relat.js");
const paper = require("../relat/timbre.js");
const { annualRows, dataFor, filters, meta } = require("./helpers/report-data.cjs");
const rows = annualRows();
const data = dataFor(rows);
const table = model.reportTable(data, filters);
const charts = model.reportCharts(rows, filters);
const content = bytes => Buffer.from(bytes).toString("latin1");
const pageCount = bytes => (content(bytes).match(/\/Type \/Page\b/g) || []).length;

test("Cada opção exporta seus gráficos; o individual continua sem gráfico", () => {
  assert.deepEqual(model.reportCharts(rows, filters, { view: "student" }), []);
  assert.deepEqual(model.reportCharts([], filters), []);
  for (const view of ["room", "system"]) assert.deepEqual(model.reportCharts(rows, filters, { view }).map(item => item.type), ["evolution"]);
  for (const options of [{ view: "overview" }, { view: "weekly" }, { view: "electives" }, { mode: "monthly" }, { mode: "period" }, { mode: "closing" }, { view: "room", mode: "comparison" }, { view: "student", mode: "absences" }]) {
    assert.deepEqual(model.reportCharts(rows, filters, options).map(item => item.type), ["evolution", "distribution"]);
  }
});

test("Tela e PDF recebem os mesmos percentuais, cores e períodos sem chamada", () => {
  const chart = charts[0];
  assert.equal(chart.points.length, 12);
  assert.equal(chart.points.find(point => point.key === "2026-04").values.present, null);
  assert.deepEqual(chart.series.map(item => item.color), ["#176c32", "#e34e58", "#2f80d0"]);
  const screen = model.evolutionLayout(chart, 760, 245);
  const document = model.evolutionLayout(chart, 527, 200);
  for (let index = 0; index < chart.series.length; index++) {
    assert.deepEqual(screen.series[index].segments.map(segment => segment.map(point => point.key)), document.series[index].segments.map(segment => segment.map(point => point.key)));
    assert.equal(document.series[index].segments.length, 2);
  }
  assert.equal(charts[1].summary.records, rows.length);
  assert.equal(charts[1].summary.present, rows.filter(row => row.status === "presente").length);
});

test("Um único período mantém pontos e legendas, sem inventar uma série contínua", () => {
  const sample = rows.filter(row => row.date === "2026-01-14");
  const chart = model.reportCharts(sample, { ...filters, start: "2026-01-14", end: "2026-01-14" })[0];
  const layout = model.evolutionLayout(chart, 527, 200);
  assert.equal(layout.points.length, 1);
  assert.equal(layout.ticks.length, 1);
  assert.ok(layout.series.every(series => series.segments.length === 1 && series.segments[0].length === 1));
  assert.ok(layout.series.every(series => Number.isFinite(series.segments[0][0].x)));
});

test("O PDF contém gráficos vetoriais, com apenas uma imagem reutilizada para o timbre", () => {
  const bytes = model.pdf(table, meta, paper, charts);
  const raw = content(bytes);
  assert.match(raw, /^%PDF-1.4/);
  assert.match(raw, /Evolução da frequência/);
  assert.match(raw, /Situação Geral/);
  assert.match(raw, /Presenças/);
  assert.match(raw, /Justificadas/);
  assert.equal((raw.match(/\/Subtype \/Image/g) || []).length, 1);
  assert.equal(pageCount(bytes), 2);
  assert.match(raw, /0\.0902 0\.4235 0\.1961 RG/);
  assert.match(raw, /0\.8902 0\.3059 0\.3451 RG/);
  assert.match(raw, /0\.1843 0\.5020 0\.8157 RG/);
});

test("Relatório sem gráfico preserva a tabela e não acrescenta uma página vazia", () => {
  const bytes = model.pdf(table, meta, paper);
  assert.equal(pageCount(bytes), 1);
  assert.doesNotMatch(content(bytes), /Evolução da frequência/);
  assert.doesNotMatch(content(bytes), /Situação Geral/);
  assert.match(content(bytes), /Resumo por turma/);
});

test("Tabelas extensas continuam paginadas e o rodapé aparece somente na última página", () => {
  const many = { ...table, rows: Array.from({ length: 75 }, (_, index) => [
    `Turma fictícia ${index + 1} com nome extenso para verificar a quebra automática de linhas`,
    11, 10, 77, 22, 11, "70,0%",
  ]) };
  const bytes = model.pdf(many, meta, paper, charts);
  const raw = content(bytes);
  assert.ok(pageCount(bytes) > 3);
  assert.equal((raw.match(/\(Fonte: registros de frequência/g) || []).length, 1);
  assert.match(raw, /Página \d+ de \d+/);
  assert.match(raw, /Turma fictícia 75/);
  assert.match(raw, /Situação Geral/);
});

test("Referências e offsets do PDF continuam válidos com os comandos dos gráficos", () => {
  const bytes = Buffer.from(model.pdf(table, meta, paper, charts));
  const raw = content(bytes);
  const xref = Number(raw.match(/startxref\n(\d+)/)[1]);
  assert.equal(bytes.subarray(xref, xref + 4).toString(), "xref");
  const section = raw.slice(xref).split("\n");
  const total = Number(section[1].split(" ")[1]);
  for (let id = 1; id < total; id++) {
    const offset = Number(section[id + 2].slice(0, 10));
    assert.equal(bytes.subarray(offset, offset + `${id} 0 obj`.length).toString(), `${id} 0 obj`);
  }
});

test("Contagens e percentuais inválidos interrompem a geração sem produzir um gráfico enganoso", () => {
  assert.throws(() => model.pdf(table, meta, null, [{ ...charts[1], summary: { ...charts[1].summary, absent: -1 } }]), /contagem inválida/);
  const broken = { ...charts[0], points: [{ ...charts[0].points[0], values: { present: 200, absent: 0, justified: 0 } }] };
  assert.throws(() => model.pdf(table, meta, null, [broken]), /percentual inválido/);
  assert.throws(() => model.pdf(table, meta, null, [{ type: "unknown" }]), /não suportado/);
});

test("O botão de baixar PDF usa os dados aplicados, sem depender de abrir os painéis de gráficos", () => {
  const source = fs.readFileSync(require.resolve("../relat/relat.js"), "utf8");
  const start = source.indexOf('  $("pdf").addEventListener("click", () => {');
  const end = source.indexOf('  $("excel").addEventListener', start);
  assert.ok(start >= 0 && end > start);
  let click;
  let downloaded;
  const state = { table, rows, applied: filters, view: "overview", mode: "default", chartDraft: { start: "2025-01-01", end: "2025-12-31" } };
  vm.runInNewContext(source.slice(start, end), {
    $: () => ({ addEventListener: (name, callback) => { click = callback; } }),
    state, metadata: () => meta, window: { AlunoTecReportPaper: paper },
    reportCharts: model.reportCharts, pdf: model.pdf,
    exportWithFeedback: action => action(),
    download: (...args) => { downloaded = args; },
  });
  click();
  assert.equal(downloaded[1], "application/pdf");
  assert.equal(downloaded[2], "pdf");
  assert.match(content(downloaded[0]), /Evolução da frequência/);
  assert.match(content(downloaded[0]), /01\/01\/2026 a 31\/12\/2026/);
  assert.doesNotMatch(content(downloaded[0]), /01\/01\/2025 a 31\/12\/2025/);
  state.view = "student";
  click();
  assert.doesNotMatch(content(downloaded[0]), /Evolução da frequência/);
});

test("As ações reais de PDF, Excel e impressão respeitam a consulta sem exportação", async () => {
  const source = fs.readFileSync(require.resolve("../relat/relat.js"), "utf8");
  const guardStart = source.indexOf("  function exportWithFeedback(");
  const guardEnd = source.indexOf("  // buildPrint:", guardStart);
  const buttonsStart = source.indexOf('  $("pdf").addEventListener("click", () => {');
  const buttonsEnd = source.indexOf('  window.addEventListener("beforeprint"', buttonsStart);
  const actions = new Map();
  const status = {};
  let generated = 0;
  const context = vm.createContext({
    mayExport: () => false, state: { table },
    $: id => id === "status" ? status : { addEventListener: (event, callback) => actions.set(id, callback) },
    pdf: () => { generated++; }, xlsx: () => { generated++; },
    download: () => { generated++; }, buildPrint: () => { generated++; },
    window: { print: () => { generated++; } },
  });
  vm.runInContext(source.slice(guardStart, guardEnd) + source.slice(buttonsStart, buttonsEnd), context);
  for (const name of ["pdf", "excel", "print-button"]) await actions.get(name)();
  assert.equal(generated, 0);
  assert.match(status.textContent, /somente consultar/);
});


test("Impressão e PDF incluem os mesmos gráficos e consulta aplicada, independentemente dos detalhes na tela", () => {
  for (const options of [{ view: "overview" }, { view: "room" }, { view: "system" }, { view: "student" }, { mode: "comparison", view: "room" }]) {
    const charts = model.reportCharts(rows, filters, options);
    const html = model.printReportContent(table, charts);
    const document = content(model.pdf(table, meta, paper, charts));
    assert.equal((html.match(/<figure /g) || []).length, charts.length);
    for (const chart of charts) {
      assert.ok(html.includes(chart.title));
      assert.ok(document.includes(chart.title));
    }
    if (charts.length) assert.ok(html.indexOf("</table>") < html.indexOf("<figure"));
    assert.doesNotMatch(html, /<button|<select|<input|<details|undefined|NaN/);
    assert.ok(html.includes("01/01/2026 a 31/12/2026") || charts.length === 0);
  }
  const safe = model.printReportContent({ headers: ["<script>"], rows: [["<img onerror=alert(1)>"]], note: "<b>nota</b>" }, []);
  assert.ok(safe.includes("&lt;img"));
  assert.doesNotMatch(safe, /<img|<script|<b>/);
});
