// Procedural cel-shaded book & library kit ("the leaves.js of books"):
// 1-canvas packed spine atlases, recessed cream page blocks, natural standing/leaning/stacked
// runs, sloped magazine box files, gilt-lettered frieze decals, and brass shelf card holders.

import * as THREE from 'three';
import { capPx, fit } from './budget.js';
import { decalTexture } from './decals.js';
import { extrude, roundedBox } from './geom.js';
import { BOOKS, P, rng } from './style.js';
import { drawLater, makeCanvas } from './texmem.js';

/**
 * @typedef {import('./build.js').PartKit} PartKit
 * @typedef {'leather' | 'cloth' | 'jacket' | 'paper' | 'folio' | 'series'} SpineKind
 * @typedef {{
 *   kind: SpineKind,
 *   col: string,
 *   acc: string,
 *   alt: string,
 *   h: number,
 *   t: number,
 *   d: number,
 *   seed: number,
 *   vol?: number,
 *   title?: string,
 * }} BookSpec
 * @typedef {{
 *   kind: 'stand' | 'lean' | 'lie',
 *   b: BookSpec,
 *   x: number,
 *   y: number,
 *   zFront: number,
 *   angle?: number,
 *   yaw?: number,
 *   uv?: [number, number, number, number],
 * }} PlannedBook
 * @typedef {{
 *   kind: 'decor',
 *   decor: string,
 *   x: number,
 *   y: number,
 *   zFront: number,
 *   glaze?: string,
 * }} PlannedDecor
 * @typedef {{
 *   pal: string[],
 *   kinds: Partial<Record<SpineKind, number>>,
 *   h: [number, number],
 *   t: [number, number],
 *   d: [number, number],
 *   sets?: number,
 *   stack?: number,
 *   onStack?: string,
 *   big?: boolean,
 *   series?: boolean,
 * }} BookGenreSpec
 */

const D2R = Math.PI / 180;
const SERIF = '"Baskerville", "Libre Baskerville", "Big Caslon", Georgia, serif';

/** @param {number} a @param {number} b @param {number} t */
const lerp = (a, b, t) => a + (b - a) * t;
/** @param {number} v @param {number} a @param {number} b */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * @template T
 * @param {() => number} r
 * @param {readonly T[]} arr
 * @param {T} fallback
 * @returns {T}
 */
function pick(r, arr, fallback) {
  return arr[Math.floor(r() * arr.length)] ?? fallback;
}

/** @param {string} hex */
function luma(hex) {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

/**
 * Darkens (`k < 1`) or lightens (`k > 1`) a hex colour for spine bands and panels.
 * @param {string} hex
 * @param {number} k
 */
function shadeHex(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v =>
    clamp(Math.round(k > 1 ? v + (255 - v) * (k - 1) : v * k), 0, 255),
  );
  return `#${ch.map(v => v.toString(16).padStart(2, '0')).join('')}`;
}

/** @type {Record<string, BookGenreSpec>} */
export const BOOK_GENRES = {
  classics: {
    pal: BOOKS.leather,
    kinds: { leather: 6, cloth: 3 },
    h: [0.2, 0.245],
    t: [0.026, 0.044],
    d: [0.15, 0.19],
    sets: 0.55,
  },
  literary: {
    pal: BOOKS.literary,
    kinds: { jacket: 5, paper: 4, cloth: 2 },
    h: [0.17, 0.238],
    t: [0.019, 0.036],
    d: [0.135, 0.175],
    stack: 0.45,
  },
  art: {
    pal: BOOKS.art,
    kinds: { folio: 5, jacket: 2, cloth: 1 },
    h: [0.22, 0.255],
    t: [0.022, 0.048],
    d: [0.185, 0.225],
    stack: 1,
    big: true,
  },
  history: {
    pal: BOOKS.history,
    kinds: { cloth: 5, jacket: 4, leather: 1 },
    h: [0.195, 0.245],
    t: [0.024, 0.048],
    d: [0.15, 0.19],
    sets: 0.3,
  },
  philosophy: {
    pal: BOOKS.philosophy,
    kinds: { paper: 5, cloth: 3, leather: 2 },
    h: [0.178, 0.23],
    t: [0.018, 0.034],
    d: [0.13, 0.165],
    sets: 0.28,
  },
  science: {
    pal: BOOKS.science,
    kinds: { jacket: 5, paper: 4, cloth: 1 },
    h: [0.175, 0.236],
    t: [0.02, 0.04],
    d: [0.14, 0.18],
    stack: 0.4,
  },
  crime: {
    pal: BOOKS.crime,
    kinds: { paper: 6, jacket: 4 },
    h: [0.178, 0.225],
    t: [0.02, 0.038],
    d: [0.125, 0.16],
    stack: 1,
    onStack: 'magnifier',
  },
  economics: {
    pal: BOOKS.economics,
    kinds: { jacket: 5, cloth: 3, paper: 2 },
    h: [0.195, 0.24],
    t: [0.022, 0.046],
    d: [0.145, 0.185],
    stack: 0.4,
  },
};

