// Botanical procedural cel leaf data textures (alpha=shape, R=veins, G=variegation/margin,
// B=edge distance). Origin v = 0 sits strictly inside the opaque blade base (vMin <= 0 for
// heart/monstera basal lobes) so stems join leaves with zero transparent air gap.

import * as THREE from 'three';
import { fit, memoryOn } from './budget.js';
import { rng } from './style.js';
import { makeCanvas } from './texmem.js';

/** @typedef {'monstera' | 'fiddle' | 'pothos' | 'snake' | 'olive' | 'palm'} LeafSpecies */
/** @typedef {{ aspect: number, vMin: number, px: [number, number], outline?: keyof typeof OUTLINES, veins?: 'pinnate' | 'parallel' | 'arching', vk?: number, slits?: boolean, variegate?: boolean, paleVeins?: boolean, bands?: boolean, margin?: boolean, frond?: boolean, wavy?: boolean }} LeafSpec */

/**
 * Cubic bezier outline of the right half of each botanical blade, from tip `(0, 1)` back to
 * the stalk join `(0, 0)` (with negative `vMin` basal lobes on heart/monstera leaves).
 * @type {Record<'monstera' | 'heart' | 'violin' | 'ovate' | 'blade', [number, number][]>}
 */
const OUTLINES = {
  monstera: [
    [0, 1],
    [0.35, 0.96],
    [1, 0.76],
    [1, 0.4],
    [1, 0.06],
    [0.72, -0.14],
    [0.42, -0.13],
    [0.2, -0.12],
    [0.08, -0.04],
    [0, -0.02],
  ],
  heart: [
    [0, 1],
    [0.25, 0.8],
    [1, 0.62],
    [1, 0.3],
    [1, 0.02],
    [0.72, -0.16],
    [0.36, -0.15],
    [0.16, -0.14],
    [0.08, -0.04],
    [0, -0.02],
  ],
  violin: [
    [0, 1],
    [0.72, 1.04],
    [1, 0.88],
    [1, 0.68],
    [1, 0.48],
    [0.62, 0.4],
    [0.56, 0.27],
    [0.52, 0.1],
    [0.28, -0.02],
    [0, -0.02],
  ],
  ovate: [
    [0, 1],
    [0.42, 0.9],
    [1, 0.62],
    [1, 0.34],
    [1, 0.1],
    [0.58, -0.01],
    [0.28, -0.02],
    [0.16, -0.02],
    [0.08, -0.02],
    [0, -0.02],
  ],
  blade: [
    [0, 1],
    [0.18, 0.86],
    [1, 0.6],
    [1, 0.38],
    [1, 0.14],
    [0.82, 0],
    [0.55, 0],
    [0.35, 0],
    [0.18, 0],
    [0, 0],
  ],
};

/** @type {Record<LeafSpecies, LeafSpec>} */
export const LEAF_SPECS = {
  monstera: {
    aspect: 0.92,
    vMin: -0.15,
    px: [320, 352],
    outline: 'monstera',
    veins: 'pinnate',
    vk: 0.8,
    slits: true,
  },
  pothos: {
    aspect: 0.76,
    vMin: -0.16,
    px: [192, 256],
    outline: 'heart',
    veins: 'pinnate',
    vk: 0.55,
    variegate: true,
  },
  fiddle: {
    aspect: 0.68,
    vMin: -0.03,
    px: [256, 352],
    outline: 'violin',
    paleVeins: true,
    wavy: true,
  },
  olive: {
    aspect: 0.52,
    vMin: -0.02,
    px: [128, 224],
    outline: 'ovate',
    veins: 'pinnate',
    vk: 0.45,
  },
  snake: {
    aspect: 0.18,
    vMin: 0,
    px: [96, 384],
    outline: 'blade',
    bands: true,
    margin: true,
  },
  palm: {
    aspect: 0.44,
    vMin: 0,
    px: [192, 384],
    frond: true,
  },
};

/** @type {Map<string, THREE.DataTexture>} */
const cache = new Map();

/**
 * Separable box blur on alpha channel to compute smooth interior edge distance `0..1`.
 * @param {Uint8ClampedArray} rgba
 * @param {number} W
 * @param {number} H
 * @param {number} radius
 * @returns {Float32Array}
 */
