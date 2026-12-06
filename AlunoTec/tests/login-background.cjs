/* Simula uma imagem lenta, já em cache ou inválida, sem rede nem conta real. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const {
  test
} = require("node:test");
const source = fs.readFileSync(require.resolve("../login/presentation.js"), "utf8");
function setup({
  decode,
  cached = false,
  present = true
} = {}) {
  const classes = new Set();
  let image;
  class ControlledImage {
    constructor() {
      image = this;
      this.listeners = new Map();
      this.naturalWidth = 0;
      if (decode) this.decode = decode;
    }
    addEventListener(name, callback) {
      this.listeners.set(name, callback);
    }
    set src(value) {
      this.url = value;
      if (cached) queueMicrotask(() => this.load());
    }
    load() {
      this.naturalWidth = 2172;
      return this.listeners.get("load")();
    }
  }
  vm.runInNewContext(source, {
    document: {
      currentScript: {
        src: "https://alunotec.example.invalid/login/presentation.js"
      },
      querySelector: () => present ? {
        classList: {
          add: name => classes.add(name)
        }
      } : null
    },
    Image: ControlledImage,
    URL
  });
  return {
    classes,
    image
  };
}
test("A foto lenta só aparece inteira após terminar a decodificação", async () => {
  let finishDecode;
  const pendingDecode = new Promise(resolve => {
    finishDecode = resolve;
  });
  const state = setup({
    decode: () => pendingDecode
  });
  assert.equal(state.classes.size, 0);
  assert.equal(state.image.url, "https://alunotec.example.invalid/assets/images/login-sala.webp");
  const loading = state.image.load();
  assert.equal(state.classes.size, 0);
  finishDecode();
  await loading;
  assert.equal(state.classes.has("is-background-ready"), true);
});
test("Uma imagem em cache também fica pronta nas recargas seguintes", async () => {
  for (let reload = 0; reload < 3; reload++) {
    const state = setup({
      decode: async () => {},
      cached: true
    });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(state.classes.has("is-background-ready"), true);
  }
});
test("Um erro de decodificação mantém a base clara sem rejeição pendente", async () => {
  const state = setup({
    decode: async () => {
      throw new Error("Imagem inválida simulada");
    }
  });
  await state.image.load();
  assert.equal(state.classes.size, 0);
});
test("Sem a imagem ou sem a seção decorativa, o formulário não é bloqueado", () => {
  const offline = setup();
  assert.equal(offline.classes.size, 0);
  assert.equal(setup({
    present: false
  }).image, undefined);
});
test("Navegadores sem decode aguardam o evento de carregamento completo", async () => {
  const state = setup();
  assert.equal(state.classes.size, 0);
  await state.image.load();
  assert.equal(state.classes.has("is-background-ready"), true);
});
