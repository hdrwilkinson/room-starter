// Dynamic part and panel-app registry. The engine never statically imports room parts;
// each room registers or lazy-loads only the parts its objects actually place.

import { siteAssetUrl } from './rooms.js';
import { isSafeModulePath } from './sanitize.js';

/**
 * @typedef {(k: import('./build.js').PartKit, o: RoomObject, R: RoomData) => void | Promise<void>} PartBuilder
 * @typedef {{ freestanding?: boolean, mount?: string }} PartMeta
 * @typedef {{ mount: (el: HTMLElement, ctx: { entry: import('./checks.js').BuiltEntry, close: () => void, mode: 'desktop' | 'mobile', room?: RoomData, hooks?: RoomHooks }) => void | (() => void) }} PanelAppModule
 * @typedef {{ mount: (el: HTMLElement, ctx: { entry: import('./checks.js').BuiltEntry, room: RoomData, hooks: RoomHooks }) => void | (() => void) }} SurfaceAppModule
 * @typedef {{
 *   enter: (ctx: { entry: import('./checks.js').BuiltEntry, room: RoomData, hooks: RoomHooks, hud: HTMLElement, exit: () => void }) => void | (() => void),
 *   tick?: (dt: number) => void,
 *   pointer?: (ev: { type: string, x: number, y: number }) => void,
 *   key?: (ev: { type: string, key: string }) => void,
 *   exit?: () => void,
 * }} GameModule
 */

/** @type {Map<string, { build: PartBuilder, meta: PartMeta }>} */
const parts = new Map();
/** @type {Map<string, PanelAppModule>} */
const panelApps = new Map();
/** @type {Map<string, SurfaceAppModule>} */
const surfaceApps = new Map();
/** @type {Map<string, GameModule>} */
const games = new Map();
/** @type {Map<string, Promise<void>>} */
const inflight = new Map();

/**
 * @param {unknown} v
 * @returns {v is Record<string, unknown>}
 */
