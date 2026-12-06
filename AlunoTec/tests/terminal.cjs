/* Reproduz o terminal com redesenho de linha sem acessar .env ou contas. */
const {
  test
} = require("node:test");
const assert = require("node:assert/strict");
const {
  PassThrough,
  Writable
} = require("node:stream");
const {
  stripVTControlCharacters
} = require("node:util");
const {
  createQuestions
} = require("../backend/terminal.js");
function fixture() {
  const input = new PassThrough();
  input.isTTY = true;
  input.setRawMode = () => input;
  let text = "";
  const output = new Writable({
    write(chunk, encoding, done) {
      text += chunk.toString();
      done();
    }
  });
  output.isTTY = true;
  output.columns = 100;
  const previous = process.env.TERM;
  process.env.TERM = "xterm-256color";
  const questions = createQuestions(input, output);
  return {
    input,
    questions,
    text: () => text,
    close() {
      questions.close();
      if (previous === undefined) delete process.env.TERM;else process.env.TERM = previous;
    }
  };
}
test("A pergunta continua visível depois que o terminal limpa e redesenha a linha", async () => {
  const ui = fixture();
  try {
    const answer = ui.questions.ask("Configurar envio pelo Gmail? (s/N): ");
    const raw = ui.text();
    ui.input.write("n\r");
    assert.equal(await answer, "n");
    const clear = raw.lastIndexOf("\x1b[0J");
    assert.ok(clear >= 0, "O cenário deve exercitar a limpeza de linha do terminal.");
    const visible = stripVTControlCharacters(raw.slice(clear + 4));
    assert.match(visible, /Configurar envio pelo Gmail/);
  } finally {
    ui.close();
  }
});
test("A chave permanece oculta e não reaparece pela seta de histórico na pergunta seguinte", async () => {
  const ui = fixture();
  const secret = "sb_secret_credencial_totalmente_ficticia";
  try {
    const answer = ui.questions.ask("Chave secreta: ", true);
    ui.input.write(secret + "\r");
    assert.equal(await answer, secret);
    assert.match(ui.text(), /Chave secreta:/);
    assert.equal(ui.text().includes(secret), false);
    const next = ui.questions.ask("Configurar outra conexão? (s/N): ");
    ui.input.write("\x1b[A");
    assert.equal(ui.text().includes(secret), false);
    ui.input.write("n\r");
    assert.equal(await next, "n");
  } finally {
    ui.close();
  }
});
test("Ctrl+C cancela uma pergunta pendente com uma mensagem clara", async () => {
  const ui = fixture();
  const answer = ui.questions.ask("Senha de app: ", true);
  ui.input.write("\x03");
  await assert.rejects(answer, /cancelada.*Nenhuma alteração foi salva/);
  ui.close();
});
test("A senha do banco preserva espaços quando o campo exige o valor exato", async () => {
  const ui = fixture();
  const password = "  senha-ficticia-com-espacos  ";
  try {
    const answer = ui.questions.ask("Senha do banco: ", true, {
      trim: false
    });
    ui.input.write(password + "\r");
    assert.equal(await answer, password);
    assert.equal(ui.text().includes(password), false);
  } finally {
    ui.close();
  }
});
