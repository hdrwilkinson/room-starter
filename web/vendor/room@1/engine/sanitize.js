// Zero-dependency sanitization, prototype-pollution, URL, image-path, collection-slug, and
// archive-path safety primitives shared across `engine/`, `parts/` (via `room/api.js`),
// `tools/`, `platform/`, and Studio.

const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const BUILTIN_COLLECTIONS = new Set([
  'cv',
  'library',
  'writing',
  'whiteboard',
  'projects',
  'quotes',
]);

const SLUG_RE = /^[a-z][a-z0-9-]{0,39}$/;
const CUSTOM_COLLECTION_RE = /^custom:([a-z][a-z0-9-]{0,39})$/;

/**
 * Returns `true` when `v` is a non-null, non-array plain object.
 * @param {unknown} v
 * @returns {v is Record<string, unknown>}
 */
function isPlainRecord(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Strips C0/C1 control chars (preserving `\n`/`\r`/`\t`), bidi/zero-width overrides,
 * variation selectors (`U+FE00..U+FE0F`, `U+E0100..U+E01EF`), and Unicode Tags
 * (`U+E0000..U+E007F`) by exact Unicode scalar value.
 * @param {string} str
 * @returns {string}
 */
function stripInvisibleAndControls(str) {
  let out = '';
  for (const ch of str) {
    const cp = ch.codePointAt(0) ?? 0;
    if (
      cp <= 0x08 ||
      cp === 0x0b ||
      cp === 0x0c ||
      (cp >= 0x0e && cp <= 0x1f) ||
      (cp >= 0x7f && cp <= 0x9f) ||
      cp === 0x061c ||
      (cp >= 0x200b && cp <= 0x200f) ||
      (cp >= 0x202a && cp <= 0x202e) ||
      (cp >= 0x2060 && cp <= 0x2069) ||
      (cp >= 0xfe00 && cp <= 0xfe0f) ||
      cp === 0xfeff ||
      (cp >= 0xe0000 && cp <= 0xe007f) ||
      (cp >= 0xe0100 && cp <= 0xe01ef)
    ) {
      continue;
    }
    out += ch;
  }
  return out;
}

/**
 * Validates that a module/recipe path is a safe same-origin relative path (`./`, `/parts/`,
 * `/vendor/`, `/cdn/cdn-public/`, `/engine/`, or plain relative path without scheme, `//`, `\`,
 * NUL, or `..` traversal). Rejects external URLs, `data:`, `blob:`, `file:`, and `javascript:`.
 * @param {unknown} raw
 * @returns {string | null}
 */
export function isSafeModulePath(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  if (
    trimmed.includes('..') ||
    trimmed.includes('\\') ||
    trimmed.includes('\0') ||
    trimmed.startsWith('//') ||
    /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
  ) {
    return null;
  }
  if (trimmed.startsWith('/')) {
    const okPrefix =
      trimmed.startsWith('/parts/') ||
      trimmed.startsWith('/vendor/') ||
      trimmed.startsWith('/cdn/cdn-public/') ||
      trimmed.startsWith('/engine/');
    if (!okPrefix) return null;
  }
  return trimmed;
}

// eslint-disable-next-line no-control-regex -- intentional security rejection of ASCII control bytes in URLs
const ASCII_CONTROL_RE = /[\u0000-\u001F\u007F]/;

const WINDOWS_RESERVED_RE = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;

/**
 * Thrown whenever archive creation or extraction detects path traversal, illegal characters,
 * Windows reserved device names, duplicate entries, or zip-bomb inflation ceilings.
 */
export class ArchiveSecurityError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = 'ArchiveSecurityError';
  }
}

/**
 * Normalizes untrusted text with NFKC and strips invisible bidi/zero-width characters,
 * Unicode Tags (`U+E0000..U+E007F`), variation selectors, and control characters.
 * @param {unknown} raw
 * @param {number} [maxLen]
 * @param {{ multiline?: boolean }} [opts]
 * @returns {string}
 */
