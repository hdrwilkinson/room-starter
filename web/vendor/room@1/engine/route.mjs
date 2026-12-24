// Safe hash parsing and multi-room routing (#/<object>, #/<room>, #/<room>/<object>).
// Plain ES module with zero imports so Node tools can import it directly.

/**
 * Decodes the route after '#/' (or '#'). Malformed percent-escapes return null.
 * @param {string | null | undefined} hash
 * @returns {string | null}
 */
export function routeFromHash(hash) {
  const raw = (hash ?? '').replace(/^#\/?/, '');
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

/**
 * Decodes a flat page anchor (no leading slash). Malformed percent-escapes return null.
 * @param {string | null | undefined} hash
 * @returns {string | null}
 */
export function anchorFromHash(hash) {
  const raw = (hash ?? '').replace(/^#/, '');
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

/**
 * Parses a hash against an optional multi-room manifest.
 * - Single-room (no manifest): `#/bookshelf` -> `{ room: '', object: 'bookshelf' }`
 * - Multi-room: `#/kitchen` -> `{ room: 'kitchen', object: '' }`,
 *   `#/kitchen/island` -> `{ room: 'kitchen', object: 'island' }`
 * - Legacy fallback: if the first segment is not a known room id, treats it as an object in `fallbackRoom` (or `manifest.entry`).
 * @param {string | null | undefined} hash
 * @param {RoomManifest | null} [manifest]
 * @param {string} [fallbackRoom]
 * @returns {{ room: string, object: string } | null}
 */
export function parseRoute(hash, manifest = null, fallbackRoom = '') {
  const decoded = routeFromHash(hash);
  if (decoded === null) return null;
  const entry = fallbackRoom !== '' ? fallbackRoom : (manifest?.entry ?? '');
  if (decoded === '') return { room: entry, object: '' };
  if (!manifest || manifest.rooms.length === 0) {
    return { room: entry, object: decoded };
  }
  const slash = decoded.indexOf('/');
  const first = slash < 0 ? decoded : decoded.slice(0, slash);
  const rest = slash < 0 ? '' : decoded.slice(slash + 1);
  const isRoom = manifest.rooms.some(r => r.id === first);
  if (isRoom) return { room: first, object: rest };
  return { room: entry, object: decoded };
}

/**
 * Formats a room + optional object into a canonical hash URL.
 * @param {string} room
 * @param {string} [object]
 * @param {RoomManifest | null} [manifest]
 * @returns {string}
 */
export function formatRoute(room, object = '', manifest = null) {
  const multi = manifest !== null && manifest.rooms.length > 1;
  const isEntry = manifest !== null ? room === manifest.entry : true;
  if (!multi || (isEntry && room === '')) {
    return object !== '' ? `#/${encodeURIComponent(object)}` : '';
  }
  if (isEntry && object === '') return '';
  if (object !== '') {
    return isEntry
      ? `#/${encodeURIComponent(object)}`
      : `#/${encodeURIComponent(room)}/${encodeURIComponent(object)}`;
  }
  return `#/${encodeURIComponent(room)}`;
}

/**
 * Checks whether an object id (or `variantOf`) exists in `objects`.
 * @param {readonly { id: string, variantOf?: string }[]} objects
 * @param {string | null | undefined} id
 * @returns {boolean}
 */
export function knownRoute(objects, id) {
  return (
    typeof id === 'string' && id !== '' && objects.some(o => o.id === id || o.variantOf === id)
  );
}

/**
 * @param {{ key?: string | null, len: number } | null | undefined} here
 * @param {{ prevKey?: string | null, length: number } | null | undefined} now
 * @returns {boolean}
 */
export function pushedOver(here, now) {
  if (!here || !now) return false;
  if (now.prevKey !== undefined && here.key !== undefined && here.key !== null && here.key !== '') {
    return now.prevKey === here.key;
  }
  return now.length === here.len + 1;
}
