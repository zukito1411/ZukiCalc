import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../src/themes.js', import.meta.url), 'utf8');

function loadAppearance({ stored = null, dark = false, blocked = false } = {}) {
  const listeners = new Map();
  const documentListeners = new Map();
  const systemListeners = new Map();
  const writes = [];
  const events = [];
  const storage = {
    getItem: () => { if (blocked) throw new Error('Storage unavailable'); return stored; },
    setItem: (key, value) => { if (blocked) throw new Error('Storage unavailable'); writes.push([key, value]); },
  };
  const systemTheme = {
    matches: dark,
    addEventListener: (type, listener) => systemListeners.set(type, listener),
  };
  const meta = { content: '#101918', setAttribute(name, value) { this[name] = value; } };
  const document = {
    readyState: 'loading',
    documentElement: { dataset: {} },
    querySelector: selector => selector === 'meta[name="theme-color"]' ? meta : null,
    addEventListener: (type, listener) => documentListeners.set(type, listener),
  };
  const window = {
    matchMedia: query => { assert.equal(query, '(prefers-color-scheme: dark)'); return systemTheme; },
    addEventListener: (type, listener) => listeners.set(type, listener),
    dispatchEvent: event => { events.push(event); listeners.get(event.type)?.(event); },
  };
  vm.runInNewContext(source, {
    window, document, localStorage: storage,
    getComputedStyle: () => ({ getPropertyValue: name => name === '--header' ? ' #123456 ' : '' }),
    CustomEvent: class { constructor(type, { detail }) { this.type = type; this.detail = detail; } },
  });
  return {
    controller: window.ZukiCalcAppearance, document, meta, writes, events,
    systemChange(dark) { systemTheme.matches = dark; systemListeners.get('change')({ matches: dark }); },
    storageChange(key, newValue, storageArea = storage) { listeners.get('storage')({ key, newValue, storageArea }); },
    ready() { document.readyState = 'interactive'; documentListeners.get('DOMContentLoaded')(); },
  };
}

test('automatic resolves before first paint and follows live system changes without storing the resolved mode', () => {
  const app = loadAppearance({ dark: true });
  assert.equal(app.controller.getPreference(), 'automatic');
  assert.equal(app.document.documentElement.dataset.theme, 'dark');
  assert.equal(app.document.documentElement.dataset.colorScheme, 'dark');
  assert.equal(app.writes.length, 0);
  app.systemChange(false);
  assert.equal(app.controller.getPreference(), 'automatic');
  assert.equal(app.controller.getResolvedTheme(), 'light');
  assert.equal(app.document.documentElement.dataset.theme, 'light');
  assert.equal(app.writes.length, 0);
  app.ready();
  assert.equal(app.meta.content, '#123456');
});

test('explicit palette is saved and remains selected when the system changes', () => {
  const app = loadAppearance();
  assert.equal(app.controller.setPreference('midnight-blue'), true);
  assert.deepEqual(app.writes, [['zukicalc.theme', 'midnight-blue']]);
  assert.equal(app.document.documentElement.dataset.colorScheme, 'dark');
  const eventCount = app.events.length;
  app.systemChange(true);
  app.systemChange(false);
  assert.equal(app.controller.getResolvedTheme(), 'midnight-blue');
  assert.equal(app.events.length, eventCount);
  assert.equal(app.controller.setPreference('automatic'), true);
  app.systemChange(true);
  assert.equal(app.controller.getPreference(), 'automatic');
  assert.equal(app.controller.getResolvedTheme(), 'dark');
  assert.deepEqual(app.writes.at(-1), ['zukicalc.theme', 'automatic']);
});

test('legacy light and dark preferences persist, while invalid stored preferences safely fall back to automatic', () => {
  for (const theme of ['light', 'dark']) {
    const app = loadAppearance({ stored: theme, dark: theme === 'light' });
    assert.equal(app.controller.getPreference(), theme);
    assert.equal(app.controller.getResolvedTheme(), theme);
    assert.equal(app.writes.length, 0);
  }
  const invalid = loadAppearance({ stored: '<invalid-theme>', dark: true });
  assert.equal(invalid.controller.getPreference(), 'automatic');
  assert.equal(invalid.controller.getResolvedTheme(), 'dark');
  assert.equal(invalid.writes.length, 0);
});

test('unavailable storage still allows applying themes and reports that the selection was not saved', () => {
  const app = loadAppearance({ blocked: true, dark: true });
  assert.equal(app.controller.getPreference(), 'automatic');
  assert.equal(app.controller.getResolvedTheme(), 'dark');
  assert.equal(app.controller.setPreference('rose-gold'), false);
  assert.equal(app.controller.getPreference(), 'rose-gold');
  assert.equal(app.document.documentElement.dataset.theme, 'rose-gold');
  assert.equal(app.document.documentElement.dataset.colorScheme, 'light');
  assert.equal(app.writes.length, 0);
});

test('cross-tab updates apply theme changes and clearing preferences restores automatic without rewriting storage', () => {
  const app = loadAppearance({ stored: 'dark' });
  app.storageChange('zukicalc.theme', 'royal-purple');
  assert.equal(app.controller.getPreference(), 'royal-purple');
  assert.equal(app.document.documentElement.dataset.theme, 'royal-purple');
  app.storageChange('zukicalc.budget.v1', '{"budget":"unchanged"}');
  assert.equal(app.controller.getPreference(), 'royal-purple');
  app.storageChange('zukicalc.theme', 'forest-green', {});
  assert.equal(app.controller.getPreference(), 'royal-purple');
  app.storageChange('zukicalc.theme', null);
  assert.equal(app.controller.getPreference(), 'automatic');
  app.storageChange('zukicalc.theme', 'graphite');
  app.storageChange(null, null);
  assert.equal(app.controller.getPreference(), 'automatic');
  app.systemChange(true);
  assert.equal(app.controller.getResolvedTheme(), 'dark');
  assert.equal(app.writes.length, 0);
});
