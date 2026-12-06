"use strict";

const fs = require("node:fs");
const path = require("node:path");
const {
  validEmail,
  normalizeEmail
} = require("./accounts.js");
const {
  createQuestions
} = require("./terminal.js");
const {
  connectionOptions
} = require("./database.js");

// Atualiza só as variáveis escolhidas. O restante do arquivo, incluindo
// configuração e acesso já existentes, permanece byte a byte no texto.
function updateEnv(source, values) {
  let result = source;
  const newline = source.includes("\r\n") ? "\r\n" : "\n";
  for (const [key, raw] of Object.entries(values)) {
    if (!/^[A-Z][A-Z0-9_]+$/.test(key) || /[\r\n\0]/.test(String(raw))) throw new Error("Configuração inválida.");
    const line = key + "=" + JSON.stringify(String(raw));
    const pattern = new RegExp("^" + key + "=[^\\r\\n]*", "m");
    if (pattern.test(result)) result = result.replace(pattern, () => line);else result += (result.endsWith("\n") || !result ? "" : newline) + line + newline;
  }
  return result;
}
async function configure() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error("Abra CONFIGURAR-CONEXOES.bat em um terminal interativo.");
  const file = path.join(__dirname, ".env");
  const original = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  try {
    process.loadEnvFile(file);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const terminal = createQuestions();
  const {
    ask
  } = terminal;
  async function yesNo(prompt) {
    while (true) {
      const answer = (await ask(prompt)).toLowerCase();
      if (["s", "sim"].includes(answer)) return true;
      if (["", "n", "nao", "não"].includes(answer)) return false;
      process.stdout.write("Responda S para sim ou N para não.\n");
    }
  }
  try {
    const values = {};
    if (await yesNo("Configurar envio pelo Gmail? (s/N): ")) {
      // Sugere o endereço corrigido sem reutilizar a senha de outra conta.
      const currentUser = process.env.GMAIL_USER || "";
      const personalSenders = ["marcio.bezerrati@gmail.com", "marcio.bezerramd@gmail.com", "nobreestevan@gmail.com"];
      const suggestedUser = !currentUser || personalSenders.includes(normalizeEmail(currentUser)) ? "aluno.tec2k26@gmail.com" : currentUser;
      const user = (await ask(`Gmail remetente [${suggestedUser}]: `)) || suggestedUser;
      if (!validEmail(user)) throw new Error("Informe um Gmail remetente válido.");
      const senderChanged = normalizeEmail(user) !== normalizeEmail(currentUser);
      const passwordPrompt = senderChanged ? "Senha de app desse Gmail (digitação oculta; obrigatória ao trocar remetente): " : "Senha de app do Gmail (digitação oculta; Enter mantém a atual): ";
      const password = (await ask(passwordPrompt, true)).replace(/\s/g, "") || (senderChanged ? "" : process.env.GMAIL_APP_PASSWORD);
      if (!/^[a-zA-Z0-9]{16}$/.test(password || "")) {
        throw new Error("Informe a senha de app de 16 caracteres gerada pelo Google, não a senha comum ou o caminho de um arquivo. Nenhuma alteração foi salva.");
      }
      values.GMAIL_USER = user;
      values.GMAIL_APP_PASSWORD = password;
    }
    if (await yesNo("Centralizar contas e dados no PostgreSQL do Supabase? (s/N): ")) {
      process.stdout.write("No projeto Supabase, abra Conectar, selecione Session pooler e copie a URI com a senha do banco.\n");
      process.stdout.write("Essa URI começa com postgresql://. Ela é diferente da URL HTTPS e das chaves de API.\n");
      const address = (await ask("URI do Session pooler (digitação oculta; Enter mantém a atual): ", true)) || process.env.DATABASE_URL;
      let uri;
      try {
        uri = new URL(address);
        const probe = new URL(address);
        probe.password = "validacao_sem_conexao";
        connectionOptions({
          DATABASE_URL: probe.toString()
        });
      } catch {
        throw new Error("Copie a URI PostgreSQL do Session pooler, na porta 5432. A URL HTTPS e a chave de API não servem neste campo. Nenhuma alteração foi salva.");
      }
      const currentPassword = decodeURIComponent(uri.password);
      // O painel usa tanto [YOUR-PASSWORD] quanto [YOUR-DATABASE-PASSWORD].
      // Os dois são marcadores: a senha real é pedida em um campo separado.
      const needsPassword = !currentPassword || /YOUR[ _-]?(?:DATABASE[ _-]?)?PASSWORD|SUA.?SENHA|\[(?:PASSWORD|SENHA)\]/i.test(currentPassword);
      const password = needsPassword ? await ask("Senha do banco definida na criação do projeto Supabase (digitação oculta): ", true, {
        trim: false
      }) : undefined;
      values.DATABASE_URL = databaseURL(uri.toString(), password);
      values.ALUNOTEC_STORAGE = "postgres";
    }
    if (!Object.keys(values).length) {
      process.stdout.write("Nenhuma configuração foi alterada.\n");
      return;
    }
    const result = updateEnv(original, values);
    const temporary = file + ".configurando";
    fs.writeFileSync(temporary, result, {
      mode: 0o600
    });
    fs.renameSync(temporary, file);
    process.stdout.write(values.DATABASE_URL ? "Configuração salva. Para centralizar, encerre o servidor antigo, execute MIGRAR-PARA-SUPABASE.bat e depois INICIAR.bat.\n" : "Configuração do Gmail salva. Reinicie INICIAR.bat para usar o novo remetente.\n");
  } finally {
    terminal.close();
  }
}
if (require.main === module) configure().catch(error => {
  process.stderr.write(error.message + "\n");
  process.exitCode = 1;
});
// Reconhece o tipo de credencial; a validade é conferida pelo Supabase.
function isPrivateSupabaseKey(value) {
  if (typeof value !== "string" || value.length < 30) return false;
  if (/^sb_secret_[a-zA-Z0-9_-]+$/.test(value)) return true;
  const parts = value.split(".");
  if (parts.length !== 3) return false;
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")).role === "service_role";
  } catch {
    return false;
  }
}

// O campo separado codifica @, %, # e outros símbolos da senha sem exigir
// que a pessoa monte ou edite manualmente uma URI com credenciais.
function databaseURL(address, password) {
  let uri;
  try {
    uri = new URL(address);
  } catch {
    throw new Error("Informe a URI PostgreSQL do Session pooler do Supabase.");
  }
  if (password !== undefined) {
    if (!password) throw new Error("Informe a senha do banco PostgreSQL.");
    uri.password = encodeURIComponent(password);
  }
  connectionOptions({
    DATABASE_URL: uri.toString()
  });
  return uri.toString();
}
module.exports = {
  updateEnv,
  isPrivateSupabaseKey,
  databaseURL
};