/**
 * Picks a single book specification for `genre`, optionally continuing a matching multi-volume set.
 * @param {BookGenreSpec} g
 * @param {() => number} r
 * @param {number} maxH
 * @param {number} maxD
 * @param {{ b: BookSpec, left: number, vol: number } | null} set
 * @returns {BookSpec}
 */
function makeBookSpec(g, r, maxH, maxD, set) {
  if (set !== null && set.left > 0) {
    set.left--;
    return {
      ...set.b,
      t: set.b.t * (0.94 + r() * 0.12),
      seed: Math.floor(r() * 1e6),
      vol: ++set.vol,
    };
  }
  /** @type {[SpineKind, number][]} */
  const entries = [];
  for (const kk of /** @type {const} */ ([
    'leather',
    'cloth',
    'jacket',
    'paper',
    'folio',
    'series',
  ])) {
    const n = g.kinds[kk];
    if (n !== undefined && n > 0) entries.push([kk, n]);
  }
  const total = entries.reduce((s, [, n]) => s + n, 0);
  let roll = r() * total;
  /** @type {SpineKind} */
  let kind = entries[0]?.[0] ?? 'cloth';
  for (const [kk, n] of entries) {
    roll -= n;
    if (roll < 0) {
      kind = kk;
      break;
    }
  }
  const col = pick(r, g.pal, BOOKS.cloth[0] ?? '#3d5a4a');
  const light = luma(col) > 0.55;
  const acc =
    kind === 'leather' || (kind === 'cloth' && !light)
      ? BOOKS.gilt
      : light
        ? pick(r, BOOKS.darkInk, '#24211e')
        : pick(r, BOOKS.lightInk, '#efe5cc');
  const h = Math.min(maxH - 0.012, lerp(g.h[0], g.h[1], r() ** 0.8));
  const t = lerp(g.t[0], g.t[1], r() ** 1.35);
  const d = Math.min(maxD, lerp(g.d[0], g.d[1], r()));
  return {
    kind,
    col,
    acc,
    alt: pick(r, g.pal, col),
    h,
    t,
    d,
    seed: Math.floor(r() * 1e6),
  };
}

/**
 * Solves lean angle (radians) so a book's top corner rests against its upright neighbour
 * and its foot rests flush on the shelf inside `gap`.
 * @param {number} h
 * @param {number} t
 * @param {number} gap
 * @returns {number}
 */
export function solveLean(h, t, gap) {
  let lo = 0;
  let hi = 30 * D2R;
  for (let i = 0; i < 20; i++) {
    const m = (lo + hi) / 2;
    if (h * Math.sin(m) + t * Math.cos(m) > gap) hi = m;
    else lo = m;
  }
  return lo;
}

/**
 * Plans standing runs, matching sets, horizontal stacks, and leaning end books across `[x0, x1]`.
 * @param {{
 *   genre: string,
 *   r: () => number,
 *   x0: number,
 *   x1: number,
 *   shelfY: number,
 *   bayH: number,
 *   zFront: number,
 *   maxD: number,
 *   openR?: boolean,
 * }} cfg
 * @returns {{ books: PlannedBook[], decors: PlannedDecor[] }}
 */
