'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  ALLOWED_FIELDS,
  ERROR_CATEGORIES,
  OPT_OUT_VARS,
  Telemetry,
  buildPayload,
  commandName,
  consentFromArgv,
  describePlatform,
  ensureId,
  errorCategory,
  optOutReason,
  promptForConsent,
  promptForConsentDialog,
  readConfig,
  resolveConsent,
  send,
  serialise,
  sessionBucket,
  writeConfig,
} = require('../src/telemetry');

let tmpDir;

before(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'veylo-telemetry-test-'));
});

after(() => {
  if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

let counter = 0;
function freshDir() {
  counter += 1;
  const dir = path.join(tmpDir, `case-${counter}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// A fake interactive terminal that answers the first-run notice with `answer`.
function ttyPair(answer) {
  const { PassThrough } = require('node:stream');
  const input = new PassThrough();
  const output = new PassThrough();
  input.isTTY = true;
  output.isTTY = true;
  output.resume();
  input.end(answer);
  return { input, output };
}

describe('telemetry consent', () => {
  it('is enabled by default', () => {
    const dir = freshDir();
    const telemetry = new Telemetry({ dir, env: {} });
    assert.equal(telemetry.enabled, true);
    assert.equal(telemetry.decided, false);
  });

  it('honours a stored opt-in', () => {
    const dir = freshDir();
    writeConfig(true, path.join(dir, 'telemetry.conf'));
    assert.equal(new Telemetry({ dir, env: {} }).enabled, true);
  });

  it('honours a stored opt-out', () => {
    const dir = freshDir();
    writeConfig(false, path.join(dir, 'telemetry.conf'));
    const telemetry = new Telemetry({ dir, env: {} });
    assert.equal(telemetry.enabled, false);
    assert.equal(telemetry.decided, true);
  });

  it('round-trips the stored choice', () => {
    const dir = freshDir();
    const file = path.join(dir, 'telemetry.conf');
    writeConfig(true, file);
    assert.equal(readConfig(file), true);
    writeConfig(false, file);
    assert.equal(readConfig(file), false);
  });

  it('treats a missing or unreadable file as undecided', () => {
    assert.equal(readConfig(path.join(freshDir(), 'nope.conf')), null);
    const dir = freshDir();
    fs.writeFileSync(path.join(dir, 'telemetry.conf'), 'garbage\n');
    assert.equal(readConfig(path.join(dir, 'telemetry.conf')), null);
  });

  it('lets the flags override the stored choice', () => {
    assert.equal(consentFromArgv(['--enable-telemetry']), true);
    assert.equal(consentFromArgv(['--disable-telemetry']), false);
    assert.equal(consentFromArgv(['--no-telemetry']), false);
    assert.equal(consentFromArgv(['--service=netflix']), null);
    assert.equal(consentFromArgv([]), null);
  });

  it('persists a change made at runtime', () => {
    const dir = freshDir();
    const telemetry = new Telemetry({ dir, env: {} });
    assert.equal(telemetry.enabled, true);
    telemetry.setEnabled(false);
    assert.equal(telemetry.enabled, false);
    assert.equal(new Telemetry({ dir, env: {} }).enabled, false);
  });

  it('keeps telemetry on when the first-run notice is accepted', async () => {
    const dir = freshDir();
    const file = path.join(dir, 'telemetry.conf');
    const { input, output } = ttyPair('\n');
    assert.equal(await promptForConsent({ file, input, output }), true);
    assert.equal(readConfig(file), true);
  });

  it('turns telemetry off when the first-run notice is declined', async () => {
    const dir = freshDir();
    const file = path.join(dir, 'telemetry.conf');
    const { input, output } = ttyPair('n\n');
    assert.equal(await promptForConsent({ file, input, output }), false);
    assert.equal(readConfig(file), false);
  });

  it('records a GUI first-run decision and reports persistence failure', async () => {
    const file = path.join(freshDir(), 'telemetry.conf');
    const showMessageBox = async (options) => {
      assert.match(options.detail, /country/i);
      return { response: 0 };
    };
    const t = (key) => key === 'dialogs.telemetry.detail'
      ? 'App version and approximate country.'
      : key;
    assert.deepEqual(await promptForConsentDialog({ file, showMessageBox, t }), {
      enabled: false,
      persisted: true,
    });
    assert.equal(readConfig(file), false);
    assert.deepEqual(await promptForConsentDialog({
      file: path.join(file, 'not-a-file', 'telemetry.conf'),
      showMessageBox,
      t,
    }), { enabled: false, persisted: false });
  });

  it('reports whether a runtime preference was persisted', () => {
    const telemetry = new Telemetry({ dir: freshDir(), env: {} });
    assert.equal(telemetry.setEnabled(false).persisted, true);
    assert.equal(telemetry.enabled, false);
  });
});

describe('telemetry opt-out signals', () => {
  for (const name of OPT_OUT_VARS) {
    it(`disables telemetry when ${name}=1`, () => {
      const dir = freshDir();
      writeConfig(true, path.join(dir, 'telemetry.conf'));
      const telemetry = new Telemetry({ dir, env: { [name]: '1' } });
      assert.equal(telemetry.enabled, false);
      assert.equal(telemetry.consent.source, 'environment');
      assert.equal(telemetry.consent.variable, name);
    });
  }

  it('takes precedence over a stored opt-in', () => {
    const dir = freshDir();
    writeConfig(true, path.join(dir, 'telemetry.conf'));
    assert.equal(new Telemetry({ dir, env: { DO_NOT_TRACK: '1' } }).enabled, false);
  });

  it('ignores falsy values', () => {
    for (const value of ['0', 'false', 'no', 'off', '', '  ']) {
      assert.equal(optOutReason({ DO_NOT_TRACK: value }), null, `value ${JSON.stringify(value)}`);
    }
  });

  it('accepts any other value as an opt-out', () => {
    assert.equal(optOutReason({ DO_NOT_TRACK: '1' }), 'DO_NOT_TRACK');
    assert.equal(optOutReason({ NO_ANALYTICS: 'true' }), 'NO_ANALYTICS');
    assert.equal(optOutReason({ VEYLO_NO_TELEMETRY: 'yes' }), 'VEYLO_NO_TELEMETRY');
    assert.equal(optOutReason({}), null);
  });

  it('reports the environment as the source', () => {
    assert.deepEqual(resolveConsent({ env: { NO_ANALYTICS: '1' }, config: true }), {
      enabled: false,
      source: 'environment',
      variable: 'NO_ANALYTICS',
    });
  });
});

describe('telemetry identifier', () => {
  it('is a random UUID', () => {
    const id = ensureId(freshDir());
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('is stable across calls', () => {
    const dir = freshDir();
    assert.equal(ensureId(dir), ensureId(dir));
  });

  it('is regenerated when the stored value is not a UUID', () => {
    const dir = freshDir();
    fs.writeFileSync(path.join(dir, 'telemetry_id'), 'not-a-uuid\n');
    const id = ensureId(dir);
    assert.match(id, /^[0-9a-f-]{36}$/);
    assert.notEqual(id, 'not-a-uuid');
  });

  it('is not derived from hardware or host information', () => {
    const dir = freshDir();
    const id = ensureId(dir);
    const forbidden = [os.hostname(), os.userInfo().username, process.env.USER, process.env.HOME]
      .filter(Boolean);
    for (const value of forbidden) {
      assert.equal(id.includes(String(value)), false, `identifier leaked ${value}`);
    }
  });
});

describe('telemetry allowlist', () => {
  it('only ever emits allowlisted keys', () => {
    const payload = buildPayload({
      id: 'x',
      version: '1.0.0',
      os: 'Ubuntu 26.04',
      arch: 'x64',
      commands: ['playpause'],
      errors: ['NetworkError'],
      sessionMs: 120_000,
    });
    for (const key of Object.keys(payload)) {
      assert.ok(ALLOWED_FIELDS.includes(key), `unexpected field ${key}`);
    }
  });

  it('drops free-form text from feature names', () => {
    assert.equal(commandName('playpause'), 'playpause');
    assert.equal(commandName('service:switch'), 'service:switch');
    assert.equal(commandName('--service=netflix'), null);
    assert.equal(commandName('/home/user/secret.txt'), null);
    assert.equal(commandName('a'.repeat(64)), null);
    assert.equal(commandName(''), null);
    assert.equal(commandName(null), null);
  });

  it('reduces errors to a category and never keeps the message', () => {
    assert.equal(errorCategory({ name: 'NetworkError', message: '/etc/passwd' }), 'NetworkError');
    assert.equal(errorCategory({ name: 'SomethingElse', message: 'secret' }), 'UnknownError');
    assert.equal(errorCategory('ParseError'), 'ParseError');
    assert.equal(errorCategory(undefined), 'UnknownError');
    for (const category of ERROR_CATEGORIES) {
      assert.equal(errorCategory({ name: category }), category);
    }
  });

  it('buckets the session length instead of sending a duration', () => {
    assert.equal(sessionBucket(1_000), 'under 1 minute');
    assert.equal(sessionBucket(120_000), '1-5 minutes');
    assert.equal(sessionBucket(10 * 60_000), '5-30 minutes');
    assert.equal(sessionBucket(60 * 60_000), '30-120 minutes');
    assert.equal(sessionBucket(9 * 60 * 60_000), 'over 2 hours');
    assert.equal(sessionBucket(-1), null);
    assert.equal(sessionBucket(NaN), null);
  });

  it('omits empty optional fields', () => {
    const payload = buildPayload({ id: 'x', version: '1', os: 'Linux', arch: 'x64' });
    assert.deepEqual(Object.keys(payload), ['id', 'version', 'os', 'arch']);
  });

  it('deduplicates and caps the collected lists', () => {
    const payload = buildPayload({
      id: 'x',
      version: '1',
      os: 'Linux',
      arch: 'x64',
      commands: Array.from({ length: 40 }, (_, i) => `cmd${i}`),
      errors: ['NetworkError', 'NetworkError'],
    });
    assert.equal(payload.commands.split(',').length, 20);
    assert.equal(payload.errors, 'NetworkError');
  });

  it('serialises one key:value pair per line', () => {
    const text = serialise({ id: 'abc', version: '1.0.0' });
    assert.equal(text, 'id:abc\nversion:1.0.0\n');
  });

  it('only marks the owner flag when the maintainer opts in', () => {
    const plain = buildPayload({ id: 'x', version: '1', os: 'Linux', arch: 'x64' });
    assert.equal('owner' in plain, false);

    const owned = buildPayload({ id: 'x', version: '1', os: 'Linux', arch: 'x64', owner: true });
    assert.equal(owned.owner, '1');
    // The value is constant, so it distinguishes groups but not machines.
    assert.equal(Object.values(owned).filter((v) => v === '1').length, 2);
  });

  it('applies --telemetry-owner regardless of the consent decision', () => {
    const telemetry = new Telemetry({ dir: freshDir(), version: '1.0.0' });
    telemetry.setEnabled(true);
    assert.equal('owner' in telemetry.payload(), false);
    telemetry.markOwner();
    assert.equal(telemetry.payload().owner, '1');
  });

  it('describes the platform without leaking the hostname', () => {
    const described = describePlatform({
      release: { NAME: 'Ubuntu', VERSION_ID: '26.04' },
      platform: 'linux',
    });
    assert.equal(described, 'Ubuntu 26.04');
    assert.equal(describePlatform({ release: {}, platform: 'linux' }), 'linux');
  });
});

describe('telemetry transmission', () => {
  it('sends nothing once the user opts out', () => {
    const dir = freshDir();
    writeConfig(false, path.join(dir, 'telemetry.conf'));
    let called = false;
    const telemetry = new Telemetry({
      dir,
      env: {},
      fetchImpl: () => { called = true; return Promise.resolve({ ok: true }); },
    });
    telemetry.recordCommand('playpause');
    assert.equal(telemetry.flush(), false);
    assert.equal(called, false);
  });

  it('posts the payload by default', async () => {
    const dir = freshDir();
    const calls = [];
    const telemetry = new Telemetry({
      dir,
      env: {},
      version: '1.0.0',
      fetchImpl: (url, options) => {
        calls.push({ url, options });
        return Promise.resolve({ ok: true });
      },
    });
    telemetry.recordCommand('playpause');
    telemetry.recordError({ name: 'NetworkError', message: 'do not send me' });
    assert.equal(telemetry.flush(), true);
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(calls.length, 1);
    assert.equal(calls[0].options.method, 'POST');
    assert.match(calls[0].url, /^https:\/\//);
    assert.equal(calls[0].options.body.includes('do not send me'), false);
    assert.match(calls[0].options.body, /errors:NetworkError/);
    assert.match(calls[0].options.body, /commands:playpause/);
  });

  it('never throws when the request fails', async () => {
    const dir = freshDir();
    writeConfig(true, path.join(dir, 'telemetry.conf'));
    const telemetry = new Telemetry({
      dir,
      env: {},
      fetchImpl: () => Promise.reject(new Error('offline')),
    });
    assert.equal(telemetry.flush(), true);
    await new Promise((resolve) => setImmediate(resolve));
  });

  it('does not await the request', () => {
    const dir = freshDir();
    writeConfig(true, path.join(dir, 'telemetry.conf'));
    let settled = false;
    const telemetry = new Telemetry({
      dir,
      env: {},
      fetchImpl: () => new Promise((resolve) => {
        setTimeout(() => { settled = true; resolve({ ok: true }); }, 50);
      }),
    });
    telemetry.flush();
    assert.equal(settled, false);
  });

  it('flushAndWait resolves only after the request has finished', async () => {
    const dir = freshDir();
    writeConfig(true, path.join(dir, 'telemetry.conf'));
    let settled = false;
    const telemetry = new Telemetry({
      dir,
      env: {},
      fetchImpl: () => new Promise((resolve) => {
        setTimeout(() => { settled = true; resolve({ ok: true }); }, 20);
      }),
    });
    telemetry.recordCommand('app:start');
    const pending = telemetry.flushAndWait();
    assert.equal(settled, false, 'must not resolve before the request completes');
    assert.equal(await pending, true);
    assert.equal(settled, true);
  });

  it('flushAndWait reports the collector response', async () => {
    const dir = freshDir();
    writeConfig(true, path.join(dir, 'telemetry.conf'));
    const telemetry = new Telemetry({
      dir,
      env: {},
      fetchImpl: () => Promise.resolve({ ok: false, status: 500 }),
    });
    assert.equal(await telemetry.flushAndWait(), false);
  });

  it('flushAndWait sends nothing once the user opts out', async () => {
    const dir = freshDir();
    writeConfig(false, path.join(dir, 'telemetry.conf'));
    let called = false;
    const telemetry = new Telemetry({
      dir,
      env: {},
      fetchImpl: () => { called = true; return Promise.resolve({ ok: true }); },
    });
    assert.equal(await telemetry.flushAndWait(), false);
    assert.equal(called, false);
  });

  it('flushAndWait never throws when the request fails', async () => {
    const dir = freshDir();
    writeConfig(true, path.join(dir, 'telemetry.conf'));
    const telemetry = new Telemetry({
      dir,
      env: {},
      fetchImpl: () => Promise.reject(new Error('offline')),
    });
    assert.equal(await telemetry.flushAndWait(), false);
  });

  it('uses a short timeout', async () => {
    const calls = [];
    await send({ id: 'x' }, {
      endpoint: 'https://example.invalid/v1',
      fetchImpl: (url, options) => { calls.push(options); return Promise.resolve({ ok: true }); },
    });
    assert.ok(calls[0].signal instanceof AbortSignal);
  });

  it('reports failure without throwing', async () => {
    const ok = await send({ id: 'x' }, {
      endpoint: 'https://example.invalid/v1',
      fetchImpl: () => Promise.resolve({ ok: false, status: 500 }),
    });
    assert.equal(ok, false);
    assert.equal(await send({ id: 'x' }, { endpoint: '' }), false);
  });
});
