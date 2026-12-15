'use strict';

const { it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const electronPath = require.resolve('electron');
require.cache[electronPath] = {
  id: electronPath,
  filename: electronPath,
  loaded: true,
  exports: { app: {} },
};

const { findNvidiaVaapiDriver, needsSoftwareCompositing, isX11Session } = require('../src/flags');

it('honours the exact libva search path without reporting inaccessible drivers', (t) => {
  const previous = process.env.LIBVA_DRIVERS_PATH;
  t.after(() => {
    if (previous === undefined) delete process.env.LIBVA_DRIVERS_PATH;
    else process.env.LIBVA_DRIVERS_PATH = previous;
  });
  process.env.LIBVA_DRIVERS_PATH = '/custom/dri';
  const nested = path.join('/custom/dri', 'nvidia-vaapi-driver', 'nvidia_drv_video.so');
  const direct = path.join('/custom/dri', 'nvidia_drv_video.so');
  let directAvailable = false;
  t.mock.method(fs, 'existsSync', (file) => file === nested || (directAvailable && file === direct));

  assert.equal(findNvidiaVaapiDriver(), null);
  directAvailable = true;
  assert.equal(findNvidiaVaapiDriver(), direct);
  process.env.LIBVA_DRIVERS_PATH = '/custom/dri/nvidia-vaapi-driver';
  assert.equal(findNvidiaVaapiDriver(), nested);
  process.env.LIBVA_DRIVERS_PATH = '/missing';
  assert.equal(findNvidiaVaapiDriver(), null);
});

it('publishes the discovered shim and its parent when no path is configured', (t) => {
  const previous = process.env.LIBVA_DRIVERS_PATH;
  t.after(() => {
    if (previous === undefined) delete process.env.LIBVA_DRIVERS_PATH;
    else process.env.LIBVA_DRIVERS_PATH = previous;
  });
  delete process.env.LIBVA_DRIVERS_PATH;
  const nested = '/usr/local/lib/dri/nvidia-vaapi-driver/nvidia_drv_video.so';
  t.mock.method(fs, 'existsSync', (file) => file === nested);
  assert.equal(findNvidiaVaapiDriver(), nested);
  assert.equal(process.env.LIBVA_DRIVERS_PATH, '/usr/local/lib/dri/nvidia-vaapi-driver:/usr/local/lib/dri');
});

it('uses software compositing only for NVIDIA on X11', () => {
  assert.equal(needsSoftwareCompositing({ nvidia: true, x11: true }), true);
  assert.equal(needsSoftwareCompositing({ nvidia: true, x11: false }), false);
  assert.equal(needsSoftwareCompositing({ nvidia: false, x11: true }), false);
  assert.equal(needsSoftwareCompositing({ nvidia: false, x11: false }), false);
});

it('detects an X11 session from the environment', (t) => {
  const previous = {
    XDG_SESSION_TYPE: process.env.XDG_SESSION_TYPE,
    DISPLAY: process.env.DISPLAY,
    WAYLAND_DISPLAY: process.env.WAYLAND_DISPLAY,
  };
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  process.env.XDG_SESSION_TYPE = 'x11';
  assert.equal(isX11Session(), true);
  process.env.XDG_SESSION_TYPE = 'wayland';
  assert.equal(isX11Session(), false);
  delete process.env.XDG_SESSION_TYPE;
  process.env.DISPLAY = ':0';
  delete process.env.WAYLAND_DISPLAY;
  assert.equal(isX11Session(), true);
  process.env.WAYLAND_DISPLAY = 'wayland-0';
  assert.equal(isX11Session(), false);
});
