'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, ipcMain, nativeImage, screen } = require('electron');
const log = require('./logger');
const { t, language } = require('./i18n');
const { computeLayout } = require('./picker-layout');
const { availableInRegion, orderedServices, moveService } = require('./services');
const { isTheme } = require('./prefs');
const { openSupportPage } = require('./support');

let openWindow = null;
const uiTokens = fs.readFileSync(path.join(__dirname, 'ui-tokens.css'), 'utf8');

function focusPicker() {
  if (!openWindow || openWindow.isDestroyed()) return false;
  if (openWindow.isMinimized()) openWindow.restore();
  openWindow.focus();
  return true;
}

// Inline icons so the generated page is independent of its location.
function iconDataUrl(file) {
  const image = nativeImage.createFromPath(file);
  if (image.isEmpty()) {
    log.warn(`Service icon is missing: ${file}`);
    return '';
  }
  return image.resize({ width: 96, height: 96 }).toDataURL();
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const READ_CONSTANTS_SOURCE = `(() => {
  const el = document.querySelector('.cards');
  const visible = el && el.querySelectorAll('.tile:not([hidden])');
  if (!visible || !visible.length) return null;
  const bodyStyle = getComputedStyle(document.body);
  const gridStyle = getComputedStyle(el);
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;width:100px;height:100px;overflow:scroll;visibility:hidden';
  document.body.appendChild(probe);
  const scrollbar = probe.offsetWidth - probe.clientWidth;
  probe.remove();
  const cardW = visible[0].offsetWidth;
  const gap = parseFloat(gridStyle.columnGap) || 0;
  const preferredCols = parseInt(gridStyle.getPropertyValue('--preferred-columns'), 10);
  return {
    padL: parseFloat(bodyStyle.paddingLeft) || 0,
    padR: parseFloat(bodyStyle.paddingRight) || 0,
    cardW,
    gap,
    cardCount: el.children.length,
    cap: preferredCols * cardW + (preferredCols - 1) * gap + scrollbar,
    scrollbar,
  };
})()`;

// Measure unconstrained content including hidden cards and editing controls.
// Suppress scrollbars to avoid measuring a different column count.
function heightSource(width) {
  return `(() => {
    const el = document.querySelector('.cards');
    if (!el) return null;
    const nodes = [document.documentElement, document.body, el];
    const saved = nodes.map((node) => node.getAttribute('style'));
    const hidden = Array.from(el.querySelectorAll('.tile[hidden]'));
    const wasEditing = el.classList.contains('editing');
    try {
      hidden.forEach((tile) => { tile.hidden = false; });
      el.classList.add('editing');
      document.documentElement.style.height = 'auto';
      document.documentElement.style.overflow = 'hidden';
      document.body.style.height = 'auto';
      document.body.style.width =
        Math.min(${Math.ceil(width)}, document.documentElement.clientWidth) + 'px';
      el.style.flex = '0 0 auto';
      el.style.minHeight = '0';
      el.style.overflow = 'auto';
      el.style.scrollbarGutter = 'stable';
      return Math.ceil(document.body.getBoundingClientRect().height);
    } finally {
      hidden.forEach((tile) => { tile.hidden = true; });
      if (!wasEditing) el.classList.remove('editing');
      nodes.forEach((node, i) => {
        if (saved[i] === null) node.removeAttribute('style');
        else node.setAttribute('style', saved[i]);
      });
    }
  })()`;
}

function nextFrames(win) {
  const frames = win.webContents
    .executeJavaScript(
      'new Promise((resolve) => ' +
        'requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))',
      true,
    )
    .catch(() => true);
  // An unpainted window may never run animation frames.
  return Promise.race([frames, new Promise((resolve) => setTimeout(resolve, 100))]);
}

// Compute width before measuring height to avoid scrollbar/column feedback.
// Correct requests because the window manager may grant a different size.
async function fitToContent(win) {
  if (win.isDestroyed()) return;
  const run = async (source) => {
    try {
      return await win.webContents.executeJavaScript(source, true);
    } catch (err) {
      log.warn('Picker content could not be measured:', err.message);
      return null;
    }
  };

  const constants = await run(READ_CONSTANTS_SOURCE);
  if (!constants || win.isDestroyed()) return;
  const { workArea } = screen.getDisplayMatching(win.getBounds());
  // Fractional scaling can make the window manager grant a slightly larger size.
  const layoutArea = {
    ...workArea,
    width: Math.max(1, workArea.width - 8),
    height: Math.max(1, workArea.height - 8),
  };

  const preferred = computeLayout(constants, layoutArea);
  const maximum = computeLayout({ ...constants, cap: NaN }, layoutArea);
  let width = preferred.width;
  let widthRequest = width;
  for (let cols = preferred.cols; cols <= maximum.cols; cols++) {
    width = computeLayout({
      ...constants,
      cap: cols * constants.cardW + (cols - 1) * constants.gap + constants.scrollbar,
    }, layoutArea).width;
    widthRequest = width;
    for (let pass = 0; pass < 4; pass++) {
      win.setContentSize(widthRequest, win.getContentSize()[1]);
      await nextFrames(win);
      if (win.isDestroyed()) return;
      const [granted] = win.getContentSize();
      if (granted >= width && granted <= layoutArea.width) break;
      widthRequest = Math.min(
        Math.max(widthRequest + (width - granted), 420),
        layoutArea.width,
      );
    }
    const needed = await run(heightSource(win.getContentSize()[0]));
    if (needed === null || win.isDestroyed()) return;
    if (needed <= layoutArea.height) break;
  }

  let height = 0;
  const settleHeight = async () => {
    let heightRequest = null;
    for (let pass = 0; pass < 5; pass++) {
      const [actualWidth, actualHeight] = win.getContentSize();
      const needed = await run(heightSource(actualWidth));
      if (needed === null || win.isDestroyed()) return false;
      const wanted = Math.min(Math.max(needed, 440), layoutArea.height);
      // Always apply the first pass to shrink an oversized initial window.
      if (pass > 0 && actualHeight >= wanted && actualHeight <= layoutArea.height) {
        height = actualHeight;
        return true;
      }
      height = wanted;
      heightRequest = heightRequest === null
        ? wanted
        : Math.min(
            Math.max(heightRequest + (wanted - actualHeight), 440),
            layoutArea.height,
          );
      win.setContentSize(widthRequest, heightRequest);
      await nextFrames(win);
      if (win.isDestroyed()) return false;
    }
    return true;
  };
  if (!(await settleHeight())) return;

  // Allow for window managers that place windows one pixel above the request.
  const recentre = () => {
    const bounds = win.getBounds();
    win.setPosition(
      workArea.x + Math.max(1, Math.round((workArea.width - bounds.width) / 2)),
      workArea.y + Math.max(1, Math.round((workArea.height - bounds.height) / 2)),
    );
  };
  recentre();
  await nextFrames(win);
  if (win.isDestroyed()) return;

  // Repositioning can change the size; avoid an endless correction loop.
  await settleHeight();
  const bounds = win.getBounds();
  if (bounds.y < workArea.y || bounds.x < workArea.x) {
    win.setPosition(
      Math.max(workArea.x + 1, bounds.x + 1),
      Math.max(workArea.y + 1, bounds.y + 1),
    );
    await nextFrames(win);
  }
  log.debug(`Picker sized to ${width}x${height} for its content`);
}

// A file URL ensures the chooser's preload is delivered reliably.
function writePage(html) {
  const file = path.join(app.getPath('userData'), 'picker.html');
  try {
    fs.writeFileSync(file, html);
    return file;
  } catch (err) {
    log.warn(`Picker page could not be written to ${file}: ${err.message}`);
    return null;
  }
}

function pickerState(prefs, country, editing = false) {
  return {
    order: orderedServices(prefs, country).map((service) => service.id),
    favorites: prefs.favorites,
    hideUnavailable: prefs.hideUnavailable,
    theme: isTheme(prefs.theme) ? prefs.theme : 'system',
    telemetry: prefs.telemetry !== false,
    editing,
  };
}

function buildHtml({ services, lastServiceId, prefs, country }) {
  const cards = services
    .map((service) => {
      const icon = iconDataUrl(service.icon);
      const last = service.id === lastServiceId;
      const restricted = !availableInRegion(service, country);
      return [
        `<div class="tile" data-id="${service.id}">`,
        `<button class="card${last ? ' last' : ''}" type="button" data-id="${service.id}">`,
        '<span class="favorite-mark" aria-hidden="true" hidden>★</span>',
        icon ? `<img src="${icon}" alt="">` : '',
        `<span class="name">${escapeHtml(service.name)}</span>`,
        restricted ? `<span class="region">${escapeHtml(t(country ? 'picker.unavailable' : 'picker.unknownRegion'))}</span>` : '',
        last ? `<span class="badge">${escapeHtml(t('picker.lastUsed'))}</span>` : '',
        '</button>',
        '<div class="card-actions">',
        `<button type="button" data-action="favorite" aria-label="${escapeHtml(t('picker.favorite'))}: ${escapeHtml(service.name)}" aria-pressed="false">☆</button>`,
        `<button type="button" data-action="left" aria-label="${escapeHtml(t('picker.moveEarlier'))}: ${escapeHtml(service.name)}">←</button>`,
        `<button type="button" data-action="right" aria-label="${escapeHtml(t('picker.moveLater'))}: ${escapeHtml(service.name)}">→</button>`,
        '</div></div>',
      ].join('');
    })
    .join('');
  const initialState = JSON.stringify(pickerState(prefs, country)).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="${language()}" data-veylo-theme="${isTheme(prefs.theme) ? prefs.theme : 'system'}">
<head>
<meta charset="utf-8">
<title>Veylo</title>
<style>
  ${uiTokens}
  :root {
    --card-w: 116px; --card-gap: var(--space-3); --preferred-columns: 7;
    --card-bg: light-dark(#f4f4f4, #292929);
    --card-hover: light-dark(#eaeaea, #343434);
    --switch-off: light-dark(#c6c6c6, #555555);
    --switch-knob: light-dark(#ffffff, #dedede);
  }
  * { box-sizing: border-box; }
  html, body { height: 100%; }
  body {
    margin: 0; display: flex; flex-direction: column; padding: var(--space-5);
    background: var(--window-bg); color: var(--text-primary);
    font: 14px/1.4 system-ui, Cantarell, sans-serif;
    -webkit-app-region: drag; user-select: none; -webkit-user-select: none;
  }
  .heading { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--space-3); }
  h1 { margin: 0; font-size: 22px; font-weight: 600; line-height: 1.25; }
  .close {
    -webkit-app-region: no-drag; flex: none; width: 32px; height: 32px; padding: 8px;
    display: flex; align-items: center; justify-content: center; cursor: pointer;
    border: 0; border-radius: var(--radius-small); background: transparent; color: inherit;
  }
  .close:hover { background: var(--surface-hover); }
  .close:active { background: var(--surface-active); }
  .close svg { width: 16px; height: 16px; }
  .sub { margin: var(--space-1) 0 var(--space-3); color: var(--text-secondary); }
  /* Safe alignment keeps overflowing content reachable in small windows. */
  .cards {
    display: grid; gap: var(--card-gap); flex: 1; min-height: 0;
    grid-template-columns: repeat(auto-fill, var(--card-w));
    justify-content: center; align-content: safe start;
    margin: 0 auto; width: 100%; overflow: auto; scrollbar-gutter: stable; -webkit-app-region: no-drag;
  }
  .tile { width: var(--card-w); display: flex; flex-direction: column; }
  .tile[hidden] { display: none; }
  .card {
    -webkit-app-region: no-drag;
    width: 100%; height: 135px; flex: none; position: relative;
    display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: var(--space-1); padding: var(--space-2); cursor: pointer;
    background: var(--card-bg); border: 1px solid transparent;
    border-radius: var(--radius-large); color: inherit; font: inherit;
    transition: background-color 0.12s;
  }
  .card:hover:not(:disabled) { background: var(--card-hover); }
  .card:active:not(:disabled) { background: var(--surface-active); }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .card:focus-visible { outline-offset: -3px; }
  .card img { width: 48px; height: 48px; object-fit: contain; flex: none; }
  .favorite-mark { position: absolute; right: var(--space-2); top: var(--space-1); color: var(--text-secondary); }
  .card .name { font-size: 14px; font-weight: 500; text-align: center; }
  .card .badge, .card .region { font-size: 12px; line-height: 1.15; text-align: center; color: var(--text-secondary); }
  .card .region { color: var(--warning); }
  .card-actions { display: none; justify-content: center; gap: var(--space-2); height: 36px; flex: none; padding-top: var(--space-1); }
  .cards.editing .card-actions { display: flex; }
  .card-actions button {
    background: var(--surface-raised); color: var(--text-primary); border: 0;
    border-radius: var(--radius-small); min-width: 32px; cursor: pointer; font-size: 17px;
  }
  .card-actions button:hover:not(:disabled) { background: var(--surface-hover); }
  .card-actions button[aria-pressed="true"] { color: var(--accent); }
  .card-actions button:disabled { opacity: 0.35; cursor: default; }
  .preferences { -webkit-app-region: no-drag; margin-top: var(--space-3); }
  .preferences-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); }
  .preferences h2 { margin: 0; font-size: 16px; font-weight: 600; }
  .preference-rows { margin-top: var(--space-1); }
  .telemetry-note { margin: var(--space-1) 0 0; font-size: 12px; line-height: 1.4; color: var(--text-secondary); }
  .auto {
    -webkit-app-region: no-drag;
    display: flex; align-items: center; justify-content: space-between;
    gap: var(--space-3); padding: var(--space-2) 0; min-height: 44px;
    color: var(--text-primary); cursor: pointer;
  }
  .auto span { min-width: 0; }
  .auto + .auto { border-top: 1px solid var(--border-subtle); }
  .auto input { order: 1; appearance: none; flex: none; width: 36px; height: 20px; margin: 0;
    border: 1px solid var(--border-subtle); border-radius: 10px; background: var(--switch-off);
    cursor: pointer; position: relative; transition: background-color 0.12s; }
  .auto input::before { content: ""; position: absolute; width: 14px; height: 14px; top: 2px; left: 2px;
    border-radius: 50%; background: var(--switch-knob); transition: transform 0.12s; }
  .auto input:checked { background: var(--accent); border-color: var(--accent); }
  .auto input:checked::before { transform: translateX(16px); background: #fff; }
  .auto input:hover { filter: brightness(1.1); }
  .auto input:active::before { width: 16px; }
  .auto input:checked:active::before { transform: translateX(14px); }
  .auto select {
    min-height: 32px; max-width: 55%; padding: var(--space-1) var(--space-2);
    border: 1px solid transparent; border-radius: var(--radius-small);
    background: var(--surface-raised); color: var(--text-primary); font: inherit; cursor: pointer;
  }
  .auto select:hover { background: var(--surface-hover); }
  .auto select:active { background: var(--surface-active); }
  .arrange {
    -webkit-app-region: no-drag; min-height: 32px;
    padding: var(--space-1) var(--space-3); border: 1px solid transparent;
    border-radius: var(--radius-small); background: var(--surface-raised); color: inherit; font: inherit; cursor: pointer;
  }
  .arrange:hover { background: var(--surface-hover); }
  .hint { margin-top: var(--space-2); font-size: 13px; color: var(--text-secondary); }
  .support {
    display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-2);
    margin-top: var(--space-2); font-size: 13px; color: var(--text-secondary);
  }
  .support button {
    -webkit-app-region: no-drag; padding: 2px 0; border: 0; background: none;
    color: inherit; font: inherit; text-decoration: underline; cursor: pointer;
  }
  .support button:hover { color: var(--accent-hover); }
  @media (max-height: 560px) {
    body { height: auto; min-height: 100%; }
    .cards { flex: 0 0 auto; overflow: visible; scrollbar-gutter: auto; }
  }
  @media (prefers-reduced-motion: reduce) { *, *::before { transition: none !important; } }
</style>
</head>
<body>
  <div class="heading">
    <h1>${escapeHtml(t('picker.heading'))}</h1>
    <button class="close" id="close" type="button" aria-label="${escapeHtml(t('titlebar.close'))}" title="${escapeHtml(t('titlebar.close'))}">
      <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"></path></svg>
    </button>
  </div>
  <p class="sub">${escapeHtml(t('picker.subtitle'))}</p>
  <div class="cards">${cards}</div>
  <section class="preferences">
    <div class="preferences-head">
      <h2>${escapeHtml(t('picker.preferences'))}</h2>
      <button type="button" id="arrange" class="arrange" aria-pressed="false"
        data-start="${escapeHtml(t('picker.arrange'))}" data-finish="${escapeHtml(t('picker.finishArrange'))}">${escapeHtml(t('picker.arrange'))}</button>
    </div>
    <div class="preference-rows">
      <label class="auto">
        <input type="checkbox" id="hide-unavailable" role="switch">
        <span>${escapeHtml(t('picker.hideUnavailable'))}</span>
      </label>
      <label class="auto">
        <input type="checkbox" id="auto" role="switch"${prefs.autoOpen ? ' checked' : ''}>
        <span>${escapeHtml(t('picker.autoOpen'))}</span>
      </label>
      <label class="auto">
        <span>${escapeHtml(t('picker.theme'))}</span>
        <select id="theme">
          <option value="system">${escapeHtml(t('picker.themeSystem'))}</option>
          <option value="light">${escapeHtml(t('picker.themeLight'))}</option>
          <option value="dark">${escapeHtml(t('picker.themeDark'))}</option>
        </select>
      </label>
      <label class="auto">
        <input type="checkbox" id="telemetry" role="switch"${prefs.telemetry ? ' checked' : ''}>
        <span>${escapeHtml(t('picker.telemetry'))}</span>
      </label>
    </div>
    <p class="telemetry-note">${escapeHtml(t('picker.telemetryNote'))}</p>
  </section>
  <div class="hint">${escapeHtml(t('picker.hint'))}</div>
  <div class="support">
    <span>${escapeHtml(t('support.teaser'))}</span>
    <button type="button" id="support">${escapeHtml(t('support.button'))}</button>
    <span>${escapeHtml(t('support.shortOptional'))}</span>
  </div>
  <script>
    (function () {
      var api = window.veyloPicker;
      var auto = document.getElementById('auto');
      var grid = document.querySelector('.cards');
      var hide = document.getElementById('hide-unavailable');
      var theme = document.getElementById('theme');
      var telemetry = document.getElementById('telemetry');
      var arrange = document.getElementById('arrange');
      var editing = false;
      var tiles = Array.prototype.slice.call(document.querySelectorAll('.tile'));
      function update(state) {
        editing = state.editing;
        grid.classList.toggle('editing', editing);
        arrange.textContent = editing ? arrange.dataset.finish : arrange.dataset.start;
        arrange.setAttribute('aria-pressed', String(editing));
        hide.checked = state.hideUnavailable;
        theme.value = state.theme;
        telemetry.checked = state.telemetry;
        document.documentElement.dataset.veyloTheme = state.theme;
        tiles.forEach(function (tile) {
          var id = tile.dataset.id;
          tile.hidden = state.order.indexOf(id) < 0;
          var favorite = state.favorites.indexOf(id) >= 0;
          tile.querySelector('.card').disabled = editing;
          tile.querySelector('.favorite-mark').hidden = !favorite;
          var star = tile.querySelector('[data-action="favorite"]');
          star.textContent = favorite ? '★' : '☆';
          star.setAttribute('aria-pressed', String(favorite));
        });
        state.order.forEach(function (id) {
          var tile = tiles.find(function (item) { return item.dataset.id === id; });
          if (tile) grid.appendChild(tile);
        });
        var visible = state.order.map(function (id) {
          return tiles.find(function (tile) { return tile.dataset.id === id; });
        }).filter(Boolean);
        visible.forEach(function (tile, index) {
          var favorite = state.favorites.indexOf(tile.dataset.id) >= 0;
          var previous = visible[index - 1];
          var next = visible[index + 1];
          tile.querySelector('[data-action="left"]').disabled = !previous ||
            (state.favorites.indexOf(previous.dataset.id) >= 0) !== favorite;
          tile.querySelector('[data-action="right"]').disabled = !next ||
            (state.favorites.indexOf(next.dataset.id) >= 0) !== favorite;
        });
      }
      api.onState(update);
      update(${initialState});
      document.getElementById('close').addEventListener('click', function () { api.cancel(); });
      arrange.addEventListener('click', function () { api.change('edit'); });
      document.getElementById('support').addEventListener('click', function () { api.support(); });
      hide.addEventListener('change', function () { api.change('hide', hide.checked); });
      theme.addEventListener('change', function () { api.change('theme', theme.value); });
      telemetry.addEventListener('change', function () { api.change('telemetry', telemetry.checked); });
      grid.addEventListener('click', function (event) {
        var button = event.target.closest('button');
        if (!button) return;
        var tile = button.closest('.tile');
        if (button.classList.contains('card')) api.select(tile.dataset.id, auto.checked);
        else api.change(button.dataset.action, tile.dataset.id);
      });
      var preferred = document.querySelector('.tile:not([hidden]) .card.last') ||
        document.querySelector('.tile:not([hidden]) .card');
      if (preferred) preferred.focus();
      document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') {
          if (editing) api.change('edit');
          else api.cancel();
          return;
        }
        if (event.target.tagName === 'SELECT') return;
        if (editing) return;
        if (event.target.tagName === 'INPUT' || event.target.closest('.card-actions')) return;
        var list = Array.prototype.slice.call(document.querySelectorAll('.tile:not([hidden]) .card'));
        var at = list.indexOf(document.activeElement);
        if (/^[1-9]$/.test(event.key)) {
          var byNumber = list[Number(event.key) - 1];
          if (byNumber) api.select(byNumber.getAttribute('data-id'), auto.checked);
          return;
        }
        if (at < 0) return;
        var perRow = list.filter(function (card) { return card.parentElement.offsetTop === list[0].parentElement.offsetTop; }).length || 1;
        var step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: perRow, ArrowUp: -perRow }[event.key];
        if (!step) return;
        var target = list[at + step];
        if (target) { event.preventDefault(); target.focus(); }
      });
    })();
  </script>
