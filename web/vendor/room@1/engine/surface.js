// Lazy 3D-pinned interactive surface overlay host (`engine/surface.js`).
// Projects registered `surfaceApp` UI overlays onto a 3D object's face rectangle inside a
// viewport-clamped, `overflow: hidden` container stacked strictly below `#panel` and `.hud-top`.
// Never auto-mounts Tier 2 `room-microapp@1` iframes at room boot.

import { loadSurfaceApp } from './registry.js';
import { sanitizeText } from './sanitize.js';

/**
 * @typedef {{
 *   entry: import('./checks.js').BuiltEntry,
 *   el: HTMLDivElement,
 *   cleanup: (() => void) | null,
 * }} MountedSurface
 *
 * @typedef {{
 *   update: () => void,
 *   dispose: () => void,
 *   surfaces: MountedSurface[],
 * }} SurfaceHostController
 */

/**
 * Ensures the `#room-surfaces` container exists and is stacked strictly below `#panel` / `.hud-top`.
 * @returns {HTMLDivElement}
 */
function ensureSurfacesRoot() {
  const existing = document.getElementById('room-surfaces');
  if (existing instanceof HTMLDivElement) return existing;
  const root = document.createElement('div');
  root.id = 'room-surfaces';
  root.style.position = 'fixed';
  root.style.inset = '0';
  root.style.pointerEvents = 'none';
  root.style.overflow = 'hidden';
  root.style.zIndex = '4';
  document.body.append(root);
  return root;
}

/**
 * @param {unknown} v
 * @returns {v is RoomAppSpec}
 */
function isRoomAppSpec(v) {
  return (
    typeof v === 'object' &&
    v !== null &&
    !Array.isArray(v) &&
    Reflect.get(v, 'schema') === 'room-app@1'
  );
}

/**
 * @param {unknown} v
 * @returns {boolean}
 */
function isMicroAppRef(v) {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  if (Reflect.get(v, 'schema') === 'room-microapp@1') return true;
  /** @type {unknown} */
  const embedded = Reflect.get(v, 'blueprint') ?? Reflect.get(v, 'snapshot');
  return (
    typeof embedded === 'object' &&
    embedded !== null &&
    Reflect.get(embedded, 'schema') === 'room-microapp@1'
  );
}

/**
 * Mounts all `surfaceApp` overlays for objects in the active room lazily.
 * @param {import('./checks.js').BuiltEntry[]} entries
 * @param {RoomHooks} hooks
 * @param {RoomData} room
 * @returns {Promise<SurfaceHostController>}
 */
export async function mountRoomSurfaces(entries, hooks, room) {
  const root = ensureSurfacesRoot();
  /** @type {MountedSurface[]} */
  const surfaces = [];
  const state = { disposed: false };
  const isDisposed = () => state.disposed;

  for (const entry of entries) {
    const name = entry.o.surfaceApp;
    if (typeof name !== 'string' || name === '') continue;
    // Normative security rule: Tier 2 `room-microapp@1` MUST NOT auto-mount on 3D surfaces at boot.
    if (isMicroAppRef(entry.o.app)) continue;

    const card = document.createElement('div');
    card.className = 'room-surface-overlay';
    card.dataset['objectId'] = sanitizeText(entry.o.id, 64);
    card.style.position = 'absolute';
    card.style.overflow = 'hidden';
    card.style.pointerEvents = 'auto';
    card.style.zIndex = '4';
    card.hidden = true;
    root.append(card);

    /** @type {MountedSurface} */
    const item = { entry, el: card, cleanup: null };
    surfaces.push(item);

    // Check inline/pinned declarative `room-app@1` surfaceView BEFORE attempting any network import!
    const appObj = entry.o.app;
    /** @type {unknown} */
    const snap =
      appObj !== undefined && typeof appObj === 'object'
        ? (Reflect.get(appObj, 'blueprint') ?? Reflect.get(appObj, 'snapshot') ?? appObj)
        : null;
    if (isRoomAppSpec(snap)) {
      const { mountLiquidApp } = await import('./liquid-app.js');
      if (isDisposed()) break;
      item.cleanup = mountLiquidApp(card, snap, {
        room,
        ...(snap.bindings?.surfaceView !== undefined
          ? { viewName: snap.bindings.surfaceView }
          : {}),
        hooks,
      });
      continue;
    }

    const mod = await loadSurfaceApp(name, room);
    if (isDisposed()) break;
    if (mod !== null) {
      const cleanup = mod.mount(card, { entry, room, hooks });
      if (typeof cleanup === 'function') item.cleanup = cleanup;
    }
  }

  /** @type {SurfaceHostController} */
  const controller = {
    surfaces,
    update() {
      if (state.disposed) return;
      updateRoomSurfaces(controller, hooks);
    },
    dispose() {
      state.disposed = true;
      disposeRoomSurfaces(controller);
    },
  };

  controller.update();
  return controller;
}