function edgeDistance(rgba, W, H, radius) {
  const a = new Float32Array(W * H);
  const t = new Float32Array(W * H);
  const out = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) a[i] = (rgba[i * 4 + 3] ?? 0) / 255;
  /**
   * @param {Float32Array} src
   * @param {Float32Array} dst
   * @param {boolean} along
   * @param {number} n
   */
  const blur = (src, dst, along, n) => {
    const len = along ? W : H;
    const lines = along ? H : W;
    const step = along ? 1 : W;
    const next = along ? W : 1;
    const c = 2 * n + 1;
    for (let l = 0; l < lines; l++) {
      const o = l * next;
      let s = 0;
      for (let k = 0; k <= n && k < len; k++) s += src[o + k * step] ?? 0;
      for (let p = 0; p < len; p++) {
        dst[o + p * step] = s / c;
        if (p + n + 1 < len) s += src[o + (p + n + 1) * step] ?? 0;
        if (p - n >= 0) s -= src[o + (p - n) * step] ?? 0;
      }
    }
  };
  blur(a, t, true, radius);
  blur(t, out, false, radius);
  for (let i = 0; i < W * H; i++) {
    out[i] = (a[i] ?? 0) > 0.5 ? Math.min(1, Math.max(0, ((out[i] ?? 0) - 0.5) * 2)) : 0;
  }
  return out;
}

/**
 * Allocates a scratch 2D canvas through `texmem.js` (`makeCanvas`) and clears it after reading.
 * @param {number} W
 * @param {number} H
 */
function makeLayer(W, H) {
  const c = makeCanvas(W, H);
  const g = c.getContext('2d', { willReadFrequently: true });
  if (g !== null) {
    g.lineCap = 'round';
    g.lineJoin = 'round';
  }
  return { c, g };
}

/**
 * Returns a cached procedural botanical leaf DataTexture for `species` (shared across rooms).
 * Channel packing: R = dark veins/bands, G = light variegation/margin, B = edge distance, A = silhouette.
 * @param {LeafSpecies} species
 * @returns {THREE.DataTexture}
 */
