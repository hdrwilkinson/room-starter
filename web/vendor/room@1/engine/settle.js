// Pure coplanar face settling & deterministic replay (`settleCoplanar`, `replaySettle`,
// `settleFingerprint`) kept separate from `checks.js` / `walkmap.js` so visitors never
// download or parse the full pseudo-physics checker or walkable grid on seated rooms.

import * as THREE from 'three';
import { hashStr, round5 } from './bake.js';
import { count } from './timeline.js';

/**
 * Extracts triangle vertices `[x0,y0,z0, x1,y1,z1, x2,y2,z2, ...]` from a BufferGeometry.
 * @param {THREE.BufferGeometry} geo
 * @param {THREE.Matrix4 | null} [mat]
 * @returns {Float32Array}
 */
export function geoTriangles(geo, mat = null) {
  const pos = geo.attributes['position'];
  if (!(pos instanceof THREE.BufferAttribute)) return new Float32Array(0);
  const idx = geo.index;
  const countVerts = idx !== null ? idx.count : pos.count;
  const out = new Float32Array(countVerts * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < countVerts; i++) {
    const vi = idx !== null ? idx.getX(i) : i;
    v.fromBufferAttribute(pos, vi);
    if (mat !== null) v.applyMatrix4(mat);
    out[i * 3] = v.x;
    out[i * 3 + 1] = v.y;
    out[i * 3 + 2] = v.z;
  }
  return out;
}

/**
 * Computes `[minX, minY, minZ, maxX, maxY, maxZ]` for a triangle float array.
 * @param {Float32Array} t
 * @returns {[number, number, number, number, number, number]}
 */
export function trisBox(t) {
  let x0 = Infinity;
  let y0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  let z1 = -Infinity;
  for (let i = 0; i < t.length; i += 3) {
    const x = t[i] ?? 0;
    const y = t[i + 1] ?? 0;
    const z = t[i + 2] ?? 0;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return [x0, y0, z0, x1, y1, z1];
}

/**
 * @param {[number, number, number, number, number, number]} a
 * @param {[number, number, number, number, number, number]} b
 * @param {number} [tol]
 */
export function boxesOverlap(a, b, tol = 0) {
  return (
    a[0] < b[3] - tol &&
    a[3] > b[0] + tol &&
    a[1] < b[4] - tol &&
    a[4] > b[1] + tol &&
    a[2] < b[5] - tol &&
    a[5] > b[2] + tol
  );
}

/**
 * Computes unit normal of triangle `t[i..i+8]` into `out`, returning twice the triangle's area.
 * @param {Float32Array} t
 * @param {number} i
 * @param {[number, number, number]} out
 * @returns {number}
 */
export function faceNormal(t, i, out) {
  const ux = (t[i + 3] ?? 0) - (t[i] ?? 0);
  const uy = (t[i + 4] ?? 0) - (t[i + 1] ?? 0);
  const uz = (t[i + 5] ?? 0) - (t[i + 2] ?? 0);
  const vx = (t[i + 6] ?? 0) - (t[i] ?? 0);
  const vy = (t[i + 7] ?? 0) - (t[i + 1] ?? 0);
  const vz = (t[i + 8] ?? 0) - (t[i + 2] ?? 0);
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz);
  if (len > 1e-12) {
    out[0] = nx / len;
    out[1] = ny / len;
    out[2] = nz / len;
  } else {
    out[0] = 0;
    out[1] = 1;
    out[2] = 0;
  }
  return len;
}

/** @param {Map<number, number>} m */
function sumMapValues(m) {
  let total = 0;
  for (const x of m.values()) total += x;
  return total;
}

/**
 * 2D Sutherland-Hodgman overlap area of two coplanar triangles projected along major axis `ax`.
 * @param {Float32Array} ta
 * @param {number} ia
 * @param {Float32Array} tb
 * @param {number} ib
 * @param {number} ax
 * @param {number} nAxisAbs
 * @returns {number}
 */
