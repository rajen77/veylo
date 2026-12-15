'use strict';

const { allowedHostSuffixes } = require('./services');

const INTERNAL_SCHEMES = new Set(['devtools:', 'chrome:', 'chrome-extension:', 'blob:', 'data:', 'about:']);
const SECURE_NETWORK_PROTOCOLS = new Set(['https:', 'wss:']);

function hostMatches(hostname, suffixes) {
  const host = String(hostname || '').toLowerCase();
  return suffixes.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

function isAllowed(url, service) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (INTERNAL_SCHEMES.has(parsed.protocol)) return true;
  // Never downgrade streaming navigation to HTTP.
  if (!SECURE_NETWORK_PROTOCOLS.has(parsed.protocol)) return false;
  return hostMatches(parsed.hostname, allowedHostSuffixes(service));
}

/**
 * Some services redirect to an http:// URL on their own host before serving the
 * page over https. Instead of blocking that navigation, send it to the secure
 * variant of the same address.
 */
function upgradeToHttps(url, service) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:') return null;
  if (!hostMatches(parsed.hostname, allowedHostSuffixes(service))) return null;
  parsed.protocol = 'https:';
  return parsed.toString();
}

function isExternal(url, service) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  const external = service && service.externalHostSuffixes
    ? hostMatches(parsed.hostname, service.externalHostSuffixes)
    : false;
  return external || !isAllowed(url, service);
}

// Restrict permissions to those needed for playback.
const ALLOWED_PERMISSIONS = new Set([
  'fullscreen',
  'protected-media-identifier',
  'clipboard-sanitized-write',
]);

function isPermissionAllowed(permission) {
  return ALLOWED_PERMISSIONS.has(permission);
}

function applyPermissionPolicy(session) {
  session.setPermissionRequestHandler((_contents, permission, callback) => callback(isPermissionAllowed(permission)));
  session.setPermissionCheckHandler((_contents, permission) => isPermissionAllowed(permission));
}

function applyRequestPolicy(session) {
  session.webRequest.onBeforeRequest((details, callback) => {
    let parsed;
    try {
      parsed = new URL(details.url);
    } catch {
      callback({ cancel: true });
      return;
    }
    const allowedProtocol = INTERNAL_SCHEMES.has(parsed.protocol) ||
      SECURE_NETWORK_PROTOCOLS.has(parsed.protocol);
    callback({ cancel: !allowedProtocol });
  });
}

module.exports = {
  isAllowed,
  upgradeToHttps,
  isExternal,
  hostMatches,
  isPermissionAllowed,
  applyPermissionPolicy,
  applyRequestPolicy,
};
