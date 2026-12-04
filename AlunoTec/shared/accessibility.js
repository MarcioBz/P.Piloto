/* ==========================================================
   PREFERÊNCIAS DE ACESSIBILIDADE
   Compartilha ajustes de leitura entre login e páginas internas.
   Consulta somente sua própria chave, sem acessar dados escolares.
========================================================== */
(() => {
  "use strict";

  if (window.AlunoTecAccessibility) return;

  const root = document.documentElement;
  const storageKey = "alunotec_accessibility_v1";
  const textSizes = [100, 115, 130, 150];
  const defaults = Object.freeze({
    textSize: 100,
    contrast: false,
    highlightLinks: false,
    reduceMotion: false,
  });
  const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const measuredElements = new Set();
  const personIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="4" r="2"/><path d="M4 8h16M12 7v7m0 0-4 7m4-7 4 7M8 8l4 3 4-3"/></svg>';
  let preferences = readPreferences();
  let fontFrame = 0;
  let panel;
  let trigger;
  let controls;

  // normalize: Normaliza a etapa correspondente.
  function normalize(value) {
    if (!value || typeof value !== "object" || Array.isArray(value) ||
      (value.version !== undefined && value.version !== 1)) return { ...defaults };
    return {
      textSize: textSizes.includes(value.textSize) ? value.textSize : 100,
      contrast: value.contrast === true,
      highlightLinks: value.highlightLinks === true,
      reduceMotion: value.reduceMotion === true,
    };
  }

  // readPreferences: Lê preferences.
  function readPreferences() {
    try {
      return normalize(JSON.parse(window.localStorage.getItem(storageKey)));
    } catch {
      return { ...defaults };
    }
  }

  // savePreferences: Salva preferences.
  function savePreferences(reset = false) {
    try {
      if (reset) window.localStorage.removeItem(storageKey);
      else window.localStorage.setItem(storageKey, JSON.stringify({ version: 1, ...preferences }));
      return true;
    } catch {
      return false;
    }
  }

  // motionReduced: Executa motion reduced.
  function motionReduced() {
    return preferences.reduceMotion || motionQuery?.matches === true;
  }

  // clearTextMeasurements: Limpa text measurements.
  function clearTextMeasurements() {
    measuredElements.forEach(element => {
      element.removeAttribute("data-at-a11y-font");
      element.style.removeProperty("--at-a11y-base-font");
    });
    measuredElements.clear();
  }

  // O projeto usa fontes em pixels e tamanhos responsivos. Mede a base sem
  // ampliação e aplica um fator a cada texto, evitando aumentos cumulativos.
  function measureText() {
    fontFrame = 0;
    if (preferences.textSize === 100 || !document.body) return;
    root.classList.add("at-a11y-measuring");
    try {
      const readings = [];
      document.body.querySelectorAll("*").forEach(element => {
        if (element.namespaceURI !== "http://www.w3.org/1999/xhtml" ||
          ["SCRIPT", "STYLE", "NOSCRIPT", "OPTION"].includes(element.tagName) ||
          element.closest('[aria-hidden="true"], .at-navigation-skeleton, .at-topbar-skeleton, .at-sidebar-skeleton')) return;
        const control = ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(element.tagName);
        const hasText = Array.from(element.childNodes).some(node =>
          node.nodeType === 3 && /\S/u.test(node.textContent)
        );
        if (!control && !hasText) return;
        const base = Number.parseFloat(window.getComputedStyle(element).fontSize);
        if (Number.isFinite(base) && base > 0) readings.push([element, base]);
      });
      // Agrupa leituras antes das escritas para evitar recálculos a cada campo.
      readings.forEach(([element, base]) => {
        element.style.setProperty("--at-a11y-base-font", `${base}px`);
        element.setAttribute("data-at-a11y-font", "");
        measuredElements.add(element);
      });
      measuredElements.forEach(element => {
        if (!element.isConnected) measuredElements.delete(element);
      });
    } finally {
      root.classList.remove("at-a11y-measuring");
    }
  }

  // scheduleText: Agenda text.
  function scheduleText() {
    if (preferences.textSize === 100 || fontFrame || !document.body) return;
    fontFrame = window.requestAnimationFrame(measureText);
  }

  // renderControls: Monta controls.
  function renderControls() {
    if (!controls) return;
    controls.size.textContent = `${preferences.textSize}%`;
    controls.smaller.disabled = preferences.textSize === textSizes[0];
    controls.larger.disabled = preferences.textSize === textSizes[textSizes.length - 1];
    controls.contrast.checked = preferences.contrast;
    controls.highlightLinks.checked = preferences.highlightLinks;
    controls.reduceMotion.checked = motionReduced();
    controls.reduceMotion.disabled = motionQuery?.matches === true;
    controls.motionHelp.textContent = motionQuery?.matches
      ? "Ativado pela preferência do seu dispositivo."
      : "Suaviza a navegação e desativa o brilho do skeleton.";
  }

  // applyPreferences: Executa apply preferences.
  function applyPreferences() {
    root.dataset.atTextSize = String(preferences.textSize);
    root.dataset.atContrast = String(preferences.contrast);
    root.dataset.atHighlightLinks = String(preferences.highlightLinks);
    root.dataset.atReducedMotion = String(motionReduced());
    if (preferences.textSize === 100) clearTextMeasurements();
    else scheduleText();
    renderControls();
    window.dispatchEvent(new CustomEvent("alunotec:accessibility-change"));
  }

  // updatePreferences: Atualiza preferences.
  function updatePreferences(next, reset = false) {
    preferences = normalize(next);
    applyPreferences();
    const saved = savePreferences(reset);
    controls.status.textContent = saved
      ? (reset ? "Preferências padrão restauradas." : "Preferências aplicadas e salvas neste navegador.")
      : "Preferências aplicadas nesta página. O navegador não permitiu salvá-las.";
  }

  // contentTarget: Executa content target.
  function contentTarget() {
    const candidates = document.querySelectorAll(
      ".app > .main > .content, .app > .main > .page-content, .app > .main > main, .login-section"
    );
    return Array.from(candidates).find(element =>
      !element.closest("[hidden], .hidden") && element.getClientRects().length > 0
    ) || document.querySelector("main");
  }

  // mount: Executa mount.
  function mount() {
    if (panel || !document.body) return;

    const skip = document.createElement("a");
    skip.className = "at-a11y-skip";
    skip.textContent = "Ir para o conteúdo";
    const initialTarget = contentTarget();
    if (initialTarget && !initialTarget.id) initialTarget.id = "at-a11y-content";
    skip.href = initialTarget ? `#${initialTarget.id}` : "#";
    skip.addEventListener("click", event => {
      const target = contentTarget();
      if (!target) return;
      event.preventDefault();
      if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "start", behavior: "auto" });
    });
    document.body.prepend(skip);

    trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "at-a11y-trigger";
    trigger.setAttribute("aria-label", "Abrir painel de acessibilidade");
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-controls", "at-accessibility-panel");
    trigger.setAttribute("aria-expanded", "false");
    trigger.innerHTML = `${personIcon}<span class="at-a11y-tooltip" aria-hidden="true">Acessibilidade</span>`;

    panel = document.createElement("dialog");
    panel.id = "at-accessibility-panel";
    panel.className = "at-a11y-panel";
    panel.setAttribute("aria-labelledby", "at-a11y-title");
    panel.setAttribute("aria-describedby", "at-a11y-description");
    panel.innerHTML = `
      <header class="at-a11y-header">
        <span class="at-a11y-emblem">${personIcon}</span>
        <div><h2 id="at-a11y-title">Acessibilidade</h2>
          <p id="at-a11y-description">Ajuste a leitura e a navegação.</p></div>
        <button class="at-a11y-close" type="button" aria-label="Fechar acessibilidade" autofocus>×</button>
      </header>
      <div class="at-a11y-body">
        <section class="at-a11y-size" aria-labelledby="at-a11y-size-title">
          <h3 id="at-a11y-size-title">Tamanho do texto</h3>
          <p>Amplie a leitura mantendo a proporção dos títulos.</p>
          <div class="at-a11y-stepper">
            <button type="button" data-at-a11y-smaller aria-label="Diminuir tamanho do texto">A−</button>
            <output data-at-a11y-size aria-label="Tamanho atual do texto">100%</output>
            <button type="button" data-at-a11y-larger aria-label="Aumentar tamanho do texto">A+</button>
          </div>
        </section>
        <label class="at-a11y-option">
          <span><strong>Contraste reforçado</strong><small>Textos e contornos mais definidos.</small></span>
          <input type="checkbox" role="switch" data-at-a11y-option="contrast">
        </label>
        <label class="at-a11y-option">
          <span><strong>Destacar links</strong><small>Sublinhe os links para encontrá-los com facilidade.</small></span>
          <input type="checkbox" role="switch" data-at-a11y-option="highlightLinks">
        </label>
        <label class="at-a11y-option">
          <span><strong>Reduzir animações</strong><small id="at-a11y-motion-help">Respeita também a preferência do dispositivo.</small></span>
          <input type="checkbox" role="switch" data-at-a11y-option="reduceMotion" aria-describedby="at-a11y-motion-help">
        </label>
        <p class="at-a11y-hint">Use Tab para navegar e Esc para fechar este painel.</p>
        <button class="at-a11y-reset" type="button">Restaurar padrão</button>
        <p class="at-a11y-status" role="status" aria-live="polite" aria-atomic="true">As preferências ficam salvas somente neste navegador.</p>
      </div>`;
    document.body.append(trigger, panel);
    controls = {
      size: panel.querySelector("[data-at-a11y-size]"),
      smaller: panel.querySelector("[data-at-a11y-smaller]"),
      larger: panel.querySelector("[data-at-a11y-larger]"),
      contrast: panel.querySelector('[data-at-a11y-option="contrast"]'),
      highlightLinks: panel.querySelector('[data-at-a11y-option="highlightLinks"]'),
      reduceMotion: panel.querySelector('[data-at-a11y-option="reduceMotion"]'),
      motionHelp: panel.querySelector("#at-a11y-motion-help"),
      status: panel.querySelector(".at-a11y-status"),
    };

    trigger.addEventListener("click", () => {
      if (panel.open) return;
      panel.showModal();
      trigger.setAttribute("aria-expanded", "true");
    });
    panel.querySelector(".at-a11y-close").addEventListener("click", () => panel.close());
    panel.addEventListener("cancel", event => {
      event.preventDefault();
      panel.close();
    });
    panel.addEventListener("keydown", event => {
      if (event.key === "Escape") event.stopPropagation();
    });
    panel.addEventListener("close", () => {
      trigger.setAttribute("aria-expanded", "false");
      trigger.focus({ preventScroll: true });
    });
    controls.smaller.addEventListener("click", () => {
      const index = Math.max(0, textSizes.indexOf(preferences.textSize) - 1);
      updatePreferences({ ...preferences, textSize: textSizes[index] });
    });
    controls.larger.addEventListener("click", () => {
      const index = Math.min(textSizes.length - 1, textSizes.indexOf(preferences.textSize) + 1);
      updatePreferences({ ...preferences, textSize: textSizes[index] });
    });
    panel.addEventListener("change", event => {
      const key = event.target.dataset.atA11yOption;
      if (!["contrast", "highlightLinks", "reduceMotion"].includes(key) || event.target.disabled) return;
      updatePreferences({ ...preferences, [key]: event.target.checked });
    });
    panel.querySelector(".at-a11y-reset").addEventListener("click", () => updatePreferences(defaults, true));
    renderControls();
    scheduleText();

    // Inclui alunos carregados depois, novos avisos e formulários abertos.
    // O observador não acompanha atributos escritos pelo próprio componente.
    const observer = new MutationObserver(scheduleText);
    observer.observe(document.body, { childList: true, characterData: true, subtree: true });
    window.addEventListener("resize", scheduleText, { passive: true });
    document.fonts?.ready.then(scheduleText, scheduleText);
  }

  window.AlunoTecAccessibility = Object.freeze({
    getPreferences: () => ({ ...preferences }),
  });
  applyPreferences();
  motionQuery?.addEventListener?.("change", applyPreferences);
  window.addEventListener("storage", event => {
    if (event.key !== storageKey && event.key !== null) return;
    preferences = readPreferences();
    applyPreferences();
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
})();
