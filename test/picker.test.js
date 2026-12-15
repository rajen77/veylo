'use strict';

const { it, after } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'veylo-picker-test-'));
const ipcMain = new EventEmitter();
let window;
let layoutRun = null;
const opened = [];
const errors = [];
let failOpen = false;
class FakeWindow extends EventEmitter {
  constructor(options) {
    super();
    window = this;
    this.destroyed = false;
    this.options = options;
    this.bounds = { x: options.x, y: options.y, width: options.width, height: options.height };
    this.messages = [];
    this.webContents = {
      send: (_channel, state) => this.messages.push(state),
      executeJavaScript: async (source) => layoutRun ? layoutRun(source, this) : null,
    };
  }

  isDestroyed() { return this.destroyed; }
  getBounds() { return this.bounds; }
  getContentSize() { return [this.bounds.width, this.bounds.height]; }
  setContentSize(width, height) { this.bounds = { ...this.bounds, width, height }; }
  setPosition(x, y) { this.bounds = { ...this.bounds, x, y }; }
  show() { this.shown = true; }
  focus() { this.focused = true; }
  destroy() { this.destroyed = true; }
  loadFile() { return Promise.resolve(); }
}

const electronPath = require.resolve('electron');
require.cache[electronPath] = {
  id: electronPath,
  filename: electronPath,
  loaded: true,
  exports: {
    app: { getPath: () => dir },
    BrowserWindow: FakeWindow,
    ipcMain,
    shell: { async openExternal(url) {
      if (failOpen) throw new Error('browser unavailable');
      opened.push(url);
    } },
    dialog: { showErrorBox: (title, message) => errors.push({ title, message }) },
    nativeTheme: { shouldUseDarkColors: true },
    nativeImage: {
      createFromPath: () => ({
        isEmpty: () => false,
        resize: () => ({ toDataURL: () => 'data:image/png;base64,AA==' }),
      }),
    },
    screen: { getDisplayMatching: (bounds) => ({
      id: bounds.x >= 1920 ? 2 : 1,
      workArea: { x: 0, y: 0, width: 1400, height: 900 },
    }) },
  },
};

const { pickService } = require('../src/picker');
const { SERVICES } = require('../src/services');

after(() => {
  fs.unlinkSync(path.join(dir, 'picker.html'));
  fs.rmdirSync(dir);
});

it('stages arrangement edits until Done and saves unfinished edits on close', async () => {
  let prefs = { favorites: [], serviceOrder: [], hideUnavailable: false, autoOpen: false };
  const changes = [];
  const result = pickService({
    services: SERVICES,
    lastServiceId: 'netflix',
    prefs,
    country: 'HU',
    display: { workArea: { x: 1920, y: 150, width: 1680, height: 1050 } },
    confirm: async () => true,
    onClose: () => {},
    onChange(action, value) {
      changes.push(action);
      if (action === 'hide') prefs = { ...prefs, hideUnavailable: value };
      if (action === 'save') prefs = { ...prefs, ...value };
      return prefs;
    },
  });

  assert.equal(window.options.x, 2410);
  assert.equal(window.options.y, 435);
  assert.equal(window.options.show, false);
  assert.equal(window.options.paintWhenInitiallyHidden, true);
  const event = { sender: window.webContents };
  const change = (action, id) => ipcMain.emit('picker:change', event, { action, id });

  change('favorite', 'plex');
  assert.deepEqual(prefs.favorites, []);
  change('edit');
  change('favorite', 'plex');
  change('left', 'netflix');
  assert.deepEqual(changes, []);
  assert.deepEqual(prefs.favorites, []);
  assert.deepEqual(window.messages.at(-1).order.slice(0, 2), ['plex', 'netflix']);
  ipcMain.emit('picker:select', event, { id: 'netflix', autoOpen: false });
  assert.equal(window.destroyed, false);

  change('hide', true);
  assert.deepEqual(changes, ['hide']);
  assert.deepEqual(prefs.favorites, []);
  assert.deepEqual(window.messages.at(-1).favorites, ['plex']);
  change('hide', false);
  change('hide', false);
  assert.equal(prefs.hideUnavailable, false);
  change('edit');
  assert.deepEqual(changes, ['hide', 'hide', 'hide', 'save']);
  assert.deepEqual(prefs.favorites, ['plex']);
  assert.ok(prefs.serviceOrder.indexOf('netflix') < prefs.serviceOrder.indexOf('disneyplus'));
  assert.equal(window.messages.at(-1).editing, false);

  change('edit');
  change('favorite', 'netflix');
  ipcMain.emit('picker:cancel', event);
  assert.equal(await result, null);
  assert.deepEqual(prefs.favorites, ['plex', 'netflix']);
  assert.deepEqual(changes, ['hide', 'hide', 'hide', 'save', 'save']);
});