/**
 * Projects each mounted surface's 3D bounding box to viewport-clamped CSS coordinates and hides
 * overlays that are back-facing or outside the camera frustum.
 * @param {SurfaceHostController} controller
 * @param {RoomHooks} hooks
 */
export function updateRoomSurfaces(controller, hooks) {
  const vw = typeof window !== 'undefined' ? window.innerWidth || 1280 : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight || 720 : 720;

  for (const s of controller.surfaces) {
    const box = s.entry.box;
    const cx = (box.min.x + box.max.x) / 2;
    const cy = (box.min.y + box.max.y) / 2;
    const cz = (box.min.z + box.max.z) / 2;
    const center = hooks.toScreen(cx, cy, cz);
    if (
      !center.visible ||
      center.x < 24 ||
      center.x > vw - 24 ||
      center.y < 60 ||
      center.y > vh - 40
    ) {
      s.el.hidden = true;
      continue;
    }

    const corners = [
      hooks.toScreen(box.min.x, box.min.y, box.min.z),
      hooks.toScreen(box.max.x, box.max.y, box.max.z),
      hooks.toScreen(box.min.x, box.max.y, box.max.z),
      hooks.toScreen(box.max.x, box.min.y, box.min.z),
    ].filter(p => p.visible);

    if (corners.length < 2) {
      s.el.hidden = true;
      continue;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of corners) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }

    const visMinX = Math.max(8, minX);
    const visMaxX = Math.min(vw - 8, maxX);
    const visMinY = Math.max(56, minY);
    const visMaxY = Math.min(vh - 8, maxY);
    const visW = Math.round(visMaxX - visMinX);
    const visH = Math.round(visMaxY - visMinY);

    if (visW < 56 || visH < 48) {
      s.el.hidden = true;
      continue;
    }

    const left = Math.round(visMinX);
    const top = Math.round(visMinY);
    const width = Math.max(80, Math.min(vw - left - 8, visW));
    const height = Math.max(60, Math.min(vh - top - 8, visH));

    s.el.hidden = false;
    s.el.style.left = `${left}px`;
    s.el.style.top = `${top}px`;
    s.el.style.maxWidth = `${width}px`;
    s.el.style.maxHeight = `${height}px`;
  }
}

/**
 * Unmounts every surface overlay cleanly and empties `#room-surfaces`.
 * @param {SurfaceHostController | null} controller
 */
export function disposeRoomSurfaces(controller) {
  if (controller !== null) {
    for (const s of controller.surfaces) {
      try {
        s.cleanup?.();
      } catch {
        // Ignore cleanup errors during room disposal.
      }
      s.cleanup = null;
      s.el.remove();
    }
    controller.surfaces.length = 0;
  }
  if (typeof document !== 'undefined') {
    const root = document.getElementById('room-surfaces');
    if (root instanceof HTMLElement) root.replaceChildren();
  }
}