export function sanitizeText(raw, maxLen, opts = {}) {
  if (typeof raw !== 'string') return '';
  let s = stripInvisibleAndControls(raw.normalize('NFKC'));
  if (opts.multiline === true) {
    s = s.replaceAll('\r\n', '\n').replaceAll('\r', '\n');
  } else {
    s = s
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  if (typeof maxLen === 'number' && maxLen > 0 && s.length > maxLen) {
    s = s.slice(0, maxLen);
  }
  return s;
}

/**
 * Returns `true` when `key` is a non-reserved object property name (not `__proto__`,
 * `constructor`, or `prototype`).
 * @param {unknown} key
 * @returns {boolean}
 */
export function isSafeKey(key) {
  return typeof key === 'string' && key !== '' && !RESERVED_KEYS.has(key);
}

/**
 * Throws a `TypeError` if `key` is a reserved prototype-pollution property name.
 * @param {string} key
 */
export function assertSafeKey(key) {
  if (!isSafeKey(key)) {
    throw new TypeError(`Disallowed object key "${key}"`);
  }
}

/**
 * Recursively clones plain JSON data while dropping `__proto__`, `constructor`, and `prototype`
 * keys and enforcing a nesting depth limit.
 * @param {unknown} val
 * @param {number} [maxDepth]
 * @param {number} [depth]
 * @returns {unknown}
 */
export function stripUnsafeKeys(val, maxDepth = 12, depth = 0) {
  if (depth > maxDepth) {
    throw new RangeError(`JSON nesting depth exceeds ${maxDepth}`);
  }
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) {
    return val.map(item => stripUnsafeKeys(item, maxDepth, depth + 1));
  }
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [k, v] of Object.entries(val)) {
    if (!isSafeKey(k)) continue;
    out[k] = stripUnsafeKeys(v, maxDepth, depth + 1);
  }
  return out;
}

/**
 * Validates that a link URL uses an allowlisted safe scheme (`https:`, `http:`, `mailto:`) or a
 * strict same-origin relative path (`/` not followed by `/` or `\`, `./`, or `#`).
 * Rejects `javascript:`, `data:`, `vbscript:`, protocol-relative `//`, `/\`, ASCII control chars,
 * and embedded credentials (`https://user:pass@host`).
 * @param {unknown} raw
 * @returns {string | null}
 */
export function safeHref(raw) {
  if (typeof raw !== 'string') return null;
  if (ASCII_CONTROL_RE.test(raw)) return null;
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  if (/^\/(?![/\\])/.test(trimmed) || trimmed.startsWith('./') || trimmed.startsWith('#')) {
    if (trimmed.includes('\\')) return null;
    return trimmed;
  }
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return null;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (
    parsed.protocol !== 'https:' &&
    parsed.protocol !== 'http:' &&
    parsed.protocol !== 'mailto:'
  ) {
    return null;
  }
  if (parsed.username !== '' || parsed.password !== '') return null;
  return trimmed;
}

/**
 * Validates that an image `src` for a room panel is a safe relative raster asset path (no `svg`,
 * no `data:`, no `javascript:`, no external origins, no traversal).
 * @param {unknown} raw
 * @param {{ allowBlob?: boolean }} [opts]
 * @returns {string | null}
 */