export function leafTexture(species) {
  const existing = cache.get(species);
  if (existing !== undefined) return existing;

  const spec = LEAF_SPECS[species];
  const [W, H] = fit(spec.px[0], spec.px[1]);
  const r = rng(1000 + species.length * 7919);

  /**
   * Maps botanical `(u ∈ [-1,1], v ∈ [vMin, 1])` into canvas pixel `(x, y)` (top = tip `v = 1`).
   * @param {number} u
   * @param {number} v
   * @returns {[number, number]}
   */
  const P = (u, v) => [((u + 1) / 2) * W, H - ((v - spec.vMin) / (1 - spec.vMin)) * H];

  const shapeL = makeLayer(W, H);
  const darkL = makeLayer(W, H);
  const lightL = makeLayer(W, H);
  const shape = shapeL.g;
  const dark = darkL.g;
  const light = lightL.g;

  if (shape !== null && dark !== null && light !== null) {
    // ── Silhouette (Alpha) ──
    shape.fillStyle = '#fff';
    if (spec.frond === true) {
      // Palm / fern frond: sturdy central rachis from v = 0 straight to tip + paired swept pinnae.
      shape.strokeStyle = '#fff';
      shape.lineWidth = Math.max(4, W * 0.08);
      shape.beginPath();
      const [rx0, ry0] = P(0, 0);
      const [rx1, ry1] = P(0, 0.99);
      shape.moveTo(rx0, ry0);
      shape.lineTo(rx1, ry1);
      shape.stroke();
      for (let v = 0.04; v < 0.96; v += 0.055) {
        const len = 0.95 * Math.sin(Math.PI * Math.min(1, v * 1.06)) ** 0.65 * (0.9 + r() * 0.18);
        for (const s of [-1, 1]) {
          const [x0, y0] = P(0, v);
          const [x1, y1] = P(s * len, v + 0.07 * len + 0.025);
          const ang = Math.atan2(y1 - y0, x1 - x0);
          const L = Math.hypot(x1 - x0, y1 - y0);
          shape.save();
          shape.translate((x0 + x1) / 2, (y0 + y1) / 2);
          shape.rotate(ang);
          shape.beginPath();
          shape.ellipse(0, 0, L / 2 + 2, Math.max(3, H * 0.022), 0, 0, Math.PI * 2);
          shape.fill();
          shape.restore();
        }
      }
    } else if (spec.outline !== undefined) {
      const o = OUTLINES[spec.outline];
      const wob = spec.wavy === true ? 0.045 : 0;
      /**
       * @param {[number, number]} q
       * @param {number} s
       * @returns {[number, number]}
       */
      const pt = (q, s) => {
        const wOff = wob !== 0 ? Math.sin(q[1] * 29) * wob : 0;
        return P(s * (q[0] + wOff * q[0]), q[1]);
      };
      shape.beginPath();
      const pStart = o[0] ?? [0, 1];
      const [sx, sy] = pt(pStart, 1);
      shape.moveTo(sx, sy);
      for (let i = 1; i < o.length; i += 3) {
        const c1 = pt(o[i] ?? [0, 0], 1);
        const c2 = pt(o[i + 1] ?? [0, 0], 1);
        const c3 = pt(o[i + 2] ?? [0, 0], 1);
        shape.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], c3[0], c3[1]);
      }
      for (let i = o.length - 2; i > 0; i -= 3) {
        const c1 = pt(o[i] ?? [0, 0], -1);
        const c2 = pt(o[i - 1] ?? [0, 0], -1);
        const c3 = pt(o[i - 2] ?? [0, 0], -1);
        shape.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], c3[0], c3[1]);
      }
      shape.closePath();
      shape.fill();

      // Solid short petiole collar right at (0, 0..vMin) so the stem-to-blade join is always 100% opaque!
      const [bx, by] = P(0, 0);
      shape.beginPath();
      shape.ellipse(bx, by, Math.max(4, W * 0.075), Math.max(4, H * 0.045), 0, 0, Math.PI * 2);
      shape.fill();
    }

    // Monstera pinnate fenestration splits & midrib holes.
    if (spec.slits === true) {
      shape.globalCompositeOperation = 'destination-out';
      shape.fillStyle = '#000';
      for (const s of [-1, 1]) {
        const n = 4;
        for (let i = 0; i < n; i++) {
          const v = 0.1 + (i + 0.35 + r() * 0.25) * (0.76 / n);
          const inner = 0.18 + r() * 0.14;
          const rise = 0.12 + r() * 0.05;
          const wIn = 0.012;
          const wOut = 0.055 + r() * 0.03;
          const p0 = P(s * inner, v - wIn);
          const c1 = P(s * (inner + 0.45), v + rise * 0.3 - wOut * 0.4);
          const p1 = P(s * 1.15, v + rise - wOut);
          const p2 = P(s * 1.15, v + rise + wOut);
          const c2 = P(s * (inner + 0.45), v + rise * 0.3 + wOut * 0.4);
          const p3 = P(s * inner, v + wIn);
          shape.beginPath();
          shape.moveTo(p0[0], p0[1]);
          shape.quadraticCurveTo(c1[0], c1[1], p1[0], p1[1]);
          shape.lineTo(p2[0], p2[1]);
          shape.quadraticCurveTo(c2[0], c2[1], p3[0], p3[1]);
          shape.closePath();
          shape.fill();
          if (i < n - 1 && r() < 0.65) {
            const [hx, hy] = P(s * (0.1 + r() * 0.04), v + (0.76 / n) * 0.5);
            shape.beginPath();
            shape.ellipse(hx, hy, W * 0.03, H * 0.038, s * 0.5, 0, Math.PI * 2);
            shape.fill();
          }
        }
      }
      shape.globalCompositeOperation = 'source-over';
    }

    // ── Dark Veins / Bands (R) ──
    dark.strokeStyle = '#fff';
    /** @param {[number, number][]} pts @param {number} lw */
    const drawVein = (pts, lw) => {
      dark.lineWidth = lw;
      dark.beginPath();
      const [x0, y0] = P(pts[0]?.[0] ?? 0, pts[0]?.[1] ?? 0);
      dark.moveTo(x0, y0);
      if (pts.length === 3) {
        const [cx, cy] = P(pts[1]?.[0] ?? 0, pts[1]?.[1] ?? 0);
        const [x1, y1] = P(pts[2]?.[0] ?? 0, pts[2]?.[1] ?? 0);
        dark.quadraticCurveTo(cx, cy, x1, y1);
      } else {
        for (let i = 1; i < pts.length; i++) {
          const [xi, yi] = P(pts[i]?.[0] ?? 0, pts[i]?.[1] ?? 0);
          dark.lineTo(xi, yi);
        }
      }
      dark.stroke();
    };
    const unit = Math.min(W, H);
    if (spec.veins === 'pinnate') {
      drawVein(
        [
          [0, 0],
          [0, 0.5],
          [0, 0.96],
        ],
        unit * 0.028 * (spec.vk ?? 0.6) + 1,
      );
      for (let i = 0; i < 4; i++) {
        const v = 0.1 + (i / 4) * 0.76;
        for (const s of [-1, 1]) {
          drawVein(
            [
              [0, v],
              [s * 0.45, v + 0.08],
              [s * 0.82, v + 0.22],
            ],
            unit * 0.013,
          );
        }
      }
    }
    if (spec.bands === true) {
      for (let v = 0.05; v < 0.96; v += 0.04 + r() * 0.06) {
        dark.lineWidth = H * (0.005 + r() * 0.008);
        const amp = 0.01 + r() * 0.025;
        const ph = r() * 6;
        dark.beginPath();
        for (let u = -1; u <= 1.01; u += 0.125) {
          const [x, y] = P(u, v + Math.sin(u * 5 + ph) * amp);
          if (u === -1) dark.moveTo(x, y);
          else dark.lineTo(x, y);
        }
        dark.stroke();
      }
    }
    if (spec.frond === true) {
      drawVein(
        [
          [0, 0],
          [0, 0.97],
        ],
        W * 0.032,
      );
    }

    // ── Light Pattern / Variegation (G) ──
    light.strokeStyle = '#fff';
    light.fillStyle = '#fff';
    if (spec.variegate === true) {
      for (let k = 0; k < 2; k++) {
        const s = k === 0 ? -1 : 1;
        const v0 = 0.16 + k * 0.28;
        for (let j = 0; j < 7; j++) {
          const [ex, ey] = P(s * (0.1 + r() * 0.55), v0 + (r() - 0.3) * 0.22);
          light.beginPath();
          light.ellipse(
            ex,
            ey,
            unit * (0.025 + r() * 0.055),
            unit * (0.014 + r() * 0.03),
            s * (0.5 + r() * 0.5),
            0,
            Math.PI * 2,
          );
          light.fill();
        }
      }
    }
    if (spec.paleVeins === true) {
      light.strokeStyle = 'rgba(255,255,255,0.34)';
      light.lineWidth = W * 0.042;
      const [m0x, m0y] = P(0, 0);
      const [m1x, m1y] = P(0, 0.94);
      light.beginPath();
      light.moveTo(m0x, m0y);
      light.lineTo(m1x, m1y);
      light.stroke();
      light.lineWidth = W * 0.02;
      for (let i = 0; i < 6; i++) {
        const v = 0.1 + i * 0.13;
        for (const s of [-1, 1]) {
          const [x0, y0] = P(0, v);
          const [cx, cy] = P(s * 0.5, v + 0.06);
          const [x1, y1] = P(s * 0.84, v + 0.16);
          light.beginPath();
          light.moveTo(x0, y0);
          light.quadraticCurveTo(cx, cy, x1, y1);
          light.stroke();
        }
      }
    }
  }

  const A = shape !== null ? shape.getImageData(0, 0, W, H).data : new Uint8ClampedArray(W * H * 4);
  const R = dark !== null ? dark.getImageData(0, 0, W, H).data : new Uint8ClampedArray(W * H * 4);
  const G = light !== null ? light.getImageData(0, 0, W, H).data : new Uint8ClampedArray(W * H * 4);
  // Release scratch 2D canvases immediately so zero extra memory lingers.
  shapeL.c.width = shapeL.c.height = 0;
  darkL.c.width = darkL.c.height = 0;
  lightL.c.width = lightL.c.height = 0;

  const inside = edgeDistance(A, W, H, Math.max(3, Math.round(Math.min(W, H) * 0.07)));
  const data = new Uint8Array(W * H * 4);
  let vMinOpaque = 1;
  let vMaxOpaque = 0;

  for (let y = 0; y < H; y++) {
    const ty = H - 1 - y; // DataTexture row 0 = v = 0 (leaf base)
    let rowOpaque = false;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const o = (ty * W + x) * 4;
      const a = A[i + 3] ?? 0;
      const b = inside[y * W + x] ?? 0;
      let g = G[i] ?? 0;
      if (spec.margin === true) g = Math.max(g, b < 0.45 ? 255 : 0);
      data[o] = Math.min(R[i] ?? 0, a);
      data[o + 1] = Math.min(g, a);
      data[o + 2] = Math.round(b * 255);
      data[o + 3] = a;
      if (a >= 128) rowOpaque = true;
    }
    if (rowOpaque) {
      const v = (ty + 0.5) / H;
      if (v < vMinOpaque) vMinOpaque = v;
      if (v > vMaxOpaque) vMaxOpaque = v;
    }
  }

  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.flipY = false;
  tex.needsUpdate = true;
  tex.userData['shared'] = true;
  tex.userData['pixelSize'] = [W, H];
  tex.userData['opaqueVRange'] = vMinOpaque <= vMaxOpaque ? [vMinOpaque, vMaxOpaque] : [0, 1];
  if (memoryOn) {
    const prev = tex.onUpdate;
    tex.onUpdate = () => {
      tex.onUpdate = prev;
      tex.image = { width: 1, height: 1, data: new Uint8Array(4) };
      if (typeof prev === 'function') prev();
    };
  }

  cache.set(species, tex);
  return tex;
}
