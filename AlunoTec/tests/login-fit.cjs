/* Testa o encaixe usando medidas de conteúdo e janela controladas.
   Os cenários não substituem a renderização em um navegador real. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../login/fit.js'), 'utf8');

function setup(width, height, naturalHeight, footerHeight = naturalHeight, textSize = 100) {
  const properties = new Map();
  const classes = new Set();
  const queue = new Map();
  const events = new Map();
  const measurements = { naturalHeight, footerHeight };
  let nextFrame = 0;
  let mutationCallback;
  const scale = () => Number(properties.get('--login-fit-scale') || 1);
  const fittedHeight = () => Number.parseFloat(properties.get('--login-fit-height') || '0');
  const visualHeight = value => classes.has('is-fitted')
    ? Math.max(value, fittedHeight() / scale()) * scale()
    : value;
  const footer = {
    getClientRects: () => [1],
    getBoundingClientRect: () => ({ bottom: visualHeight(measurements.footerHeight) }),
  };
  const page = {
    getBoundingClientRect: () => ({ top: 0, bottom: visualHeight(measurements.naturalHeight) }),
    querySelectorAll: () => [footer],
  };
  const viewport = {
    querySelector: () => page,
    classList: {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
    },
    style: {
      setProperty: (name, value) => properties.set(name, value),
      removeProperty: name => properties.delete(name),
    },
  };
  const window = {
    innerWidth: width,
    innerHeight: height,
    requestAnimationFrame: callback => {
      const id = ++nextFrame;
      queue.set(id, callback);
      return id;
    },
    addEventListener: (name, callback) => events.set(name, callback),
  };
  const document = {
    documentElement: { dataset: { atTextSize: String(textSize) } },
    getElementById: () => viewport,
    addEventListener: (name, callback) => events.set(name, callback),
  };
  class MutationObserver {
    constructor(callback) {
      mutationCallback = callback;
    }
    observe(target, options) {
      assert.equal(target, page);
      assert.equal(options.childList, true);
      assert.deepEqual(Array.from(options.attributeFilter), ['hidden']);
    }
  }
  vm.runInNewContext(source, { document, window, MutationObserver });
  const flush = () => {
    const pending = Array.from(queue.values());
    queue.clear();
    for (const callback of pending) callback();
  };
  flush();
  return {
    window, document, properties, classes, measurements, events, flush,
    scale,
    contentBottom: () => Math.max(visualHeight(measurements.naturalHeight), visualHeight(measurements.footerHeight)),
    mutate: () => mutationCallback(),
  };
}

for (const [width, height, content] of [
  [1920, 938, 1000],
  [1536, 750, 815],
  [1366, 625, 768],
  [1280, 580, 720],
]) {
  const state = setup(width, height, content);
  assert.equal(state.classes.has('is-fitted'), true);
  assert(state.scale() >= 0.78 && state.scale() <= 1);
  assert(state.contentBottom() <= height + 0.25);
  assert.equal(state.properties.get('--login-fit-width'), `${width}px`);
  console.log(`PASS Conteúdo excedente encaixado na janela simulada de ${width} × ${height}.`);
}

const overflowingFooter = setup(1536, 750, 730, 820);
assert.equal(overflowingFooter.classes.has('is-fitted'), true);
assert(overflowingFooter.contentBottom() <= 750.25);
assert(overflowingFooter.scale() < 1);
console.log('PASS Rodapé que excede a altura do painel também é considerado.');

overflowingFooter.measurements.footerHeight = 900;
overflowingFooter.mutate();
overflowingFooter.flush();
assert.equal(overflowingFooter.classes.has('is-fitted'), true);
assert(overflowingFooter.contentBottom() <= 750.25);
console.log('PASS Novos avisos acionam outro cálculo de altura.');

const resized = setup(1366, 625, 768);
resized.window.innerHeight = 1080;
resized.events.get('resize')();
resized.flush();
assert.equal(resized.scale(), 1);
assert.equal(resized.properties.get('--login-fit-height'), '1080px');
console.log('PASS Aumentar a janela restaura o tamanho natural do layout.');

const mobile = setup(390, 844, 1500);
assert.equal(mobile.classes.has('is-fitted'), false);
assert.equal(mobile.properties.size, 0);
const shortWindow = setup(1366, 500, 1100);
assert.equal(shortWindow.classes.has('is-fitted'), false);
assert.equal(shortWindow.properties.size, 0);
console.log('PASS Celulares e conteúdo que não cabe com leitura confortável continuam acessíveis por rolagem.');

const enlarged = setup(1366, 625, 900, 900, 150);
assert.equal(enlarged.classes.has('is-fitted'), false);
assert.equal(enlarged.properties.size, 0);
enlarged.window.innerWidth = 1536;
enlarged.events.get('resize')();
enlarged.flush();
assert.equal(enlarged.classes.has('is-fitted'), false);
console.log('PASS Acessibilidade mantém o texto ampliado mesmo após redimensionar a janela.');
enlarged.document.documentElement.dataset.atTextSize = '100';
enlarged.measurements.naturalHeight = 768;
enlarged.measurements.footerHeight = 768;
enlarged.events.get('alunotec:accessibility-change')();
enlarged.flush();
assert.equal(enlarged.classes.has('is-fitted'), true);
assert(enlarged.scale() < 1);
console.log('PASS Restaurar o texto padrão recupera o encaixe original do login.');
console.log('10 verificações do encaixe aprovadas.');
