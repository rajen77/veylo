'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('veyloMenu', {
  onMenu: (callback) => ipcRenderer.on('menu-popup:items', (_event, data) => callback(data)),
  activate: (path) => ipcRenderer.send('menu-popup:activate', path),
  resize: (height) => ipcRenderer.send('menu-popup:resize', height),
  close: () => ipcRenderer.send('menu-popup:close'),
});
