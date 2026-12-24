// Texture & vertex-copy memory management: cap canvas sizes, release 2D canvases right after GPU
// upload, regrow on redraw, and drop GPU-only vertex attribute copies after first upload.

import * as THREE from 'three';
import { fit, memoryOn } from './budget.js';
import { currentId, isBuilding, isDeferred, later } from './build-state.js';
import { count, paintDone } from './timeline.js';

/**
 * @typedef {{ w: number, h: number, data: Uint8Array }} AlphaMask
 * @typedef {{ mask?: AlphaMask, w?: number, h?: number, data?: Uint8ClampedArray }} AlphaTarget
 */

/** @type {Map<THREE.Texture, { hook: () => void, prev: (() => void) | null }>} */
const pending = new Map();
/** @type {WeakMap<THREE.Texture, () => void>} */
const deferredRuns = new WeakMap();

/**
 * @param {THREE.Texture} tex
 * @returns {HTMLCanvasElement | null}
 */
function canvasOf(tex) {
  /** @type {unknown} */
  const img = tex.image;
  return img instanceof HTMLCanvasElement ? img : null;
}

/** @param {THREE.Texture} tex */
function cancel(tex) {
  const p = pending.get(tex);
  if (!p) return;
  tex.onUpdate = p.prev ?? (() => {});
  pending.delete(tex);
}

/**
 * Creates a budgeted 2D canvas (1×1 stub while building a deferred hidden variant).
 * @param {number} w
 * @param {number} h
 * @returns {HTMLCanvasElement}
 */
export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  const stub = memoryOn && isDeferred();
  c.width = stub ? 1 : Math.max(1, Math.round(w));
  c.height = stub ? 1 : Math.max(1, Math.round(h));
  return c;
}

/** @type {HTMLCanvasElement | null} */
let scratch = null;

/**
 * Downsamples a canvas's alpha channel to ≤256 px so alpha picking works after canvas release.
 * @param {HTMLCanvasElement} canvas
 * @returns {AlphaMask}
 */
