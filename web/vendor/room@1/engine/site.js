// Site identity, storage key prefixing, and page titles read from ROOM.site / ROOMS.site.
// Zero personal or brand defaults live here (white-label rule).

/** @returns {SiteConfig} */
export function siteConfig() {
  if (typeof window === 'undefined') return {};
  return window.ROOM?.site ?? window.ROOMS?.site ?? {};
}

/** @returns {LocationConfig} */
export function locationConfig() {
  const loc =
    typeof window !== 'undefined' ? (window.ROOM?.location ?? window.ROOMS?.location) : undefined;
  if (loc) return loc;
  return { slug: 'home', name: 'Studio', lat: 0, lon: 0, tz: 'UTC' };
}

/** @returns {string} */
export function storagePrefix() {
  const raw = siteConfig().storage;
  return typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : 'room';
}

const migrated = new Set();

/**
 * Returns a prefixed storage key (`<storage>:<name>`) and performs a one-time copy from any
 * configured `oldStorage` prefixes without overwriting an existing key.
 * @param {string} name
 * @returns {string}
 */
export function storeKey(name) {
  const prefix = storagePrefix();
  const key = `${prefix}:${name}`;
  const olds = siteConfig().oldStorage;
  if (!migrated.has(key) && Array.isArray(olds) && olds.length > 0) {
    migrated.add(key);
    try {
      if (typeof globalThis.localStorage === 'undefined') return key;
      if (globalThis.localStorage.getItem(key) === null) {
        for (const oldPrefix of olds) {
          const oldKey = `${oldPrefix}:${name}`;
          const val = globalThis.localStorage.getItem(oldKey);
          if (val !== null) {
            globalThis.localStorage.setItem(key, val);
            globalThis.localStorage.removeItem(oldKey);
            break;
          }
        }
      }
    } catch {
      // Blocked storage in private browsing: ignore cleanly.
    }
  }
  return key;
}

/** @returns {{ owner: string, first: string, nameShort: string, title: string, url: string, domain: string }} */
export function siteIdentity() {
  const s = siteConfig();
  const owner = s.owner ?? s.name ?? 'Studio';
  const words = owner.trim().split(/\s+/);
  const first = s.first ?? words[0] ?? 'Studio';
  const last = words.length > 1 ? (words.at(-1) ?? '') : '';
  const nameShort = last !== '' ? `${first} ${last.charAt(0)}.` : first;
  const title = s.title ?? s.roomName ?? owner;
  const url =
    s.url ?? (typeof globalThis.location !== 'undefined' ? globalThis.location.origin : '');
  let domain = s.domain ?? '';
  if (domain === '' && url !== '') {
    try {
      domain = new URL(url).host;
    } catch {
      domain = '';
    }
  }
  return { owner, first, nameShort, title, url, domain };
}

/**
 * @param {string} pageTitle
 * @returns {string}
 */
export function ownedTitle(pageTitle) {
  const base = siteIdentity().title;
  return pageTitle !== '' ? `${pageTitle} · ${base}` : base;
}

/**
 * @param {string} pageTitle
 * @returns {string}
 */
export function unownedTitle(pageTitle) {
  return pageTitle !== '' ? pageTitle : siteIdentity().title;
}
