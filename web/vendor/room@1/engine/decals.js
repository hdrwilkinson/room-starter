// Procedural tileable decals (floors, wall finishes, wood grain, stone veins, signage) budgeted via texmem.js.
// Non-shared room decals are cleared cleanly by `clearRoomDecals()` on room switch.

import * as THREE from 'three';
import { fit } from './budget.js';
import { GLAZE, rng, woodGrain } from './style.js';
import { clearPendingRelease, drawLater, makeCanvas, used } from './texmem.js';

/** @type {Map<string, THREE.CanvasTexture>} */
const cache = new Map();
const MAX_ROOM_DECALS = 128;

/**
 * Disposes and evicts all room-owned cached procedural decals (called inside `disposeRoom()`).
 */
export function clearRoomDecals() {
  for (const [key, tex] of cache.entries()) {
    if (tex.userData['shared'] === true) continue;
    clearPendingRelease(tex);
    tex.dispose();
    cache.delete(key);
  }
}

/** Evicts the oldest non-shared cached room decals when interactive editing exceeds the LRU cap. */
function evictExcessRoomDecals() {
  let nonShared = 0;
  for (const tex of cache.values()) {
    if (tex.userData['shared'] !== true) nonShared++;
  }
  if (nonShared <= MAX_ROOM_DECALS) return;
  for (const [key, tex] of cache.entries()) {
    if (nonShared <= MAX_ROOM_DECALS) break;
    if (tex.userData['shared'] === true) continue;
    clearPendingRelease(tex);
    tex.dispose();
    cache.delete(key);
    nonShared--;
  }
}

/**
 * Creates or returns a cached procedural CanvasTexture drawn via `drawLater` and released after GPU upload.
 * @param {string} key
 * @param {number} W
 * @param {number} H
 * @param {(ctx: CanvasRenderingContext2D, w: number, h: number) => void} draw
 * @param {{ repeat?: [number, number], shared?: boolean }} [opts]
 * @returns {THREE.CanvasTexture}
 */
