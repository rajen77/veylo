'use strict';

const { it, after } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

const ipcMain = new EventEmitter();
const nativeTheme = { shouldUseDarkColors: false };
let created = [];
class FakeWindow extends EventEmitter {
  constructor(options) {
    super();
    created.push(this);
    this.options = options;
    this.calls = [];
    this.bounds = { x: options.x || 0, y: options.y || 0, width: options.width, height: options.height };
    this.webContents = new EventEmitter();
    this.webContents.send = (channel, payload) => { this.message = { channel, payload }; };
    this.destroyed = false;
    this.visible = false;
    this.parentWindow = options.parent;
  }
  setMenu() {}
  setBackgroundColor(color) { this.backgroundColor = color; }
  getParentWindow() { return this.parentWindow; }
  show() { this.calls.push('show'); this.visible = true; }
  hide() { this.calls.push('hide'); this.visible = false; }
  isVisible() { return this.visible; }
  focus() { this.calls.push('focus'); }
  loadFile() { this.calls.push('loadFile'); return Promise.resolve(); }
  getBounds() { return this.bounds; }
  setBounds(bounds) { this.bounds = bounds; }
  isDestroyed() { return this.destroyed; }
  destroy() { this.destroyed = true; this.emit('closed'); }
  close() { this.destroy(); }
}

const electronPath = require.resolve('electron');
require.cache[electronPath] = {
  id: electronPath,
  filename: electronPath,
  loaded: true,
  exports: {
    ipcMain,
    BrowserWindow: FakeWindow,
    nativeTheme,
    screen: { getDisplayMatching: () => ({ workArea: { x: 100, y: 100, width: 800, height: 600 } }) },
  },
};

const { MenuPopup, serializeMenu } = require('../src/menu-popup');
const item = (options) => ({
  label: '', type: 'normal', visible: true, enabled: true, checked: false,
  accelerator: null, submenu: null, ...options,
});
const parent = {
  getBounds: () => ({ x: 100, y: 100, width: 800, height: 600 }),
  getContentBounds: () => ({ x: 100, y: 100, width: 800, height: 600 }),
  isDestroyed: () => false,
  webContents: {},
};
let controller;
const freshController = () => {
  if (controller) controller.destroy();
  created = [];
  controller = new MenuPopup();
  return controller;
};
const popup = () => created[created.length - 1];
after(() => ipcMain.removeAllListeners());

it('preserves menu labels, state, shortcuts and submenus in its presentation', () => {
  const menu = { items: [item({ label: 'Services', submenu: { items: [
    item({ label: 'Netflix', type: 'radio', checked: true, accelerator: 'CommandOrControl+Shift+1' }),
    item({ type: 'separator' }),
  ] } })] };
  const result = serializeMenu(menu);
  assert.equal(result[0].submenu[0].label, 'Netflix');
  assert.equal(result[0].submenu[0].checked, true);
  assert.equal(result[0].submenu[0].accelerator, 'CommandOrControl+Shift+1');
  assert.equal(result[0].submenu[1].type, 'separator');
});

it('accepts actions only from its own window and invokes the original menu item', () => {
  freshController();
  let call;
  const action = item({ label: 'Reload', click: (...args) => { call = args; } });
  const hidden = item({ visible: false, click: () => { throw new Error('hidden action'); } });
  const disabled = item({ enabled: false, click: () => { throw new Error('disabled action'); } });
  const selected = item({ type: 'radio', checked: true, click: () => { throw new Error('selected radio'); } });
  const menu = { items: [item({ submenu: { items: [action, hidden, disabled, selected] } })] };
  controller.open(parent, menu, { x: 10, y: 48 });
  const sender = popup().webContents;
  ipcMain.emit('menu-popup:activate', { sender: {} }, [0, 0]);
  ipcMain.emit('menu-popup:activate', { sender }, [0, 1]);
  ipcMain.emit('menu-popup:activate', { sender }, [0, 2]);
  ipcMain.emit('menu-popup:activate', { sender }, [0, 99]);
  assert.equal(call, undefined);
  assert.equal(popup().destroyed, false);
  ipcMain.emit('menu-popup:activate', { sender }, [0, 0]);
  assert.equal(popup().visible, false);
  assert.equal(call[1], parent);
  assert.equal(call[2], parent.webContents);
  controller.open(parent, menu, { x: 10, y: 48 });
  ipcMain.emit('menu-popup:activate', { sender: popup().webContents }, [0, 3]);
  assert.equal(popup().visible, false);
});

it('reuses its window between openings so a menu is not slowed down by a new renderer', () => {
  freshController();
  controller.open(parent, { items: [item({ label: 'One' })] }, { x: 10, y: 48 });
  popup().webContents.emit('did-finish-load');
  const first = popup();
  first.bounds = { ...first.bounds, height: 270 };
  controller.close();
  controller.open(parent, { items: [item({ label: 'Two' })] }, { x: 12, y: 60 });
  assert.equal(created.length, 1);
  assert.equal(popup(), first);
  assert.equal(first.message.channel, 'menu-popup:items');
  assert.equal(first.message.payload.items[0].label, 'Two');
  // The window is repositioned but keeps the height the renderer asked for,
  // and stays hidden until the new items are laid out.
  assert.equal(first.visible, false);
  assert.equal(first.bounds.height, 270);
  assert.equal(first.bounds.y, 160);
  ipcMain.emit('menu-popup:resize', { sender: first.webContents }, 270);
  assert.equal(first.visible, true);
});

it('recreates its window when the parent window changes', () => {
  freshController();
  controller.open(parent, { items: [] }, { x: 10, y: 48 });
  const first = popup();
  const other = { ...parent };
  controller.open(other, { items: [] }, { x: 10, y: 48 });
  assert.equal(created.length, 2);
  assert.equal(first.destroyed, true);
  assert.equal(popup().parentWindow, other);
});

it('bounds the popup to the active display and ignores foreign resize requests', () => {
  freshController();
  controller.open(parent, { items: [] }, { x: 790, y: 590 });
  const initial = popup().getBounds();
  ipcMain.emit('menu-popup:resize', { sender: {} }, 10000);
  assert.deepEqual(popup().getBounds(), initial);
  ipcMain.emit('menu-popup:resize', { sender: popup().webContents }, 10000);
  assert.deepEqual(popup().getBounds(), { x: 580, y: 100, width: 320, height: 600 });
  controller.close();
});

it('uses the current appearance when a menu is opened', () => {
  freshController();
  let theme = 'dark';
  controller.getTheme = () => theme;
  for (const [value, expected] of [['dark', 'dark'], ['light', 'light'], ['system', 'light']]) {
    theme = value;
    controller.open(parent, { items: [] }, { x: 10, y: 48 });
    popup().webContents.emit('did-finish-load');
    assert.equal(popup().message.channel, 'menu-popup:items');
    assert.equal(popup().message.payload.theme, expected);
    controller.close();
  }
});

it('maps the menu before loading to avoid transparent X11 surfaces', () => {
  for (const [theme, systemDark, background] of [
    ['light', true, '#ffffff'],
    ['dark', false, '#303030'],
    ['system', false, '#ffffff'],
    ['system', true, '#303030'],
  ]) {
    freshController();
    controller.getTheme = () => theme;
    nativeTheme.shouldUseDarkColors = systemDark;
    controller.open(parent, { items: [] }, { x: 10, y: 48 });
    assert.deepEqual(popup().calls.slice(0, 2), ['show', 'loadFile']);
    assert.equal(popup().options.backgroundColor, background);
    controller.close();
  }
});
