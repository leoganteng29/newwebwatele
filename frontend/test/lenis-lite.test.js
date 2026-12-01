import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

async function createLenisHarness() {
  const listeners = new Map();
  const classes = new Set();
  const documentElement = {
    scrollHeight: 1800,
    classList: {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
    },
  };
  const document = { documentElement, body: {}, querySelector: () => null };
  const window = {
    scrollY: 0,
    innerHeight: 600,
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type, fn) {
      if (listeners.get(type) === fn) listeners.delete(type);
    },
    scrollTo(_x, y) { this.scrollY = y; },
  };
  const source = await readFile(new URL('../public/vendor/lenis-lite.js', import.meta.url), 'utf8');
  vm.runInNewContext(source, { window, document, getComputedStyle: () => ({ overflowY: 'visible' }) });
  return { Lenis: window.Lenis, window, document, listeners, classes };
}

test('Lenis-lite smooths wheel scrolling and emits scroll updates', async () => {
  const { Lenis, window, listeners, classes } = await createLenisHarness();
  const lenis = new Lenis({ lerp: 0.2 });
  let updates = 0;
  const off = lenis.on('scroll', () => updates++);
  let prevented = false;
  listeners.get('wheel')({
    deltaY: 120,
    deltaMode: 0,
    ctrlKey: false,
    defaultPrevented: false,
    target: {},
    preventDefault() { prevented = true; },
  });
  assert.equal(prevented, true);
  for (let frame = 0; frame < 20; frame++) lenis.raf(frame * 16);
  assert.ok(window.scrollY > 0 && window.scrollY <= 120);
  assert.ok(updates > 0);
  assert.ok(classes.has('lenis'));
  off();
  lenis.destroy();
  assert.equal(classes.has('lenis'), false);
  assert.equal(listeners.has('wheel'), false);
  assert.equal(listeners.has('scroll'), false);
});

test('Lenis-lite leaves nested scroll areas and modified wheel input alone', async () => {
  const { Lenis, listeners, window } = await createLenisHarness();
  const lenis = new Lenis();
  let prevented = false;
  const scrollArea = {
    parentElement: null,
    scrollHeight: 900,
    clientHeight: 200,
    hasAttribute: name => name === 'data-lenis-prevent',
  };
  const wheel = listeners.get('wheel');
  wheel({ deltaY: 100, deltaMode: 0, ctrlKey: false, defaultPrevented: false, target: scrollArea, preventDefault() { prevented = true; } });
  wheel({ deltaY: 100, deltaMode: 0, ctrlKey: true, defaultPrevented: false, target: {}, preventDefault() { prevented = true; } });
  assert.equal(prevented, false);
  lenis.raf(16);
  assert.equal(window.scrollY, 0);
  lenis.destroy();
});