function alphaMask(canvas) {
  const k = Math.min(1, 256 / Math.max(1, canvas.width, canvas.height));
  const w = Math.max(1, Math.round(canvas.width * k));
  const h = Math.max(1, Math.round(canvas.height * k));
  scratch ??= document.createElement('canvas');
  scratch.width = w;
  scratch.height = h;
  const g = scratch.getContext('2d', { willReadFrequently: true });
  const data = new Uint8Array(w * h);
  if (g !== null) {
    g.drawImage(canvas, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data;
    for (let i = 0; i < data.length; i++) data[i] = px[i * 4 + 3] ?? 0;
  }
  scratch.width = 0;
  scratch.height = 0;
  return { w, h, data };
}

/**
 * Frees a CanvasTexture's 2D canvas right after its next GPU upload (keeping the GPU texture).
 * @param {THREE.Texture} tex
 * @param {{ mask?: AlphaTarget | null }} [opts]
 */
export function release(tex, { mask = null } = {}) {
  if (!memoryOn) return;
  cancel(tex);
  const prev = typeof tex.onUpdate === 'function' ? tex.onUpdate : null;
  const img = canvasOf(tex);
  if (img === null) return;
  if (img.width > 1 && img.height > 1 && tex.userData['pixelSize'] === undefined) {
    tex.userData['pixelSize'] = [img.width, img.height];
  }
  const hook = () => {
    pending.delete(tex);
    tex.onUpdate = prev ?? (() => {});
    if (img.width > 1 && img.height > 1) {
      tex.userData['pixelSize'] = [img.width, img.height];
      if (mask !== null) mask.mask = alphaMask(img);
    }
    img.width = 0;
    img.height = 0;
    tex.userData['released'] = true;
    if (prev !== null) prev();
  };
  pending.set(tex, { hook, prev });
  tex.onUpdate = hook;
}

/**
 * Resizes a CanvasTexture back to `w × h` before redrawing (drops old immutable WebGL2 storage).
 * @param {THREE.Texture} tex
 * @param {number} w
 * @param {number} h
 * @param {CanvasRenderingContext2DSettings} [attrs]
 * @returns {CanvasRenderingContext2D | null}
 */
export function regrow(tex, w, h, attrs) {
  const img = canvasOf(tex);
  if (img === null) return null;
  if (memoryOn) cancel(tex);
  const W = Math.max(1, Math.round(w));
  const H = Math.max(1, Math.round(h));
  if (img.width !== W || img.height !== H || (memoryOn && tex.userData['released'] === true)) {
    img.width = W;
    img.height = H;
    tex.dispose();
  }
  tex.userData['released'] = false;
  return img.getContext('2d', attrs);
}

/**
 * Draws a canvas texture now (or when a deferred variant is shown) and releases its canvas after upload.
 * @param {THREE.Texture} tex
 * @param {number} w
 * @param {number} h
 * @param {(ctx: CanvasRenderingContext2D) => void} fn
 * @param {{ mask?: AlphaTarget | null }} [opts]
 */
export function drawLater(tex, w, h, fn, { mask = null } = {}) {
  tex.userData['pixelSize'] = [Math.max(1, Math.round(w)), Math.max(1, Math.round(h))];
  if (!memoryOn) {
    const img = canvasOf(tex);
    const g = img !== null ? img.getContext('2d') : null;
    if (g !== null) fn(g);
    return;
  }
  const owner = typeof tex.userData['owner'] === 'string' ? tex.userData['owner'] : currentId();
  tex.userData['owner'] = owner;
  const def = isDeferred();
  const run = () => {
    if (deferredRuns.get(tex) !== run) return;
    deferredRuns.delete(tex);
    const t0 = performance.now();
    const g = regrow(tex, w, h);
    if (g !== null) fn(g);
    tex.needsUpdate = true;
    release(tex, { mask });
    if (isBuilding()) count('px', Math.round(w * h));
    else
      paintDone({
        owner,
        why: def ? 'show' : 'redraw',
        w,
        h,
        t: t0,
        ms: performance.now() - t0,
        wait: 0,
      });
  };
  deferredRuns.set(tex, run);
  later(run);
}

/**
 * Ensures a cached texture is drawn when reused by another visible object.
 * @template {THREE.Texture} T
 * @param {T} tex
 * @returns {T}
 */
export function used(tex) {
  const fn = deferredRuns.get(tex);
  if (memoryOn && fn !== undefined) {
    later(() => {
      fn();
    });
  }
  return tex;
}

/**
 * Reads alpha (0–255) at UV `(u, v)` from a downsampled mask or raw RGBA buffer.
 * @param {AlphaTarget} a
 * @param {number} u
 * @param {number} v
 * @returns {number | null}
 */
export function alphaAt(a, u, v) {
  const m = a.mask;
  if (m) {
    const x = Math.max(0, Math.min(m.w - 1, Math.floor(u * m.w)));
    const y = Math.max(0, Math.min(m.h - 1, Math.floor((1 - v) * m.h)));
    return m.data[y * m.w + x] ?? 0;
  }
  if (!a.data || a.w === undefined || a.h === undefined) return null;
  const x = Math.max(0, Math.min(a.w - 1, Math.floor(u * a.w)));
  const y = Math.max(0, Math.min(a.h - 1, Math.floor((1 - v) * a.h)));
  return a.data[(y * a.w + x) * 4 + 3] ?? 0;
}

/**
 * Redraws `tex` at `W × H` capped by `cap` (`capPx` or `sharpPx`) and releases after upload.
 * @param {THREE.Texture} tex
 * @param {number} W
 * @param {number} H
 * @param {(px: number) => number} cap
 * @param {(ctx: CanvasRenderingContext2D, w: number, h: number, k: number) => void} draw
 */
export function paintSized(tex, W, H, cap, draw) {
  const [w, h, k] = fit(W, H, cap);
  const t0 = performance.now();
  const g = regrow(tex, w, h);
  if (g !== null) draw(g, w, h, k);
  tex.needsUpdate = true;
  release(tex);
  const owner = typeof tex.userData['owner'] === 'string' ? tex.userData['owner'] : currentId();
  paintDone({ owner, why: 'redraw', w, h, t: t0, ms: performance.now() - t0, wait: 0 });
}

const GPU_ONLY = ['color', 'aMat', 'aId'];

/** @param {THREE.BufferAttribute} attr */
function hookDrop(attr) {
  attr.onUpload(() => {
    if (attr.array instanceof Float32Array) attr.array = new Float32Array(0);
    else if (attr.array instanceof Uint16Array) attr.array = new Uint16Array(0);
    else if (attr.array instanceof Uint32Array) attr.array = new Uint32Array(0);
    else if (attr.array instanceof Uint8Array) attr.array = new Uint8Array(0);
  });
}

/**
 * Captures piece look metadata before CPU vertex colour/ID buffers are dropped on GPU upload.
 * @param {{ mesh: THREE.Mesh, look?: { id: number | null, color: string | null } }} piece
 */
export function snapshotPieceLook(piece) {
  if (piece.look !== undefined) return;
  const g = piece.mesh.geometry;
  const idx = g.index;
  const vi = idx !== null ? idx.getX(0) : 0;
  const c = g.attributes['color'];
  const id = g.attributes['aId'];
  piece.look = {
    id: id instanceof THREE.BufferAttribute && id.count > vi ? id.getX(vi) : null,
    color:
      c instanceof THREE.BufferAttribute && c.count > vi
        ? `${c.getX(vi).toFixed(3)},${c.getY(vi).toFixed(3)},${c.getZ(vi).toFixed(3)}`
        : null,
  };
}

/**
 * Drops CPU copies of GPU-only vertex attributes (`color`, `aMat`, `aId`, `normal`, and `uv` when
 * not alpha-masked) right after first GPU upload.
 * @param {{ meshes: THREE.Mesh[], pieces?: { mesh: THREE.Mesh, look?: { id: number | null, color: string | null }, tris?: Float32Array | null }[] }} entry
 */
export function freeCopiesOf(entry) {
  if (!memoryOn) return;
  for (const mesh of entry.meshes) {
    const g = mesh.geometry;
    if (g.userData['freeing'] === true || g.userData['keepAttrs'] === true) continue;
    g.userData['freeing'] = true;
    for (const name of GPU_ONLY) {
      const a = g.attributes[name];
      if (a instanceof THREE.BufferAttribute) hookDrop(a);
    }
    const norm = g.attributes['normal'];
    if (norm instanceof THREE.BufferAttribute) hookDrop(norm);
    if (mesh.userData['alpha'] === undefined || mesh.userData['alpha'] === false) {
      const uv = g.attributes['uv'];
      if (uv instanceof THREE.BufferAttribute) {
        if (g.userData['uvSpan'] === undefined && uv.count > 0) {
          let u0 = Infinity;
          let u1 = -Infinity;
          let v0 = Infinity;
          let v1 = -Infinity;
          for (let i = 0; i < uv.count; i++) {
            const u = uv.getX(i);
            const v = uv.getY(i);
            if (u < u0) u0 = u;
            if (u > u1) u1 = u;
            if (v < v0) v0 = v;
            if (v > v1) v1 = v;
          }
          g.userData['uvSpan'] = [u1 - u0, v1 - v0];
        }
        hookDrop(uv);
      }
    }
  }
  for (const p of entry.pieces ?? []) {
    if (p.mesh.geometry.userData['keepAttrs'] !== true) snapshotPieceLook(p);
    p.tris = null;
  }
}

/**
 * Cancels any pending texture release hooks (used during `disposeRoom()`).
 * @param {THREE.Texture} tex
 */
export function clearPendingRelease(tex) {
  cancel(tex);
}

/**
 * Downsamples RGBA pixel array into an AlphaMask.
 * @param {Uint8ClampedArray} px
 * @param {number} W
 * @param {number} H
 * @returns {AlphaMask}
 */
export function maskFromRGBA(px, W, H) {
  const k = Math.max(1, Math.ceil(Math.max(W, H) / 256));
  const w = Math.ceil(W / k);
  const h = Math.ceil(H / k);
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let n = 0;
      for (let j = y * k; j < Math.min(H, y * k + k); j++) {
        for (let i = x * k; i < Math.min(W, x * k + k); i++) {
          sum += px[(j * W + i) * 4 + 3] ?? 0;
          n++;
        }
      }
      data[y * w + x] = n > 0 ? Math.round(sum / n) : 0;
    }
  }
  return { w, h, data };
}
