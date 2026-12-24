// Set dressing: placing props along shelves/counters so results compose visually with zero overlaps.

/**
 * @typedef {{ key: string, w: number, d: number, h: number, tone: 'light' | 'mid' | 'dark' | 'pop' | 'glass' | 'wood', weight?: number, keep?: boolean }} PropItem
 * @typedef {{ item: PropItem, x: number }} RowSlot
 */

/** @param {number[]} a */
const sum = a => a.reduce((s, v) => s + v, 0);

/** @type {Record<string, number>} */
const TONE_WEIGHT = { dark: 1.4, pop: 1.3, wood: 1.1, mid: 1, glass: 0.6, light: 0.8 };

/**
 * Scores a candidate shelf arrangement (rhythm, colour contrast, clusters, balance, ~68% fill).
 * @param {RowSlot[]} row
 * @param {number} x0
 * @param {number} x1
 * @returns {number}
 */
export function scoreRow(row, x0, x1) {
  if (row.length === 0) return -Infinity;
  let s = 0;
  const hs = row.map(p => p.item.h);
  const hmax = Math.max(...hs, 1e-4);
  for (let i = 1; i < row.length; i++) {
    const prev = row[i - 1];
    const cur = row[i];
    if (!prev || !cur) continue;
    const a = prev.item;
    const b = cur.item;
    s += Math.min(Math.abs(a.h - b.h) / hmax, 0.45) * 1.4;
    if (a.tone === b.tone) s -= 0.7;
    if (a.key === b.key) s -= 0.9;
    if (a.tone === 'pop' && b.tone === 'pop') s -= 0.8;
  }
  for (let i = 2; i < row.length; i++) {
    const h0 = hs[i - 2] ?? 0;
    const h1 = hs[i - 1] ?? 0;
    const h2 = hs[i] ?? 0;
    const d1 = h1 - h0;
    const d2 = h2 - h1;
    if (d1 * d2 > 0 && Math.abs(d1) > 0.01 && Math.abs(d2) > 0.01) s -= 0.5;
  }
  const W = row.map(p => p.item.weight ?? p.item.w * p.item.h * (TONE_WEIGHT[p.item.tone] ?? 1));
  const totalW = sum(W) || 1;
  const cx = sum(row.map((p, i) => p.x * (W[i] ?? 1))) / totalW;
  const span = Math.max(1e-4, x1 - x0);
  const mid = (x0 + x1) / 2;
  s -= (Math.abs(cx - mid) / (span / 2)) * 1.5;
  const fill = sum(row.map(p => p.item.w)) / span;
  s -= Math.abs(fill - 0.68) * 3;
  const ti = hs.indexOf(hmax);
  const tallest = row[ti];
  if (tallest) {
    const tx = (tallest.x - x0) / span;
    if (Math.abs(tx - 0.5) < 0.1) s -= 0.4;
  }
  return s;
}

/**
 * @param {PropItem[]} items
 * @param {number} x0
 * @param {number} x1
 * @param {[number, number][]} reserve
 * @param {() => number} r
 * @param {number} gap
 * @returns {RowSlot[] | null}
 */
function pack(items, x0, x1, reserve, r, gap) {
  /** @type {boolean[]} */
  const breaks = [];
  const n = items.length;
  let run = 0;
  for (let i = 0; i < n; i++) {
    run++;
    const end = i < n - 1 && (run >= 3 || (run === 2 && r() < 0.55));
    breaks.push(end);
    if (end) run = 0;
  }
  const need =
    sum(items.map(it => it.w)) + gap * Math.max(0, n - 1) + breaks.filter(Boolean).length * gap * 2;
  const free =
    x1 - x0 - sum(reserve.map(([a, b]) => Math.max(0, Math.min(b, x1) - Math.max(a, x0))));
  if (need > free) return null;
  const slots = breaks.filter(Boolean).length + 2;
  const slack = free - need;
  const share = Array.from({ length: slots }, () => 0.6 + r() * 0.8);
  const tot = sum(share) || 1;
  let x = x0 + (slack * (share[0] ?? 1)) / tot;
  let si = 1;
  const sortedReserve = reserve.toSorted((p, q) => p[0] - q[0]);
  /** @type {RowSlot[]} */
  const out = [];
  for (let i = 0; i < n; i++) {
    const it = items[i];
    if (!it) continue;
    for (const [a, b] of sortedReserve) {
      if (x < b && x + it.w > a) x = b + gap;
    }
    if (x + it.w > x1 + 1e-6) return null;
    out.push({ item: it, x: x + it.w / 2 });
    x += it.w + gap;
    if (breaks[i] === true) {
      x += gap * 2 + (slack * (share[si++] ?? 1)) / tot;
    }
  }
  return out;
}

/**
 * Seeded Fisher-Yates shuffle.
 * @template T
 * @param {T[]} a
 * @param {() => number} r
 * @returns {T[]}
 */
function shuffled(a, r) {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const tmp = b[i];
    const swap = b[j];
    if (tmp !== undefined && swap !== undefined) {
      b[i] = swap;
      b[j] = tmp;
    }
  }
  return b;
}