export function coplanarOverlap(ta, ia, tb, ib, ax, nAxisAbs) {
  const u = ax === 0 ? 1 : 0;
  const v = ax === 2 ? 1 : 2;
  /** @param {Float32Array} t @param {number} idx @returns {[number, number][]} */
  const tri2 = (t, idx) => [
    [t[idx + u] ?? 0, t[idx + v] ?? 0],
    [t[idx + 3 + u] ?? 0, t[idx + 3 + v] ?? 0],
    [t[idx + 6 + u] ?? 0, t[idx + 6 + v] ?? 0],
  ];
  let poly = tri2(ta, ia);
  const clip = tri2(tb, ib);
  const c0 = clip[0] ?? [0, 0];
  const c1 = clip[1] ?? [0, 0];
  const c2 = clip[2] ?? [0, 0];
  const orient = (c1[0] - c0[0]) * (c2[1] - c0[1]) - (c1[1] - c0[1]) * (c2[0] - c0[0]);
  if (Math.abs(orient) < 1e-12) return 0;
  const sign = orient > 0 ? 1 : -1;

  for (let e = 0; e < 3 && poly.length > 0; e++) {
    const a = clip[e] ?? [0, 0];
    const b = clip[(e + 1) % 3] ?? [0, 0];
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    /** @param {[number, number]} p */
    const inside = p => ((p[0] - a[0]) * ey - (p[1] - a[1]) * ex) * sign <= 1e-12;
    /** @type {[number, number][]} */
    const next = [];
    for (let k = 0; k < poly.length; k++) {
      const s = poly[k] ?? [0, 0];
      const p = poly[(k + 1) % poly.length] ?? [0, 0];
      const sIn = inside(s);
      const pIn = inside(p);
      if (sIn !== pIn) {
        const sx = p[0] - s[0];
        const sy = p[1] - s[1];
        const denom = sx * ey - sy * ex;
        if (Math.abs(denom) > 1e-12) {
          const t = ((a[0] - s[0]) * ey - (a[1] - s[1]) * ex) / denom;
          next.push([s[0] + t * sx, s[1] + t * sy]);
        }
      }
      if (pIn) next.push(p);
    }
    poly = next;
  }

  let area2 = 0;
  for (let k = 0; k < poly.length; k++) {
    const p = poly[k] ?? [0, 0];
    const q = poly[(k + 1) % poly.length] ?? [0, 0];
    area2 += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(area2) / (2 * Math.max(nAxisAbs, 1e-6));
}

/**
 * Finds flush coplanar overlapping face pairs across `items`.
 * Passing `eye: null` checks ALL faces in 360° (required for walkable rooms and freestanding parts).
 * @param {{ t: Float32Array, owner: unknown, id: number | null, color: string | null }[]} items
 * @param {{ eye?: THREE.Vector3 | null, tol?: number }} [opts]
 */
export function coplanarPairs(items, { eye = null, tol = 0.0004 } = {}) {
  /** @type {Map<string, { pid: number, i: number, nx: number, ny: number, nz: number, area: number, d: number }[]>} */
  const bins = new Map();
  /** @type {[number, number, number]} */
  const N = [0, 0, 0];

  items.forEach((it, pid) => {
    const t = it.t;
    for (let i = 0; i < t.length; i += 9) {
      const len = faceNormal(t, i, N);
      if (len < 1e-8) continue;
      const nx = N[0];
      const ny = N[1];
      const nz = N[2];
      const cy = ((t[i + 1] ?? 0) + (t[i + 4] ?? 0) + (t[i + 7] ?? 0)) / 3;
      if (eye !== null) {
        const cx = ((t[i] ?? 0) + (t[i + 3] ?? 0) + (t[i + 6] ?? 0)) / 3;
        const cz = ((t[i + 2] ?? 0) + (t[i + 5] ?? 0) + (t[i + 8] ?? 0)) / 3;
        if ((eye.x - cx) * nx + (eye.y - cy) * ny + (eye.z - cz) * nz <= 0) continue;
      } else if (ny < -0.99 && cy <= 0.002) {
        continue;
      }
      const key = `${Math.round(nx * 50)}|${Math.round(ny * 50)}|${Math.round(nz * 50)}`;
      let bin = bins.get(key);
      if (bin === undefined) {
        bin = [];
        bins.set(key, bin);
      }
      bin.push({
        pid,
        i,
        nx,
        ny,
        nz,
        area: len / 2,
        d: nx * (t[i] ?? 0) + ny * (t[i + 1] ?? 0) + nz * (t[i + 2] ?? 0),
      });
    }
  });

  /** @type {Map<string, { a: number, b: number, ni: number, area: number, n: [number, number, number], at: number[], ta: Map<number, number>, tb: Map<number, number> }>} */
  const pairs = new Map();
  for (const bin of bins.values()) {
    const sorted = bin.toSorted((x, y) => x.d - y.d);
    for (let a = 0; a < sorted.length; a++) {
      const A = sorted[a];
      if (!A) continue;
      const IA = items[A.pid];
      if (!IA) continue;
      for (let c = a + 1; c < sorted.length; c++) {
        const B = sorted[c];
        if (!B || B.d - A.d >= tol) break;
        const IB = items[B.pid];
        if (!IB) continue;
        if (B.pid === A.pid || A.nx * B.nx + A.ny * B.ny + A.nz * B.nz < 0.9998) continue;
        if (IA.owner === IB.owner && IA.id === IB.id && IA.color === IB.color) continue;
        const absN = [Math.abs(A.nx), Math.abs(A.ny), Math.abs(A.nz)];
        const ax = absN.indexOf(Math.max(...absN));
        const area = coplanarOverlap(IA.t, A.i, IB.t, B.i, ax, absN[ax] ?? 1);
        if (area < 1e-8) continue;
        const [P, Q] = A.pid < B.pid ? [A, B] : [B, A];
        const key = `${P.pid}|${Q.pid}|${Math.round(P.d * 1e4)}`;
        let rec = pairs.get(key);
        if (rec === undefined) {
          rec = {
            a: P.pid,
            b: Q.pid,
            ni: P.i,
            area: 0,
            n: [P.nx, P.ny, P.nz],
            at: [0, 1, 2].map(
              k => ((IA.t[A.i + k] ?? 0) + (IA.t[A.i + 3 + k] ?? 0) + (IA.t[A.i + 6 + k] ?? 0)) / 3,
            ),
            ta: new Map(),
            tb: new Map(),
          };
          pairs.set(key, rec);
        }
        rec.area += area;
        rec.ta.set(P.i, P.area);
        rec.tb.set(Q.i, Q.area);
      }
    }
  }
  return [...pairs.values()];
}

/**
 * Nudges vertices of `tris` on `geo` back by `step` along `-n`.
 * @param {THREE.BufferGeometry} geo
 * @param {number[]} tris
 * @param {[number, number, number]} n
 * @param {number} step
 */
function nudge(geo, tris, n, step) {
  const pos = geo.attributes['position'];
  if (!(pos instanceof THREE.BufferAttribute)) return;
  const idx = geo.index;
  const moved = new Set();
  for (const ti of tris) {
    for (let k = 0; k < 3; k++) {
      const v = idx !== null ? idx.getX(ti * 3 + k) : ti * 3 + k;
      if (moved.has(v)) continue;
      moved.add(v);
      pos.setXYZ(
        v,
        pos.getX(v) - n[0] * step,
        pos.getY(v) - n[1] * step,
        pos.getZ(v) - n[2] * step,
      );
    }
  }
  pos.needsUpdate = true;
}

/**
 * @param {{ geo: THREE.BufferGeometry, off?: [number, number, number] }[]} pieces
 * @param {number} step
 * @param {number[][] | null} log
 */
function settlePass(pieces, step, log) {
  const items = pieces.map(({ geo, off = [0, 0, 0] }) => {
    const t = geoTriangles(geo);
    for (let i = 0; i < t.length; i += 3) {
      t[i] = (t[i] ?? 0) + off[0];
      t[i + 1] = (t[i + 1] ?? 0) + off[1];
      t[i + 2] = (t[i + 2] ?? 0) + off[2];
    }
    const vi = geo.index !== null ? geo.index.getX(0) : 0;
    const c = geo.attributes['color'];
    const id = geo.attributes['aId'];
    return {
      t,
      geo,
      owner: 0,
      id: id instanceof THREE.BufferAttribute && id.count > vi ? id.getX(vi) : null,
      color:
        c instanceof THREE.BufferAttribute && c.count > vi
          ? `${c.getX(vi).toFixed(3)},${c.getY(vi).toFixed(3)},${c.getZ(vi).toFixed(3)}`
          : null,
    };
  });
  let settled = 0;
  for (const r of coplanarPairs(items)) {
    const [loser, tris] = sumMapValues(r.ta) <= sumMapValues(r.tb) ? [r.a, r.ta] : [r.b, r.tb];
    const list = [...tris.keys()].map(i => i / 9);
    const loserItem = items[loser];
    if (!loserItem) continue;
    nudge(loserItem.geo, list, r.n, step);
    log?.push([loser, r.a, r.ni / 9, ...list]);
    settled++;
  }
  return settled;
}

/**
 * Settles flush coplanar faces inside a model by stepping the smaller face back `0.5 mm`.
 * @param {{ geo: THREE.BufferGeometry, off?: [number, number, number] }[]} pieces
 * @param {{ step?: number, passes?: number, log?: number[][][] | null }} [opts]
 * @returns {number}
 */
export function settleCoplanar(pieces, { step = 0.0005, passes = 4, log = null } = {}) {
  if (pieces.length > 0) count('settles');
  let settled = 0;
  for (let pass = 0, n = 1; pass < passes && n > 0; pass++) {
    const passLog = log !== null ? (log[pass] = []) : null;
    n = settlePass(pieces, step, passLog);
    settled += n;
  }
  if (log !== null && log.length > 0 && (log.at(-1)?.length ?? 0) === 0) log.pop();
  return settled;
}

/**
 * Deterministic replay of `settleCoplanar` from a baked record.
 * @param {{ geo: THREE.BufferGeometry, off?: [number, number, number] }[]} pieces
 * @param {number[][][]} passes
 * @param {number} [step]
 * @returns {boolean}
 */
export function replaySettle(pieces, passes, step = 0.0005) {
  /** @param {number} p */
  const triCount = p => {
    const g = pieces[p]?.geo;
    if (!g) return 0;
    const pos = g.attributes['position'];
    return (
      (g.index !== null ? g.index.count : pos instanceof THREE.BufferAttribute ? pos.count : 0) / 3
    );
  };
  for (const pass of passes) {
    for (const rec of pass) {
      const loser = rec[0] ?? -1;
      const a = rec[1] ?? -1;
      const ni = rec[2] ?? -1;
      const tris = rec.slice(3);
      if (!(ni >= 0 && ni < triCount(a)) || !tris.every(x => x >= 0 && x < triCount(loser))) {
        return false;
      }
    }
  }
  const t = new Float32Array(9);
  /** @type {[number, number, number]} */
  const N = [0, 0, 0];
  for (const pass of passes) {
    /** @type {[number, number, number][]} */
    const normals = pass.map(rec => {
      const a = rec[1] ?? 0;
      const ni = rec[2] ?? 0;
      const piece = pieces[a];
      if (!piece) return [0, 1, 0];
      const off = piece.off ?? [0, 0, 0];
      const pos = piece.geo.attributes['position'];
      const idx = piece.geo.index;
      if (!(pos instanceof THREE.BufferAttribute)) return [0, 1, 0];
      for (let k = 0; k < 3; k++) {
        const v = idx !== null ? idx.getX(ni * 3 + k) : ni * 3 + k;
        t[k * 3] = pos.getX(v) + off[0];
        t[k * 3 + 1] = pos.getY(v) + off[1];
        t[k * 3 + 2] = pos.getZ(v) + off[2];
      }
      faceNormal(t, 0, N);
      return [N[0], N[1], N[2]];
    });
    pass.forEach((rec, j) => {
      const loser = rec[0] ?? 0;
      const piece = pieces[loser];
      const norm = normals[j];
      if (piece && norm) nudge(piece.geo, rec.slice(3), norm, step);
    });
  }
  return true;
}

/**
 * Fingerprints pieces fed to `settleCoplanar` for deterministic bake validation.
 * @param {{ geo: THREE.BufferGeometry, off?: [number, number, number] }[]} pieces
 * @param {import('./bake.js').Hasher} h
 */
export function settleFingerprint(pieces, h) {
  /** @type {Map<number | null, number>} */
  const ids = new Map();
  h.int(pieces.length);
  for (const { geo, off = [0, 0, 0] } of pieces) {
    const pos = geo.attributes['position'];
    if (!(pos instanceof THREE.BufferAttribute)) continue;
    const arr = pos.array;
    const idx = geo.index;
    const vi = idx !== null ? idx.getX(0) : 0;
    const c = geo.attributes['color'];
    const id = geo.attributes['aId'];
    h.int(arr.length)
      .int(idx !== null ? idx.count : -1)
      .int(round5(off[0] ?? 0))
      .int(round5(off[1] ?? 0))
      .int(round5(off[2] ?? 0));
    const key = id instanceof THREE.BufferAttribute && id.count > vi ? id.getX(vi) : null;
    if (!ids.has(key)) ids.set(key, ids.size);
    h.int(ids.get(key) ?? 0).str(
      c instanceof THREE.BufferAttribute && c.count > vi
        ? `${c.getX(vi).toFixed(3)},${c.getY(vi).toFixed(3)},${c.getZ(vi).toFixed(3)}`
        : '',
    );
    for (let i = 0; i < arr.length; i += 7) h.int(round5(arr[i] ?? 0));
  }
  return h;
}

export const ALGO_SETTLE = hashStr(
  [
    settleCoplanar,
    settlePass,
    nudge,
    faceNormal,
    coplanarPairs,
    coplanarOverlap,
    geoTriangles,
    trisBox,
    boxesOverlap,
  ]
    .map(String)
    .join(''),
);
