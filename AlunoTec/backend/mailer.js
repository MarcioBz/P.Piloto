"use strict";

const tls = require("node:tls");
const crypto = require("node:crypto");
const { validEmail, normalizeEmail } = require("./accounts.js");

function createMailer(env = process.env, connect = options => tls.connect(options)) {
  const user = normalizeEmail(env.GMAIL_USER);
  const password = String(env.GMAIL_APP_PASSWORD || "").replace(/\s/g, "");
  const enabled = validEmail(user) && Boolean(password);
  let lastDelivery = null;
  let lastError = "";

  async function send({ to, subject, text }) {
    if (!enabled) throw Object.assign(new Error("Configure o Gmail de envio no servidor para ativar a recuperação de senha."), { status: 503 });
    to = normalizeEmail(to);
    if (!validEmail(to) || /[\r\n]/.test(subject)) throw new Error("Destinatário ou assunto inválido.");
    // TLS é obrigatório e a validação do certificado permanece ativa.
    const socket = connect({ host: "smtp.gmail.com", port: 465, servername: "smtp.gmail.com", rejectUnauthorized: true });
    socket.setEncoding("utf8");
    socket.setTimeout(15000);
    let buffer = "";
    let pending = null;
    let failure = null;
    const replies = [];
    let responseLines = [];
    const fail = error => {
      failure = error;
      if (pending) { pending.reject(error); pending = null; }
    };
    socket.on("error", () => fail(new Error("Não foi possível conectar ao Gmail. Confira a configuração de envio.")));
    socket.on("timeout", () => { fail(new Error("O Gmail demorou para responder.")); socket.destroy(); });
    socket.on("close", () => fail(new Error("A conexão de envio foi encerrada.")));
    socket.on("data", data => {
      buffer += data;
      if (buffer.length > 65536) { fail(new Error("Resposta inválida do servidor de e-mail.")); socket.destroy(); return; }
      let end;
      while ((end = buffer.indexOf("\r\n")) >= 0) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        responseLines.push(line);
        if (/^\d{3} /.test(line)) {
          const reply = { code: Number(line.slice(0, 3)), lines: responseLines };
          responseLines = [];
          if (pending) { const waiting = pending; pending = null; waiting.resolve(reply); }
          else replies.push(reply);
        }
      }
    });
    const read = () => {
      if (failure) return Promise.reject(failure);
      if (replies.length) return Promise.resolve(replies.shift());
      return new Promise((resolve, reject) => { pending = { resolve, reject }; });
    };
    const expect = async (codes, command = null) => {
      if (command !== null) socket.write(command + "\r\n");
      const reply = await read();
      if (!codes.includes(reply.code)) throw new Error("O Gmail recusou o envio. Confira a senha de app e a conta remetente.");
      return reply;
    };
    try {
      await expect([220]);
      await expect([250], "EHLO alunotec.local");
      const credentials = Buffer.from(`\0${user}\0${password}`).toString("base64");
      const auth = await expect([235, 334], "AUTH PLAIN " + credentials);
      if (auth.code === 334) await expect([235], credentials);
      await expect([250], `MAIL FROM:<${user}>`);
      await expect([250, 251], `RCPT TO:<${to}>`);
      await expect([354], "DATA");
      const body = Buffer.from(String(text), "utf8").toString("base64").match(/.{1,76}/g)?.join("\r\n") || "";
      const encodedSubject = Buffer.from(subject, "utf8").toString("base64");
      const message = [
        `From: AlunoTec <${user}>`, `To: <${to}>`, `Subject: =?UTF-8?B?${encodedSubject}?=`,
        `Date: ${new Date().toUTCString()}`, `Message-ID: <${crypto.randomUUID()}@alunotec.local>`,
        "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", body,
      ].join("\r\n");
      await expect([250], message + "\r\n.");
      // A aceitação do DATA confirma o envio; uma falha no QUIT não o duplica.
      socket.write("QUIT\r\n");
      lastDelivery = new Date().toISOString();
      lastError = "";
      return { accepted: true };
    } catch (error) {
      lastError = error.message;
      throw Object.assign(new Error(lastError), { status: 503 });
    } finally { socket.end(); socket.destroy(); }
  }
  return { enabled, send, status: () => ({ configured: enabled, sender: user || null, lastDelivery, lastError }) };
}

module.exports = { createMailer };