export function planBookRun({ genre, r, x0, x1, shelfY, bayH, zFront, maxD, openR = true }) {
  const g = BOOK_GENRES[genre] ?? BOOK_GENRES['literary'];
  /** @type {PlannedBook[]} */
  const books = [];
  /** @type {PlannedDecor[]} */
  const decors = [];
  if (g === undefined || x1 - x0 < 0.05) return { books, decors };

  let x = x0;
  /** @type {{ b: BookSpec, left: number, vol: number } | null} */
  let set = null;
  const wantStack = (g.stack ?? 0) >= 1 ? 1 : r() < (g.stack ?? 0) ? 1 : 0;
  const stackTarget = wantStack > 0 ? lerp(x0, x1, 0.35 + r() * 0.3) : Infinity;
  let stacked = false;

  while (x < x1 - 0.016) {
    if (!stacked && x >= stackTarget - 0.1 && x1 - x > 0.25) {
      stacked = true;
      const L = Math.min(g.big === true ? 0.26 : 0.21 + r() * 0.03, x1 - x - 0.022);
      const count = g.big === true ? 3 : 3 + Math.floor(r() * 2);
      let curY = shelfY;
      for (let i = 0; i < count && curY - shelfY < bayH - 0.095; i++) {
        const b = makeBookSpec(g, r, bayH, maxD, null);
        const bt = g.big === true ? 0.022 + r() * 0.018 : 0.021 + r() * 0.014;
        const len = Math.max(0.14, L - i * 0.012 - r() * 0.008);
        books.push({
          kind: 'lie',
          b: {
            ...b,
            kind: b.kind === 'leather' ? 'cloth' : b.kind,
            t: bt,
            h: len,
            d: Math.min(maxD, Math.max(0.14, b.d)),
          },
          x: x + 0.008 + L / 2 + (r() - 0.5) * 0.01,
          y: curY,
          zFront,
          yaw: (r() - 0.5) * 6,
        });
        curY += bt + 0.0012;
      }
      if (g.onStack !== undefined) {
        decors.push({ kind: 'decor', decor: g.onStack, x: x + 0.008 + L / 2, y: curY, zFront });
      }
      x += L + 0.018;
      continue;
    }

    if (set === null && (g.sets ?? 0) > 0 && r() < (g.sets ?? 0) * 0.28) {
      set = { b: makeBookSpec(g, r, bayH, maxD, null), left: 2 + Math.floor(r() * 3), vol: 1 };
    }
    const b = makeBookSpec(g, r, bayH, maxD, set);
    if (set !== null && set.left <= 0) set = null;
    if (x + b.t > x1) break;
    books.push({ kind: 'stand', b, x: x + b.t / 2, y: shelfY, zFront });
    x += b.t + (r() < 0.14 ? 0.0035 : 0.0014);
  }

  const gap = x1 - x;
  const standing = books.filter(e => e.kind === 'stand');
  const last = standing.at(-1);
  if (gap > 0.048 && last !== undefined && openR) {
    const b = makeBookSpec(g, r, bayH, maxD, null);
    b.t = clamp(b.t, 0.02, 0.032);
    b.h = Math.min(b.h, last.b.h * (0.82 + r() * 0.12));
    const a = solveLean(b.h, b.t, gap - 0.006);
    if (a > 0.05) {
      books.push({
        kind: 'lean',
        b,
        x: x + 0.002 + b.h * Math.sin(a),
        y: shelfY,
        zFront,
        angle: a,
      });
    }
  } else if (gap > 0.004 && standing.length > 2) {
    const denom = Math.max(1, standing.length - 1);
    standing.forEach((e, i) => {
      e.x += (gap - 0.002) * (i / denom);
    });
  }

  return { books, decors };
}

/**
 * Draws one leather-bound spine with raised ribs, gilt rules, inset title plate, and fleurons.
 * @param {CanvasRenderingContext2D} g
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {BookSpec} b
 */
function drawLeatherSpine(g, x, y, w, h, b) {
  const cx = x + w / 2;
  const nb = 4 + (b.seed % 2);
  const top = h * 0.08;
  const step = (h - 2 * top) / (nb + 1);
  const band = Math.max(2.5, h * 0.016);
  const line = Math.max(1, w * 0.045);

  g.fillStyle = b.acc;
  g.fillRect(x, y + h * 0.025, w, line);
  g.fillRect(x, y + h * 0.025 + line * 2.2, w, line);
  g.fillRect(x, y + h * 0.975 - line, w, line);
  g.fillRect(x, y + h * 0.975 - line * 3.2, w, line);

  for (let i = 1; i <= nb; i++) {
    const by = y + top + step * i;
    g.fillStyle = shadeHex(b.col, 0.72);
    g.fillRect(x, by - band / 2, w, band);
    g.fillStyle = b.acc;
    g.fillRect(x, by - band / 2 - line * 1.6, w, line);
    g.fillRect(x, by + band / 2 + line * 0.6, w, line);
  }

  const ly0 = y + top + step + band;
  const ly1 = y + top + step * 2 - band;
  g.fillStyle = luma(b.col) < 0.2 ? '#6e2430' : '#1f1b18';
  g.fillRect(x + w * 0.1, ly0 + line, w * 0.8, Math.max(2, ly1 - ly0 - 2 * line));
  g.strokeStyle = b.acc;
  g.lineWidth = line;
  g.strokeRect(x + w * 0.1, ly0 + line, w * 0.8, Math.max(2, ly1 - ly0 - 2 * line));

  const mid = (ly0 + ly1) / 2;
  g.fillStyle = b.acc;
  g.fillRect(cx - w * 0.28, mid - h * 0.012, w * 0.56, Math.max(1, h * 0.01));
  g.fillRect(cx - w * 0.2, mid + h * 0.006, w * 0.4, Math.max(1, h * 0.008));

  for (let i = 2; i <= nb; i++) {
    const fy = y + top + step * (i + 0.5);
    const s = Math.min(w * 0.18, step * 0.18);
    g.beginPath();
    g.moveTo(cx, fy - s);
    g.lineTo(cx + s * 0.75, fy);
    g.lineTo(cx, fy + s);
    g.lineTo(cx - s * 0.75, fy);
    g.closePath();
    g.fill();
  }
}

