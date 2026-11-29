'use strict';

const { it, after } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

const ipcMain = new EventEmitter();
const nativeTheme = { shouldUseDarkColors: false };
let popup;
class FakeWindow extends EventEmitter {
  constructor(options) {
    super();
    popup = this;
    this.options = options;
    this.calls = [];
    this.bounds = { x: options.x, y: options.y, width: options.width, height: options.height };
    this.webContents = new EventEmitter();
    this.webContents.send = (channel, payload) => { this.message = { channel, payload }; };
    this.destroyed = false;
  }
  setMenu() {}
  show() { this.calls.push('show'); }
  loadFile() { this.calls.push('loadFile'); return Promise.resolve(); }
  getBounds() { return this.bounds; }
  setBounds(bounds) { this.bounds = bounds; }
  isDestroyed() { return this.destroyed; }
  close() { this.destroyed = true; this.emit('closed'); }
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
const controller = new MenuPopup();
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
  let call;
  const action = item({ label: 'Reload', click: (...args) => { call = args; } });
  const hidden = item({ visible: false, click: () => { throw new Error('hidden action'); } });
  const disabled = item({ enabled: false, click: () => { throw new Error('disabled action'); } });
  const selected = item({ type: 'radio', checked: true, click: () => { throw new Error('selected radio'); } });
  const menu = { items: [item({ submenu: { items: [action, hidden, disabled, selected] } })] };
  controller.open(parent, menu, { x: 10, y: 48 });
  const sender = popup.webContents;
  ipcMain.emit('menu-popup:activate', { sender: {} }, [0, 0]);
  ipcMain.emit('menu-popup:activate', { sender }, [0, 1]);
  ipcMain.emit('menu-popup:activate', { sender }, [0, 2]);
  ipcMain.emit('menu-popup:activate', { sender }, [0, 99]);
  assert.equal(call, undefined);
  assert.equal(popup.destroyed, false);
  ipcMain.emit('menu-popup:activate', { sender }, [0, 0]);
  assert.equal(popup.destroyed, true);
  assert.equal(call[1], parent);
  assert.equal(call[2], parent.webContents);
  controller.open(parent, menu, { x: 10, y: 48 });
  ipcMain.emit('menu-popup:activate', { sender: popup.webContents }, [0, 3]);
  assert.equal(popup.destroyed, true);
});

it('bounds the popup to the active display and ignores foreign resize requests', () => {
  controller.open(parent, { items: [] }, { x: 790, y: 590 });
  const initial = popup.getBounds();
  ipcMain.emit('menu-popup:resize', { sender: {} }, 10000);
  assert.deepEqual(popup.getBounds(), initial);
  ipcMain.emit('menu-popup:resize', { sender: popup.webContents }, 10000);
  assert.deepEqual(popup.getBounds(), { x: 580, y: 100, width: 320, height: 600 });
  controller.close();
});

it('uses the current appearance when a menu is opened', () => {
  let theme = 'dark';
  controller.getTheme = () => theme;
  for (const value of ['dark', 'light', 'system']) {
    theme = value;
    controller.open(parent, { items: [] }, { x: 10, y: 48 });
    popup.webContents.emit('did-finish-load');
    assert.equal(popup.message.channel, 'menu-popup:items');
    assert.equal(popup.message.payload.theme, value);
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
    controller.getTheme = () => theme;
    nativeTheme.shouldUseDarkColors = systemDark;
    controller.open(parent, { items: [] }, { x: 10, y: 48 });
    assert.deepEqual(popup.calls, ['show', 'loadFile']);
    assert.equal(popup.options.backgroundColor, background);
    controller.close();
  }
});