export function decalTexture(key, W, H, draw, { repeat, shared = false } = {}) {
  const existing = cache.get(key);
  if (existing !== undefined) {
    // Refresh LRU order and update repeat in-place without re-drawing the 1024px canvas.
    cache.delete(key);
    cache.set(key, existing);
    if (repeat !== undefined) existing.repeat.set(repeat[0], repeat[1]);
    return used(existing);
  }
  const [w, h] = fit(W, H);
  const canvas = makeCanvas(w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = repeat !== undefined ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat !== undefined ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (repeat !== undefined) tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = 4;
  tex.userData['shared'] = shared;
  tex.userData['cachedDecal'] = true;
  drawLater(tex, w, h, ctx => draw(ctx, w, h));
  cache.set(key, tex);
  if (!shared) evictExcessRoomDecals();
  return tex;
}

/**
 * Seamless cel wood-grain tile (whole-period sine streaks that wrap in both axes with zero seams).
 * @param {string} hex
 * @param {number} [seed]
 * @returns {THREE.CanvasTexture}
 */
export function woodTexture(hex, seed = 1) {
  const g = woodGrain(hex);
  return decalTexture(
    `wood:${hex}:${seed}`,
    1024,
    512,
    (ctx, w, h) => {
      const r = rng(seed * 97 + parseInt(hex.slice(1), 16));
      const tau = Math.PI * 2;
      ctx.fillStyle = g.base;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 28; i++) {
        const y0 = r() * h;
        const amp = h * (0.02 + r() * 0.05);
        const k = 1 + Math.floor(r() * 2.5);
        const ph = r() * tau;
        const th = h * (0.008 + r() * 0.022);
        const m = 2 + Math.floor(r() * 3);
        ctx.fillStyle = i % 4 === 3 ? g.light : g.dark;
        ctx.globalAlpha = i % 4 === 3 ? 0.44 : 0.5;
        for (const dy of [-h, 0, h]) {
          ctx.beginPath();
          for (let x = 0; x <= w; x += 12) {
            const yAt = y0 + Math.sin((x / w) * tau * k + ph) * amp;
            if (x === 0) ctx.moveTo(x, yAt + dy);
            else ctx.lineTo(x, yAt + dy);
          }
          for (let x = w; x >= 0; x -= 12) {
            const yAt = y0 + Math.sin((x / w) * tau * k + ph) * amp;
            const thAt = th * (0.6 + 0.4 * Math.sin((x / w) * tau * m + i));
            ctx.lineTo(x, yAt + thAt + dy);
          }
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    },
    { repeat: [1, 1] },
  );
}

/**
 * Tufted leather/velvet cushion decal: covered buttons, soft pleats, and optional border piping.
 * @param {{ base?: string, crease?: string, cols?: number, rows?: number, piping?: boolean, buttons?: boolean }} [opts]
 * @returns {THREE.CanvasTexture}
 */
export function tuftTexture({
  base = '#2c2725',
  crease = '#171413',
  cols = 2,
  rows = 1,
  piping = false,
  buttons = true,
} = {}) {
  const key = `tuft:${base}:${crease}:${cols}x${rows}:${piping ? 1 : 0}:${buttons ? 1 : 0}`;
  const W = 256;
  const H = Math.round(256 * Math.max(0.5, (rows / Math.max(1, cols)) * 0.72));
  return decalTexture(key, W, H, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    ctx.lineCap = 'round';
    if (piping) {
      ctx.strokeStyle = crease;
      ctx.lineWidth = w * 0.012;
      ctx.strokeRect(w * 0.04, h * 0.04, w * 0.92, h * 0.92);
    }
    if (rows <= 0 || cols <= 0) return;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const x = ((i + 0.5) / cols) * w;
        const y = ((j + 0.5) / rows) * h;
        const s = Math.min(w / cols, h / rows);
        if (buttons) {
          ctx.strokeStyle = crease;
          ctx.lineWidth = s * 0.025;
          ctx.globalAlpha = 0.55;
          for (const d of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(x, y + d * s * 0.05);
            ctx.quadraticCurveTo(x + s * 0.02, y + d * s * 0.1, x, y + d * s * 0.16);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
          ctx.fillStyle = crease;
          ctx.beginPath();
          ctx.arc(x, y, s * 0.052, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.globalAlpha = 0.18;
          ctx.beginPath();
          ctx.arc(x - s * 0.012, y - s * 0.014, s * 0.022, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        } else {
          ctx.strokeStyle = crease;
          ctx.lineWidth = s * 0.02;
          ctx.globalAlpha = 0.65;
          for (const a of [0.6, 2.5, 3.8, 5.6]) {
            ctx.beginPath();
            ctx.moveTo(x + Math.cos(a) * s * 0.03, y + Math.sin(a) * s * 0.03);
            ctx.quadraticCurveTo(
              x + Math.cos(a + 0.3) * s * 0.07,
              y + Math.sin(a + 0.3) * s * 0.06,
              x + Math.cos(a) * s * 0.1,
              y + Math.sin(a) * s * 0.08,
            );
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
          ctx.fillStyle = crease;
          ctx.beginPath();
          ctx.arc(x, y, s * 0.036, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  });
}

/**
 * Saddle-stitched tan leather desk pad decal with subtle leather mottling.
 * @param {{ base?: string, light?: string, dark?: string, thread?: string, seed?: number }} [opts]
 * @returns {THREE.CanvasTexture}
 */
export function deskPadTexture({
  base = '#c47a45',
  light = '#d08c55',
  dark = '#9a5528',
  thread = '#6e3a1c',
  seed = 3,
} = {}) {
  return decalTexture(`deskPad:${base}:${thread}:${seed}`, 1024, 435, (ctx, w, h) => {
    const r = rng(seed * 19 + 7);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 64; i++) {
      ctx.fillStyle = r() < 0.5 ? light : dark;
      ctx.globalAlpha = 0.16;
      ctx.beginPath();
      ctx.ellipse(r() * w, r() * h, 14 + r() * 44, 6 + r() * 18, r() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = dark;
    ctx.lineWidth = h * 0.03;
    ctx.strokeRect(0, 0, w, h);
    const inset = h * 0.055;
    const step = h * 0.032;
    ctx.strokeStyle = thread;
    ctx.lineWidth = Math.max(1.5, h * 0.008);
    ctx.lineCap = 'round';
    ctx.setLineDash([step * 0.62, step * 0.38]);
    ctx.beginPath();
    ctx.roundRect(inset, inset, w - 2 * inset, h - 2 * inset, inset * 0.6);
    ctx.stroke();
    ctx.setLineDash([]);
  });
}

/**
 * Six-row compact wireless keyboard top decal (white bevelled keycaps on brushed aluminium).
 * @param {{ alu?: string, key?: string, edge?: string, gap?: string }} [opts]
 * @returns {THREE.CanvasTexture}
 */
export function keyboardTexture({
  alu = '#b9bdc2',
  key = '#f4f3ef',
  edge = '#d3d2cc',
  gap = '#9ea3a9',
} = {}) {
  return decalTexture(`keyboard:${alu}:${key}`, 1024, 424, (ctx, w, h) => {
    ctx.fillStyle = alu;
    ctx.fillRect(0, 0, w, h);
    const m = w * 0.018;
    const u = (w - 2 * m) / 15;
    const kg = u * 0.12;
    /** @type {{ h: number, keys: (number | 'arrows')[] }[]} */
    const rows = [
      { h: 0.55, keys: [1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.5] },
      { h: 1, keys: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2] },
      { h: 1, keys: [1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.5] },
      { h: 1, keys: [1.8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.2] },
      { h: 1, keys: [2.35, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.65] },
      { h: 1, keys: [1, 1, 1.25, 1.5, 5, 1.5, 1.25, 'arrows'] },
    ];
    const total = rows.reduce((a, row) => a + row.h, 0);
    const uy = (h - 2 * m) / total;
    /**
     * @param {number} x
     * @param {number} y
     * @param {number} cw
     * @param {number} ch
     */
    const cap = (x, y, cw, ch) => {
      const r = Math.min(cw, ch) * 0.16;
      ctx.fillStyle = gap;
      ctx.beginPath();
      ctx.roundRect(x - kg * 0.25, y - kg * 0.15, cw + kg * 0.5, ch + kg * 0.5, r);
      ctx.fill();
      ctx.fillStyle = edge;
      ctx.beginPath();
      ctx.roundRect(x, y, cw, ch, r);
      ctx.fill();
      ctx.fillStyle = key;
      ctx.beginPath();
      ctx.roundRect(x, y, cw, ch - Math.max(1.5, ch * 0.09), r);
      ctx.fill();
    };
    let y = m;
    for (const row of rows) {
      const rh = row.h * uy;
      let units = 0;
      for (const kw of row.keys) units += kw === 'arrows' ? 3 : kw;
      const su = (w - 2 * m) / units;
      let x = m;
      for (const kw of row.keys) {
        if (kw === 'arrows') {
          const aw = su - kg;
          const half = (rh - kg) / 2 - kg * 0.25;
          cap(x + su + kg / 2, y + kg / 2, aw, half);
          for (let i = 0; i < 3; i++) {
            cap(x + i * su + kg / 2, y + kg / 2 + half + kg * 0.5, aw, half);
          }
          x += 3 * su;
          continue;
        }
        cap(x + kg / 2, y + kg / 2, kw * su - kg, rh - kg);
        x += kw * su;
      }
      y += rh;
    }
  });
}

/**
 * Ceramic mug & stoneware glaze decal (`dip`, `band`, `speckle`, `stripes`, `dots`, `checker`).
 * @param {{ pattern?: 'dip' | 'band' | 'speckle' | 'stripes' | 'dots' | 'checker', base?: string, ink?: string, seed?: number }} [opts]
 * @returns {THREE.CanvasTexture}
 */
export function mugGlazeTexture({
  pattern = 'dip',
  base = GLAZE.cream,
  ink = GLAZE.forest,
  seed = 4,
} = {}) {
  return decalTexture(
    `mug:${pattern}:${base}:${ink}:${seed}`,
    512,
    192,
    (ctx, w, h) => {
      const r = rng(seed * 41 + 3);
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = ink;
      if (pattern === 'dip') {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(w, 0);
        for (let x = w; x >= 0; x -= w / 48) {
          const wave = Math.sin((x / w) * Math.PI * 6 + seed) * 0.04 + (r() - 0.5) * 0.025;
          ctx.lineTo(x, h * (0.42 + wave));
        }
        ctx.closePath();
        ctx.fill();
      } else if (pattern === 'band') {
        ctx.fillRect(0, h * 0.1, w, h * 0.055);
        ctx.fillRect(0, h * 0.2, w, h * 0.028);
      } else if (pattern === 'stripes') {
        const n = 22;
        for (let i = 0; i < n; i += 2) ctx.fillRect((i * w) / n, 0, w / n, h);
      } else if (pattern === 'dots') {
        const nx = 16;
        const step = w / nx;
        for (let j = 0; j * step < h; j++) {
          for (let i = 0; i < nx; i++) {
            ctx.beginPath();
            ctx.arc(
              ((i + (j % 2) * 0.5) * w) / nx,
              h - (j + 0.5) * step,
              step * 0.2,
              0,
              Math.PI * 2,
            );
            ctx.fill();
          }
        }
      } else if (pattern === 'checker') {
        const nx = 18;
        const sx = w / nx;
        for (let j = 0; j * sx < h; j++) {
          for (let i = 0; i < nx; i++) {
            if ((i + j) % 2 === 1) ctx.fillRect(i * sx, h - (j + 1) * sx, sx, sx);
          }
        }
      } else {
        for (let i = 0; i < 160; i++) {
          ctx.beginPath();
          ctx.arc(r() * w, r() * h, 1 + r() * 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
    { repeat: [1, 1] },
  );
}

/**
 * Seeded procedural stone / terrazzo / marble surface texture.
 * @param {'travertine' | 'carrara' | 'terrazzo' | 'slate' | 'concrete'} kind
 * @param {string} baseHex
 * @param {number} [seed]
 * @returns {THREE.CanvasTexture}
 */
export function stoneTexture(kind, baseHex, seed = 7) {
  return decalTexture(
    `stone:${kind}:${baseHex}:${seed}`,
    512,
    512,
    (ctx, w, h) => {
      const r = rng(seed * 131);
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      if (kind === 'terrazzo') {
        const chips = ['#c0703f', '#6f8b5b', '#d6a23a', '#4a4744', '#d8c7a6', '#8a5232', '#f7f4ee'];
        for (let i = 0; i < 240; i++) {
          const cx = r() * w;
          const cy = r() * h;
          const rad = 2 + r() * 11;
          const sides = 4 + Math.floor(r() * 4);
          ctx.fillStyle = chips[Math.floor(r() * chips.length)] ?? '#c0703f';
          ctx.beginPath();
          for (let k = 0; k < sides; k++) {
            const a = (k / sides) * Math.PI * 2 + r() * 0.5;
            const rr = rad * (0.65 + r() * 0.45);
            const px = cx + Math.cos(a) * rr;
            const py = cy + Math.sin(a) * rr;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
        }
      } else if (kind === 'carrara') {
        ctx.strokeStyle = '#c5c7cb';
        for (let i = 0; i < 14; i++) {
          ctx.globalAlpha = 0.25 + r() * 0.35;
          ctx.lineWidth = 1 + r() * 3.5;
          ctx.beginPath();
          let x = r() * w;
          let y = 0;
          ctx.moveTo(x, y);
          for (let s = 1; s <= 8; s++) {
            x += (r() - 0.35) * 48;
            y = (s / 8) * h;
            ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      } else if (kind === 'travertine') {
        for (let i = 0; i < 65; i++) {
          const y = r() * h;
          ctx.fillStyle = r() < 0.5 ? '#d4c6ae' : '#f0e8d8';
          ctx.globalAlpha = 0.22 + r() * 0.28;
          ctx.fillRect(0, y, w, 1 + r() * 5);
        }
        ctx.globalAlpha = 1;
      } else {
        for (let i = 0; i < 140; i++) {
          ctx.fillStyle = r() < 0.5 ? '#000000' : '#ffffff';
          ctx.globalAlpha = 0.04 + r() * 0.05;
          ctx.fillRect(r() * w, r() * h, 8 + r() * 45, 8 + r() * 45);
        }
        ctx.globalAlpha = 1;
      }
    },
    { repeat: [2, 2] },
  );
}

/**
 * Draws one crisp individual timber plank along its local +X axis (centred at `(0, 0)`),
 * with cel wood-grain ribbons, sunlit highlight lip, and fine chamfered bevel seam.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} len
 * @param {number} wid
 * @param {string} fill
 * @param {{ dark: string, light: string }} g
 * @param {() => number} r
 * @param {number} seamW
 */
function drawWoodPlank(ctx, len, wid, fill, g, r, seamW) {
  const hw = len / 2;
  const hh = wid / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(-hw, -hh, len, wid);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.clip();

  // Flowing cel wood-grain ribbons running cleanly along the plank's length.
  for (let i = 0; i < 4; i++) {
    const y0 = -hh + (0.14 + r() * 0.72) * wid;
    const amp = wid * (0.04 + r() * 0.08);
    const freq = 1 + r() * 1.4;
    const ph = r() * Math.PI * 2;
    const th = Math.max(1.2, wid * (0.045 + r() * 0.065));
    ctx.fillStyle = i === 3 ? g.light : g.dark;
    ctx.globalAlpha = i === 3 ? 0.24 : 0.26;
    ctx.beginPath();
    const steps = 10;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const x = -hw + t * len;
      const y = y0 + Math.sin(t * Math.PI * 2 * freq + ph) * amp;
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let s = steps; s >= 0; s--) {
      const t = s / steps;
      const x = -hw + t * len;
      const y = y0 + Math.sin(t * Math.PI * 2 * freq + ph) * amp + th;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  }

  // Subtle top bevel catch-light + crisp milled groove outline.
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = g.light;
  ctx.fillRect(-hw + seamW, -hh + seamW, len - seamW * 2, Math.max(1.5, wid * 0.06));
  ctx.globalAlpha = 0.72;
  ctx.strokeStyle = '#4e351e';
  ctx.lineWidth = seamW;
  ctx.strokeRect(-hw + seamW * 0.5, -hh + seamW * 0.5, len - seamW, wid - seamW);
  ctx.restore();
}

/**
 * Procedural tileable floor textures for all `ROOM.shell.floor` presets (`1024×1024` architectural tiles).
 * @param {FloorStyle} floor
 * @param {string | undefined} tint
 * @param {number} roomW
 * @param {number} roomD
 * @returns {THREE.CanvasTexture}
 */
export function floorTexture(floor, tint, roomW, roomD) {
  const tileM = floor === 'herringbone' ? 1.32 : floor === 'oak-boards' ? 1.44 : 1.36;
  const repX = Math.max(2, Math.round((roomW / tileM) * 2) / 2);
  const repZ = Math.max(2, Math.round((roomD / tileM) * 2) / 2);
  const key = `floor:${floor}:${tint ?? ''}`;

  if (floor === 'terrazzo') {
    return decalTexture(
      key,
      1024,
      1024,
      (ctx, w, h) => {
        const r = rng(404);
        ctx.fillStyle = tint ?? '#efe9dd';
        ctx.fillRect(0, 0, w, h);
        // Subtle mineral micro-speckle + architectural aggregate chips wrapping across edges.
        const chips = ['#c67d4f', '#6e8460', '#d8ae52', '#4c4946', '#cbbba2', '#9d5940', '#f7f3eb'];
        for (let i = 0; i < 620; i++) {
          const cx = r() * w;
          const cy = r() * h;
          const rad = 2.5 + r() * 14;
          const sides = 4 + Math.floor(r() * 4);
          const col = chips[Math.floor(r() * chips.length)] ?? '#c67d4f';
          const angles = Array.from({ length: sides }, (_, k) => [
            (k / sides) * Math.PI * 2 + r() * 0.5,
            rad * (0.6 + r() * 0.45),
          ]);
          ctx.fillStyle = col;
          for (const ox of [-w, 0, w]) {
            for (const oy of [-h, 0, h]) {
              const px0 = cx + ox;
              const py0 = cy + oy;
              if (px0 < -rad || px0 > w + rad || py0 < -rad || py0 > h + rad) continue;
              ctx.beginPath();
              for (let k = 0; k < sides; k++) {
                const a = angles[k]?.[0] ?? 0;
                const rr = angles[k]?.[1] ?? rad;
                const px = px0 + Math.cos(a) * rr;
                const py = py0 + Math.sin(a) * rr;
                if (k === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
              ctx.closePath();
              ctx.fill();
            }
          }
        }
        // Subtle brass terrazzo divider strips at 2×2 tile bays.
        ctx.strokeStyle = 'rgba(164, 134, 72, 0.35)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, w - 2, h - 2);
      },
      { repeat: [repX, repZ] },
    );
  }

  if (floor === 'herringbone') {
    const base = tint ?? '#c7965c';
    const g = woodGrain(base);
    return decalTexture(
      key,
      1024,
      1024,
      (ctx, w, h) => {
        ctx.fillStyle = '#5c3f24';
        ctx.fillRect(0, 0, w, h);
        // Exact periodic 45-degree European oak herringbone parquet (4:1 plank ratio, period 2k=8):
        // In integer grid (x,y), horizontal k×1 planks start at (x-y)≡0 (mod 2k), vertical 1×k
        // planks start at (x-y)≡2k-1 (mod 2k). Rotated 45°: X=(x-y), Y=(x+y) tiles seamlessly!
        const k = 4;
        const period = 2 * k; // 8 grid units per full chevron pair
        const reps = 2; // 2 full chevron pairs across the 1024px tile (~8 cm × 32 cm planks)
        const span = period * reps; // 16 rotated units across w and h
        const scale = w / span; // px per rotated grid unit
        const plankW = Math.SQRT2 * scale;
        const plankL = k * plankW;
        const seamW = Math.max(1.6, w / 540);
        const tones = [g.light, g.base, '#ba8750', '#d1a46f', '#b27f49'];

        for (let gx = -span; gx <= span * 2; gx++) {
          for (let gy = -span; gy <= span * 2; gy++) {
            const mod = (((gx - gy) % period) + period) % period;
            if (mod !== 0 && mod !== period - 1) continue;
            const isHoriz = mod === 0;
            // Plank centre in grid coords (x, y).
            const cxG = isHoriz ? gx + k / 2 : gx + 0.5;
            const cyG = isHoriz ? gy + 0.5 : gy + k / 2;
            // Map to 45° rotated canvas coordinates X = (x - y), Y = (x + y).
            const px = (cxG - cyG) * scale;
            const py = (cxG + cyG) * scale;
            const margin = plankL;
            if (px < -margin || px > w + margin || py < -margin || py > h + margin) continue;

            // Periodic deterministic seed so planks wrapping across tile borders match identically!
            const wx = (((gx - gy) % span) + span) % span;
            const wy = (((gx + gy) % span) + span) % span;
            const pr = rng(wx * 131 + wy * 977 + (isHoriz ? 17 : 53));
            const tone = tones[Math.floor(pr() * tones.length)] ?? g.base;

            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(isHoriz ? Math.PI / 4 : -Math.PI / 4);
            drawWoodPlank(ctx, plankL, plankW, tone, g, pr, seamW);
            ctx.restore();
          }
        }
      },
      { repeat: [repX, repZ] },
    );
  }

  if (floor === 'concrete') {
    return decalTexture(
      key,
      1024,
      1024,
      (ctx, w, h) => {
        const r = rng(307);
        ctx.fillStyle = tint ?? '#cbc7bf';
        ctx.fillRect(0, 0, w, h);
        // Soft trowelled mineral variation + fine aggregate stipple + architectural expansion joint.
        for (let i = 0; i < 64; i++) {
          const cx = r() * w;
          const cy = r() * h;
          const rad = 40 + r() * 140;
          const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
          const col = r() < 0.5 ? '150,145,137' : '236,233,227';
          grad.addColorStop(0, `rgba(${col},0.08)`);
          grad.addColorStop(1, `rgba(${col},0)`);
          ctx.fillStyle = grad;
          ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
        }
        for (let i = 0; i < 900; i++) {
          ctx.fillStyle = r() < 0.5 ? '#8e8a82' : '#ece9e2';
          ctx.globalAlpha = 0.09;
          ctx.fillRect(r() * w, r() * h, 1.5 + r() * 3, 1.5 + r() * 3);
        }
        ctx.globalAlpha = 0.45;
        ctx.strokeStyle = '#7e7a72';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
        ctx.globalAlpha = 1;
      },
      { repeat: [repX, repZ] },
    );
  }

  if (floor === 'checker-tile') {
    const a = tint ?? '#efe9dc';
    const b = '#2f3432';
    return decalTexture(
      key,
      1024,
      1024,
      (ctx, w, _h) => {
        const r = rng(509);
        const n = 4;
        const s = w / n;
        for (let y = 0; y < n; y++) {
          for (let x = 0; x < n; x++) {
            const isLight = (x + y) % 2 === 0;
            ctx.fillStyle = isLight ? a : b;
            ctx.fillRect(x * s, y * s, s, s);
            // Subtle honed marble veining on every stone square.
            ctx.save();
            ctx.beginPath();
            ctx.rect(x * s, y * s, s, s);
            ctx.clip();
            ctx.strokeStyle = isLight ? 'rgba(155,148,136,0.22)' : 'rgba(220,218,210,0.12)';
            ctx.lineWidth = 2;
            for (let v = 0; v < 3; v++) {
              ctx.beginPath();
              ctx.moveTo(x * s + r() * s, y * s);
              ctx.quadraticCurveTo(x * s + r() * s, y * s + s * 0.5, x * s + r() * s, y * s + s);
              ctx.stroke();
            }
            ctx.restore();
            ctx.strokeStyle = '#8e8980';
            ctx.lineWidth = 3;
            ctx.strokeRect(x * s + 1.5, y * s + 1.5, s - 3, s - 3);
          }
        }
      },
      { repeat: [repX, repZ] },
    );
  }

  if (floor === 'tatami') {
    return decalTexture(
      key,
      1024,
      1024,
      (ctx, w, h) => {
        ctx.fillStyle = tint ?? '#d7ca9a';
        ctx.fillRect(0, 0, w, h);
        // Fine woven igusa rush texture.
        for (let y = 0; y < h; y += 4) {
          ctx.fillStyle = y % 8 === 0 ? '#c4b581' : '#e0d5a8';
          ctx.fillRect(0, y, w, 2);
        }
        ctx.strokeStyle = '#2d3d2f';
        ctx.lineWidth = 24;
        ctx.strokeRect(12, 12, w - 24, h / 2 - 24);
        ctx.strokeRect(12, h / 2 + 12, w - 24, h / 2 - 24);
      },
      { repeat: [repX, repZ] },
    );
  }

  // Default: oak-boards (crisp 1024×1024 wide European honey oak floorboards with staggered butt joints & zero tile seams).
  const base = tint ?? '#c18d52';
  const g = woodGrain(base);
  return decalTexture(
    key,
    1024,
    1024,
    (ctx, w, h) => {
      const r = rng(101);
      ctx.fillStyle = g.base;
      ctx.fillRect(0, 0, w, h);
      const planks = 8;
      const ph = h / planks;
      const seamW = Math.max(1.8, w / 520);
      const tones = [g.light, g.base, '#b9844b', '#ca9a62', '#b37e47'];
      for (let i = 0; i < planks; i++) {
        const y = i * ph;
        const tone = tones[i % tones.length] ?? g.base;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, y, w, ph);
        ctx.fillStyle = tone;
        ctx.fill();
        ctx.clip();

        // Seamless whole-period horizontal wood grain ribbons wrapping across x = 0 and x = w!
        const tau = Math.PI * 2;
        for (let k = 0; k < 5; k++) {
          const y0 = y + (0.12 + r() * 0.76) * ph;
          const amp = ph * (0.04 + r() * 0.08);
          const freq = 1 + Math.floor(r() * 2);
          const phs = r() * tau;
          const th = Math.max(1.4, ph * (0.04 + r() * 0.06));
          ctx.fillStyle = k === 4 ? g.light : g.dark;
          ctx.globalAlpha = k === 4 ? 0.24 : 0.25;
          ctx.beginPath();
          for (let x = 0; x <= w; x += 16) {
            const py = y0 + Math.sin((x / w) * tau * freq + phs) * amp;
            if (x === 0) ctx.moveTo(x, py);
            else ctx.lineTo(x, py);
          }
          for (let x = w; x >= 0; x -= 16) {
            const py = y0 + Math.sin((x / w) * tau * freq + phs) * amp + th;
            ctx.lineTo(x, py);
          }
          ctx.closePath();
          ctx.fill();
        }
        // Top sunlit bevel catch-light + crisp horizontal plank groove.
        ctx.globalAlpha = 0.2;
        ctx.fillStyle = g.light;
        ctx.fillRect(0, y + seamW, w, Math.max(1.6, ph * 0.06));
        ctx.globalAlpha = 0.72;
        ctx.fillStyle = '#4e351e';
        ctx.fillRect(0, y, w, seamW);
        // Single staggered end-butt joint per plank (no vertical seam aligned on x = 0!).
        const seam = (((i * 293 + 137) % 760) + 120) * (w / 1024);
        ctx.fillRect(seam, y, seamW, ph);
        ctx.restore();
      }
    },
    { repeat: [repX, repZ] },
  );
}

/**
 * Procedural per-wall surface finish textures (`fluted-wood`, `finger-tile`, `plaster`).
 * @param {WallFinish} finish
 * @param {string} baseColor
 * @param {string | undefined} accentColor
 * @param {number} wallLen
 * @param {number} wallH
 * @returns {THREE.CanvasTexture | null}
 */
export function wallFinishTexture(finish, baseColor, accentColor, wallLen, wallH) {
  if (finish === 'paint') return null;
  const repX = Math.max(1, Math.round(wallLen / 1.2));
  const repY = Math.max(1, Math.round(wallH / 1.2));
  const key = `wall:${finish}:${baseColor}:${accentColor ?? ''}`;

  if (finish === 'fluted-wood') {
    const g = woodGrain(accentColor ?? baseColor);
    return decalTexture(
      key,
      512,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = g.base;
        ctx.fillRect(0, 0, w, h);
        const slats = 16;
        const sw = w / slats;
        for (let i = 0; i < slats; i++) {
          const x = i * sw;
          ctx.fillStyle = g.light;
          ctx.globalAlpha = 0.25;
          ctx.fillRect(x + 2, 0, sw * 0.45, h);
          ctx.fillStyle = g.dark;
          ctx.globalAlpha = 0.7;
          ctx.fillRect(x, 0, 3, h);
        }
        ctx.globalAlpha = 1;
      },
      { repeat: [repX, repY] },
    );
  }

  if (finish === 'finger-tile') {
    const tile = accentColor ?? baseColor;
    return decalTexture(
      key,
      512,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#e8e2d5';
        ctx.fillRect(0, 0, w, h);
        const cols = 16;
        const rows = 4;
        const cw = w / cols;
        const rh = h / rows;
        for (let rIdx = 0; rIdx < rows; rIdx++) {
          for (let cIdx = 0; cIdx < cols; cIdx++) {
            ctx.fillStyle = tile;
            ctx.fillRect(cIdx * cw + 2, rIdx * rh + 3, cw - 4, rh - 6);
            ctx.fillStyle = '#ffffff';
            ctx.globalAlpha = 0.14;
            ctx.fillRect(cIdx * cw + 4, rIdx * rh + 5, 4, rh - 10);
            ctx.globalAlpha = 1;
          }
        }
      },
      { repeat: [repX, repY] },
    );
  }

  // Plaster / limewash soft mineral clouds (radial gradients, zero hard oval edges).
  return decalTexture(
    key,
    512,
    512,
    (ctx, w, h) => {
      const r = rng(709);
      ctx.fillStyle = baseColor;
      ctx.fillRect(0, 0, w, h);
      const darkHex = accentColor ?? '#a89f92';
      for (let i = 0; i < 48; i++) {
        const cx = r() * w;
        const cy = r() * h;
        const rad = 44 + r() * 96;
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
        const col =
          r() < 0.5
            ? '255,255,255'
            : `${parseInt(darkHex.slice(1, 3), 16)},${parseInt(darkHex.slice(3, 5), 16)},${parseInt(darkHex.slice(5, 7), 16)}`;
        grad.addColorStop(0, `rgba(${col},${(0.025 + r() * 0.03).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${col},0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
      }
      // Fine trowelled mineral grain stipple.
      for (let i = 0; i < 600; i++) {
        ctx.fillStyle = r() < 0.5 ? '#ffffff' : darkHex;
        ctx.globalAlpha = 0.02 + r() * 0.025;
        ctx.fillRect(r() * w, r() * h, 1.5 + r() * 3.5, 1 + r() * 2);
      }
      ctx.globalAlpha = 1;
    },
    { repeat: [repX, repY] },
  );
}