/**
 * Draws one cloth, jacket, paperback, or folio spine onto the shared spine atlas canvas.
 * @param {CanvasRenderingContext2D} g
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {BookSpec} b
 */
export function drawSpine(g, x, y, w, h, b) {
  const r = rng(b.seed || 1);
  const cx = x + w / 2;
  /** @param {number} bx @param {number} y0 @param {number} y1 @param {number} bw @param {string} col */
  const bar = (bx, y0, y1, bw, col) => {
    g.fillStyle = col;
    g.beginPath();
    g.roundRect(bx - bw / 2, y0, bw, Math.max(1, y1 - y0), Math.min(bw / 2, 3));
    g.fill();
  };

  g.fillStyle = b.col;
  g.fillRect(x - 2, y - 2, w + 4, h + 4);

  if (b.kind === 'leather') {
    drawLeatherSpine(g, x, y, w, h, b);
    return;
  }

  if (b.kind === 'cloth') {
    const line = Math.max(1, w * 0.05);
    g.fillStyle = b.acc;
    for (const fy of [0.035, 0.06, 0.94, 0.965]) g.fillRect(x, y + h * fy, w, line);
    if (r() < 0.5) {
      g.fillStyle = shadeHex(b.col, 0.78);
      g.fillRect(x, y + h * 0.1, w, h * 0.14);
    }
    g.fillStyle = b.acc;
    const rows = 2 + Math.floor(r() * 2);
    for (let i = 0; i < rows; i++) {
      g.fillRect(
        cx - w * (0.32 - i * 0.05),
        y + h * (0.13 + i * 0.035),
        w * (0.64 - i * 0.1),
        Math.max(1, h * 0.012),
      );
    }
    g.fillRect(cx - w * 0.22, y + h * 0.36, w * 0.44, Math.max(1, h * 0.008));
    g.beginPath();
    g.arc(cx, y + h * 0.87, Math.min(w * 0.18, h * 0.02), 0, Math.PI * 2);
    g.fill();
    return;
  }

  // Jackets, paperbacks, folios: colour blocks, ruled title blocks, vertical titles, imprints.
  const block = r();
  if (block < 0.35) {
    g.fillStyle = b.alt === b.col ? shadeHex(b.col, 0.75) : b.alt;
    g.fillRect(x, y + h * (r() < 0.5 ? 0 : 0.62), w, h * 0.38);
  } else if (block < 0.5) {
    g.fillStyle = b.acc;
    g.fillRect(x, y + h * 0.08, w, h * 0.025);
    g.fillRect(x, y + h * 0.89, w, h * 0.025);
  }

  const tw = w * (b.kind === 'folio' ? 0.5 : 0.36 + r() * 0.12);
  const t0 = y + h * (0.1 + r() * 0.06);
  const t1 = t0 + h * (0.32 + r() * 0.24);
  const style = r();

  if (b.title !== undefined && b.title !== '') {
    g.save();
    g.translate(cx, y + h * 0.12);
    g.rotate(Math.PI / 2);
    g.fillStyle = b.acc;
    g.font = `700 ${Math.max(8, Math.round(w * 0.44))}px "Helvetica Neue", Arial, sans-serif`;
    g.textBaseline = 'middle';
    g.fillText(b.title, 0, 0, h * 0.68);
    g.restore();
  } else if (style < 0.46 || w < 22) {
    bar(cx, t0, t1, tw, b.acc);
    if (r() < 0.75) bar(cx, t1 + h * 0.05, t1 + h * (0.12 + r() * 0.1), tw * 0.6, b.acc);
  } else if (style < 0.76) {
    const ty = y + h * (0.1 + r() * 0.05);
    const line = Math.max(1, w * 0.04);
    g.fillStyle = b.acc;
    g.fillRect(x + w * 0.08, ty, w * 0.84, line);
    g.fillRect(x + w * 0.08, ty + h * 0.13, w * 0.84, line);
    for (let i = 0; i < 2; i++) {
      g.fillRect(
        cx - w * (0.3 - i * 0.08),
        ty + h * (0.035 + i * 0.045),
        w * (0.6 - i * 0.16),
        Math.max(1, h * 0.016),
      );
    }
    g.fillRect(cx - w * 0.18, ty + h * 0.24, w * 0.36, Math.max(1, h * 0.01));
  } else {
    const ly = y + h * (0.14 + r() * 0.08);
    const lh = h * (0.2 + r() * 0.12);
    g.fillStyle = b.acc;
    g.beginPath();
    g.roundRect(x + w * 0.14, ly, w * 0.72, lh, 3);
    g.fill();
    bar(cx, ly + lh * 0.18, ly + lh * 0.82, w * 0.16, b.col);
  }

  if (b.kind === 'paper' && r() < 0.5) {
    g.fillStyle = BOOKS.imprint;
    g.fillRect(x, y + h * 0.86, w, h * 0.1);
    g.fillStyle = '#efe5cc';
    g.fillRect(x, y + h * 0.89, w, h * 0.04);
  } else {
    g.fillStyle = b.acc;
    g.beginPath();
    g.roundRect(cx - w * 0.2, y + h * 0.88, w * 0.4, Math.min(w * 0.4, h * 0.05), 2);
    g.fill();
  }
}

