/* Lembrar acesso usa e-mail e sessão do servidor. A senha é entregue apenas
   ao gerenciador nativo do navegador, nunca ao armazenamento da aplicação. */
(() => {
  "use strict";

  const key = "at_login_preference_v1";
  function clear() {
    try {
      localStorage.removeItem(key);
    } catch {}
  }
  function read() {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "null");
      return typeof value?.email === "string" && /^[^\s@]+@[^\s@]+$/.test(value.email) && value.email.length <= 254 ? {
        email: value.email
      } : null;
    } catch {
      return null;
    }
  }
  function restore(fields) {
    const saved = read();
    if (saved) {
      fields.email.value = saved.email;
      fields.remember.checked = true;
    }
    return saved;
  }
  function save({
    email,
    password,
    remember
  }) {
    if (!remember) {
      clear();
      return;
    }
    try {
      localStorage.setItem(key, JSON.stringify({
        email
      }));
    } catch {}
    // O navegador mantém a senha em seu cofre e pode pedir para salvá-la.
    if (window.isSecureContext && window.PasswordCredential && navigator.credentials?.store) {
      try {
        const credential = new window.PasswordCredential({
          id: email,
          password
        });
        Promise.resolve(navigator.credentials.store(credential)).catch(() => {});
      } catch {}
    }
  }
  async function autofill(fields, email) {
    if (!fields.remember.checked || !window.isSecureContext || !window.PasswordCredential || !navigator.credentials?.get) return;
    try {
      const saved = await navigator.credentials.get({
        password: true,
        mediation: "silent"
      });
      if (fields.remember.checked && saved?.id === email && fields.email.value === email && !fields.password.value) fields.password.value = saved.password || "";
    } catch {}
  }
  window.AlunoTecRememberAccess = Object.freeze({
    read,
    restore,
    save,
    autofill,
    clear
  });
})();
