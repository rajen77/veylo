'use strict';

/**
 * Anonymous, opt-out usage statistics.
 *
 * Rules this module implements (see etc/telemetria.md):
 *  - Statistics are on by default; the first run explains this and how to
 *    turn them off, and the choice is stored locally.
 *  - Only the allowlisted fields below ever leave the machine.
 *  - Sending is fire-and-forget: it never blocks the app and never reports
 *    errors to the user. A failed request is silently discarded.
 *  - Opt-out environment variables take precedence over the stored choice and
 *    are re-evaluated on every start.
 *
 * PROHIBITED DATA — never collect, log or transmit any of the following:
 *  - File names, file paths, directory names
 *  - Command-line arguments and flag values
 *  - Environment variable names and values
 *  - Hostname, IP address, network information
 *  - Username, email address, or any personal identifiers
 *  - User-generated content (text, images, or any content within configurations)
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const APP_NAME = 'veylo';
const CONFIG_FILE = 'telemetry.conf';
const ID_FILE = 'telemetry_id';

// The maintainer's own collector. Never a third-party analytics service.
const DEFAULT_ENDPOINT = 'https://veylo.vserver.app/v1/usage';

const TIMEOUT_MS = 3_000;

/**
 * The complete set of fields that may be transmitted. Anything not listed here
 * must not be added to the payload.
 */
const ALLOWED_FIELDS = Object.freeze([
  'id', // random UUID, identifies an installation only
  'version', // application version
  'os', // operating system and version, e.g. "Ubuntu 26.04"
  'arch', // CPU architecture, e.g. "x64"
  'commands', // feature names only, never arguments or flag values
  'errors', // error categories only, never messages
  'session', // approximate session length bucket
  'owner', // constant "1" on the maintainer's own machines; identifies nobody
]);

// Opt-out signals. Any of these disables telemetry unconditionally.
const OPT_OUT_VARS = Object.freeze(['DO_NOT_TRACK', 'NO_ANALYTICS', 'VEYLO_NO_TELEMETRY']);

const FALSY = new Set(['', '0', 'false', 'no', 'off']);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Feature names are short identifiers; anything else is dropped.
const COMMAND_PATTERN = /^[a-z][a-z0-9:_-]{0,31}$/;

// Error messages are never transmitted, only a category from this fixed set.
const ERROR_CATEGORIES = Object.freeze([
  'NetworkError',
  'TimeoutError',
  'ParseError',
  'PermissionError',
  'MediaError',
  'UpdateError',
  'UnknownError',
]);

// Approximate session length; exact durations are not needed.
const SESSION_BUCKETS = Object.freeze([
  [60_000, 'under 1 minute'],
  [5 * 60_000, '1-5 minutes'],
  [30 * 60_000, '5-30 minutes'],
  [2 * 60 * 60_000, '30-120 minutes'],
]);
const SESSION_OVERFLOW = 'over 2 hours';

const PROMPT_TEXT = [
  '',
  'Veylo sends anonymous usage statistics to help improve the software.',
  '',
  '  Collected:      app version, operating system and version, architecture,',
  '                  which features you use (names only), error categories,',
  '                  an approximate session length and the approximate country',
  '                  derived from the connection by the collector.',
  '  Not collected:  file names or paths, command-line arguments, environment',
  '                  variables, hostname, precise IP address, username or email',
  '                  address, and anything you type into the app.',
  '',
  'We do not collect personal data. The statistics are anonymous and are used',
  'only to understand which features are worth maintaining.',
  '',
  'You can turn this off at any time:',
  '  - run Veylo with --disable-telemetry',
  '  - set VEYLO_NO_TELEMETRY=1, DO_NOT_TRACK=1 or NO_ANALYTICS=1',
  `  - edit ${configFile()}`,
  '',
].join('\n');

/** Directory holding the telemetry files; matches Electron's userData path. */
function configDir(env = process.env) {
  const base = env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(base, APP_NAME);
}