/**
 * Packs EVERY book in `items` onto ONE single budgeted spine-atlas `CanvasTexture` and builds
 * every standing, leaning, and lying book with baked local transforms (so `mergeStatic()`
 * collapses all spines into 1 single draw call and all book bodies into ~2 draw calls!).
 * @param {PartKit} k
 * @param {PlannedBook[]} items
 * @param {{ maxTexPx?: number, prefix?: string }} [opts]
 */
export function buildBookAtlasMeshes(k, items, { maxTexPx = 1536, prefix = 'bk' } = {}) {
  if (items.length === 0) return;

  // Multi-row atlas packing keeps aspect ratio sane (e.g. 2–3 rows × ~35 books per row)
  // so 80+ books still stay sharp inside 1024–1536 px (~0.45 MPx total VRAM!).
  const rows = items.length > 44 ? 3 : items.length > 18 ? 2 : 1;
  const perRow = Math.ceil(items.length / rows);
  const pad = 2;
  const m = 2;
  const maxW = Math.min(capPx(maxTexPx), 1536);
  const rowW = Math.max(
    0.1,
    ...Array.from({ length: rows }, (_, ri) =>
      items.slice(ri * perRow, (ri + 1) * perRow).reduce((s, e) => s + e.b.t, 0),
    ),
  );
  const maxH = Math.max(0.15, ...items.map(e => e.b.h));
  const ppmX = (maxW - perRow * pad * 2 - m * 2) / rowW;
  const ppm = Math.min(900, Math.max(240, ppmX));
  const rowHpx = Math.ceil(maxH * ppm) + pad * 2;
  const rawW = Math.min(maxW, Math.ceil(rowW * ppm + perRow * pad * 2 + m * 2));
  const rawH = Math.ceil(rows * rowHpx + m * 2);
  const [cw, ch, sc] = fit(rawW, rawH);

  /** @type {{ b: BookSpec, x: number, y: number, w: number, h: number, uv: [number, number, number, number] }[]} */
  const spots = [];
  for (let ri = 0; ri < rows; ri++) {
    let cx = m * sc;
    const rowTop = m * sc + ri * rowHpx * sc;
    const slice = items.slice(ri * perRow, (ri + 1) * perRow);
    for (const e of slice) {
      const wPx = Math.max(4, e.b.t * ppm * sc);
      const hPx = Math.max(12, e.b.h * ppm * sc);
      const xPx = cx + pad * sc;
      const yPx = rowTop + (rowHpx * sc - pad * sc - hPx);
      cx += wPx + pad * 2 * sc;
      const u0 = xPx / cw;
      const u1 = (xPx + wPx) / cw;
      const vTop = 1 - yPx / ch;
      const vBot = 1 - (yPx + hPx) / ch;
      e.uv = [u0, u1, vTop, vBot];
      spots.push({ b: e.b, x: xPx, y: yPx, w: wPx, h: hPx, uv: e.uv });
    }
  }

  const tex = new THREE.CanvasTexture(makeCanvas(cw, ch));
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  drawLater(tex, cw, ch, g => {
    g.fillStyle = '#24201c';
    g.fillRect(0, 0, cw, ch);
    for (const s of spots) drawSpine(g, s.x, s.y, s.w, s.h, s.b);
  });

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const eul = new THREE.Euler();
  const posV = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);

  items.forEach((e, idx) => {
    const { b } = e;
    const part = `${prefix}_${idx}`;
    const gloss = b.kind === 'leather' ? 0.3 : b.kind === 'jacket' ? 0.25 : 0.06;
    const isLying = e.kind === 'lie';
    const y0 = isLying ? -b.h / 2 : 0;

    if (e.kind === 'stand') {
      m4.makeTranslation(e.x, e.y, e.zFront);
    } else if (e.kind === 'lean') {
      const a = e.angle ?? 0.2;
      const pivotM = new THREE.Matrix4().compose(
        posV.set(e.x, e.y, e.zFront),
        q.setFromEuler(eul.set(0, 0, a)),
        one,
      );
      m4.multiplyMatrices(pivotM, new THREE.Matrix4().makeTranslation(b.t / 2, 0, 0));
    } else {
      const yawM = new THREE.Matrix4().compose(
        posV.set(e.x, e.y + b.t / 2, e.zFront),
        q.setFromEuler(eul.set(0, (e.yaw ?? 0) * D2R, 0)),
        one,
      );
      const rollM = new THREE.Matrix4().makeRotationZ(Math.PI / 2);
      m4.multiplyMatrices(yawM, rollM);
    }

    // Book boards/body (rounded edges for leather/cloth, crisp edges for paperbacks/jackets).
    const bodyGeo =
      b.kind === 'leather' || b.kind === 'cloth'
        ? roundedBox(b.t, b.h, b.d, 0.0018, 1)
        : new THREE.BoxGeometry(b.t, b.h, b.d);
    bodyGeo.translate(0, y0 + b.h / 2, -b.d / 2);
    bodyGeo.applyMatrix4(m4);
    k.mesh(bodyGeo, { color: b.col, gloss, shade: 0.95, part, noSettle: true });

    // Recessed cream page block showing cleanly along the top edge (0.8 mm proud to avoid coplanar).
    const pageGeo = new THREE.BoxGeometry(
      Math.max(0.004, b.t - 0.0045),
      0.0032,
      Math.max(0.04, b.d - 0.009),
    );
    pageGeo.translate(0, y0 + b.h - 0.0008, -b.d / 2 - 0.003);
    pageGeo.applyMatrix4(m4);
    k.mesh(pageGeo, {
      color: BOOKS.pages,
      gloss: 0.04,
      shade: 0.85,
      warm: 0.7,
      part,
      noSettle: true,
    });

    // Spine decal plane stepped +0.8 mm proud of front, sharing `part` ID so zero ink border!
    const uv = e.uv ?? [0, 1, 1, 0];
    const spineGeo = new THREE.PlaneGeometry(
      Math.max(0.004, b.t - 0.001),
      Math.max(0.04, b.h - 0.001),
    );
    spineGeo.setAttribute(
      'uv',
      new THREE.Float32BufferAttribute([uv[0], uv[2], uv[1], uv[2], uv[0], uv[3], uv[1], uv[3]], 2),
    );
    spineGeo.translate(0, y0 + b.h / 2, 0.0008);
    spineGeo.applyMatrix4(m4);
    k.decal(spineGeo, tex, { shade: 0.78, gloss, part, noSettle: true });
  });
}

