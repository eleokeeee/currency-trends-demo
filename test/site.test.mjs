import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../.github/extensions/currency-trends-wireframe/app.html', import.meta.url), 'utf8');
const exported = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
const script = source.match(/<script>([\s\S]*?)<\/script>/)[1];

// A small DOM adapter executes the real application script without third-party
// dependencies. These are behavior tests, not browser rendering tests.
class Element {
  constructor(tagName, attrs = {}) {
    this.tagName = tagName;
    this.attrs = { ...attrs };
    this.dataset = Object.fromEntries(Object.entries(attrs).filter(([k]) => k.startsWith('data-')).map(([k, v]) => [k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()), v]));
    this.style = {};
    this.textContent = '';
    this.children = [];
    this.listeners = {};
    const classes = new Set((attrs.class || '').split(/\s+/));
    this.classList = { toggle(name, enabled) { enabled ? classes.add(name) : classes.delete(name); } };
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(name, handler) { this.listeners[name] = handler; }
  replaceChildren(...children) { this.children = children; }
  append(child) { this.children.push(child); }
  click() { this.listeners.click?.(); }
}

function app({ saved, storageFails = false, canvas = false, fetchImpl } = {}) {
  const elements = [...source.matchAll(/<([a-z][a-z0-9-]*)\b([^>]*)>/gi)].map(([, tag, attrs]) => new Element(tag, Object.fromEntries([...attrs.matchAll(/([a-z][a-z0-9-]*)="([^"]*)"/gi)].map(([, k, v]) => [k, v]))));
  function all(selector) {
    if (selector.startsWith('#')) return elements.filter(e => e.attrs.id === selector.slice(1));
    if (selector === '.nav a') return elements.filter(e => e.tagName === 'a' && e.attrs.href?.startsWith('#'));
    const match = selector.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
    if (match) return elements.filter(e => Object.hasOwn(e.attrs, match[1]) && (match[2] === undefined || e.attrs[match[1]] === match[2]));
    throw new Error(`Unsupported test selector: ${selector}`);
  }
  const store = new Map(saved === undefined ? [] : [['currency-trends-state', saved]]);
  const requests = [];
  const document = { querySelector: s => all(s)[0], querySelectorAll: all, createElement: tag => new Element(tag) };
  const context = vm.createContext({
    document,
    window: { CURRENCY_CANVAS: canvas, location: { hash: '' }, addEventListener() {} },
    setInterval() {},
    localStorage: {
      getItem(k) { if (storageFails) throw new Error('Storage blocked'); return store.get(k) ?? null; },
      setItem(k, v) { if (storageFails) throw new Error('Storage blocked'); store.set(k, v); },
    },
    fetch(url, options) {
      requests.push({ url, options });
      if (!fetchImpl) throw new Error('Unexpected network call in standalone site');
      return fetchImpl(url, options);
    },
  });
  vm.runInContext(script, context);
  return { context, requests, store, document, read: s => vm.runInContext(s, context), click: s => document.querySelector(s).click() };
}

test('the published homepage matches the editable application source', () => {
  assert.equal(exported, source);
  assert.match(source, /Demo data only\./);
  assert.doesNotMatch(source, /vs EUR · current|vs USD · current/);
});

test('standalone mode makes no API requests at startup or after changes', () => {
  const site = app();
  site.click('[data-period="1Y"]');
  site.click('[data-currency="USD"]');
  assert.equal(site.requests.length, 0);
  assert.equal(JSON.parse(site.store.get('currency-trends-state')).period, '1Y');
});

test('rapid clicks preserve both currency deselections', () => {
  const site = app();
  site.click('[data-currency="USD"]');
  site.click('[data-currency="EUR"]');
  assert.deepEqual(JSON.parse(site.read('JSON.stringify(state.currencies)')), ['GBP', 'JPY']);
  assert.equal(site.document.querySelector('[data-currency="USD"]').getAttribute('aria-pressed'), 'false');
});

test('percentage paths match the grid and yearly movements fit the axis', () => {
  const site = app();
  assert.equal(site.read('createPath([0, 2], 4)'), 'M50.0 170.0 L890.0 105.0');
  for (const period of ['1D', '1W', '1M', '1Y']) {
    site.click(`[data-period="${period}"]`);
    assert.equal(site.read('state.period'), period);
    assert.equal(site.read('[...supportedCurrencies].every(c => demoValues(state.period, c)[0] === 0)'), true);
    assert.equal(site.read('[...supportedCurrencies].every(c => demoValues(state.period, c).every(v => Math.abs(v) <= chartLimit(state.period)))'), true);
  }
  assert.equal(site.document.querySelector('[data-stat-value="USD"]').textContent, '+5.04%');
});

test('empty watchlists are supported and accurately described', () => {
  const site = app();
  for (const c of ['USD', 'EUR', 'GBP', 'JPY']) site.click(`[data-currency="${c}"]`);
  assert.equal(site.document.querySelector('#empty-chart').hidden, false);
  assert.equal(site.document.querySelector('#comparison-body').children.length, 0);
  assert.match(site.document.querySelector('#watchlist-summary').textContent, /empty/);
});

test('valid preferences restore; corrupted or unavailable storage does not break controls', () => {
  const saved = JSON.stringify({ period: '1W', currencies: ['JPY'] });
  const restored = app({ saved });
  assert.equal(restored.read('state.period'), '1W');
  for (const options of [{ saved: 'broken JSON' }, { saved: JSON.stringify({ period: 'bad', currencies: ['ABC'] }) }, { storageFails: true }]) {
    const site = app(options);
    assert.equal(site.read('state.period'), '1M');
    site.click('[data-period="1D"]');
    assert.equal(site.read('state.period'), '1D');
  }
});

test('every navigation link has an actual section destination', () => {
  const site = app();
  for (const link of site.document.querySelectorAll('.nav a')) {
    assert.ok(site.document.querySelector(link.getAttribute('href')));
  }
});

test('canvas mode queues writes and an old response cannot undo later clicks', async () => {
  let remote = { period: '1M', currencies: ['USD', 'EUR', 'GBP', 'JPY'] };
  const site = app({ canvas: true, fetchImpl: async (_, options) => {
    const responseValue = options ? JSON.parse(options.body) : { ...remote };
    await new Promise(resolve => setTimeout(resolve, 10));
    if (options) remote = responseValue;
    return { ok: true, json: async () => responseValue };
  } });
  site.click('[data-currency="USD"]');
  site.click('[data-currency="EUR"]');
  await site.read('canvasWrites');
  assert.deepEqual(JSON.parse(site.read('JSON.stringify(state.currencies)')), ['GBP', 'JPY']);
  assert.deepEqual(remote.currencies, ['GBP', 'JPY']);
});