function configFile(dir = configDir()) {
  return path.join(dir, CONFIG_FILE);
}

function idFile(dir = configDir()) {
  return path.join(dir, ID_FILE);
}

/**
 * Returns the name of the first opt-out variable that is set to a truthy value,
 * or null when telemetry is not being opted out of.
 */
function optOutReason(env = process.env) {
  for (const name of OPT_OUT_VARS) {
    const value = env[name];
    if (value === undefined) continue;
    if (FALSY.has(String(value).trim().toLowerCase())) continue;
    return name;
  }
  return null;
}

/** Reads the stored choice: true, false, or null when no choice was recorded. */
function readConfig(file = configFile()) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
  const match = /^\s*enabled\s*=\s*(\S+)\s*$/im.exec(text);
  if (!match) return null;
  const value = match[1].toLowerCase();
  if (value === 'true' || value === '1' || value === 'yes') return true;
  if (value === 'false' || value === '0' || value === 'no') return false;
  return null;
}

function writeConfig(enabled, file = configFile()) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      [
        '# Veylo anonymous usage statistics.',
        '# Set enabled = false, or export VEYLO_NO_TELEMETRY=1, to opt out.',
        `enabled = ${enabled ? 'true' : 'false'}`,
        '',
      ].join('\n'),
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves the effective consent. Environment opt-outs win over the stored
 * choice, and an unset configuration means "enabled": statistics are on by
 * default and the user opts out.
 */
function resolveConsent({ env = process.env, config = null } = {}) {
  const variable = optOutReason(env);
  if (variable) return { enabled: false, source: 'environment', variable };
  if (config === true) return { enabled: true, source: 'config' };
  if (config === false) return { enabled: false, source: 'config' };
  return { enabled: true, source: 'default' };
}

/** Returns the installation UUID, generating and storing it on first use. */
function ensureId(dir = configDir()) {
  const file = idFile(dir);
  try {
    const existing = fs.readFileSync(file, 'utf8').trim();
    if (UUID_PATTERN.test(existing)) return existing;
  } catch {
    /* generate a new identifier below */
  }
  const id = crypto.randomUUID();
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, `${id}\n`, { mode: 0o600 });
  } catch {
    /* the identifier is still usable for this run */
  }
  return id;
}

function readOsRelease(file = '/etc/os-release') {
  try {
    const out = {};
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const match = /^([A-Z_]+)=(.*)$/.exec(line);
      if (match) out[match[1]] = match[2].replace(/^"|"$/g, '');
    }
    return out;
  } catch {
    return {};
  }
}

/** Human-readable platform, e.g. "Ubuntu 26.04". */
function describePlatform({ release = readOsRelease(), platform = process.platform } = {}) {
  const name = release.NAME || release.ID || platform;
  const version = release.VERSION_ID || release.VERSION || '';
  return version ? `${name} ${version}` : String(name);
}

/** Maps a duration to a coarse bucket; exact durations are not transmitted. */
function sessionBucket(ms) {
  if (!Number.isFinite(ms) || ms < 0) return null;
  for (const [limit, label] of SESSION_BUCKETS) {
    if (ms < limit) return label;
  }
  return SESSION_OVERFLOW;
}

/** Reduces an error to a category; the message itself is never used. */
function errorCategory(err) {
  const name = typeof err === 'string' ? err : (err && (err.name || err.type)) || '';
  return ERROR_CATEGORIES.includes(name) ? name : 'UnknownError';
}

/** Accepts a bare feature name; arguments and flag values are rejected. */
function commandName(value) {
  const name = String(value == null ? '' : value).trim().toLowerCase();
  return COMMAND_PATTERN.test(name) ? name : null;
}

/**
 * Builds the payload from the allowlist only. Every value is normalised so a
 * caller cannot smuggle free-form text into the request.
 */
