#!/usr/bin/env node
'use strict';

/**
 * Renders the public telemetry page and the README badge.
 *
 *   VEYLO_TELEMETRY_PUBLIC_URL=https://telemetry.veylo.app/api/public \
 *     node scripts/telemetry-snapshot.js <output-directory>
 *
 * Run by .github/workflows/telemetry-stats.yml on a schedule; the result is
 * committed to the gh-pages branch. Only the aggregate counts the collector
 * already exposes at /api/public are used, so nothing private is published.
 *
 * When VEYLO_TELEMETRY_PUBLIC_URL is unset the script explains that the
 * collector is not configured yet and exits without writing anything.
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const TEMPLATE_DIR = path.join(ROOT, '.github', 'telemetry-pages');
const STATIC_FILES = ['index.html', 'app.js', 'style.css'];

// Approximate advance widths of Verdana at 11px, so the badge box fits its
// text. Shields.io uses the same table.
const WIDTHS = {
  ' ': 3.6, '!': 4.6, '"': 5.5, '#': 9.1, $: 7.6, '%': 11.8, '&': 9.4, "'": 3,
  '(': 4.6, ')': 4.6, '*': 6.4, '+': 9.1, ',': 3.6, '-': 4.6, '.': 3.6, '/': 4.6,
  0: 7.6, 1: 7.6, 2: 7.6, 3: 7.6, 4: 7.6, 5: 7.6, 6: 7.6, 7: 7.6, 8: 7.6, 9: 7.6,
  ':': 4.6, ';': 4.6, '<': 9.1, '=': 9.1, '>': 9.1, '?': 6.4, '@': 12.6,
  A: 8.5, B: 8, C: 8.2, D: 8.8, E: 7.4, F: 6.8, G: 9, H: 8.8, I: 4, J: 5.7,
  K: 8.2, L: 6.7, M: 10.3, N: 8.8, O: 9.2, P: 7.6, Q: 9.2, R: 8, S: 7.6, T: 7.4,
  U: 8.7, V: 8.2, W: 11.6, X: 8.2, Y: 7.6, Z: 7.6,
  '[': 4.6, '\\': 4.6, ']': 4.6, '^': 9.1, _: 7.6, '`': 4.6,
  a: 7, b: 7.6, c: 6.4, d: 7.6, e: 7.3, f: 4.4, g: 7.6, h: 7.5, i: 3.3, j: 4.2,
  k: 7, l: 3.3, m: 11.4, n: 7.5, o: 7.4, p: 7.6, q: 7.6, r: 4.9, s: 6.2, t: 4.6,
  u: 7.5, v: 7, w: 10, x: 7, y: 7, z: 6.2,
  '{': 7.6, '|': 4.6, '}': 7.6, '~': 9.1,
};

function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  }[char]));
}

/** Rounds a number for a badge: 1234 becomes 1.2k. */
function compact(value) {
  const number = Number(value) || 0;
  if (number < 1000) return String(number);
  if (number < 1_000_000) return `${(number / 1000).toFixed(number < 10_000 ? 1 : 0)}k`;
  return `${(number / 1_000_000).toFixed(1)}M`;
}

function textWidth(text) {
  let total = 0;
  for (const char of String(text)) total += WIDTHS[char] ?? 7.6;
  return total;
}

/** A self-contained flat badge; no third-party service is involved. */
function badge({ label, value, color }) {
  const padding = 12;
  const labelWidth = Math.round(textWidth(label) + padding);
  const valueWidth = Math.round(textWidth(value) + padding);
  const width = labelWidth + valueWidth;
  const labelX = (labelWidth / 2).toFixed(1);
  const valueX = (labelWidth + valueWidth / 2).toFixed(1);
  const title = `${label}: ${value}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${escapeXml(title)}">
  <title>${escapeXml(title)}</title>
  <clipPath id="r"><rect width="${width}" height="20" rx="3" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${labelWidth}" height="20" fill="#555"/>
    <rect x="${labelWidth}" width="${valueWidth}" height="20" fill="${color}"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">
    <text x="${labelX}" y="14" fill="#010101" fill-opacity=".3">${escapeXml(label)}</text>
    <text x="${labelX}" y="13">${escapeXml(label)}</text>
    <text x="${valueX}" y="14" fill="#010101" fill-opacity=".3">${escapeXml(value)}</text>
    <text x="${valueX}" y="13">${escapeXml(value)}</text>
  </g>
</svg>
`;
}

async function fetchStats(url) {
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'veylo-telemetry-snapshot' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`${url} responded with HTTP ${response.status}`);
  const data = await response.json();
  if (typeof data.installs !== 'number') throw new Error(`${url} did not return aggregate counts`);
  return data;
}

function writeStatic(outputDir) {
  for (const file of STATIC_FILES) {
    fs.copyFileSync(path.join(TEMPLATE_DIR, file), path.join(outputDir, file));
  }
  // GitHub Pages runs Jekyll by default; the leading underscore-free layout
  // works either way, but this keeps it predictable.
  fs.writeFileSync(path.join(outputDir, '.nojekyll'), '');
}

async function main() {
  const outputDir = path.resolve(process.argv[2] || path.join(ROOT, 'gh-pages'));
  const url = process.env.VEYLO_TELEMETRY_PUBLIC_URL;

  if (!url) {
    process.stdout.write(
      'VEYLO_TELEMETRY_PUBLIC_URL is not set, so the statistics page was not generated.\n'
      + 'Deploy the collector from server/, then set the repository variable of that name.\n',
    );
    return;
  }

  const stats = await fetchStats(url);
  fs.mkdirSync(outputDir, { recursive: true });
  writeStatic(outputDir);

  const payload = {
    generatedAt: stats.generatedAt || new Date().toISOString(),
    days: stats.days || 30,
    installs: stats.installs,
    activeInstalls: stats.activeInstalls,
    newInstalls: stats.newInstalls,
    events: stats.events,
    daily: stats.daily || [],
    versions: stats.versions || [],
    platforms: stats.platforms || [],
    source: url,
  };
  fs.writeFileSync(path.join(outputDir, 'stats.json'), `${JSON.stringify(payload, null, 2)}\n`);
  fs.writeFileSync(path.join(outputDir, 'badge.svg'), badge({
    label: 'installs',
    value: compact(stats.installs),
    color: '#2b7de9',
  }));

  process.stdout.write(`Wrote the telemetry page to ${outputDir} (${stats.installs} installs)\n`);
}

main().catch((err) => {
  process.stderr.write(`telemetry snapshot failed: ${err.message}\n`);
  process.exit(1);
});
