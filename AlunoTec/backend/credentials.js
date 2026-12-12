"use strict";

const crypto = require("node:crypto");
// A cópia recuperável fica separada do hash usado na autenticação.
const credentialSchema = `CREATE TABLE IF NOT EXISTS credential_secrets (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  institution_id TEXT UNIQUE REFERENCES institutions(id) ON DELETE CASCADE,
  ciphertext TEXT NOT NULL,
  nonce TEXT NOT NULL,
  auth_tag TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((user_id IS NOT NULL AND institution_id IS NULL) OR (user_id IS NULL AND institution_id IS NOT NULL))
)`;
function createCredentialVault(db, secret) {
  if (db.dialect !== "postgres") db.exec(credentialSchema);
  const key = crypto.createHmac("sha256", secret).update("alunotec:credential-vault:v1").digest();
  const identity = (kind, id) => {
    if (!["user", "institution"].includes(kind) || !id) throw new Error("Identificação de credencial inválida.");
    return `${kind}:${id}`;
  };
  async function put(kind, id, value) {
    const name = identity(kind, id);
    const nonce = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, nonce);
    cipher.setAAD(Buffer.from(name));
    const ciphertext = Buffer.concat([cipher.update(String(value), "utf8"), cipher.final()]);
    await db.prepare(`INSERT INTO credential_secrets(id,user_id,institution_id,ciphertext,nonce,auth_tag,updated_at)
      VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET ciphertext=excluded.ciphertext,nonce=excluded.nonce,auth_tag=excluded.auth_tag,updated_at=excluded.updated_at`).run(name, kind === "user" ? id : null, kind === "institution" ? id : null, ciphertext.toString("hex"), nonce.toString("hex"), cipher.getAuthTag().toString("hex"), new Date().toISOString());
  }
  async function get(kind, id) {
    const name = identity(kind, id);
    const row = await db.prepare("SELECT ciphertext,nonce,auth_tag,updated_at FROM credential_secrets WHERE id=?").get(name);
    if (!row) return null;
    try {
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(row.nonce, "hex"));
      decipher.setAAD(Buffer.from(name));
      decipher.setAuthTag(Buffer.from(row.auth_tag, "hex"));
      const value = Buffer.concat([decipher.update(Buffer.from(row.ciphertext, "hex")), decipher.final()]).toString("utf8");
      return {
        value,
        updatedAt: row.updated_at
      };
    } catch {
      throw Object.assign(new Error("Não foi possível ler a credencial protegida. Confira a chave do servidor."), {
        status: 503
      });
    }
  }
  async function rememberStaff(id, password) {
    const account = await db.prepare("SELECT role FROM users WHERE id=?").get(id);
    if (["SECRETARIA_ESCOLAR", "COORDENADOR"].includes(account?.role)) await put("user", id, password);else if (account) await db.prepare("DELETE FROM credential_secrets WHERE user_id=?").run(id);
  }
  return Object.freeze({
    put,
    get,
    rememberStaff
  });
}
module.exports = {
  credentialSchema,
  createCredentialVault
};