function buildPayload({
  id = '',
  version = '',
  os: platform = '',
  arch = '',
  commands = [],
  errors = [],
  sessionMs = null,
  owner = false,
} = {}) {
  const payload = {
    id: String(id),
    version: String(version),
    os: String(platform),
    arch: String(arch),
  };

  const names = [...new Set(commands.map(commandName).filter(Boolean))].slice(0, 20);
  if (names.length) payload.commands = names.join(',');

  const categories = [...new Set(errors.map(errorCategory))].slice(0, 10);
  if (categories.length) payload.errors = categories.join(',');

  const bucket = sessionBucket(sessionMs);
  if (bucket) payload.session = bucket;

  // Set only by --telemetry-owner, so the maintainer can separate their own
  // test machines from real users. The value is constant, so it is not a
  // fingerprint.
  if (owner) payload.owner = '1';

  return payload;
}

/** One `key:value` pair per line, as required by the collector. */
function serialise(payload) {
  return `${Object.entries(payload).map(([key, value]) => `${key}:${value}`).join('\n')}\n`;
}

/**
 * Posts the payload. Never throws and never reports failure: telemetry must not
 * affect the application.
 */
async function send(payload, { endpoint, fetchImpl = fetch, timeoutMs = TIMEOUT_MS } = {}) {
  if (!endpoint) return false;
  try {
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'User-Agent': APP_NAME },
      body: serialise(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    return Boolean(response && response.ok);
  } catch {
    return false;
  }
}

/** Asks the user once, in an interactive terminal, and stores the answer. */
async function promptForConsent({ file = configFile(), input = process.stdin, output = process.stdout } = {}) {
  if (!input.isTTY || !output.isTTY) return null;
  output.write(PROMPT_TEXT);
  const answer = await new Promise((resolve) => {
    const readline = require('node:readline');
    const rl = readline.createInterface({ input, output });
    rl.question('Keep sending anonymous usage statistics? [Y/n] ', (value) => {
      rl.close();
      resolve(value);
    });
  });
  // Statistics are on by default, so only an explicit "no" turns them off.
  const enabled = !/^n(o)?$/i.test(String(answer).trim());
  writeConfig(enabled, file);
  output.write(enabled
    ? 'Thank you. You can turn this off at any time with --disable-telemetry.\n\n'
    : 'Telemetry stays off. You can enable it later with --enable-telemetry.\n\n');
  return enabled;
}

async function promptForConsentDialog({ file = configFile(), showMessageBox, t }) {
  if (typeof showMessageBox !== 'function' || typeof t !== 'function') return null;
  const result = await showMessageBox({
    type: 'question',
    title: t('dialogs.telemetry.title'),
    message: t('dialogs.telemetry.message'),
    detail: t('dialogs.telemetry.detail'),
    buttons: [t('dialogs.telemetry.disable'), t('dialogs.telemetry.keepEnabled')],
    defaultId: 1,
    cancelId: 0,
    noLink: true,
  });
  const enabled = result.response === 1;
  return { enabled, persisted: writeConfig(enabled, file) };
}

/**
 * Applies the --enable-telemetry / --disable-telemetry flags.
 *
 * @returns {boolean|null} the requested state, or null when neither flag is set
 */
function consentFromArgv(argv = process.argv.slice(1)) {
  const args = new Set(argv.map(String));
  if (args.has('--disable-telemetry') || args.has('--no-telemetry')) return false;
  if (args.has('--enable-telemetry')) return true;
  return null;
}

/**
 * True when the arguments mark this machine as the maintainer's own.
 *
 * @returns {boolean}
 */
function ownerFromArgv(argv = process.argv.slice(1)) {
  return argv.map(String).includes('--telemetry-owner');
}

/**
 * Collects feature usage for the lifetime of the process and flushes it once,
 * on shutdown.
 */
