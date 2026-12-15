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
    this.loaded = false;
    this.showOnResize = false;
    this.getTheme = getTheme;
    ipcMain.on('menu-popup:activate', (event, itemPath) => this.activate(event, itemPath));
    ipcMain.on('menu-popup:resize', (event, height) => this.resize(event, height));
    ipcMain.on('menu-popup:close', (event) => {
      if (this.window && event.sender === this.window.webContents) this.close();
    });
  }

  // Creating a renderer costs a few hundred milliseconds under Flatpak, so the
  // popup window is kept alive and hidden between uses.
  windowFor(parent, dark, width, height) {
    const existing = this.window;
    if (existing && !existing.isDestroyed() && existing.getParentWindow() === parent) {
      existing.setBackgroundColor(dark ? '#303030' : '#ffffff');
      return existing;
    }
    if (existing && !existing.isDestroyed()) existing.destroy();

    const popup = new BrowserWindow({
      parent,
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
    popup.setMenu(null);
    popup.on('blur', () => { if (this.window === popup) this.close(); });
    popup.on('closed', () => {
      if (this.window !== popup) return;
      this.window = null;
      this.loaded = false;
    });
    popup.webContents.on('did-finish-load', () => {
      if (this.window !== popup || popup.isDestroyed()) return;
      this.loaded = true;
      this.sendItems();
    });
    // On X11, mapping before loading avoids an intermittently transparent surface.
    popup.show();
    popup.loadFile(path.join(__dirname, 'menu-popup.html')).catch((err) => {
      if (this.window !== popup) return;
      log.warn('Application menu could not be loaded:', err.message);
      if (!popup.isDestroyed()) popup.destroy();
      if (!parent.isDestroyed()) {
        try {
          this.menu.popup({ window: parent, ...this.anchor });
        } catch (fallbackError) {
          log.error('Native application menu could not be shown:', fallbackError.message);
        }
      }
    });
    return popup;
  }

  sendItems() {
    const popup = this.window;
    if (!popup || popup.isDestroyed() || !this.loaded || !this.menu) return;
    const dark = this.dark;
    popup.webContents.send('menu-popup:items', {
      items: serializeMenu(this.menu),
      backLabel: t('menu.back'),
      language: language(),
      theme: dark ? 'dark' : 'light',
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
    this.dark = dark;
    this.workArea = workArea;
    this.anchor = { x: Math.max(bounds.x, bounds.x + anchor.x + 36 - width), y: bounds.y + anchor.y };

    const reused = Boolean(this.window && !this.window.isDestroyed() &&
      this.window.getParentWindow() === parent);
    const popup = this.windowFor(parent, dark, width, height);
    // Keep the window under the cursor when it is already open.
    popup.setBounds({
      x: Math.max(workArea.x, Math.min(this.anchor.x, workArea.x + workArea.width - width)),
      y: Math.max(workArea.y, Math.min(this.anchor.y, workArea.y + workArea.height - height)),
      width,
      height: reused ? popup.getBounds().height : height,
    });
    this.window = popup;
    if (reused) {
      // The renderer already exists: hand it the menu and show it as soon as
      // the new items are laid out, so the previous menu never flashes.
      this.showOnResize = true;
      this.sendItems();
      if (!this.loaded) {
        popup.webContents.once('did-finish-load', () => this.sendItems());
      }
    }
  }

  resize(event, height) {
    if (!this.window || event.sender !== this.window.webContents || !Number.isFinite(height)) return;
    const { workArea, anchor } = this;
    const bounds = this.window.getBounds();
    const width = bounds.width;
    const boundedHeight = Math.max(40, Math.min(Math.ceil(height), workArea.height));
    const next = {
      x: Math.max(workArea.x, Math.min(anchor.x, workArea.x + workArea.width - width)),
      y: Math.max(workArea.y, Math.min(anchor.y, workArea.y + workArea.height - boundedHeight)),
      width,
      height: boundedHeight,
    };
    if (next.x !== bounds.x || next.y !== bounds.y ||
      next.width !== bounds.width || next.height !== bounds.height) {
      this.window.setBounds(next);
    }
    if (this.showOnResize) {
      this.showOnResize = false;
      this.window.show();
      this.window.focus();
    }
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

  // Hides the popup; the window stays alive for the next open.
  close() {
    if (!this.window || this.window.isDestroyed()) {
      this.window = null;
      return;
    }
    if (this.window.isVisible()) this.window.hide();
  }

  /** Releases the popup window entirely (used on shutdown). */
  destroy() {
    if (this.window && !this.window.isDestroyed()) this.window.destroy();
    this.window = null;
    this.loaded = false;
  }
}

module.exports = { MenuPopup, serializeMenu };
