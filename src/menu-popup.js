'use strict';

const path = require('node:path');
const { BrowserWindow, ipcMain, nativeTheme, screen } = require('electron');
const log = require('./logger');
const { t, language } = require('./i18n');

function serializeMenu(menu) {
  return menu.items.map((item) => ({
    label: item.label,
    type: item.type,
    visible: item.visible,
    enabled: item.enabled,
    checked: item.checked,
    accelerator: item.accelerator,
    submenu: item.submenu ? serializeMenu(item.submenu) : null,
  }));
}

class MenuPopup {
  constructor(getTheme = () => 'system') {
    this.window = null;
    this.parent = null;
    this.menu = null;
    this.workArea = null;
    this.anchor = null;
    this.getTheme = getTheme;
    ipcMain.on('menu-popup:activate', (event, itemPath) => this.activate(event, itemPath));
    ipcMain.on('menu-popup:resize', (event, height) => this.resize(event, height));
    ipcMain.on('menu-popup:close', (event) => {
      if (this.window && event.sender === this.window.webContents) this.close();
    });
  }

  open(parent, menu, anchor) {
    this.close();
    const bounds = parent.getContentBounds();
    const { workArea } = screen.getDisplayMatching(parent.getBounds());
    const width = Math.min(320, workArea.width);
    const height = Math.min(320, workArea.height);
    const theme = this.getTheme();
    const dark = theme === 'dark' || (theme === 'system' && nativeTheme.shouldUseDarkColors);
    this.parent = parent;
    this.menu = menu;
    this.workArea = workArea;
    this.anchor = { x: Math.max(bounds.x, bounds.x + anchor.x + 36 - width), y: bounds.y + anchor.y };
    const popup = new BrowserWindow({
      parent,
      x: Math.max(workArea.x, Math.min(this.anchor.x, workArea.x + workArea.width - width)),
      y: Math.max(workArea.y, Math.min(this.anchor.y, workArea.y + workArea.height - height)),
      width,
      height,
      frame: false,
      transparent: false,
      resizable: false,
      movable: false,
      show: false,
      skipTaskbar: true,
      backgroundColor: dark ? '#303030' : '#ffffff',
      webPreferences: {
        preload: path.join(__dirname, 'menu-popup-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    this.window = popup;
    popup.setMenu(null);
    popup.on('blur', () => popup.close());
    popup.on('closed', () => { if (this.window === popup) this.window = null; });
    popup.webContents.on('did-finish-load', () => {
      if (popup.isDestroyed()) return;
      popup.webContents.send('menu-popup:items', {
        items: serializeMenu(menu), backLabel: t('menu.back'), language: language(), theme,
      });
    });
    // On X11, mapping before loading avoids an intermittently transparent surface.
    popup.show();
    popup.loadFile(path.join(__dirname, 'menu-popup.html')).catch((err) => {
      if (this.window !== popup) return;
      log.warn('Application menu could not be loaded:', err.message);
      if (!popup.isDestroyed()) popup.close();
      if (!parent.isDestroyed()) {
        try {
          menu.popup({ window: parent, ...anchor });
        } catch (fallbackError) {
          log.error('Native application menu could not be shown:', fallbackError.message);
        }
      }
    });
  }

  resize(event, height) {
    if (!this.window || event.sender !== this.window.webContents || !Number.isFinite(height)) return;
    const { workArea, anchor } = this;
    const width = this.window.getBounds().width;
    const boundedHeight = Math.max(40, Math.min(Math.ceil(height), workArea.height));
    this.window.setBounds({
      x: Math.max(workArea.x, Math.min(anchor.x, workArea.x + workArea.width - width)),
      y: Math.max(workArea.y, Math.min(anchor.y, workArea.y + workArea.height - boundedHeight)),
      width,
      height: boundedHeight,
    });
  }

  activate(event, itemPath) {
    if (!this.window || event.sender !== this.window.webContents || !Array.isArray(itemPath)) return;
    let menu = this.menu;
    let item;
    for (const index of itemPath) {
      if (!menu || !Number.isInteger(index) || index < 0 || index >= menu.items.length) return;
      item = menu.items[index];
      if (!item.visible || !item.enabled) return;
      menu = item.submenu;
    }
    if (!item || item.submenu || item.type === 'separator' || typeof item.click !== 'function') return;
    const parent = this.parent;
    this.close();
    if (!parent || parent.isDestroyed()) return;
    if (item.type === 'radio' && item.checked) return;
    try {
      item.click({}, parent, parent.webContents);
    } catch (err) {
      log.error('Application menu action failed:', err.message);
    }
  }

  close() {
    if (this.window && !this.window.isDestroyed()) this.window.close();
    this.window = null;
  }
}

module.exports = { MenuPopup, serializeMenu };