</body>
</html>`;
}

/**
 * Resolves with `{ id, autoOpen, displayId }` when a
 * service was picked, `null` when the window was dismissed. The window is
 * destroyed before the promise settles, so the caller never has to clean up.
 *
 * @param {object} options
 * @param {import('./services').SERVICES} options.services
 * @param {string} options.lastServiceId highlighted as "last used"
 */
function pickService({ services, lastServiceId, prefs, country, onChange, confirm, display, onClose }) {
  let currentPrefs = prefs;
  let draft = null;
  const html = buildHtml({ services, lastServiceId, prefs, country });

  return new Promise((resolve) => {
    const win = new BrowserWindow({
      x: display.workArea.x + Math.max(0, Math.round((display.workArea.width - 700) / 2)),
      y: display.workArea.y + Math.max(0, Math.round((display.workArea.height - 480) / 2)),
      width: 700,
      height: 480,
      minWidth: 420,
      minHeight: 440,
      title: 'Veylo',
      icon: path.join(__dirname, '..', 'assets', 'icon.png'),
      backgroundColor: '#242424',
      frame: false,
      resizable: true,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, 'picker-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        spellcheck: false,
      },
    });

    let settled = false;
    function saveDraft() {
      if (!draft) return;
      currentPrefs = onChange('save', {
        favorites: draft.favorites,
        serviceOrder: draft.serviceOrder,
      });
      draft = null;
    }

    const settle = (value) => {
      if (settled) return;
      settled = true;
      const displayId = screen.getDisplayMatching(win.getBounds()).id;
      onClose(displayId);
      saveDraft();
      ipcMain.removeListener('picker:select', onSelect);
      ipcMain.removeListener('picker:cancel', onCancel);
      ipcMain.removeListener('picker:change', onChangeRequest);
      ipcMain.removeListener('picker:support', onSupport);
      win.removeAllListeners('closed');
      openWindow = null;
      if (!win.isDestroyed()) win.destroy();
      resolve(value ? { ...value, displayId } : null);
    };

    let confirming = false;
    async function onSelect(event, payload) {
      if (event.sender !== win.webContents || confirming || draft) return;
      const id = payload && payload.id;
      const service = services.find((entry) => entry.id === id);
      if (!service || !orderedServices(currentPrefs, country).some((entry) => entry.id === id)) {
        log.warn(`Picker sent an unknown service: ${id}`);
        return;
      }
      confirming = true;
      try {
        if (await confirm(service, win) && !win.isDestroyed()) {
          settle({ id, autoOpen: Boolean(payload.autoOpen) });
        }
      } catch (err) {
        log.error('Could not confirm service selection:', err.message);
      } finally {
        confirming = false;
      }
    }

    function onCancel(event) {
      if (event.sender !== win.webContents || confirming) return;
      settle(null);
    }

    function onSupport(event) {
      if (event.sender !== win.webContents || win.isDestroyed()) return;
      openSupportPage();
    }

    function onChangeRequest(event, payload) {
      if (event.sender !== win.webContents || !payload || typeof payload !== 'object') return;
      const { action, id } = payload;
      if (action === 'edit') {
        if (draft) saveDraft();
        else draft = { ...currentPrefs, favorites: [...currentPrefs.favorites], serviceOrder: [...currentPrefs.serviceOrder] };
      } else if (action === 'hide') {
        if (typeof id !== 'boolean') {
          log.warn('Invalid picker visibility preference');
          return;
        }
        currentPrefs = onChange(action, id);
        if (draft) draft = { ...draft, hideUnavailable: currentPrefs.hideUnavailable };
      } else if (action === 'theme') {
        if (!isTheme(id)) {
          log.warn(`Invalid picker theme preference: ${String(id)}`);
          return;
        }
        currentPrefs = onChange(action, id);
        if (draft) draft = { ...draft, theme: currentPrefs.theme };
      } else if (action === 'telemetry') {
        if (typeof id !== 'boolean') {
          log.warn('Invalid picker telemetry preference');
          return;
        }
        currentPrefs = onChange(action, id);
        if (draft) draft = { ...draft, telemetry: currentPrefs.telemetry };
      } else if (draft && services.some((service) => service.id === id) && action === 'favorite') {
        const favorites = new Set(draft.favorites);
        if (favorites.has(id)) favorites.delete(id);
        else favorites.add(id);
        draft = { ...draft, favorites: [...favorites] };
      } else if (draft && services.some((service) => service.id === id) && (action === 'left' || action === 'right')) {
        draft = moveService(draft, country, id, action === 'left' ? -1 : 1);
      } else {
        log.warn(`Invalid picker preference action: ${action}`);
      }
      win.webContents.send('picker:state', pickerState(draft || currentPrefs, country, Boolean(draft)));
    }

    ipcMain.on('picker:select', onSelect);
    ipcMain.on('picker:cancel', onCancel);
    ipcMain.on('picker:change', onChangeRequest);
    ipcMain.on('picker:support', onSupport);
    win.on('close', (event) => {
      event.preventDefault();
      settle(null);
    });

    openWindow = win;
    const file = writePage(html);
    const loaded = file
      ? win.loadFile(file)
      : win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    Promise.resolve(loaded)
      .then(() => fitToContent(win))
      .catch((err) => log.warn('Service picker failed to load:', err.message));
    log.info('Service picker shown');
  });
}

module.exports = { pickService, focusPicker };
