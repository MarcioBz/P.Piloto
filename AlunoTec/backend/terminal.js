"use strict";

const readline = require("node:readline");
const {
  Writable
} = require("node:stream");

// Mantém as perguntas visíveis quando o terminal redesenha a linha.
// Senhas e chaves não entram no histórico e nunca são exibidas na saída.
function createQuestions(input = process.stdin, output = process.stdout) {
  let hidden = false;
  let closed = false;
  let pending = null;
  const protectedOutput = new Writable({
    write(chunk, encoding, callback) {
      if (!hidden) {
        output.write(chunk, encoding);
      }
      callback();
    }
  });
  protectedOutput.isTTY = true;
  protectedOutput.columns = output.columns || 80;
  const reader = readline.createInterface({
    input,
    output: protectedOutput,
    terminal: true,
    historySize: 0
  });
  reader.on("SIGINT", () => reader.close());
  reader.on("close", () => {
    closed = true;
    hidden = false;
    if (pending) {
      const reject = pending;
      pending = null;
      output.write("\n");
      const error = new Error("Configuração cancelada. Nenhuma alteração foi salva.");
      error.code = "CONFIG_CANCELLED";
      reject(error);
    }
  });
  function ask(prompt, secret = false, {
    trim = true
  } = {}) {
    return new Promise((resolve, reject) => {
      if (closed || pending) {
        reject(new Error("O terminal não está disponível para outra pergunta."));
        return;
      }
      pending = reject;
      hidden = false;
      if (secret) {
        output.write(prompt);
        hidden = true;
      }

      // A pergunta comum pertence ao readline. Escrevê-la por fora e passar
      // uma pergunta vazia fazia o Windows apagar o texto imediatamente.
      reader.question(secret ? "" : prompt, answer => {
        pending = null;
        hidden = false;
        if (secret) {
          output.write("\n");
        }
        resolve(trim ? answer.trim() : answer);
      });
    });
  }
  return {
    ask,
    close: () => reader.close()
  };
}
module.exports = {
  createQuestions
};