export function isSafeImagePath(raw, opts = {}) {
  if (typeof raw !== 'string') return null;
  if (ASCII_CONTROL_RE.test(raw)) return null;
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  if (opts.allowBlob === true && trimmed.startsWith('blob:')) return trimmed;
  if (
    trimmed.includes('..') ||
    trimmed.includes('\\') ||
    trimmed.includes(':') ||
    trimmed.startsWith('//')
  ) {
    return null;
  }
  const cleanPath = trimmed.split(/[?#]/)[0]?.toLowerCase() ?? '';
  if (cleanPath.endsWith('.svg') || cleanPath.endsWith('.svgz') || cleanPath.endsWith('.html')) {
    return null;
  }
  if (!/^(?:\.\/|\/(?![/\\])|[a-z0-9_-]+\/)/i.test(trimmed)) return null;
  return trimmed;
}

/**
 * Validates a collection slug (`cv`, `library`, `writing`, `whiteboard`, `projects`, `quotes`,
 * `custom:<slug>`, or generic lowercase kebab `<slug>`).
 * @param {unknown} slug
 * @returns {boolean}
 */
export function isValidCollectionSlug(slug) {
  if (typeof slug !== 'string') return false;
  return BUILTIN_COLLECTIONS.has(slug) || CUSTOM_COLLECTION_RE.test(slug) || SLUG_RE.test(slug);
}

/**
 * Maps a validated collection slug (`custom:vinyl-log` or `library`) to a cross-platform
 * Windows-safe JSON filename (`custom--vinyl-log.json` or `library.json`, zero colons).
 * @param {string} slug
 * @returns {string}
 */
export function safeCollectionFile(slug) {
  if (typeof slug !== 'string') {
    throw new RangeError('Collection slug must be a string');
  }
  const customMatch = CUSTOM_COLLECTION_RE.exec(slug);
  if (customMatch !== null) {
    return `custom--${customMatch[1]}.json`;
  }
  if (BUILTIN_COLLECTIONS.has(slug) || SLUG_RE.test(slug)) {
    return `${slug}.json`;
  }
  throw new RangeError(`Invalid collection slug "${slug}"`);
}

/**
 * Validates that a ZIP archive entry path is relative, traversal-free, cross-platform safe
 * (no `..`, leading `/`, `\`, `:`, NUL/control bytes, Windows reserved names, or > 240 bytes).
 * @param {string} rawPath
 * @returns {string}
 */
export function assertSafeArchivePath(rawPath) {
  if (typeof rawPath !== 'string' || rawPath.length === 0) {
    throw new ArchiveSecurityError('Archive entry path must be a non-empty string');
  }
  if (ASCII_CONTROL_RE.test(rawPath)) {
    throw new ArchiveSecurityError(`Archive entry path contains control characters: "${rawPath}"`);
  }
  if (rawPath.startsWith('/') || rawPath.includes('\\') || rawPath.includes(':')) {
    throw new ArchiveSecurityError(
      `Archive entry path contains forbidden characters: "${rawPath}"`,
    );
  }
  const byteLen = new TextEncoder().encode(rawPath).length;
  if (byteLen > 240) {
    throw new ArchiveSecurityError(`Archive entry path exceeds 240 bytes (${byteLen})`);
  }
  const segments = rawPath.split('/');
  for (const seg of segments) {
    if (seg === '' || seg === '.' || seg === '..') {
      throw new ArchiveSecurityError(`Archive entry path contains unsafe segment: "${rawPath}"`);
    }
    if (WINDOWS_RESERVED_RE.test(seg)) {
      throw new ArchiveSecurityError(
        `Archive entry path uses Windows reserved device name: "${rawPath}"`,
      );
    }
  }
  return rawPath;
}

const BLOCKED_INTERNAL_SUFFIXES = [
  '.local',
  '.internal',
  '.localhost',
  '.home.arpa',
  '.lan',
  '.localdomain',
];

/**
 * Parses a canonical dotted-quad IPv4 string into an unsigned 32-bit integer, or `null`.
 * @param {string} host
 * @returns {number | null}
 */
function parseIpv4Uint32(host) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (m === null) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  const c = Number(m[3]);
  const d = Number(m[4]);
  if (a > 255 || b > 255 || c > 255 || d > 255) return null;
  return ((a << 24) | (b << 16) | (c << 8) | d) >>> 0;
}

/**
 * Returns `true` when an unsigned 32-bit IPv4 address falls inside any non-public, loopback,
 * CGNAT (`100.64.0.0/10`), link-local/cloud-metadata (`169.254.0.0/16`), RFC1918, benchmark,
 * multicast, or reserved CIDR block.
 * @param {number} ip
 * @returns {boolean}
 */
function isBlockedIpv4(ip) {
  const first = ip >>> 24;
  if (first === 0 || first === 10 || first === 127) return true; // 0.0.0.0/8, 10.0.0.0/8, 127.0.0.0/8
  if (ip >>> 22 === ((100 << 2) | 1)) return true; // 100.64.0.0/10 (CGNAT / Tailscale / cloud metadata)
  if (ip >>> 16 === 0xa9fe) return true; // 169.254.0.0/16 (link-local & AWS/GCP/Azure metadata)
  if (ip >>> 20 === 0xac1) return true; // 172.16.0.0/12
  if (ip >>> 16 === 0xc0a8) return true; // 192.168.0.0/16
  if (ip >>> 8 === 0xc00000) return true; // 192.0.0.0/24
  if (ip >>> 17 === ((198 << 9) | (18 << 1))) return true; // 198.18.0.0/15
  if (first >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved/broadcast
  return false;
}

/**
 * Parses one colon-separated side of an IPv6 address into 16-bit numeric groups.
 * @param {string} side
 * @returns {number[] | null}
 */
function parseIpv6Groups(side) {
  if (side === '') return [];
  const tokens = side.split(':');
  /** @type {number[]} */
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i] ?? '';
    if (tok.includes('.')) {
      if (i !== tokens.length - 1) return null;
      const v4 = parseIpv4Uint32(tok);
      if (v4 === null) return null;
      out.push((v4 >>> 16) & 0xffff, v4 & 0xffff);
    } else {
      if (!/^[0-9a-f]{1,4}$/i.test(tok)) return null;
      out.push(Number.parseInt(tok, 16));
    }
  }
  return out;
}

