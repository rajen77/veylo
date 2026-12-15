'use strict';

const { configFile } = require('./telemetry');

/**
 * Command-line help. Shared by the development launcher and the packaged
 * application, because the deb, snap and Flatpak builds start Electron
 * directly and never run scripts/launch.js.
 */
const HELP = `Veylo — streaming desktop client for Linux

Usage: veylo [options]

Options:
  --service <id>                 open the given service directly
  --enable-telemetry             send anonymous usage statistics (default)
  --disable-telemetry            do not send any usage statistics
  --telemetry-owner              mark this machine as your own (maintainers)
  --disable-hardware-acceleration
                                 decode video in software
  --force-hardware-acceleration  ignore the driver blocklist and keep GPU compositing
  --veylo-diagnostics            verbose logging and GPU report
  -h, --help                     show this help

Telemetry is on by default and only ever sends anonymous data: the app
version, operating system and version, architecture, the names of the features
you use, error categories, an approximate session length and the approximate
country derived from your connection by the collector. It never sends file
names or paths, command-line arguments, environment variables, hostname,
precise IP address, username or email address, or anything you type into the app.

Turn it off at any time with --disable-telemetry, by setting
VEYLO_NO_TELEMETRY=1 (or DO_NOT_TRACK=1 / NO_ANALYTICS=1), or by editing
${configFile()}

--telemetry-owner only affects the maintainer's dashboard: it lets your own
machines be excluded from the public totals. It identifies nobody.
`;

/** True when the arguments ask for help. */
function wantsHelp(argv = process.argv.slice(1)) {
  return argv.map(String).some((arg) => arg === '--help' || arg === '-h');
}

module.exports = { HELP, wantsHelp };