it('returns and saves the display where the chooser was when a service was selected', async () => {
  const closed = [];
  const result = pickService({
    services: SERVICES,
    lastServiceId: 'netflix',
    prefs: { favorites: [], serviceOrder: [], hideUnavailable: false, autoOpen: false },
    country: 'HU',
    display: { workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
    confirm: async () => true,
    onChange: () => {},
    onClose: (displayId) => closed.push(displayId),
  });
  window.bounds.x = 2200;
  ipcMain.emit('picker:select', { sender: window.webContents }, { id: 'netflix', autoOpen: false });
  assert.deepEqual(await result, { id: 'netflix', autoOpen: false, displayId: 2 });
  assert.deepEqual(closed, [2]);
});

it('saves the current display when the chooser is cancelled or closed', async () => {
  for (const nativeClose of [false, true]) {
    const closed = [];
    const result = pickService({
      services: SERVICES,
      lastServiceId: 'netflix',
      prefs: { favorites: [], serviceOrder: [], hideUnavailable: false, autoOpen: false },
      country: 'HU',
      display: { workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
      confirm: async () => true,
      onChange: () => {},
      onClose: (displayId) => closed.push(displayId),
    });

    window.bounds.x = 2200;
    if (nativeClose) {
      let prevented = false;
      window.emit('close', { preventDefault: () => { prevented = true; } });
      assert.equal(prevented, true);
    } else {
      ipcMain.emit('picker:cancel', { sender: window.webContents });
    }
    assert.equal(await result, null);
    assert.deepEqual(closed, [2]);
  }
});

it('opens only the fixed support page from the chooser and reports browser failures', async () => {
  const result = pickService({
    services: SERVICES,
    lastServiceId: 'netflix',
    prefs: { favorites: [], serviceOrder: [], hideUnavailable: false, autoOpen: false },
    country: 'HU',
    display: { workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
    confirm: async () => true,
    onChange: () => {},
    onClose: () => {},
  });
  const html = fs.readFileSync(path.join(dir, 'picker.html'), 'utf8');
  assert.ok(html.includes('id="support"'));
  assert.match(html, /data-veylo-theme="dark"/);
  assert.ok(!html.includes('light-dark('));
  assert.match(html, /--window-bg:\s*#fafafa/);
  const preferences = html.indexOf('<details class="preferences"');
  const preferencesEnd = html.indexOf('</details>', preferences);
  const hint = html.indexOf('<div class="hint">');
  const support = html.indexOf('<div class="support">');
  assert.ok(preferences >= 0);
  assert.ok(html.includes('id="service-search"'));
  assert.ok(html.includes('id="favorites-filter"'));
  assert.ok(!html.slice(preferences, preferencesEnd).includes('<details class="preferences" open'));
  assert.ok(hint > preferences && hint < preferencesEnd);
  assert.ok(support > preferencesEnd);
  ipcMain.emit('picker:support', { sender: {} }, 'https://example.com');
  assert.deepEqual(opened, []);
  ipcMain.emit('picker:support', { sender: window.webContents }, 'https://example.com');
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(opened, ['https://www.patreon.com/cw/rajen77']);
  assert.equal(window.destroyed, false);
  failOpen = true;
  ipcMain.emit('picker:support', { sender: window.webContents });
  await new Promise((resolve) => setImmediate(resolve));
  failOpen = false;
  assert.equal(errors.length, 1);
  assert.ok(errors[0].message);
  ipcMain.emit('picker:cancel', { sender: window.webContents });
  await result;
  assert.equal(ipcMain.listenerCount('picker:support'), 0);
});

it('saves valid theme changes immediately without losing an unfinished arrangement', async () => {
  let prefs = { favorites: [], serviceOrder: [], hideUnavailable: false, autoOpen: false, theme: 'system' };
  const changes = [];
  const result = pickService({
    services: SERVICES,
    lastServiceId: 'netflix',
    prefs,
    country: 'HU',
    display: { workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
    confirm: async () => true,
    onClose: () => {},
    onChange(action, value) {
      changes.push([action, value]);
      if (action === 'theme') prefs = { ...prefs, theme: value };
      if (action === 'save') prefs = { ...prefs, ...value };
      return prefs;
    },
  });
  const event = { sender: window.webContents };
  ipcMain.emit('picker:change', event, { action: 'edit' });
  ipcMain.emit('picker:change', event, { action: 'favorite', id: 'plex' });
  ipcMain.emit('picker:change', { sender: {} }, { action: 'theme', id: 'light' });
  ipcMain.emit('picker:change', event, { action: 'theme', id: 'invalid' });
  assert.equal(prefs.theme, 'system');
  ipcMain.emit('picker:change', event, { action: 'theme', id: 'dark' });
  assert.equal(prefs.theme, 'dark');
  assert.equal(window.messages.at(-1).theme, 'dark');
  assert.deepEqual(window.messages.at(-1).favorites, ['plex']);
  ipcMain.emit('picker:cancel', event);
  assert.equal(await result, null);
  assert.equal(prefs.theme, 'dark');
  assert.deepEqual(prefs.favorites, ['plex']);
  assert.deepEqual(changes.map(([action]) => action), ['theme', 'save']);
});

it('closes via the button or Escape, including when the theme selector is focused', async () => {
  const result = pickService({
    services: SERVICES,
    lastServiceId: 'netflix',
    prefs: { favorites: [], serviceOrder: [], hideUnavailable: false, autoOpen: false },
    country: 'HU',
    display: { workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
    confirm: async () => true,
    onChange: () => {},
    onClose: () => {},
  });
  const html = fs.readFileSync(path.join(dir, 'picker.html'), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const actions = [];
  let stateListener;
  const elements = {};
  for (const id of [
    'auto', 'hide-unavailable', 'theme', 'telemetry', 'arrange', 'close', 'support',
    'service-search', 'favorites-filter', 'no-results', 'preferences',
  ]) {
    elements[id] = {
      dataset: {}, listeners: {}, value: '', open: false,
      addEventListener(type, callback) { this.listeners[type] = callback; },
      setAttribute() {},
    };
  }
  const grid = {
    classList: { toggle() {} },
    addEventListener() {},
    appendChild() {},
  };
  let keydown;
  const document = {
    documentElement: { dataset: {} },
    getElementById: (id) => elements[id],
    querySelector: (selector) => selector === '.cards' ? grid : null,
    querySelectorAll: () => [],
    addEventListener: (type, callback) => { if (type === 'keydown') keydown = callback; },
  };
  const api = {
    onState: (callback) => { stateListener = callback; },
    cancel: () => actions.push('cancel'),
    change: (action) => actions.push(action),
  };
  const rootProperties = {};
  document.documentElement.style = {
    colorScheme: '',
    setProperty(name, value) { rootProperties[name] = value; },
  };
  document.body = { style: {} };
  vm.runInNewContext(script, { document, window: { veyloPicker: api } });
  assert.match(html, /id="close"[^>]*aria-label="Close"/);
  elements.close.listeners.click();
  keydown({ key: 'Escape', target: { tagName: 'SELECT' } });
  keydown({ key: 'ArrowDown', target: { tagName: 'SELECT' } });
  stateListener({
    editing: true,
    hideUnavailable: false,
    theme: 'system',
    resolvedTheme: 'dark',
    order: [],
    favorites: [],
    telemetry: false,
  });
  assert.equal(document.body.style.backgroundColor, '#242424');
  assert.equal(document.body.style.color, '#f5f5f5');
  assert.equal(rootProperties['--card-bg'], '#292929');
  elements.preferences.open = false;
  elements.preferences.listeners.toggle();
  assert.equal(elements.preferences.open, true);
  keydown({ key: 'Escape', target: { tagName: 'SELECT' } });
  assert.deepEqual(actions, ['cancel', 'cancel', 'edit']);
  ipcMain.emit('picker:cancel', { sender: window.webContents });
  assert.equal(await result, null);
});

it('widens for additional providers and limits the window to the work area', async () => {
  const constants = {
    padL: 24, padR: 24, cardW: 116, gap: 12, scrollbar: 15,
    cap: 7 * 116 + 6 * 12 + 15,
  };
  for (const [cardCount, expectedWidth, expectedHeight] of [
    [14, 947, 654],
    [27, 1203, 837],
    [70, 1331, 892],
  ]) {
    layoutRun = (source, win) => {
      if (source.includes('const probe = document.createElement')) return { ...constants, cardCount };
      if (source.includes('requestAnimationFrame')) return true;
      const cols = Math.max(1, Math.floor((win.bounds.width - 48 - 15 + 12) / 128));
      const rows = Math.ceil(cardCount / cols);
      return rows * 171 + (rows - 1) * 12 + 300;
    };
    const result = pickService({
      services: SERVICES,
      lastServiceId: 'netflix',
      prefs: { favorites: [], serviceOrder: [], hideUnavailable: false, autoOpen: false },
      country: 'HU',
      display: { workArea: { x: 0, y: 0, width: 1400, height: 900 } },
      confirm: async () => true,
      onChange: () => {},
      onClose: () => {},
    });
    for (let attempt = 0; attempt < 100; attempt++) {
      if (window.bounds.width === expectedWidth && window.bounds.height === expectedHeight) break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.deepEqual(window.getContentSize(), [expectedWidth, expectedHeight]);
    ipcMain.emit('picker:cancel', { sender: window.webContents });
    assert.equal(await result, null);
    layoutRun = null;
  }
});

it('does not label services as region-restricted when the country is unknown', async () => {
  const result = pickService({
    services: SERVICES,
    lastServiceId: 'netflix',
    prefs: { favorites: [], serviceOrder: [], hideUnavailable: false, autoOpen: false },
    country: null,
    display: { workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
    confirm: async () => true,
    onChange: () => {},
    onClose: () => {},
  });
  const html = fs.readFileSync(path.join(dir, 'picker.html'), 'utf8');
  assert.ok(!html.includes('class="region"'));
  assert.ok(!html.includes('Region unknown'));
  ipcMain.emit('picker:cancel', { sender: window.webContents });
  assert.equal(await result, null);
});

it('labels services unavailable in a known country', async () => {
  const result = pickService({
    services: SERVICES,
    lastServiceId: 'netflix',
    prefs: { favorites: [], serviceOrder: [], hideUnavailable: false, autoOpen: false },
    country: 'HU',
    display: { workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
    confirm: async () => true,
    onChange: () => {},
    onClose: () => {},
  });
  const html = fs.readFileSync(path.join(dir, 'picker.html'), 'utf8');
  assert.ok(html.includes('class="region"'));
  assert.ok(html.includes('Not available in your region'));
  ipcMain.emit('picker:cancel', { sender: window.webContents });
  assert.equal(await result, null);
});