function isRecord(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * @param {unknown} fn
 * @returns {fn is PartBuilder}
 */
function isPartBuilder(fn) {
  return typeof fn === 'function';
}

/**
 * @param {unknown} fn
 * @returns {fn is PanelAppModule['mount']}
 */
function isPanelMount(fn) {
  return typeof fn === 'function';
}

/**
 * Registers a part builder for one or more object `kind` strings.
 * @param {string | string[]} kinds
 * @param {PartBuilder} build
 * @param {PartMeta} [meta]
 */
export function registerPart(kinds, build, meta = {}) {
  const list = Array.isArray(kinds) ? kinds : [kinds];
  for (const kind of list) parts.set(kind, { build, meta });
}

/**
 * Registers a panel app (e.g. `showcase`) lazily mounted when an object opens.
 * @param {string} name
 * @param {PanelAppModule} mod
 */
export function registerPanelApp(name, mod) {
  panelApps.set(name, mod);
}

/**
 * Registers a 3D-pinned surface app lazily mounted on an object's face rectangle.
 * @param {string} name
 * @param {SurfaceAppModule} mod
 */
export function registerSurfaceApp(name, mod) {
  surfaceApps.set(name, mod);
}

/**
 * Registers a 3D interactive mini-game lazily entered when a `hot: 'game'` object activates.
 * @param {string} name
 * @param {GameModule} mod
 */
export function registerGame(name, mod) {
  games.set(name, mod);
}

/** @param {string} kind */
export function getPart(kind) {
  return parts.get(kind)?.build ?? null;
}

/** @param {string} kind */
export function getPartMeta(kind) {
  return parts.get(kind)?.meta ?? {};
}

/** @param {string} name */
export function getPanelApp(name) {
  return panelApps.get(name) ?? null;
}

/** @param {string} name */
export function getSurfaceApp(name) {
  return surfaceApps.get(name) ?? null;
}

/** @param {string} name */
export function getGame(name) {
  return games.get(name) ?? null;
}

/**
 * Maps a camelCase kind (`coffeeTable`) to its kebab-case folder/file slug (`coffee-table`).
 * @param {string} kind
 */
export function kindToSlug(kind) {
  return kind.replace(/[A-Z]/g, ch => `-${ch.toLowerCase()}`);
}

/**
 * Dynamically imports a part module URL and registers its default/named export if it did not self-register.
 * @param {string} kind
 * @param {string} url
 */
async function importPartUrl(kind, url) {
  const existing = inflight.get(url);
  if (existing !== undefined) {
    await existing;
    return;
  }
  const job = (async () => {
    /** @type {unknown} */
    const mod = await import(url);
    if (parts.has(kind)) return;
    if (!isRecord(mod)) return;
    const rawFn = isPartBuilder(mod['build'])
      ? mod['build']
      : isPartBuilder(mod['default'])
        ? mod['default']
        : null;
    if (rawFn === null) return;
    const metaRaw = mod['meta'];
    /** @type {PartMeta} */
    const meta =
      isRecord(metaRaw) && typeof metaRaw['freestanding'] === 'boolean'
        ? { freestanding: metaRaw['freestanding'] }
        : {};
    registerPart(kind, rawFn, meta);
  })();
  inflight.set(url, job);
  try {
    await job;
  } finally {
    inflight.delete(url);
  }
}

/**
 * Resolves a site-relative part/app URL to a same-origin module URL in browsers so dynamic
 * `import()` resolves from the site root rather than from `/vendor/room@1/engine/registry.js`.
 * Strictly rejects external origins (`http://`, `https://`, `//`), `data:`, `blob:`, `file:`,
 * `javascript:`, backslashes, and `..` traversal segments.
 * @param {string} raw
 * @returns {string | null}
 */
export function resolveModuleUrl(raw) {
  const trimmed = isSafeModulePath(raw);
  if (trimmed === null) return null;
  const sited = trimmed.startsWith('/') ? trimmed : siteAssetUrl(trimmed);
  if (typeof globalThis.location === 'object' && typeof globalThis.location.href === 'string') {
    const baseHref = globalThis.location.href;
    if (/^https?:/i.test(baseHref)) {
      const resolved = new URL(sited, baseHref);
      const pageOrigin = new URL(baseHref).origin;
      if (resolved.origin !== pageOrigin) return null;
      return resolved.href;
    }
  }
  return sited;
}

/**
 * Resolves the ES module URL for a part `kind` from `R.partMap` / `R.partBase`.
 * @param {string} kind
 * @param {RoomData} R
 * @returns {string | null}
 */
export function partUrlFor(kind, R) {
  const map = R.partMap;
  if (map && typeof map[kind] === 'string' && map[kind] !== '') {
    return resolveModuleUrl(map[kind]);
  }
  const base = R.partBase;
  if (typeof base === 'string' && base !== '') {
    const slug = kindToSlug(kind);
    const trimmed = base.endsWith('/') ? base.slice(0, -1) : base;
    return resolveModuleUrl(`${trimmed}/${slug}/${slug}.js`);
  }
  return null;
}

/**
 * @param {unknown} v
 * @returns {v is PartRecipe}
 */
function isPartRecipe(v) {
  return (
    isRecord(v) &&
    v['schema'] === 'room-part-recipe@1' &&
    typeof v['kind'] === 'string' &&
    Array.isArray(v['primitives'])
  );
}

/**
 * Dynamically lazy-loads `engine/recipe.js` and compiles a declarative `room-part-recipe@1`
 * either from an inline JSON object or a site-relative `.recipe.json` URL.
 * @param {string} kind
 * @param {string | PartRecipe} source
 */
async function loadRecipePart(kind, source) {
  /** @type {PartRecipe | null} */
  let recipe = null;
  if (typeof source === 'string') {
    const url = resolveModuleUrl(source);
    if (url === null) {
      throw new Error(`Disallowed recipe URL "${source}" for "${kind}"`);
    }
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} fetching recipe "${kind}" from ${url}`);
    }
    /** @type {unknown} */
    const json = await res.json();
    if (isPartRecipe(json)) {
      recipe = json;
    }
  } else if (isPartRecipe(source)) {
    recipe = source;
  }
  if (recipe === null) {
    throw new Error(`Invalid room-part-recipe@1 payload for "${kind}"`);
  }
  const { compileRecipePart, validateRecipeLimits } = await import('./recipe.js');
  const check = validateRecipeLimits(recipe);
  if (!check.ok) {
    const first = check.issues[0];
    throw new Error(
      `Recipe "${kind}" rejected: ${first?.path ?? ''} ${first?.msg ?? ''} (${first?.fix ?? ''})`,
    );
  }
  const builder = compileRecipePart(recipe);
  registerPart(kind, builder, {
    freestanding: recipe.freestanding === true,
    ...(recipe.mount !== undefined ? { mount: recipe.mount } : {}),
  });
}

/**
 * Ensures every distinct part `kind` placed in `R.objects` (or a caller-specified subset `onlyKinds`,
 * e.g. first-view parts before `room:ready`) is loaded into the registry in parallel.
 * Resolves `R.partPresets` (merging defaults beneath object overrides) and lazy-loads `engine/recipe.js`
 * ONLY when a room places a declarative recipe part.
 * @param {RoomData} R
 * @param {Iterable<string>} [onlyKinds]
 */
export async function loadPartsForRoom(R, onlyKinds) {
  const presets = R.partPresets;
  const recipes = R.partRecipes;
  const sourceKinds = onlyKinds !== undefined ? [...onlyKinds] : R.objects.map(o => o.kind);
  const rawKinds = [...new Set(sourceKinds)].filter(kind => kind !== 'flat');

  /** @type {Map<string, RoomPartPresetRef>} */
  const activePresets = new Map();
  /** @type {Set<string>} */
  const baseNeeded = new Set();

  for (const kind of rawKinds) {
    if (presets !== undefined && Object.hasOwn(presets, kind)) {
      const preset = presets[kind];
      if (preset !== undefined && typeof preset.baseKind === 'string' && preset.baseKind !== '') {
        activePresets.set(kind, preset);
        if (!parts.has(preset.baseKind) && preset.baseKind !== 'flat') {
          baseNeeded.add(preset.baseKind);
        }
        continue;
      }
    }
    if (!parts.has(kind)) baseNeeded.add(kind);
  }

  await Promise.all(
    [...baseNeeded].map(async kind => {
      try {
        if (recipes !== undefined && Object.hasOwn(recipes, kind)) {
          const src = recipes[kind];
          if (src !== undefined) {
            await loadRecipePart(kind, src);
            return;
          }
        }
        const url = partUrlFor(kind, R);
        if (url === null) return;
        if (url.endsWith('.recipe.json')) {
          await loadRecipePart(kind, url);
          return;
        }
        await importPartUrl(kind, url);
      } catch (err) {
        console.warn(`[registry] could not load part "${kind}":`, err);
      }
    }),
  );

  for (const [presetKind, preset] of activePresets) {
    if (parts.has(presetKind)) continue;
    const baseBuilder = getPart(preset.baseKind);
    if (baseBuilder === null) continue;
    const baseMeta = getPartMeta(preset.baseKind);
    const defaults = isRecord(preset.defaults) ? preset.defaults : {};
    registerPart(
      presetKind,
      (k, o, room) => baseBuilder(k, { ...defaults, ...o, kind: preset.baseKind }, room),
      baseMeta,
    );
  }
}

/**
 * Lazily imports a `panelApp` module (e.g. `showcase`) on first open.
 * @param {string} name
 * @param {RoomData} R
 * @returns {Promise<PanelAppModule | null>}
 */
export async function loadPanelApp(name, R) {
  const cached = panelApps.get(name);
  if (cached !== undefined) return cached;
  const url = partUrlFor(name, R);
  if (url === null) return null;
  try {
    /** @type {unknown} */
    const mod = await import(url);
    if (panelApps.has(name)) return panelApps.get(name) ?? null;
    if (isRecord(mod) && isPanelMount(mod['mount'])) {
      const app = { mount: mod['mount'] };
      registerPanelApp(name, app);
      return app;
    }
  } catch (err) {
    console.warn(`[registry] could not load panelApp "${name}":`, err);
  }
  return null;
}

/** @param {unknown} fn @returns {fn is SurfaceAppModule['mount']} */
function isSurfaceMount(fn) {
  return typeof fn === 'function';
}

/** @param {unknown} fn @returns {fn is GameModule['enter']} */
function isGameEnter(fn) {
  return typeof fn === 'function';
}

/** @param {unknown} fn @returns {fn is (dt: number) => void} */
function isGameTick(fn) {
  return typeof fn === 'function';
}

/** @param {unknown} fn @returns {fn is (ev: { type: string, x: number, y: number }) => void} */
function isGamePointer(fn) {
  return typeof fn === 'function';
}

/** @param {unknown} fn @returns {fn is (ev: { type: string, key: string }) => void} */
function isGameKey(fn) {
  return typeof fn === 'function';
}

/** @param {unknown} fn @returns {fn is () => void} */
function isVoidFn(fn) {
  return typeof fn === 'function';
}

/**
 * Lazily loads a 3D-pinned `surfaceApp` module on demand.
 * @param {string} name
 * @param {RoomData} R
 * @returns {Promise<SurfaceAppModule | null>}
 */
export async function loadSurfaceApp(name, R) {
  const cached = surfaceApps.get(name);
  if (cached !== undefined) return cached;
  const url = partUrlFor(name, R);
  if (url === null) return null;
  try {
    /** @type {unknown} */
    const mod = await import(url);
    if (surfaceApps.has(name)) return surfaceApps.get(name) ?? null;
    if (isRecord(mod) && isSurfaceMount(mod['mount'])) {
      /** @type {SurfaceAppModule} */
      const app = { mount: mod['mount'] };
      registerSurfaceApp(name, app);
      return app;
    }
  } catch (err) {
    console.warn(`[registry] could not load surfaceApp "${name}":`, err);
  }
  return null;
}

/**
 * Lazily loads a `hot: 'game'` module (`registerGame`) on first activation.
 * @param {string} name
 * @param {RoomData} R
 * @returns {Promise<GameModule | null>}
 */
export async function loadGame(name, R) {
  const cached = games.get(name);
  if (cached !== undefined) return cached;
  const url = partUrlFor(name, R);
  if (url === null) return null;
  try {
    /** @type {unknown} */
    const mod = await import(url);
    if (games.has(name)) return games.get(name) ?? null;
    if (isRecord(mod) && isGameEnter(mod['enter'])) {
      /** @type {GameModule} */
      const gm = {
        enter: mod['enter'],
        ...(isGameTick(mod['tick']) ? { tick: mod['tick'] } : {}),
        ...(isGamePointer(mod['pointer']) ? { pointer: mod['pointer'] } : {}),
        ...(isGameKey(mod['key']) ? { key: mod['key'] } : {}),
        ...(isVoidFn(mod['exit']) ? { exit: mod['exit'] } : {}),
      };
      registerGame(name, gm);
      return gm;
    }
  } catch (err) {
    console.warn(`[registry] could not load game "${name}":`, err);
  }
  return null;
}
