// Local image texture loader with `.small.webp` lazy loading, sharp-on-open upgrade,
// soften-on-close release, and `clearArtCache()` for multi-room disposal.

import * as THREE from 'three';
import { capPx, fit, sharpPx } from './budget.js';
import { currentId } from './build-state.js';
import { siteAssetUrl } from './rooms.js';
import { clearPendingRelease, makeCanvas, regrow, release } from './texmem.js';
import { paintDone } from './timeline.js';

/** @typedef {{ tex: THREE.CanvasTexture, fullSrc: string, smallSrc: string, sharp: boolean, w: number, h: number }} ArtEntry */

/** @type {Map<string, ArtEntry>} */
const cache = new Map();
let cacheGen = 0;

/** @type {Set<Promise<void>>} */
const pendingLoads = new Set();

/** @type {Set<() => void>} */
const paintListeners = new Set();

/** @type {string[]} */
const failedArtUrls = [];

/**
 * Registers a callback notified whenever an async art texture finishes painting onto GPU memory
 * (used by `main.js` to invalidate seated cube-map faces and trigger a fresh render).
 * @param {() => void} cb
 */
export function onArtPaint(cb) {
  paintListeners.add(cb);
  return () => {
    paintListeners.delete(cb);
  };
}

/** Returns any art texture URLs that failed both `.small.webp` and full-resolution loads. */
export function getArtErrors() {
  return [...failedArtUrls];
}

/**
 * Converts `art/foo.png` -> `art/foo.small.webp`.
 * @param {string} src
 */
export function smallVariantUrl(src) {
  if (/\.small\.webp$/i.test(src)) return src;
  return src.replace(/\.(png|jpe?g|webp)$/i, '.small.webp');
}

/**
 * Loads an HTMLImageElement from a same-origin URL.
 * @param {string} url
 * @returns {Promise<HTMLImageElement>}
 */
function fetchImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.addEventListener('load', () => resolve(img), { once: true });
    img.addEventListener('error', () => reject(new Error(`Image load failed: ${url}`)), {
      once: true,
    });
    img.src = url;
  });
}

/**
 * Draws an image onto `tex` capped by `cap` and releases the 2D canvas right after GPU upload.
 * @param {THREE.CanvasTexture} tex
 * @param {HTMLImageElement} img
 * @param {(px: number) => number} cap
 * @param {string} why
 */
function paintImage(tex, img, cap, why) {
  const [w, h] = fit(img.naturalWidth || 256, img.naturalHeight || 256, cap);
  const t0 = performance.now();
  const ctx = regrow(tex, w, h);
  if (ctx !== null) ctx.drawImage(img, 0, 0, w, h);
  tex.needsUpdate = true;
  release(tex);
  const owner = typeof tex.userData['owner'] === 'string' ? tex.userData['owner'] : currentId();
  paintDone({ owner, why, w, h, t: t0, ms: performance.now() - t0, wait: 0 });
  for (const cb of paintListeners) cb();
}

/**
 * Loads a local room image texture, using its `.small.webp` thumbnail at rest and releasing
 * the 2D canvas immediately after GPU upload.
 * @param {string} src
 * @param {{ small?: boolean, repeat?: [number, number], placeholder?: string }} [opts]
 * @returns {THREE.CanvasTexture}
 */
export function artTexture(src, { small = true, repeat, placeholder = '#e6dfd1' } = {}) {
  const fullSrc = siteAssetUrl(src);
  const key = `${fullSrc}|${small ? 's' : 'f'}|${repeat ? repeat.join(',') : ''}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit.tex;

  const canvas = makeCanvas(64, 64);
  const ctx = canvas.getContext('2d');
  if (ctx !== null) {
    ctx.fillStyle = placeholder;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.userData['owner'] = currentId();
  tex.anisotropy = 4;
  if (repeat !== undefined) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  const smallSrc = small ? smallVariantUrl(fullSrc) : fullSrc;
  /** @type {ArtEntry} */
  const entry = { tex, fullSrc, smallSrc, sharp: !small, w: 64, h: 64 };
  cache.set(key, entry);

  const loadJob = (async () => {
    try {
      const img = await fetchImage(smallSrc).catch(() => fetchImage(fullSrc));
      if (cache.get(key) !== entry) return;
      entry.w = img.naturalWidth;
      entry.h = img.naturalHeight;
      paintImage(tex, img, capPx, small ? 'small' : 'image');
    } catch {
      // Keep warm neutral cel placeholder on missing art without crashing,
      // while recording the failed URL for deterministic room checks.
      failedArtUrls.push(fullSrc);
      release(tex);
    }
  })();
  pendingLoads.add(loadJob);
  void loadJob.finally(() => pendingLoads.delete(loadJob));
  return tex;
}

/**
 * Upgrades a room texture to full resolution (capped by `sharpPx`) when hovered or opened.
 * @param {THREE.Texture} tex
 */
export async function sharpenTexture(tex) {
  const gen = cacheGen;
  for (const entry of cache.values()) {
    if (entry.tex !== tex || entry.sharp) continue;
    entry.sharp = true;
    try {
      const img = await fetchImage(entry.fullSrc);
      if (gen !== cacheGen) return;
      paintImage(entry.tex, img, sharpPx, 'sharpen');
    } catch {
      if (gen === cacheGen) entry.sharp = false;
    }
    return;
  }
}

/**
 * Drops a sharpened texture back to its `.small.webp` size when closed on phone/lite budgets.
 * @param {THREE.Texture} tex
 */
export async function softenTexture(tex) {
  const gen = cacheGen;
  for (const entry of cache.values()) {
    if (entry.tex !== tex || !entry.sharp || entry.smallSrc === entry.fullSrc) continue;
    entry.sharp = false;
    try {
      const img = await fetchImage(entry.smallSrc);
      if (gen !== cacheGen) return;
      paintImage(entry.tex, img, capPx, 'soften');
    } catch {
      // Ignore if small variant absent.
    }
    return;
  }
}

/** Waits for in-flight image decodes (used by `main.js` before declaring `room:ready`). */
export async function pendingArtLoads() {
  if (pendingLoads.size === 0) return;
  await Promise.allSettled(pendingLoads);
}

/** Disposes and evicts all cached art textures (called inside `disposeRoom()`). */
export function clearArtCache() {
  cacheGen++;
  for (const entry of cache.values()) {
    clearPendingRelease(entry.tex);
    entry.tex.dispose();
  }
  cache.clear();
  failedArtUrls.length = 0;
}