/**
 * Places a single closed lying book (top/bottom boards, rounded spine, recessed cream page block)
 * for coffee tables, desks, and side tables.
 * @param {PartKit} k
 * @param {{ x: number, y: number, z: number, w: number, t: number, d: number, color: string, yaw?: number, part: string, parent?: THREE.Object3D }} cfg
 */
export function placeClosedBook(k, { x, y, z, w, t, d, color, yaw = 0, part, parent }) {
  const b = 0.003;
  const pageH = Math.max(0.004, t - 2 * b);
  const m4 = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)),
    new THREE.Vector3(1, 1, 1),
  );
  /**
   * @param {THREE.BufferGeometry} g
   * @param {string} col
   * @param {number} gloss
   * @param {string} idPart
   */
  const put = (g, col, gloss, idPart) => {
    g.applyMatrix4(m4);
    k.mesh(g, {
      color: col,
      gloss,
      shade: 0.9,
      part: idPart,
      noSettle: true,
      ...(parent !== undefined ? { parent } : {}),
    });
  };

  const bot = roundedBox(w, b, d, 0.001, 1);
  bot.translate(0, b / 2, 0);
  put(bot, color, 0.1, part);

  const top = roundedBox(w, b, d, 0.001, 1);
  top.translate(0, t - b / 2, 0);
  put(top, color, 0.1, part);

  const spine = roundedBox(b * 1.4, t, d, 0.0012, 1);
  spine.translate(-w / 2 + b * 0.7, t / 2, 0);
  put(spine, color, 0.12, part);

  const pages = new THREE.BoxGeometry(w - b * 1.4 - 0.006, pageH, d - 0.008);
  pages.translate(b * 0.5, t / 2, 0);
  put(pages, BOOKS.pages, 0.04, `${part}_pg`);
}

