"use strict";

const path = require("node:path");
const {
  assertProjectFiles
} = require("./project-files.js");
const {
  openDatabase
} = require("./database.js");

// Diagnóstico local: só lê as duas tabelas em um escopo de teste vazio.
// Não altera o banco, não envia e-mails e não imprime chaves ou senhas.
async function checkConnection() {
  assertProjectFiles(path.resolve(__dirname, ".."));
  process.loadEnvFile(path.join(__dirname, ".env"));
  const db = await openDatabase({
    ...process.env,
    ALUNOTEC_STORAGE: "postgres"
  }, {
    allowUninitialized: true
  });
  try {
    await db.check();
    console.log("Conexão PostgreSQL com o Supabase confirmada.");
    try {
      const state = await db.prepare("SELECT value FROM app_metadata WHERE key='migration_complete'").get();
      console.log(state?.value === "1" ? "Migração concluída: contas, sessões e dados usam o banco central." : "A conexão funciona. Execute MIGRAR-PARA-SUPABASE.bat para importar os dados.");
    } catch (error) {
      if (!["42P01", "3F000"].includes(error.code)) throw error;
      console.log("A conexão funciona. A estrutura ainda será criada por MIGRAR-PARA-SUPABASE.bat.");
    }
    console.log("Nenhum dado foi alterado e nenhum e-mail foi enviado.");
  } finally {
    await db.close();
  }
}
if (require.main === module) {
  checkConnection().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
module.exports = {
  checkConnection
};
