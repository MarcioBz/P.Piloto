"use strict";

const crypto = require("node:crypto");
const {
  normalizeEmail,
  validEmail
} = require("./accounts.js");
const {
  transaction,
  advisoryLock
} = require("./database.js");
function createRecovery({
  db,
  mailer,
  secret,
  now = () => Date.now(),
  onPasswordChanged = async () => {},
  allowUser = () => true
}) {
  const lifetime = 10 * 60 * 1000;
  const digest = value => crypto.createHmac("sha256", secret).update(value).digest("hex");
  if (db.dialect !== "postgres") db.exec(`CREATE TABLE IF NOT EXISTS password_recovery (
    id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    email_hash TEXT NOT NULL, code_hash TEXT NOT NULL, expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, consumed_at INTEGER
  ); CREATE INDEX IF NOT EXISTS recovery_email_time ON password_recovery(email_hash,created_at);`);
  async function issue(email) {
    email = normalizeEmail(email);
    if (!validEmail(email)) throw Object.assign(new Error("Informe um e-mail válido."), {
      status: 400
    });
    if (!mailer.enabled) throw Object.assign(new Error("O Gmail de envio ainda precisa ser configurado pela administração."), {
      status: 503
    });
    const emailHash = digest(email);
    const result = await transaction(db, async () => {
      await advisoryLock(db, "recovery-email:" + emailHash);
      const recent = await db.prepare("SELECT COUNT(*) AS total FROM password_recovery WHERE email_hash=? AND created_at>?").get(emailHash, now() - lifetime);
      if (recent.total >= 3) throw Object.assign(new Error("Aguarde alguns minutos antes de pedir outro código."), {
        status: 429
      });
      const found = await db.prepare("SELECT u.* FROM users u LEFT JOIN teachers t ON t.id=u.teacher_id WHERE u.email=? COLLATE NOCASE AND u.status='active' AND (u.teacher_id IS NULL OR t.status='active')").get(email);
      const user = found && allowUser(found) ? found : null;
      const id = crypto.randomBytes(32).toString("base64url");
      const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
      await db.prepare("UPDATE password_recovery SET consumed_at=? WHERE email_hash=? AND consumed_at IS NULL").run(now(), emailHash);
      await db.prepare("INSERT INTO password_recovery(id,user_id,email_hash,code_hash,expires_at,created_at) VALUES(?,?,?,?,?,?)").run(id, user?.id || null, emailHash, digest(id + ":" + code), now() + lifetime, now());
      if (user) {
        try {
          await mailer.send({
            to: email,
            subject: "AlunoTec — código para definir sua senha",
            text: `Olá, ${user.display_name || "usuário"}.\n\nSeu código de recuperação do AlunoTec é: ${code}\n\nEle vale por 10 minutos e pode ser usado uma única vez. Se você não pediu, ignore esta mensagem.\n\nO AlunoTec não envia sua senha atual por e-mail.`
          });
        } catch (error) {
          await db.prepare("UPDATE password_recovery SET consumed_at=? WHERE id=?").run(now(), id);
          return {
            error
          };
        }
      }
      // Mesma resposta para endereço inexistente; nenhum código é retornado à tela.
      return {
        accepted: true,
        delivery: "email_code",
        challengeId: id
      };
    });
    if (result.error) throw result.error;
    return result;
  }
  async function reset({
    email,
    challengeId,
    code,
    password
  }) {
    email = normalizeEmail(email);
    password = String(password || "");
    if (password.length < 8 || password.length > 256) throw Object.assign(new Error("Use uma senha de 8 a 256 caracteres."), {
      status: 400
    });
    const invalid = () => {
      throw Object.assign(new Error("Código inválido, expirado ou já utilizado. Solicite outro."), {
        status: 400
      });
    };
    const result = await transaction(db, async () => {
      await advisoryLock(db, "password-recovery:" + String(challengeId || ""));
      const challenge = await db.prepare("SELECT * FROM password_recovery WHERE id=?").get(String(challengeId || ""));
      if (!challenge || challenge.consumed_at !== null || challenge.expires_at <= now() || challenge.attempts >= 5) return false;
      const user = challenge.user_id ? await db.prepare("SELECT * FROM users WHERE id=? AND status='active'").get(challenge.user_id) : null;
      await db.prepare("UPDATE password_recovery SET attempts=attempts+1 WHERE id=?").run(challenge.id);
      const expected = Buffer.from(challenge.code_hash);
      const actual = Buffer.from(digest(challenge.id + ":" + String(code || "")));
      if (!user || !allowUser(user) || normalizeEmail(user.email) !== email || challenge.email_hash !== digest(email) || !/^\d{6}$/.test(String(code)) || !crypto.timingSafeEqual(expected, actual)) return false;
      const salt = crypto.randomBytes(16).toString("hex");
      const hash = crypto.scryptSync(password, salt, 64).toString("hex");
      await db.prepare("UPDATE users SET password_hash=?,password_salt=?,password_ready=1,must_change_password=0,temporary_expires_at=NULL WHERE id=?").run(hash, salt, user.id);
      await onPasswordChanged(user, password);
      await db.prepare("UPDATE password_recovery SET consumed_at=? WHERE id=?").run(now(), challenge.id);
      await db.prepare("DELETE FROM sessions WHERE user_id=? OR (? IS NOT NULL AND teacher_id=?)").run(user.id, user.teacher_id, user.teacher_id);
      return true;
    });
    if (!result) return invalid();
    return {
      changed: true
    };
  }
  return {
    issue,
    reset
  };
}
module.exports = {
  createRecovery
};
