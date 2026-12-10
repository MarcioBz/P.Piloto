/* DOM controlado para os eventos dos seletores reais.
   Não renderiza CSS e não substitui o controlador compartilhado. */
const fs = require("node:fs");
const vm = require("node:vm");
const {
  dom
} = require("./backend-dom.cjs");
function setup(markup = "", readyState = "complete") {
  const ui = dom();
  const prototype = ui.Element.prototype;
  const originalMatches = prototype.matches;
  prototype.matches = function (selector) {
    if (selector === "button:not(:disabled)") return this.tagName === "BUTTON" && !this.disabled;
    const compound = selector.match(/^([\w-]+)(\[.+\])$/);
    if (compound) return this.tagName === compound[1].toUpperCase() && originalMatches.call(this, compound[2]);
    return originalMatches.call(this, selector);
  };
  // O navegador move nós existentes; o DOM simplificado precisa da mesma regra.
  function detach(node) {
    if (!node.parent) return;
    node.parent.children = node.parent.children.filter(child => child !== node);
    node.parent.childNodes = node.parent.childNodes.filter(child => child !== node);
  }
  prototype.append = function (...nodes) {
    for (const node of nodes) {
      detach(node);
      node.parent = this;
      this.children.push(node);
      this.childNodes.push(node);
    }
  };
  prototype.before = function (node) {
    detach(node);
    this.parent.insertBefore(node, this);
  };
  prototype.add = function (option) {
    this.append(option);
  };
  prototype.reportValidity = () => true;
  Object.defineProperties(prototype, {
    options: {
      configurable: true,
      get() {
        return this.tagName === "SELECT" ? this.children.filter(child => child.tagName === "OPTION") : undefined;
      }
    },
    selectedIndex: {
      configurable: true,
      get() {
        const index = this.options.findIndex(option => option.selected);
        return index >= 0 ? index : this.options.length ? 0 : -1;
      },
      set(index) {
        this.options.forEach((option, position) => {
          option.selected = position === index;
        });
      }
    },
    value: {
      configurable: true,
      get() {
        if (this.tagName === "SELECT") return this.options[this.selectedIndex]?.value || "";
        return this._value ?? "";
      },
      set(value) {
        if (this.tagName === "SELECT") this.selectedIndex = this.options.findIndex(option => option.value === String(value));else this._value = String(value);
      }
    },
    form: {
      configurable: true,
      get() {
        return this.closest("form");
      }
    }
  });
  ui.main.innerHTML = markup;
  for (const name of ["disabled", "hidden", "required", "selected"]) {
    ui.document.querySelectorAll(`[${name}]`).forEach(node => {
      node[name] = true;
    });
  }
  ui.document.readyState = readyState;
  class UIEvent {
    constructor(type, options = {}) {
      Object.assign(this, {
        type,
        bubbles: false
      }, options);
    }
    preventDefault() {
      this.defaultPrevented = true;
    }
    stopPropagation() {
      this.stopped = true;
    }
  }
  const observations = [];
  const context = vm.createContext({
    window: ui.window,
    document: ui.document,
    Event: UIEvent,
    queueMicrotask,
    Option: function (text, value) {
      const option = new ui.Element("option");
      option.textContent = text;
      option.value = value;
      return option;
    },
    MutationObserver: class {
      constructor(callback) {
        this.callback = callback;
      }
      observe(target, options) {
        observations.push({
          target,
          options,
          callback: this.callback
        });
      }
    }
  });
  const run = relative => vm.runInContext(fs.readFileSync(require.resolve(relative), "utf8"), context);
  run("../../shared/select.js");
  return {
    ...ui,
    context,
    observations,
    run,
    mutate(target) {
      observations.filter(item => item.target === target).forEach(item => item.callback());
    }
  };
}
module.exports = {
  setup
};
