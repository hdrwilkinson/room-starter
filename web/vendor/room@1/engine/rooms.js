// Multi-room manifest discovery and lazy per-room JSON + baked-fits loading,
// with seamless backwards compatibility for single-room `window.ROOM` sites.

/**
 * @param {unknown} v
 * @returns {v is Record<string, unknown>}
 */
function isRecord(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * @param {unknown} v
 * @returns {v is RoomManifest}
 */
function isRoomManifest(v) {
  return isRecord(v) && typeof v['entry'] === 'string' && Array.isArray(v['rooms']);
}

/**
 * @param {unknown} v
 * @returns {v is RoomData}
 */
function isRoomData(v) {
  return isRecord(v) && isRecord(v['size']) && Array.isArray(v['objects']);
}

/**
 * @param {unknown} v
 * @returns {v is import('./bake.js').BakedFile}
 */
function isBakedFile(v) {
  return (
    isRecord(v) &&
    typeof v['v'] === 'number' &&
    typeof v['algo'] === 'string' &&
    typeof v['room'] === 'string' &&
    isRecord(v['objects'])
  );
}

/**
 * Resolves a relative path against the site root (supports per-room subpages like `/gallery/`).
 * @param {string} rel
 * @returns {string}
 */
export function siteAssetUrl(rel) {
  if (/^(\/|\.\.\/|https?:\/\/|data:|blob:)/.test(rel)) return rel;
  const clean = rel.replace(/^\.\//, '');
  const baseAttr =
    typeof document !== 'undefined' ? document.documentElement.getAttribute('data-root') : null;
  const prefix = baseAttr !== null && baseAttr !== '' ? baseAttr : './';
  return prefix.endsWith('/') ? `${prefix}${clean}` : `${prefix}/${clean}`;
}

/**
 * Loads the multi-room manifest (`window.ROOMS` or `rooms/index.json`), or wraps single-room
 * `window.ROOM` into a synthetic 1-room manifest.
 * @returns {Promise<RoomManifest | null>}
 */
export async function loadManifest() {
  if (typeof window !== 'undefined' && window.ROOMS) {
    return window.ROOMS;
  }
  if (typeof window !== 'undefined' && window.ROOM) {
    const r = window.ROOM;
    const id = r.id ?? 'main';
    return {
      entry: id,
      rooms: [{ id, title: r.title ?? r.site?.roomName ?? 'Room', file: '' }],
      ...(r.site ? { site: r.site } : {}),
      ...(r.location ? { location: r.location } : {}),
      ...(r.partBase !== undefined ? { partBase: r.partBase } : {}),
      ...(r.partMap ? { partMap: r.partMap } : {}),
      ...(r.partRecipes ? { partRecipes: r.partRecipes } : {}),
      ...(r.partPresets ? { partPresets: r.partPresets } : {}),
    };
  }
  try {
    const res = await fetch(siteAssetUrl('rooms/index.json'));
    if (!res.ok) return null;
    /** @type {unknown} */
    const json = await res.json();
    if (isRoomManifest(json)) {
      if (typeof window !== 'undefined') window.ROOMS = json;
      return json;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Loads a single room's JSON definition and optional lazy `baked-fits/<slug>.js` module.
 * Secondary rooms incur zero network requests until entered.
 * @param {string} slug
 * @param {RoomManifest} manifest
 * @returns {Promise<{ room: RoomData, entry: RoomManifestEntry, bakedFits: import('./bake.js').BakedFile | null }>}
 */
export async function loadRoom(slug, manifest) {
  const entry = manifest.rooms.find(r => r.id === slug) ?? manifest.rooms[0];
  if (!entry) throw new Error(`Room "${slug}" not found in manifest`);

  /** @type {RoomData} */
  let room;
  if (entry.file === '' && typeof window !== 'undefined' && window.ROOM) {
    room = window.ROOM;
  } else {
    const res = await fetch(siteAssetUrl(entry.file));
    if (!res.ok) {
      throw new Error(`Failed to fetch room "${entry.id}" (${entry.file}): HTTP ${res.status}`);
    }
    /** @type {unknown} */
    const json = await res.json();
    if (!isRoomData(json)) throw new Error(`Room "${entry.id}" is not a valid RoomData object`);
    room = json;
  }

  const mergedLocation = room.location ?? manifest.location;
  const mergedPartBase = room.partBase ?? manifest.partBase;
  const hasRecipes = manifest.partRecipes !== undefined || room.partRecipes !== undefined;
  const hasPresets = manifest.partPresets !== undefined || room.partPresets !== undefined;
  /** @type {RoomData} */
  const merged = {
    ...room,
    id: room.id ?? entry.id,
    title: room.title ?? entry.title,
    site: { ...manifest.site, ...room.site },
    ...(mergedLocation !== undefined ? { location: mergedLocation } : {}),
    ...(mergedPartBase !== undefined ? { partBase: mergedPartBase } : {}),
    partMap: { ...manifest.partMap, ...room.partMap },
    ...(hasRecipes ? { partRecipes: { ...manifest.partRecipes, ...room.partRecipes } } : {}),
    ...(hasPresets ? { partPresets: { ...manifest.partPresets, ...room.partPresets } } : {}),
  };

  /** @type {import('./bake.js').BakedFile | null} */
  let bakedFits = null;
  if (typeof entry.bakedFits === 'string' && entry.bakedFits !== '') {
    try {
      const url = new URL(siteAssetUrl(entry.bakedFits), globalThis.location.href).href;
      /** @type {unknown} */
      const mod = await import(url);
      if (isRecord(mod) && isBakedFile(mod['default'])) {
        bakedFits = mod['default'];
      }
    } catch {
      bakedFits = null;
    }
  }

  return { room: merged, entry, bakedFits };
}
