/* Prepara a imagem decorativa sem atrasar nem ocultar o formulário de acesso. */
(() => {
  "use strict";

  const presentation = document.querySelector(".presentation");
  if (!presentation) return;
  const image = new Image();
  const imageURL = new URL("../assets/images/login-sala.webp", document.currentScript.src);
  image.decoding = "async";
  image.fetchPriority = "high";

  // Aguarda a imagem inteira para evitar as faixas desenhadas durante a recarga.
  image.addEventListener("load", async () => {
    try {
      if (typeof image.decode === "function") await image.decode();
      if (image.naturalWidth > 0) presentation.classList.add("is-background-ready");
    } catch {
      // Uma falha mantém a base clara e todos os controles disponíveis.
    }
  }, {
    once: true
  });
  image.src = imageURL.href;
})();