class Telemetry {
  constructor({
    dir = configDir(),
    version = '',
    endpoint = process.env.VEYLO_TELEMETRY_ENDPOINT || DEFAULT_ENDPOINT,
    env = process.env,
    fetchImpl = fetch,
    timeoutMs = TIMEOUT_MS,
    platform = describePlatform(),
    arch = process.arch,
    now = Date.now,
    owner = process.env.VEYLO_TELEMETRY_OWNER === '1',
  } = {}) {
    this.dir = dir;
    this.version = version;
    this.endpoint = endpoint;
    this.env = env;
    this.fetchImpl = fetchImpl;
    this.timeoutMs = timeoutMs;
    this.platform = platform;
    this.arch = arch;
    this.now = now;
    this.owner = owner;
    this.startedAt = now();
    this.commands = new Set();
    this.errors = new Set();
    this.consent = resolveConsent({ env, config: readConfig(configFile(dir)) });
  }

  get enabled() {
    return this.consent.enabled;
  }

  /** True once the user has made a choice, by prompt or by flag. */
  get decided() {
    return this.consent.source !== 'default';
  }

  /** Records the user's choice and persists it. */
  setEnabled(enabled) {
    const persisted = writeConfig(enabled, configFile(this.dir));
    this.consent = resolveConsent({ env: this.env, config: enabled });
    this.consent = { ...this.consent, persisted };
    return this.consent;
  }

  /** Records a feature name. Arguments and flag values are rejected. */
  recordCommand(name) {
    const clean = commandName(name);
    if (clean) this.commands.add(clean);
    return clean;
  }

  /** Marks this installation as the maintainer's own; see --telemetry-owner. */
  markOwner() {
    this.owner = true;
    return this.owner;
  }

  /** Records an error category. The message itself is discarded. */
  recordError(err) {
    const category = errorCategory(err);
    this.errors.add(category);
    return category;
  }

  payload() {
    return buildPayload({
      id: ensureId(this.dir),
      version: this.version,
      os: this.platform,
      arch: this.arch,
      commands: [...this.commands],
      errors: [...this.errors],
      sessionMs: this.now() - this.startedAt,
      owner: this.owner,
    });
  }

  /**
   * Sends the collected data without blocking the caller. Returns false when
   * nothing was sent, which is the case once the user opts out.
   */
  flush() {
    if (!this.enabled || !this.endpoint) return false;
    // Deliberately not awaited: telemetry must never delay shutdown.
    send(this.payload(), {
      endpoint: this.endpoint,
      fetchImpl: this.fetchImpl,
      timeoutMs: this.timeoutMs,
    }).catch(() => {});
    return true;
  }

  /**
   * Sends the collected data and resolves once the request has finished.
   *
   * `flush()` alone is not enough on the shutdown path: the process can exit
   * before the request leaves the machine, which silently loses the event.
   * Callers that are about to terminate should await this instead.
   *
   * @returns {Promise<boolean>} true when the collector accepted the payload
   */
  async flushAndWait() {
    if (!this.enabled || !this.endpoint) return false;
    return send(this.payload(), {
      endpoint: this.endpoint,
      fetchImpl: this.fetchImpl,
      timeoutMs: this.timeoutMs,
    });
  }
}

module.exports = {
  ALLOWED_FIELDS,
  APP_NAME,
  CONFIG_FILE,
  DEFAULT_ENDPOINT,
  ERROR_CATEGORIES,
  ID_FILE,
  OPT_OUT_VARS,
  PROMPT_TEXT,
  SESSION_OVERFLOW,
  TIMEOUT_MS,
  Telemetry,
  buildPayload,
  commandName,
  configDir,
  configFile,
  consentFromArgv,
  describePlatform,
  ensureId,
  errorCategory,
  idFile,
  optOutReason,
  ownerFromArgv,
  promptForConsent,
  promptForConsentDialog,
  readConfig,
  readOsRelease,
  resolveConsent,
  send,
  serialise,
  sessionBucket,
  writeConfig,
};