/**
 * Places props along `x0..x1` with styled grouping and reservations.
 * @param {PropItem[]} items
 * @param {{ x0: number, x1: number, depth?: [number, number], reserve?: [number, number][], r: () => number, gap?: number, tries?: number }} opts
 * @returns {{ placed: { item: PropItem, x: number, z: number }[], dropped: string[], score: number, fill: number }}
 */
export function arrangeRow(
  items,
  { x0, x1, depth = [0, 0.2], reserve = [], r, gap = 0.012, tries = 80 },
) {
  let pool = [...items];
  /** @type {{ row: RowSlot[], score: number } | null} */
  let best = null;
  /** @type {string[]} */
  const dropped = [];
  while (pool.length > 0) {
    for (let t = 0; t < tries; t++) {
      const order = shuffled(pool, r);
      const row = pack(order, x0, x1, reserve, r, gap);
      if (row === null) continue;
      const s = scoreRow(row, x0, x1);
      if (best === null || s > best.score) best = { row, score: s };
    }
    if (best !== null) break;
    const cand = pool.filter(it => it.keep !== true);
    const out = cand.at(-1) ?? pool.at(-1);
    if (!out) break;
    pool = pool.filter(it => it !== out);
    dropped.push(out.key);
  }
  if (best === null) return { placed: [], dropped, score: -Infinity, fill: 0 };
  const [z0, z1] = depth;
  const hmax = Math.max(...best.row.map(p => p.item.h), 1e-4);
  const placed = best.row.map(p => {
    const room = Math.max(0, z1 - z0 - p.item.d);
    const fwd = p.item.h < hmax * 0.6 ? 0.55 + r() * 0.35 : r() * 0.25;
    return { ...p, z: z0 + p.item.d / 2 + room * fwd };
  });
  const span = Math.max(1e-4, x1 - x0);
  return {
    placed,
    dropped,
    score: Math.round(best.score * 100) / 100,
    fill: Math.round((sum(placed.map(p => p.item.w)) / span) * 100) / 100,
  };
}

/**
 * Evenly spaces hanging hooks along `x0..x1`.
 * @param {number} n
 * @param {number} x0
 * @param {number} x1
 * @param {number} w
 * @param {number} [gap]
 * @returns {number[]}
 */
export function hangRow(n, x0, x1, w, gap = 0.02) {
  const fitCount = Math.max(0, Math.floor((x1 - x0 + gap) / (w + gap)));
  const m = Math.min(n, fitCount);
  const step = m > 1 ? (x1 - x0 - w) / (m - 1) : 0;
  return Array.from({ length: m }, (_, i) => (m > 1 ? x0 + w / 2 + i * step : (x0 + x1) / 2));
}

/**
 * Gravity-packs circles of radius `r` inside a counter-clockwise convex polygon.
 * @param {[number, number][]} poly
 * @param {number} r
 * @param {{ gap?: number, max?: number, step?: number, pad?: number[] }} [opts]
 * @returns {[number, number][]}
 */
export function stackCircles(poly, r, { gap = 0.002, max = 40, step = 0.002, pad = [] } = {}) {
  const edges = poly.map((p, i) => {
    const q = poly[(i + 1) % poly.length] ?? p;
    const ex = q[0] - p[0];
    const ey = q[1] - p[1];
    const len = Math.hypot(ex, ey) || 1;
    return { p, nx: -ey / len, ny: ex / len, pad: pad[i] ?? 0 };
  });
  /**
   * @param {number} x
   * @param {number} y
   */
  const inside = (x, y) =>
    edges.every(e => (x - e.p[0]) * e.nx + (y - e.p[1]) * e.ny >= r + gap / 2 + e.pad);
  const xs = poly.map(p => p[0]);
  const ys = poly.map(p => p[1]);
  const x0 = Math.min(...xs) + r;
  const x1 = Math.max(...xs) - r;
  const y0 = Math.min(...ys) + r;
  const y1 = Math.max(...ys) - r;
  /** @type {[number, number][]} */
  const out = [];
  /**
   * @param {number} x
   * @param {number} y
   */
  const clear = (x, y) => out.every(c => Math.hypot(c[0] - x, c[1] - y) >= 2 * r + gap);
  const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
  const tie = step * 1.5;
  /**
   * @param {number} x
   * @param {number} y
   * @param {[number, number] | null} b
   */
  const better = (x, y, b) =>
    b === null || y < b[1] - tie || (y <= b[1] + tie && Math.abs(x - mid) < Math.abs(b[0] - mid));
  while (out.length < max) {
    /** @type {[number, number] | null} */
    let best = null;
    for (let x = x0; x <= x1 + 1e-9; x += step) {
      for (let y = y0; y <= y1 + 1e-9; y += step) {
        if (best !== null && y > best[1] + tie) break;
        if (inside(x, y) && clear(x, y)) {
          if (better(x, y, best)) best = [x, y];
          break;
        }
      }
    }
    if (best === null) break;
    out.push(best);
  }
  return out;
}