/**
 * Generates an upright circular pull-ring polyline facing `+Z`.
 * @param {number} rx
 * @param {number} ry
 * @param {number} rz
 * @returns {THREE.Vector3[]}
 */
function pullRingPts(rx, ry, rz) {
  return Array.from({ length: 17 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    return new THREE.Vector3(rx + Math.cos(a) * 0.011, ry + Math.sin(a) * 0.011, rz);
  });
}

/**
 * Places a neat row of sloped archival magazine box files with brass label frames,
 * brass pull rings, and peeking cream paper issues.
 * @param {PartKit} k
 * @param {{ x0: number, x1: number, shelfY: number, bayH: number, zFront: number, r: () => number, prefix: string }} cfg
 */
export function placeMagazineFiles(k, { x0, x1, shelfY, bayH, zFront, r, prefix }) {
  const fw = 0.072;
  const gap = 0.008;
  const fh = Math.min(bayH - 0.018, 0.235);
  const fd = 0.22;

  BOOKS.files.forEach((col, i) => {
    const x = x0 + 0.008 + i * (fw + gap);
    if (x + fw > x1) return;
    const part = `${prefix}file${i}`;
    // Sloped side profile extruded across `fw`: tall spine front, low angled back.
    const boxGeo = extrude(
      [
        [0, 0],
        [fd, 0],
        [fd, fh * 0.42],
        [fd * 0.42, fh],
        [0, fh],
      ],
      fw,
      0.001,
    );
    boxGeo.rotateY(Math.PI / 2);
    boxGeo.translate(x + fw / 2, shelfY, zFront);
    k.mesh(boxGeo, { color: col, gloss: 0.08, shade: 0.95, part, noSettle: true });

    // Brass label frame + cream label card + brass pull ring.
    k.rounded(fw * 0.6, 0.044, 0.0024, 0.0006, {
      mat: 'brass',
      pos: [x + fw / 2, shelfY + fh * 0.64, zFront + 0.0014],
      part: `${part}_lf`,
      noSettle: true,
    });
    k.box(fw * 0.48, 0.033, 0.001, {
      color: BOOKS.card,
      gloss: 0.04,
      shade: 0.6,
      pos: [x + fw / 2, shelfY + fh * 0.64, zFront + 0.0031],
      part: `${part}_lc`,
      noSettle: true,
    });
    k.tube(pullRingPts(x + fw / 2, shelfY + fh * 0.24, zFront + 0.0045), 0.002, 0.002, 6, {
      mat: 'brass',
      part: `${part}_rg`,
      noSettle: true,
    });

    // Three paper issues peeking over the sloped top.
    for (let j = 0; j < 3; j++) {
      const ih = fh * (0.84 - j * 0.05 - r() * 0.025);
      k.box(fw - 0.014, ih, 0.006, {
        color: j % 2 === 1 ? '#f1e5d2' : '#e5d7bd',
        gloss: 0.04,
        shade: 0.85,
        pos: [x + fw / 2, shelfY + ih / 2 + 0.004, zFront - fd * (0.62 + j * 0.12)],
        part: `${part}_is${j}`,
        noSettle: true,
      });
    }
  });
}

/**
 * Gilt-lettered dark architectural frieze decal with double-ruled panels and gilt lozenges.
 * @param {[string, number, number][]} headers
 * @param {number} w
 * @param {number} h
 * @param {number} bays
 * @param {number} uprightT
 * @returns {THREE.CanvasTexture}
 */