/**
 * Parses a bracketed or unbracketed IPv6 literal into a 128-bit `BigInt`, or `null`.
 * Handles `::` zero compression and trailing IPv4 dotted-quad syntax.
 * @param {string} rawHost
 * @returns {bigint | null}
 */
function parseIpv6BigInt(rawHost) {
  const inner = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;
  if (!inner.includes(':')) return null;
  const zoneIdx = inner.indexOf('%');
  const addr = zoneIdx >= 0 ? inner.slice(0, zoneIdx) : inner;
  const parts = addr.split('::');
  if (parts.length > 2) return null;

  const left = parseIpv6Groups(parts[0] ?? '');
  const right = parts.length === 2 ? parseIpv6Groups(parts[1] ?? '') : [];
  if (left === null || right === null) return null;
  let groups;
  if (parts.length === 2) {
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    groups = [...left, ...Array.from({ length: missing }, () => 0), ...right];
  } else {
    if (left.length !== 8) return null;
    groups = left;
  }

  let acc = 0n;
  for (const g of groups) {
    acc = (acc << 16n) | BigInt(g);
  }
  return acc;
}

/**
 * Returns `true` when a 128-bit IPv6 address is loopback, unspecified, ULA, link-local,
 * multicast, or embeds a blocked IPv4 address via `::ffff:0:0/96`, `64:ff9b::/96`, or `::/96`.
 * @param {bigint} v6
 * @returns {boolean}
 */
function isBlockedIpv6(v6) {
  if (v6 === 0n || v6 === 1n) return true; // :: and ::1
  if (v6 >> 121n === 0x7en) return true; // fc00::/7 (ULA)
  if (v6 >> 118n === 0x3fan) return true; // fe80::/10 (link-local)
  if (v6 >> 118n === 0x3fbn) return true; // fec0::/10 (deprecated site-local)
  if (v6 >> 120n === 0xffn) return true; // ff00::/8 (multicast)
  const prefix96 = v6 >> 32n;
  // Unpack IPv4-mapped (::ffff:0:0/96), NAT64 (64:ff9b::/96), and IPv4-compatible (::/96)
  if (prefix96 === 0xffffn || prefix96 === 0x0064ff9b0000000000000000n || prefix96 === 0n) {
    const low32 = Number(v6 & 0xffffffffn);
    if (isBlockedIpv4(low32)) return true;
  }
  return false;
}

/**
 * Validates that a connector or endpoint URL is a safe public HTTPS origin (or optional local dev
 * `localhost`/`127.0.0.1` HTTP when `allowLocalDev` is true). Rejects wildcards, control chars,
 * embedded credentials, non-HTTPS remote schemes, single-label/internal domains, and all
 * private/CGNAT/loopback/link-local/metadata IPv4 and IPv6 addresses (including decimal/hex/mapped).
 * @param {unknown} rawUrl
 * @param {{ allowLocalDev?: boolean, field?: string }} [opts]
 * @returns {{ ok: true, origin: string, url: URL } | { ok: false, error: string }}
 */
