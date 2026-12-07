'use strict';

// Renders stats.json, which the scheduled workflow fetches from the collector.
// The page is static: GitHub Pages never talks to the collector directly.

const status = document.getElementById('status');

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));
}

function cards(stats) {
  const items = [
    ['Installations', stats.installs],
    [`Active (${stats.days}d)`, stats.activeInstalls],
    [`New (${stats.days}d)`, stats.newInstalls],
    [`Events (${stats.days}d)`, stats.events],
  ];
  document.getElementById('summary').innerHTML = items
    .map(([label, value]) => `<div class="card"><span class="value">${value ?? '—'}</span>`
      + `<span class="label">${escapeHtml(label)}</span></div>`)
    .join('');
}

function table(id, rows, firstColumn) {
  const element = document.getElementById(id);
  if (!rows || rows.length === 0) {
    element.innerHTML = '<tr><td class="empty">No data yet</td></tr>';
    return;
  }
  element.innerHTML = [
    `<tr><th>${escapeHtml(firstColumn)}</th><th class="num">Installs</th></tr>`,
    ...rows.map((row) => `<tr><td>${escapeHtml(row.value)}</td><td class="num">${row.installs}</td></tr>`),
  ].join('');
}

function chart(daily) {
  const element = document.getElementById('chart');
  if (!daily || daily.length === 0) {
    element.innerHTML = '<p class="empty">Daily breakdown is not published.</p>';
    return;
  }
  const max = Math.max(...daily.map((row) => row.installs), 1);
  element.innerHTML = daily.map((row) => {
    const height = Math.max(Math.round((row.installs / max) * 100), 2);
    return `<div class="bar" title="${escapeHtml(row.day)}: ${row.installs} installs">`
      + `<div class="fill" style="height:${height}%"></div>`
      + `<span class="tick">${escapeHtml(String(row.day).slice(5))}</span></div>`;
  }).join('');
}

async function load() {
  status.textContent = 'Loading…';
  try {
    const response = await fetch('stats.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const stats = await response.json();
    cards(stats);
    chart(stats.daily);
    table('versions', stats.versions, 'Version');
    table('platforms', stats.platforms, 'Platform');
    const when = new Date(stats.generatedAt);
    status.textContent = Number.isNaN(when.getTime())
      ? 'Snapshot loaded.'
      : `Snapshot from ${when.toLocaleString()}`;
  } catch (err) {
    status.textContent = `Statistics are not available yet (${err.message}).`;
  }
}

load();
