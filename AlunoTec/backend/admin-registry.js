"use strict";

const fs = require("node:fs");
const {
  normalizeEmail,
  validEmail
} = require("./accounts.js");
function readAdminRegistry(file, fallbackEmail) {
  let configured = [];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    const founders = parsed.fundadores ?? parsed.administradores;
    if (!Array.isArray(founders)) throw new Error("Lista inválida");
    configured = founders;
  } catch (error) {
    if (error.code !== "ENOENT") throw new Error("Confira o formato de backend/admin-emails.json.");
  }
  const entries = configured.map(item => {
    if (item.emailsAnteriores !== undefined && !Array.isArray(item.emailsAnteriores)) {
      throw new Error("Confira emailsAnteriores em backend/admin-emails.json: use uma lista de endereços.");
    }
    return {
      name: String(item.nome || "").trim(),
      email: normalizeEmail(item.email),
      previousEmails: (item.emailsAnteriores || []).map(normalizeEmail)
    };
  });
  if (entries.some(item => !item.name || item.name.length > 160 || !validEmail(item.email)) || new Set(entries.map(item => item.email)).size !== entries.length) {
    throw new Error("Cada administrador precisa de nome e e-mail válido, sem duplicação em backend/admin-emails.json.");
  }
  // Endereços anteriores identificam a conta a corrigir, mas não autorizam login.
  // Um endereço nunca pode apontar para dois administradores diferentes.
  const previous = new Set();
  const current = new Set(entries.map(item => item.email));
  for (const entry of entries) {
    for (const email of entry.previousEmails) {
      if (!validEmail(email) || current.has(email) || previous.has(email)) {
        throw new Error("Confira os e-mails anteriores: use endereços válidos, sem duplicação ou conflito com os atuais.");
      }
      previous.add(email);
    }
  }
  // A lista vazia preserva o acesso de manutenção já configurado no projeto.
  // A lista define os fundadores. Administradores comuns são cadastrados por
  // fundadores no site, sem ganhar a permissão de cadastrar administradores.
  const allowed = new Set(entries.length ? entries.map(item => item.email) : [normalizeEmail(fallbackEmail)].filter(Boolean));
  return {
    entries,
    allowed: email => allowed.has(normalizeEmail(email))
  };
}
module.exports = {
  readAdminRegistry
};
