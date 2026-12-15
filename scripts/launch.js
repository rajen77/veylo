#!/usr/bin/env node
'use strict';

// Pass sandbox flags before Chromium starts its zygote.

const path = require('node:path');
const { spawn } = require('node:child_process');

const projectRoot = path.join(__dirname, '..');
const { shouldDisableSandbox } = require(path.join(projectRoot, 'src', 'sandbox.js'));
const {
  consentFromArgv,
  ownerFromArgv,
  promptForConsent,
  readConfig,
  resolveConsent,
  writeConfig,
} = require(path.join(projectRoot, 'src', 'telemetry.js'));
const { HELP, wantsHelp } = require(path.join(projectRoot, 'src', 'help.js'));

function resolveElectronBinary() {
  try {
    const binary = require('electron');
    if (typeof binary === 'string') return binary;
  } catch {
    /* fall through to the explicit path below */
  }
  return path.join(projectRoot, 'node_modules', 'electron', 'dist', 'electron');
}

// The first run notifies once, and only when a terminal is attached.
async function settleTelemetryConsent(userArgs) {
  const requested = consentFromArgv(userArgs);
  if (requested !== null) {
    if (!writeConfig(requested)) {
      process.stderr.write('[launcher] Telemetry preference could not be saved; applying it for this run.\n');
    }
    return requested;
  }
  const { source } = resolveConsent({ config: readConfig() });
  if (source !== 'default') return null;
  try {
    return await promptForConsent();
  } catch {
    // A failed prompt must never stop the application from starting.
  }
  return null;
}

async function main() {
  const userArgs = process.argv.slice(2);
  if (wantsHelp(userArgs)) {
    process.stdout.write(HELP);
    return;
  }

  const consentDecision = await settleTelemetryConsent(userArgs);

  // --telemetry-owner is consumed before Electron starts, so pass the decision
  // on through the environment instead of the argument list.
  const env = { ...process.env };
  if (ownerFromArgv(userArgs)) env.VEYLO_TELEMETRY_OWNER = '1';

  const binary = resolveElectronBinary();
  const electronFlags = [];

  const sandbox = shouldDisableSandbox({ electronBinary: binary });
  if (sandbox.disable) {
    // The zygote also fails when the sandbox is unavailable.
    electronFlags.push('--no-sandbox', '--no-zygote');
    process.stderr.write(
      `[launcher] Chromium process sandbox is unavailable (${sandbox.reason}); starting without it.\n`,
    );
    if (sandbox.helper) {
      process.stderr.write(
        `[launcher] To re-enable it: sudo chown root:root ${sandbox.helper} && sudo chmod 4755 ${sandbox.helper}\n`,
      );
    }
  }

  const consentFlag = consentDecision === true
    ? '--enable-telemetry'
    : consentDecision === false
      ? '--disable-telemetry'
      : null;
  const child = spawn(binary, [
    ...electronFlags,
    projectRoot,
    ...userArgs,
    ...(consentFlag && consentFromArgv(userArgs) === null ? [consentFlag] : []),
  ], {
    stdio: 'inherit',
    env,
  });

  child.on('close', (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    else process.exit(code ?? 0);
  });

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => child.kill(signal));
  }
}

main();
