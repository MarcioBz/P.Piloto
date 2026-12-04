/* Calendário compartilhado: mês e ano podem ser digitados ou escolhidos.
   A data só é aplicada ao confirmar um dia/mês, Hoje ou Limpar. */
(() => {
  "use strict";

  // pad: Executa pad.
  const pad = value => String(value).padStart(2, "0");
  // iso: Executa iso.
  const iso = date => `${String(date.getFullYear()).padStart(4, "0")}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  // dateObject: Executa data object.
  const dateObject = value => new Date(`${value}T12:00:00`);
  // validDate: Valida data.
  const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value)) &&
    Number(String(value).slice(0, 4)) >= 1 && !Number.isNaN(dateObject(value).getTime()) && iso(dateObject(value)) === value;
  // validMonth: Valida month.
  const validMonth = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value)) && Number(String(value).slice(0, 4)) >= 1;
  // normalize: Normaliza a etapa correspondente.
  const normalize = value => String(value ?? "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\./g, "");
  const months = Array.from({ length: 12 }, (_, index) => new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(new Date(2024, index, 1, 12)));
  // within: Executa within.
  const within = (value, min, max) => (!min || value >= min) && (!max || value <= max);
  // today: Obtém a etapa correspondente.
  const today = () => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Fortaleza", year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(new Date());
    // part: Executa part.
    const part = key => parts.find(item => item.type === key).value;
    return `${part("year")}-${part("month")}-${part("day")}`;
  };
  // br: Executa br.
  const br = value => validDate(value) ? value.split("-").reverse().join("/") : "Selecione uma data";

  // parseMonth: Converte month.
  function parseMonth(value) {
    const input = normalize(value);
    if (/^\d{1,2}$/.test(input)) return Number(input) >= 1 && Number(input) <= 12 ? Number(input) : null;
    if (input.length < 3) return null;
    const matches = months.map((label, index) => ({ name: normalize(label), number: index + 1 }))
      .filter(item => item.name === input || item.name.startsWith(input));
    return matches.length === 1 ? matches[0].number : null;
  }

  // periodFor: Executa period for.
  function periodFor(year, month, { min = "", max = "" } = {}, clampMonth = false) {
    const y = String(year).trim();
    const m = parseMonth(month);
    if (!/^\d{4}$/.test(y) || Number(y) < 1 || m === null) return null;
    const lower = validMonth(min.slice(0, 7)) ? min.slice(0, 7) : "0001-01";
    const upper = validMonth(max.slice(0, 7)) ? max.slice(0, 7) : "9999-12";
    let result = `${y}-${pad(m)}`;
    // Ao trocar o ano, mantém o mês quando possível e respeita os limites.
    if (clampMonth && y === lower.slice(0, 4) && result < lower) result = lower;
    if (clampMonth && y === upper.slice(0, 4) && result > upper) result = upper;
    return within(result, lower, upper) ? result : null;
  }

  // yearOptions: Executa ano letivo options.
  function yearOptions(selectedYear, { min = "", max = "" } = {}, query = "", referenceYear = Number(today().slice(0, 4))) {
    const lower = validMonth(min.slice(0, 7)) ? Number(min.slice(0, 4)) : 1;
    const upper = validMonth(max.slice(0, 7)) ? Number(max.slice(0, 4)) : 9999;
    const selected = Number(selectedYear);
    const input = String(query).trim();
    if (/^\d{4}$/.test(input)) {
      const year = Number(input);
      return year >= lower && year <= upper ? [input] : [];
    }
    if (input && !/^\d{1,3}$/.test(input)) return [];
    // Uma janela de anos evita uma lista com milhares de linhas. Anos fora
    // dela continuam disponíveis pela digitação de seus quatro dígitos.
    let first = lower;
    let last = upper;
    if (upper - lower > 220) {
      let start = Math.min(1900, selected - 100);
      let end = Math.max(referenceYear + 15, selected + 15);
      if (end - start > 220) {
        start = selected - 100;
        end = selected + 20;
      }
      first = Math.max(lower, start);
      last = Math.min(upper, end);
    }
    const years = [];
    for (let year = last; year >= first; year--) {
      const value = String(year).padStart(4, "0");
      if (!input || value.startsWith(input)) years.push(value);
    }
    return years;
  }

  // monthDays: Executa month days.
  function monthDays(month, min = "", max = "") {
    if (!validMonth(month)) return [];
    const first = dateObject(`${month}-01`);
    const offset = (first.getDay() + 6) % 7;
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(first);
      date.setDate(1 - offset + index);
      const value = iso(date);
      return { value, day: date.getDate(), outside: value.slice(0, 7) !== month, disabled: !validDate(value) || !within(value, min, max) };
    });
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { validDate, validMonth, monthDays, within, parseMonth, periodFor, yearOptions };
    return;
  }

  // icon: Executa icon.
  const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${name === "calendar" ? '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/>' : name === "close" ? '<path d="m6 6 12 12M18 6 6 18"/>' : name === "down" ? '<path d="m6 9 6 6 6-6"/>' : '<path d="m9 6 6 6-6 6"/>'}</svg>`;
  let dialog;
  let current = null;
  let picker = null;
  let activeOption = null;
  const fields = {};
  const dirtyFields = new Set();
  const bindings = new Map();

  // fieldMarkup: Executa campo markup.
  function fieldMarkup(kind, label) {
    return `<div class="at-calendar-combo" data-at-period-field="${kind}">
      <label class="at-calendar-sr" for="at-calendar-${kind}-input">${label}</label>
      <input id="at-calendar-${kind}-input" type="text" autocomplete="off" spellcheck="false"
        title="Digite ou selecione ${label.toLowerCase()} e pressione Enter"
        ${kind === "year" ? 'inputmode="numeric" maxlength="4"' : 'maxlength="12"'}
        role="combobox" aria-autocomplete="list" aria-haspopup="listbox" aria-expanded="false"
        aria-controls="at-calendar-${kind}-options" aria-describedby="at-calendar-period-help">
      <button type="button" class="at-calendar-picker-toggle" data-at-picker="${kind}"
        aria-label="Selecionar ${label.toLowerCase()}" tabindex="-1">${icon("down")}</button>
      <div id="at-calendar-${kind}-options" class="at-calendar-options" role="listbox" aria-label="${label}" hidden></div>
    </div>`;
  }

  // ensureDialog: Executa ensure diálogo.
  function ensureDialog() {
    if (dialog) return;
    dialog = document.createElement("dialog");
    dialog.id = "at-calendar-dialog";
    dialog.className = "at-calendar-dialog";
    dialog.setAttribute("aria-labelledby", "at-calendar-title");
    dialog.innerHTML = `
      <button class="at-calendar-close" type="button" aria-label="Fechar calendário">${icon("close")}</button>
      <h2 id="at-calendar-title"></h2>
      <div class="at-calendar-controls">
        <button class="at-calendar-step" type="button" data-at-month="-1" aria-label="Mês anterior">${icon("chevron")}</button>
        ${fieldMarkup("month", "Mês")}${fieldMarkup("year", "Ano")}
        <button class="at-calendar-step" type="button" data-at-month="1" aria-label="Próximo mês">${icon("chevron")}</button>
      </div>
      <span id="at-calendar-month" class="at-calendar-sr" aria-live="polite"></span>
      <span id="at-calendar-period-help" class="at-calendar-sr">Digite o mês por nome ou número e o ano com quatro dígitos, ou abra as listas para escolher. Enter aplica a navegação; confirme a data na grade.</span>
      <p id="at-calendar-period-error" class="at-calendar-period-error" role="alert" hidden></p>
      <div class="at-calendar-grid" role="group" aria-labelledby="at-calendar-month"></div>
      <div class="at-calendar-legend"></div>
      <div class="at-calendar-footer"><button type="button" data-at-today>Hoje</button><button type="button" data-at-clear>Limpar</button></div>`;
    document.body.append(dialog);
    dialog.querySelector(".at-calendar-close").addEventListener("click", close);
    for (const kind of ["month", "year"]) {
      fields[kind] = {
        input: dialog.querySelector(`#at-calendar-${kind}-input`),
        menu: dialog.querySelector(`#at-calendar-${kind}-options`),
        container: dialog.querySelector(`[data-at-period-field="${kind}"]`),
      };
      const input = fields[kind].input;
      input.addEventListener("focus", () => openPicker(kind));
      input.addEventListener("click", () => openPicker(kind));
      input.addEventListener("input", () => {
        dirtyFields.add(kind);
        if (picker !== kind) openPicker(kind, false);
        renderOptions(kind, input.value);
      });
      input.addEventListener("change", () => commitField(kind));
      input.addEventListener("keydown", event => pickerKeyboard(event, kind));
      input.addEventListener("blur", () => queueMicrotask(() => {
        if (picker === kind && !fields[kind].container.contains(document.activeElement)) closePickers();
      }));
    }
    // Mantém o foco no combobox ao escolher com o mouse; o clique aplica a opção.
    dialog.addEventListener("pointerdown", event => {
      if (event.target.closest("[data-at-period-value], [data-at-picker]")) event.preventDefault();
    });
    dialog.addEventListener("keydown", event => {
      if (event.key === "Escape") event.stopPropagation();
    });
    dialog.addEventListener("close", () => {
      if (dialog.open) return;
      closePickers();
      const trigger = current?.trigger;
      current = null;
      dirtyFields.clear();
      trigger?.setAttribute("aria-expanded", "false");
      if (trigger?.isConnected && trigger.getClientRects().length) trigger.focus();
    });
    dialog.addEventListener("click", event => {
      if (!current) return;
      if (event.target === dialog) {
        const rect = dialog.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
      }
      const option = event.target.closest("[data-at-period-value]");
      if (option && !option.disabled) {
        applyOption(option);
        return;
      }
      const toggle = event.target.closest("[data-at-picker]");
      if (toggle) {
        const kind = toggle.dataset.atPicker;
        if (picker === kind) closePickers();
        else openPicker(kind);
        return;
      }
      if (!event.target.closest(".at-calendar-combo")) closePickers();
      const step = event.target.closest("[data-at-month]");
      if (step && !step.disabled) move(Number(step.dataset.atMonth));
      const day = event.target.closest("[data-at-date]");
      if (day && day.isConnected && !day.disabled) { select(day.dataset.atDate); return; }
      if (event.target.closest("[data-at-today]") && !dialog.querySelector("[data-at-today]").disabled) {
        select(current.mode === "month" ? today().slice(0, 7) : today());
        return;
      }
      if (event.target.closest("[data-at-clear]")) select("");
    });
    dialog.querySelector(".at-calendar-grid").addEventListener("keydown", keyboard);
  }

  // closePickers: Fecha pickers.
  function closePickers() {
    picker = null;
    activeOption = null;
    for (const field of Object.values(fields)) {
      field.menu.hidden = true;
      field.input.setAttribute("aria-expanded", "false");
      field.input.removeAttribute("aria-activedescendant");
    }
  }

  // openPicker: Abre picker.
  function openPicker(kind, selectText = true) {
    if (!current || picker === kind) return;
    closePickers();
    picker = kind;
    const field = fields[kind];
    field.menu.hidden = false;
    field.input.setAttribute("aria-expanded", "true");
    renderOptions(kind);
    field.input.focus();
    if (selectText) field.input.select();
  }

  // renderOptions: Monta options.
  function renderOptions(kind, query = "") {
    const field = fields[kind];
    const monthNumber = parseMonth(query);
    const values = kind === "month" ? months.map((label, index) => ({
      label, value: String(index + 1),
      disabled: !periodFor(current.month.slice(0, 4), String(index + 1), current),
    })).filter(item => !query || (monthNumber ? Number(item.value) === monthNumber : normalize(item.label).includes(normalize(query))))
      : yearOptions(current.month.slice(0, 4), current, query).map(value => ({ label: value, value, disabled: false }));
    field.menu.replaceChildren();
    for (const item of values) {
      const button = document.createElement("button");
      button.type = "button";
      button.id = `at-calendar-${kind}-option-${item.value}`;
      button.className = "at-calendar-option";
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", String(kind === "month" ? Number(item.value) === Number(current.month.slice(5)) : item.value === current.month.slice(0, 4)));
      button.disabled = item.disabled;
      button.tabIndex = -1;
      button.dataset.atPeriodKind = kind;
      button.dataset.atPeriodValue = item.value;
      button.textContent = item.label;
      field.menu.append(button);
    }
    const options = [...field.menu.querySelectorAll("[data-at-period-value]:not(:disabled)")];
    setActive(options.find(item => item.getAttribute("aria-selected") === "true") || options[0] || null, kind);
    if (!values.length) {
      const empty = document.createElement("p");
      empty.className = "at-calendar-options-empty";
      empty.textContent = kind === "year" ? "Digite um ano válido com 4 dígitos." : "Digite o nome do mês ou um número de 1 a 12.";
      field.menu.append(empty);
    }
  }

  // setActive: Define active.
  function setActive(option, kind) {
    activeOption = option;
    fields[kind].menu.querySelectorAll("[data-at-period-value]").forEach(item => item.classList.toggle("is-active", item === option));
    if (option) {
      fields[kind].input.setAttribute("aria-activedescendant", option.id);
      option.scrollIntoView({ block: "nearest" });
    } else fields[kind].input.removeAttribute("aria-activedescendant");
  }

  // pickerKeyboard: Executa picker keyboard.
  function pickerKeyboard(event, kind) {
    if (event.key === "Escape" && picker === kind) {
      event.preventDefault();
      event.stopPropagation();
      fields[kind].input.value = kind === "month" ? months[Number(current.month.slice(5)) - 1] : current.month.slice(0, 4);
      dirtyFields.delete(kind);
      fields[kind].input.removeAttribute("aria-invalid");
      dialog.querySelector("#at-calendar-period-error").hidden = true;
      closePickers();
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (picker === kind && activeOption) applyOption(activeOption);
      else commitField(kind);
      return;
    }
    if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
    event.preventDefault();
    if (picker !== kind) { openPicker(kind); return; }
    const options = [...fields[kind].menu.querySelectorAll("[data-at-period-value]:not(:disabled)")];
    if (!options.length) return;
    const index = options.indexOf(activeOption);
    const next = (index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
    setActive(options[next], kind);
  }

  // applyOption: Executa apply option.
  function applyOption(option) {
    const kind = option.dataset.atPeriodKind;
    fields[kind].input.value = kind === "month" ? months[Number(option.dataset.atPeriodValue) - 1] : option.dataset.atPeriodValue;
    dirtyFields.add(kind);
    commitField(kind);
  }

  // commitField: Executa commit campo.
  function commitField(kind) {
    if (!current || !dirtyFields.has(kind)) return;
    const year = kind === "year" ? fields.year.input.value.trim() : current.month.slice(0, 4);
    const month = kind === "month" ? fields.month.input.value : current.month.slice(5);
    const period = periodFor(year, month, current, kind === "year");
    if (!period) {
      const error = dialog.querySelector("#at-calendar-period-error");
      error.textContent = kind === "year" && !/^\d{4}$/.test(year)
        ? "Digite o ano com quatro dígitos."
        : kind === "month" && parseMonth(month) === null ? "Informe o mês por nome ou número de 1 a 12."
        : "Escolha um mês e ano dentro do período permitido nesta tela.";
      error.hidden = false;
      fields[kind].input.setAttribute("aria-invalid", "true");
      return;
    }
    current.month = period;
    current.focus = viewFocus();
    render();
  }

  // close: Fecha a etapa correspondente.
  function close() {
    closePickers();
    if (dialog?.open) dialog.close();
  }

  // limits: Executa limits.
  function limits(config) {
    // adapt: Executa adapt.
    const adapt = value => config.mode !== "month" || !value ? value || "" : value.slice(0, 7);
    return { min: adapt(config.min), max: adapt(config.max) };
  }

  // open: Abre a etapa correspondente.
  function open(config) {
    ensureDialog();
    if (dialog.open) close();
    const mode = config.mode || "date";
    const bounds = limits({ ...config, mode });
    const valid = mode === "month" ? validMonth : validDate;
    let anchor = valid(config.value) ? config.value : mode === "month" ? today().slice(0, 7) : today();
    if (bounds.min && anchor < bounds.min) anchor = bounds.min;
    if (bounds.max && anchor > bounds.max) anchor = bounds.max;
    current = { ...config, ...bounds, mode, month: anchor.slice(0, 7), focus: anchor, value: valid(config.value) ? config.value : "" };
    current.trigger ||= document.activeElement;
    current.trigger?.setAttribute("aria-expanded", "true");
    current.focus = viewFocus();
    dialog.querySelector("h2").textContent = config.title || (mode === "month" ? "Escolha o mês" : "Escolha a data");
    render();
    dialog.showModal();
    focusDay();
  }

  // viewFocus: Executa view focus.
  function viewFocus() {
    if (current.mode === "month") return current.month;
    const cells = monthDays(current.month, current.min, current.max);
    return cells.find(cell => cell.value === current.value && !cell.disabled)?.value ||
      cells.find(cell => !cell.outside && !cell.disabled)?.value || `${current.month}-01`;
  }

  // focusDay: Foca day.
  function focusDay() {
    const buttons = [...dialog.querySelectorAll("[data-at-date]:not(:disabled)")];
    (buttons.find(item => item.dataset.atDate === current.focus) || buttons.find(item => item.getAttribute("aria-pressed") === "true") || buttons[0])?.focus();
  }

  // move: Move a etapa correspondente.
  function move(amount, focus = false) {
    const date = dateObject(`${current.month}-01`);
    date.setMonth(date.getMonth() + amount * (current.mode === "month" ? 12 : 1));
    const period = periodFor(String(date.getFullYear()).padStart(4, "0"), String(date.getMonth() + 1), current, current.mode === "month");
    if (!period) return;
    current.month = period;
    current.focus = viewFocus();
    render();
    if (focus) focusDay();
  }

  // select: Seleciona a etapa correspondente.
  function select(value) {
    if (!current) return;
    const valid = current.mode === "month" ? validMonth : validDate;
    if (value && (!valid(value) || !within(value, current.min, current.max))) return;
    const callback = current.onSelect;
    close();
    callback?.(value);
  }

  // render: Monta a etapa correspondente.
  function render() {
    const c = current;
    const isMonth = c.mode === "month";
    const currentDate = today();
    const marks = typeof c.marks === "function" ? c.marks() : c.marks;
    const dateMarks = marks instanceof Map ? marks : new Map([...(marks || [])].map(value => [value, "complete"]));
    const grid = dialog.querySelector(".at-calendar-grid");
    closePickers();
    dirtyFields.clear();
    fields.month.input.value = months[Number(c.month.slice(5)) - 1];
    fields.year.input.value = c.month.slice(0, 4);
    for (const field of Object.values(fields)) field.input.removeAttribute("aria-invalid");
    dialog.querySelector("#at-calendar-period-error").hidden = true;
    grid.classList.toggle("is-months", isMonth);
    dialog.querySelector("#at-calendar-month").textContent = isMonth ? c.month.slice(0, 4) : `${months[Number(c.month.slice(5)) - 1]} de ${c.month.slice(0, 4)}`;
    for (const step of [-1, 1]) {
      const button = dialog.querySelector(`[data-at-month="${step}"]`);
      button.setAttribute("aria-label", isMonth ? step < 0 ? "Ano anterior" : "Próximo ano" : step < 0 ? "Mês anterior" : "Próximo mês");
      const boundary = (step < 0 ? c.min : c.max) || (step < 0 ? "0001-01" : "9999-12");
      button.disabled = isMonth ? c.month.slice(0, 4) === boundary.slice(0, 4) : c.month === boundary.slice(0, 7);
    }
    const cells = isMonth ? months.map((label, index) => {
      const value = `${c.month.slice(0, 4)}-${pad(index + 1)}`;
      return { value, label, disabled: !within(value, c.min, c.max) };
    }) : monthDays(c.month, c.min, c.max);
    grid.replaceChildren();
    if (!isMonth) for (const name of ["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado", "Domingo"]) {
      const label = document.createElement("span");
      label.className = "at-calendar-weekday";
      label.textContent = name[0];
      label.title = name;
      label.setAttribute("aria-hidden", "true");
      grid.append(label);
    }
    for (const cell of cells) {
      const button = document.createElement("button");
      button.type = "button";
      const mark = isMonth ? [...dateMarks.keys()].some(date => date.startsWith(cell.value)) ? "complete" : "" : dateMarks.get(cell.value);
      button.className = ["at-calendar-day", cell.outside ? "is-outside" : "", mark ? "has-call" : "", mark === "partial" ? "is-partial" : "", cell.value === c.value ? "is-selected" : "", cell.value === (isMonth ? currentDate.slice(0, 7) : currentDate) ? "is-today" : ""].filter(Boolean).join(" ");
      button.textContent = cell.label || cell.day;
      button.dataset.atDate = cell.value;
      button.disabled = cell.disabled;
      button.setAttribute("aria-label", `${cell.label ? `${cell.label} de ${c.month.slice(0, 4)}` : br(cell.value)}${mark ? mark === "partial" ? ", chamada pendente" : ", com chamada" : ""}`);
      button.setAttribute("aria-pressed", String(cell.value === c.value));
      if (button.classList.contains("is-today")) button.setAttribute("aria-current", "date");
      button.tabIndex = cell.value === c.focus && !cell.disabled ? 0 : -1;
      grid.append(button);
    }
    const legend = dialog.querySelector(".at-calendar-legend");
    legend.replaceChildren();
    for (const [className, label] of [...(c.marks ? [["call", c.callLabel || "Com chamada"]] : []), ...(c.partialLabel ? [["partial", c.partialLabel]] : []), ["today", "Hoje"]]) {
      const span = document.createElement("span");
      const key = document.createElement("i");
      key.className = `at-calendar-key-${className}`;
      span.append(key, document.createTextNode(label));
      legend.append(span);
    }
    dialog.querySelector("[data-at-today]").disabled = !within(isMonth ? currentDate.slice(0, 7) : currentDate, c.min, c.max);
  }

  // keyboard: Executa keyboard.
  function keyboard(event) {
    const button = event.target.closest("[data-at-date]");
    if (!button || !current) return;
    const monthMode = current.mode === "month";
    const value = button.dataset.atDate;
    if (["PageUp", "PageDown"].includes(event.key)) {
      event.preventDefault();
      move(event.key === "PageUp" ? -1 : 1, true);
      return;
    }
    const date = dateObject(monthMode ? `${value}-01` : value);
    const offset = monthMode ? date.getMonth() % 3 : (date.getDay() + 6) % 7;
    const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: monthMode ? -3 : -7, ArrowDown: monthMode ? 3 : 7, Home: -offset, End: (monthMode ? 2 : 6) - offset };
    if (!(event.key in steps)) return;
    event.preventDefault();
    if (monthMode) date.setMonth(date.getMonth() + steps[event.key]);
    else date.setDate(date.getDate() + steps[event.key]);
    const next = iso(date).slice(0, monthMode ? 7 : 10);
    if (!(monthMode ? validMonth(next) : validDate(next)) || !within(next, current.min, current.max)) return;
    current.month = next.slice(0, 7);
    current.focus = next;
    render();
    focusDay();
  }
  // bind: Executa bind.
  function bind(config) {
    const input = config.input;
    if (!input || bindings.has(input)) return bindings.get(input);
    const mode = config.mode || (input.type === "month" ? "month" : "date");
    let button = config.button, value = config.label;
    if (!button) {
      button = document.createElement("button"); button.type = "button"; button.id = `${input.id}-button`;
      input.after(button);
      const label = document.querySelector(`label[for="${input.id}"]`);
      if (label) { label.htmlFor = button.id; config.title ||= label.textContent.trim(); }
    }
    button.classList.add("at-date-button");
    if (!value) { value = document.createElement("span"); value.id = `${input.id}-display`; }
    button.innerHTML = icon("calendar"); button.append(value);
    button.setAttribute("aria-haspopup", "dialog"); button.setAttribute("aria-expanded", "false"); button.setAttribute("aria-controls", "at-calendar-dialog");
    input.hidden = true; input.tabIndex = -1;
    // update: Atualiza a etapa correspondente.
    const update = () => {
      value.textContent = mode === "month" ? /^\d{4}-\d{2}$/.test(input.value) ? `${months[Number(input.value.slice(5)) - 1]} de ${input.value.slice(0, 4)}` : "Selecione o mês" : br(input.value);
      button.disabled = input.disabled;
    };
    // show: Exibe a etapa correspondente.
    const show = () => open({ ...config, mode, trigger: button, value: input.value, min: input.min || config.min, max: input.max || config.max,
      onSelect: selected => { input.value = selected; input.setCustomValidity(""); update(); input.dispatchEvent(new Event("input", { bubbles: true })); input.dispatchEvent(new Event("change", { bubbles: true })); config.onSelect?.(selected); } });
    button.addEventListener("click", show);
    input.addEventListener("change", update);
    input.addEventListener("invalid", event => { event.preventDefault(); show(); });
    input.form?.addEventListener("reset", () => queueMicrotask(update));
    const binding = { update, show, input, button }; bindings.set(input, binding); update(); return binding;
  }
  // refresh: Atualiza a etapa correspondente.
  const refresh = () => bindings.forEach(binding => binding.update());
  window.AlunoTecCalendar = { open, close, bind, refresh, monthDays };
  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll('input[type="date"], input[type="month"]').forEach(input => bind({ input }));
  });
})();
