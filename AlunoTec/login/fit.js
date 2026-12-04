/* ==========================================================
   ENCAIXE DO LOGIN NA TELA
   Mede a altura real após o layout, inclusive com a escala do Windows.
   O encaixe afeta somente a apresentação; os pop-ups ficam fora dele.
========================================================== */
(() => {
  "use strict";

  const viewport = document.getElementById("loginViewport");
  const page = viewport?.querySelector(".login-page");
  if (!viewport || !page) return;

  const minimumScale = 0.78;
  const properties = [
    "--login-fit-width",
    "--login-fit-height",
    "--login-fit-scale",
  ];
  let scheduled = 0;

  // reset: Reinicia a etapa correspondente.
  function reset() {
    viewport.classList.remove("is-fitted");
    for (const property of properties) {
      viewport.style.removeProperty(property);
    }
  }

  // Inclui os rodapés e os controles na medida para não esconder ações.
  function contentHeight() {
    const bounds = page.getBoundingClientRect();
    let bottom = bounds.bottom;
    const content = page.querySelectorAll(
      ".presentation-content, .login-card, .login-footer, .presentation-footer, form, button, input"
    );

    for (const element of content) {
      if (!element.getClientRects().length) continue;
      bottom = Math.max(bottom, element.getBoundingClientRect().bottom);
    }

    return bottom - bounds.top;
  }

  // fit: Executa fit.
  function fit() {
    scheduled = 0;
    reset();

    // A ampliação escolhida para leitura não deve ser anulada pelo encaixe.
    // Nesse modo, os campos maiores continuam acessíveis por rolagem.
    const textSize = Number(document.documentElement?.dataset.atTextSize || 100);
    if (textSize > 100) return;

    const width = window.innerWidth;
    const height = window.innerHeight;

    // Celulares e janelas muito baixas conservam a rolagem acessível.
    if (width <= 900 || height < 500) return;

    viewport.style.setProperty("--login-fit-width", `${width}px`);
    viewport.style.setProperty("--login-fit-height", `${height}px`);
    viewport.style.setProperty("--login-fit-scale", "1");
    viewport.classList.add("is-fitted");

    let scale = 1;
    let fits = false;

    for (let attempt = 0; attempt < 8; attempt++) {
      const measured = contentHeight();

      if (measured <= height + 0.25) {
        fits = true;
        break;
      }

      const nextScale = Math.max(
        minimumScale,
        Math.floor(scale * (height - 1) / measured * 10000) / 10000
      );

      if (nextScale >= scale) break;
      scale = nextScale;
      viewport.style.setProperty("--login-fit-scale", String(scale));
    }

    // Se não for possível encaixar com leitura confortável, permite rolar.
    if (!fits && contentHeight() > height + 0.25) reset();
  }

  // scheduleFit: Agenda fit.
  function scheduleFit() {
    if (scheduled) return;
    scheduled = window.requestAnimationFrame(fit);
  }

  window.addEventListener("resize", scheduleFit);
  window.addEventListener("load", scheduleFit);
  window.addEventListener("alunotec:accessibility-change", scheduleFit);
  document.addEventListener("DOMContentLoaded", scheduleFit);
  document.fonts?.ready.then(scheduleFit, scheduleFit);

  // Novos avisos ou textos do formulário também precisam caber na janela.
  const observer = new MutationObserver(scheduleFit);
  observer.observe(page, {
    childList: true,
    characterData: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["hidden"],
  });

  scheduleFit();
})();
