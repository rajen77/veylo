'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'telemetry-snapshot.js');

function run(outputDir, env = {}) {
  return execFileSync(process.execPath, [SCRIPT, outputDir], {
    env: { ...process.env, ...env },
    encoding: 'utf8',
  });
}

describe('telemetry snapshot', () => {
  it('publishes nothing when no endpoint is configured', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'veylo-snapshot-'));
    const output = run(dir, { VEYLO_TELEMETRY_PUBLIC_URL: '' });
    assert.match(output, /not set/);
    assert.deepEqual(fs.readdirSync(dir), []);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('fails loudly when the endpoint is unreachable', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'veylo-snapshot-'));
    assert.throws(
      () => run(dir, { VEYLO_TELEMETRY_PUBLIC_URL: 'http://127.0.0.1:1/api/public' }),
      /Command failed|snapshot failed/,
    );
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