export function friezeTexture(headers, w, h, bays, uprightT) {
  const key = `frieze:${headers.map(x => x.join(',')).join('|')}:${w.toFixed(2)}:${bays}`;
  const ppm0 = Math.min(1200, 1536 / Math.max(0.5, w));
  const W = Math.max(256, Math.round(w * ppm0));
  const H = Math.max(84, Math.round(h * ppm0));
  const colW = (w - uprightT) / bays;
  return decalTexture(key, W, H, (g, cw, ch) => {
    const ppm = cw / w;
    /** @param {number} m */
    const X = m => (m + w / 2) * ppm;
    g.fillStyle = BOOKS.frieze;
    g.fillRect(0, 0, cw, ch);
    headers.forEach(([text, from, to], i) => {
      const x0 = X(-w / 2 + uprightT / 2 + from * colW) + ch * 0.32;
      const x1 = X(-w / 2 + uprightT / 2 + (to + 1) * colW) - ch * 0.32;
      if (x1 - x0 < ch * 0.5) return;
      g.strokeStyle = BOOKS.gilt;
      g.lineWidth = Math.max(1.5, ch * 0.032);
      g.strokeRect(x0, ch * 0.14, x1 - x0, ch * 0.72);
      g.lineWidth = Math.max(1, ch * 0.014);
      g.strokeRect(x0 + ch * 0.07, ch * 0.21, x1 - x0 - ch * 0.14, ch * 0.58);
      g.fillStyle = BOOKS.gilt;
      g.font = `600 ${Math.max(12, Math.round(ch * 0.4))}px ${SERIF}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text.split('').join('\u200A'), (x0 + x1) / 2, ch * 0.53, (x1 - x0) * 0.88);
      if (i > 0) {
        const xm = X(-w / 2 + uprightT / 2 + from * colW);
        const s = ch * 0.16;
        g.beginPath();
        g.moveTo(xm, ch / 2 - s);
        g.lineTo(xm + s * 0.7, ch / 2);
        g.lineTo(xm, ch / 2 + s);
        g.lineTo(xm - s * 0.7, ch / 2);
        g.closePath();
        g.fill();
      }
    });
  });
}

/**
 * Cream serif library section card texture for brass shelf card holders.
 * @param {string} text
 * @returns {THREE.CanvasTexture}
 */
export function shelfCardTexture(text) {
  return decalTexture(`card:${text}`, 384, 96, (g, W, H) => {
    g.fillStyle = BOOKS.card;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = BOOKS.cardInk;
    g.lineWidth = Math.max(1, H * 0.035);
    g.globalAlpha = 0.55;
    g.strokeRect(H * 0.1, H * 0.13, W - H * 0.2, H - H * 0.26);
    g.globalAlpha = 1;
    g.fillStyle = BOOKS.cardInk;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let size = H * 0.54;
    g.font = `700 ${Math.round(size)}px ${SERIF}`;
    while (g.measureText(text).width > W * 0.84 && size > 10) {
      size *= 0.92;
      g.font = `700 ${Math.round(size)}px ${SERIF}`;
    }
    g.fillText(text, W / 2, H * 0.54);
  });
}

/**
 * Places a brass shelf-lip section card holder (frame + twin screw ears + serif cream card).
 * @param {PartKit} k
 * @param {{ text: string, x: number, y: number, zFront: number, part: string }} cfg
 */
export function placeShelfCard(k, { text, x, y, zFront, part }) {
  const ch = 0.028;
  const cw = clamp(0.06 + text.length * 0.0085, 0.115, 0.2);
  k.rounded(cw, ch, 0.003, 0.0008, {
    mat: 'brass',
    pos: [x, y, zFront + 0.0018],
    part,
    noSettle: true,
  });
  for (const s of [-1, 1]) {
    k.cyl(0.005, 0.005, 0.002, 10, {
      mat: 'brass',
      pos: [x + s * (cw / 2 + 0.0032), y, zFront + 0.0011],
      rot: [Math.PI / 2, 0, 0],
      part,
      noSettle: true,
    });
  }
  const plane = new THREE.PlaneGeometry(cw - 0.005, ch - 0.005);
  k.decal(plane, shelfCardTexture(text), {
    shade: 0.42,
    gloss: 0.04,
    pos: [x, y, zFront + 0.0038],
    part,
    noSettle: true,
  });
}

export { P };
