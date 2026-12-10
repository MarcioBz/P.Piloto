/* Regressão do formato dos lançadores: não lê .env nem acessa serviços reais. */
"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const ROOT = path.resolve(__dirname, "..");
const scripts = [
  "INICIAR.bat",
  "CONFIGURAR-CONEXOES.bat",
  "MIGRAR-PARA-SUPABASE.bat",
  "TESTAR-SUPABASE.bat",
  "backend/dependencies.bat"
];

function assertWindowsText(bytes, label) {
  assert.ok(bytes.length > 0, label);
  assert.ok(bytes.every(byte => byte < 128), `${label}: texto ASCII sem BOM`);
  assert.equal(bytes.toString("ascii").replace(/\r\n/g, "").includes("\n"), false, `${label}: nenhuma quebra LF isolada`);
  assert.ok(bytes.toString("ascii").startsWith("@echo off\r\n"), `${label}: primeiro comando íntegro`);
}

test("Os cinco lançadores usam CRLF e texto compatível com o CMD", () => {
  for (const script of scripts) assertWindowsText(fs.readFileSync(path.join(ROOT, script)), script);
  const start = fs.readFileSync(path.join(ROOT, "INICIAR.bat"), "ascii");
  assert.match(start, /cd \/d "%~dp0"\r\n/);
  assert.match(start, /call backend\\dependencies\.bat\r\n/);
  assert.match(start, /node server\.js\r\n/);
  assert.doesNotMatch(start, /call (?:CONFIGURAR|MIGRAR|TESTAR)/i);
});

test("O Git mantém CRLF nos lançadores mesmo com autocrlf desativado", t => {
  if (spawnSync("git", ["--version"]).status !== 0) return t.skip("Git indisponível neste computador.");
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "alunotec-batch-git-"));
  try {
    const checkout = path.join(directory, "checkout");
    const run = args => {
      const result = spawnSync("git", ["-C", directory, ...args], { encoding: "utf8" });
      assert.equal(result.status, 0, result.stderr);
      return result.stdout;
    };
    run(["init", "--quiet", "--template="]);
    run(["config", "core.autocrlf", "false"]);
    run(["config", "core.eol", "lf"]);
    fs.copyFileSync(path.join(ROOT, ".gitattributes"), path.join(directory, ".gitattributes"));
    for (const script of scripts) {
      const target = path.join(directory, script);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(path.join(ROOT, script), target);
    }
    run(["add", "--", ".gitattributes", ...scripts]);
    run(["checkout-index", "--all", "--prefix=" + checkout.replace(/\\/g, "/") + "/"]);
    for (const script of scripts) assertWindowsText(fs.readFileSync(path.join(checkout, script)), script);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("CMD executa os lançadores com espaços e acento no caminho sem truncar comandos", {
  skip: process.platform !== "win32" ? "Execução nativa de CMD requer Windows." : false
}, () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "alunotec teste á-"));
  try {
    for (const script of scripts) {
      const target = path.join(directory, script);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(path.join(ROOT, script), target);
    }
    fs.writeFileSync(path.join(directory, "index.html"), "<!doctype html>");
    fs.writeFileSync(path.join(directory, "backend/server.js"), "throw new Error('O servidor real nao deve ser chamado neste teste');");
    fs.writeFileSync(path.join(directory, "backend/configure.js"), "console.log('CONFIG_FIXTURE_OK'); process.exitCode = 17;");
    fs.writeFileSync(path.join(directory, "backend/migrate.js"), "console.log('MIGRATE_FIXTURE_OK'); process.exitCode = 17;");
    const pg = path.join(directory, "backend/node_modules/pg");
    fs.mkdirSync(pg, { recursive: true });
    fs.writeFileSync(path.join(pg, "package.json"), "{}");
    for (const [script, status, marker] of [
      ["INICIAR.bat", 1, /Configure backend/],
      ["TESTAR-SUPABASE.bat", 1, /Configure DATABASE_URL/],
      ["CONFIGURAR-CONEXOES.bat", 17, /CONFIG_FIXTURE_OK/],
      ["MIGRAR-PARA-SUPABASE.bat", 17, /MIGRATE_FIXTURE_OK/]
    ]) {
      const result = spawnSync(process.env.ComSpec || "cmd.exe", ["/d", "/c", script], {
        cwd: directory,
        input: "\r\n",
        encoding: "utf8",
        timeout: 15000,
        env: {
          ...process.env,
          PATH: path.dirname(process.execPath) + path.delimiter + (process.env.PATH || "")
        }
      });
      assert.equal(result.status, status, `${script}: ${result.stdout}\n${result.stderr}`);
      assert.match(result.stdout, marker, script);
      assert.doesNotMatch(result.stdout + result.stderr, /n.o . reconhecido|not recognized/i, script);
    }
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