export function validateSafeHttpsUrl(rawUrl, opts = {}) {
  const field = opts.field ?? 'url';
  const allowLocalDev = opts.allowLocalDev === true;
  if (typeof rawUrl !== 'string' || rawUrl.trim() === '') {
    return { ok: false, error: `${field} must be a non-empty HTTPS URL` };
  }
  if (ASCII_CONTROL_RE.test(rawUrl)) {
    return { ok: false, error: `${field} contains control characters` };
  }
  const trimmed = rawUrl.trim();
  if (trimmed.includes('*')) {
    return { ok: false, error: `${field} must not contain wildcards ("*")` };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: `${field} is not a valid URL ("${trimmed}")` };
  }
  if (parsed.username !== '' || parsed.password !== '') {
    return { ok: false, error: `${field} must not contain embedded credentials` };
  }
  const rawHost = parsed.hostname.toLowerCase().replace(/\.$/, '');
  const isLocalHost =
    parsed.protocol === 'http:' && (rawHost === '127.0.0.1' || rawHost === 'localhost');
  if (allowLocalDev && isLocalHost) {
    return { ok: true, origin: parsed.origin, url: parsed };
  }
  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: `${field} must use HTTPS (got "${parsed.protocol}")`,
    };
  }
  if (rawHost === '' || rawHost === 'localhost') {
    return { ok: false, error: `${field} cannot target localhost or empty host` };
  }
  if (rawHost.startsWith('[') || rawHost.includes(':')) {
    const v6 = parseIpv6BigInt(rawHost);
    if (v6 === null || isBlockedIpv6(v6)) {
      return { ok: false, error: `${field} targets a blocked or private IPv6 address` };
    }
    return { ok: true, origin: parsed.origin, url: parsed };
  }
  const v4 = parseIpv4Uint32(rawHost);
  if (v4 !== null) {
    if (isBlockedIpv4(v4)) {
      return { ok: false, error: `${field} targets a blocked or private IPv4 address` };
    }
    return { ok: true, origin: parsed.origin, url: parsed };
  }
  if (!rawHost.includes('.')) {
    return { ok: false, error: `${field} cannot target a single-label internal hostname` };
  }
  for (const suffix of BLOCKED_INTERNAL_SUFFIXES) {
    if (rawHost.endsWith(suffix)) {
      return { ok: false, error: `${field} cannot target internal domain "${suffix}"` };
    }
  }
  return { ok: true, origin: parsed.origin, url: parsed };
}

/**
 * Validates and extracts exact allowlisted origins from `site.connectors` (`booking`, `pulse`,
 * `backend`) for strict `connect-src` CSP scoping. Rejects unknown connector keys (such as
 * browser-side `webhooks`), wildcards, credentials, non-HTTPS remote URLs, and private/SSRF IPs.
 * @param {unknown} connectors
 * @param {{ allowLocalDev?: boolean }} [opts]
 * @returns {{ origins: string[], errors: string[] }}
 */
export function extractConnectorOrigins(connectors, opts = {}) {
  const allowLocalDev = opts.allowLocalDev ?? true;
  /** @type {Set<string>} */
  const origins = new Set();
  /** @type {string[]} */
  const errors = [];
  if (connectors === undefined || connectors === null) return { origins: [], errors: [] };
  if (!isPlainRecord(connectors)) {
    return { origins: [], errors: ['site.connectors must be an object'] };
  }
  const allowedKeys = new Set(['booking', 'pulse', 'backend']);
  for (const key of Object.keys(connectors)) {
    if (!allowedKeys.has(key)) {
      errors.push(`site.connectors.${key} is not an allowed browser connector`);
    }
  }

  /**
   * @param {string} field
   * @param {unknown} rawUrl
   */
  const addEndpoint = (field, rawUrl) => {
    const res = validateSafeHttpsUrl(rawUrl, { allowLocalDev, field });
    if (!res.ok) {
      errors.push(res.error);
      return;
    }
    origins.add(res.origin);
  };

  const booking = connectors['booking'];
  if (booking !== undefined) {
    if (!isPlainRecord(booking)) {
      errors.push('site.connectors.booking must be an object');
    } else if (booking['adapter'] === 'http-booking-v1') {
      addEndpoint('site.connectors.booking.endpoint', booking['endpoint']);
    } else if (booking['adapter'] !== 'link') {
      errors.push('site.connectors.booking.adapter must be "link" or "http-booking-v1"');
    }
  }

  const pulse = connectors['pulse'];
  if (pulse !== undefined) {
    if (!isPlainRecord(pulse)) {
      errors.push('site.connectors.pulse must be an object');
    } else if (pulse['adapter'] === 'room-pulse-v1') {
      addEndpoint('site.connectors.pulse.endpoint', pulse['endpoint']);
    } else {
      errors.push('site.connectors.pulse.adapter must be "room-pulse-v1"');
    }
  }

  const backend = connectors['backend'];
  if (backend !== undefined) {
    if (!isPlainRecord(backend)) {
      errors.push('site.connectors.backend must be an object');
    } else if (backend['adapter'] === 'room-backend-v1') {
      addEndpoint('site.connectors.backend.endpoint', backend['endpoint']);
    } else {
      errors.push('site.connectors.backend.adapter must be "room-backend-v1"');
    }
  }

  return { origins: [...origins].toSorted(), errors };
}
