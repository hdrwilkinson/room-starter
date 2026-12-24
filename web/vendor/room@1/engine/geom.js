// Shared procedural geometry kit: tubes, lathes, rounded/tapered/cushion boxes, bent panels, wood grain UVs.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/**
 * @param {number} a
 * @param {number} b
 * @param {number} t
 */
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Tapered tube along a 3D polyline.
 * @param {THREE.Vector3[]} pts
 * @param {number | ((t: number) => number)} r0
 * @param {number} [r1]
 * @param {number} [seg]
 * @returns {THREE.BufferGeometry}
 */
export function tubeGeometry(pts, r0, r1 = typeof r0 === 'number' ? r0 : 0.01, seg = 6) {
  const n = pts.length;
  /** @type {number[]} */
  const pos = [];
  /** @type {number[]} */
  const nor = [];
  /** @type {number[]} */
  const uv = [];
  /** @type {number[]} */
  const idx = [];
  /** @type {THREE.Vector3 | null} */
  let N = null;
  for (let i = 0; i < n; i++) {
    const pCur = pts[i] ?? V();
    const pPrev = pts[Math.max(0, i - 1)] ?? pCur;
    const pNext = pts[Math.min(n - 1, i + 1)] ?? pCur;
    const T = pNext.clone().sub(pPrev);
    if (T.lengthSq() < 1e-12) T.set(0, 1, 0);
    else T.normalize();
    if (N === null) N = (Math.abs(T.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0)).cross(T).normalize();
    else N.addScaledVector(T, -N.dot(T)).normalize();
    const B = V().crossVectors(T, N);
    const frac = n > 1 ? i / (n - 1) : 0;
    const r = typeof r0 === 'function' ? r0(frac) : lerp(r0, r1, frac);
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      const d = N.clone().multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
      pos.push(pCur.x + d.x * r, pCur.y + d.y * r, pCur.z + d.z * r);
      nor.push(d.x, d.y, d.z);
      uv.push(k / seg, frac);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < seg; k++) {
      const a = i * (seg + 1) + k;
      const b = a + 1;
      const c = a + seg + 1;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/**
 * Cubic bezier polyline.
 * @param {THREE.Vector3} p0
 * @param {THREE.Vector3} p1
 * @param {THREE.Vector3} p2
 * @param {THREE.Vector3} p3
 * @param {number} [n]
 * @returns {THREE.Vector3[]}
 */
export function bezier(p0, p1, p2, p3, n = 10) {
  /** @type {THREE.Vector3[]} */
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const u = 1 - t;
    out.push(
      V()
        .addScaledVector(p0, u * u * u)
        .addScaledVector(p1, 3 * u * u * t)
        .addScaledVector(p2, 3 * u * t * t)
        .addScaledVector(p3, t * t * t),
    );
  }
  return out;
}

/**
 * Polyline with rounded corners of radius `r`.
 * @param {(THREE.Vector3 | [number, number, number])[]} points
 * @param {number} r
 * @param {number} [n]
 * @returns {THREE.Vector3[]}
 */
export function filletPath(points, r, n = 6) {
  const p = points.map(q => (q instanceof THREE.Vector3 ? q.clone() : V(q[0], q[1], q[2])));
  const first = p[0];
  if (first === undefined) return [];
  /** @type {THREE.Vector3[]} */
  const out = [first];
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1] ?? first;
    const b = p[i] ?? first;
    const c = p[i + 1] ?? first;
    const da = a.clone().sub(b);
    const dc = c.clone().sub(b);
    const la = da.length();
    const lc = dc.length();
    if (la < 1e-6 || lc < 1e-6) {
      out.push(b);
      continue;
    }
    da.normalize();
    dc.normalize();
    const ang = Math.acos(Math.min(1, Math.max(-1, da.dot(dc))));
    const cut = Math.min(r / Math.tan(ang / 2), la * 0.5, lc * 0.5);
    if (!Number.isFinite(cut) || cut < 1e-5) {
      out.push(b);
      continue;
    }
    const s = b.clone().addScaledVector(da, cut);
    const e = b.clone().addScaledVector(dc, cut);
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const u = 1 - t;
      out.push(
        V()
          .addScaledVector(s, u * u)
          .addScaledVector(b, 2 * u * t)
          .addScaledVector(e, t * t),
      );
    }
  }
  const last = p.at(-1);
  if (last !== undefined && p.length > 1) out.push(last);
  return out;
}

/**
 * Revolves a `[r, y]` profile around Y; `null` splits strips with a hard crease.
 * @param {([number, number] | null)[]} profile
 * @param {number} [seg]
 * @param {{ phi0?: number, phi?: number }} [opts]
 * @returns {THREE.BufferGeometry}
 */
export function lathe(profile, seg = 32, { phi0 = Math.PI, phi = Math.PI * 2 } = {}) {
  /** @type {[number, number][][]} */
  const strips = [[]];
  for (const q of profile) {
    const cur = strips.at(-1);
    if (cur === undefined) continue;
    if (q === null) {
      const tail = cur.at(-1);
      strips.push(tail !== undefined ? [tail] : []);
    } else {
      cur.push(q);
    }
  }
  let total = 0;
  for (let i = 1; i < profile.length; i++) {
    const a = profile[i];
    const b = profile[i - 1];
    if (a && b) total += Math.hypot(a[0] - b[0], a[1] - b[1]);
  }
  let run = 0;
  const geos = strips
    .filter(s => s.length > 1)
    .map(s => {
      /** @type {number[]} */
      const pos = [];
      /** @type {number[]} */
      const uv = [];
      /** @type {number[]} */
      const idx = [];
      const vs = [run];
      for (let i = 1; i < s.length; i++) {
        const a = s[i] ?? [0, 0];
        const b = s[i - 1] ?? [0, 0];
        run += Math.hypot(a[0] - b[0], a[1] - b[1]);
        vs.push(run);
      }
      for (let i = 0; i < s.length; i++) {
        const pt = s[i] ?? [0, 0];
        const vCoord = total > 0 ? (vs[i] ?? 0) / total : 0;
        for (let k = 0; k <= seg; k++) {
          const a = phi0 + (k / seg) * phi;
          pos.push(Math.sin(a) * pt[0], pt[1], Math.cos(a) * pt[0]);
          uv.push(k / seg, vCoord);
        }
      }
      for (let i = 0; i < s.length - 1; i++) {
        for (let k = 0; k < seg; k++) {
          const a = i * (seg + 1) + k;
          const b = a + 1;
          const c = a + seg + 1;
          const d = c + 1;
          idx.push(a, b, c, b, d, c);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    });
  if (geos.length === 0) return new THREE.BufferGeometry();
  if (geos.length === 1) return geos[0] ?? new THREE.BufferGeometry();
  return mergeGeometries(geos);
}

/**
 * Smooths a `[r, y]` profile with Catmull-Rom interpolation.
 * @param {[number, number][]} pts
 * @param {number} [n]
 * @returns {[number, number][]}
 */
export function smoothProfile(pts, n = 4) {
  /** @type {[number, number][]} */
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)] ?? [0, 0];
    const p1 = pts[i] ?? [0, 0];
    const p2 = pts[i + 1] ?? [0, 0];
    const p3 = pts[Math.min(pts.length - 1, i + 2)] ?? [0, 0];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const rx =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const ry =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([Math.max(0, rx), ry]);
    }
  }
  const last = pts.at(-1);
  if (last !== undefined) out.push([Math.max(0, last[0]), last[1]]);
  return out;
}

/**
 * Box with rounded edges centred on the origin.
 * @param {number} w
 * @param {number} h
 * @param {number} d
 * @param {number} [r]
 * @param {number} [seg]
 * @returns {THREE.BufferGeometry}
 */
export function roundedBox(w, h, d, r = 0.004, seg = 2) {
  const rad = Math.max(1e-4, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
  return new RoundedBoxGeometry(w, h, d, seg, rad);
}

/**
 * Plump upholstered cushion box centred on the origin (sofas, armchairs, beds, pillows).
 * @param {number} w
 * @param {number} h
 * @param {number} d
 * @param {number} [puff]
 * @returns {THREE.BufferGeometry}
 */
export function cushionBox(w, h, d, puff = 0.14) {
  const g = roundedBox(w, h, d, Math.min(w, h, d) * 0.28, 3);
  const pos = g.attributes['position'];
  if (pos instanceof THREE.BufferAttribute) {
    for (let i = 0; i < pos.count; i++) {
      const nx = w > 0 ? pos.getX(i) / (w / 2) : 0;
      const ny = h > 0 ? pos.getY(i) / (h / 2) : 0;
      const nz = d > 0 ? pos.getZ(i) / (d / 2) : 0;
      const crown = Math.max(0, 1 - nx * nx) * Math.max(0, 1 - nz * nz);
      pos.setY(i, pos.getY(i) + Math.sign(ny) * crown * h * puff);
    }
    g.computeVertexNormals();
  }
  return g;
}

/**
 * Tapered box: wB × dB at y = 0, wT × dT at y = h.
 * @param {{ wB: number, dB: number, wT?: number, dT?: number, h: number, zT?: number, zB?: number }} spec
 * @returns {THREE.BufferGeometry}
 */
export function taperBox({ wB, dB, wT = wB, dT = dB, h, zT = 0, zB = 0 }) {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const p = g.attributes['position'];
  if (p instanceof THREE.BufferAttribute) {
    for (let i = 0; i < p.count; i++) {
      const top = p.getY(i) > 0;
      const x = p.getX(i);
      const z = p.getZ(i);
      p.setXYZ(i, x * (top ? wT : wB), top ? h : 0, z * (top ? dT : dB) + (top ? zT : zB));
    }
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Adds radial flutes to a lathed geometry.
 * @param {THREE.BufferGeometry} geo
 * @param {number} n
 * @param {number} k
 * @param {{ yMin?: number, yMax?: number }} [opts]
 * @returns {THREE.BufferGeometry}
 */
export function flute(geo, n, k, { yMin = -Infinity, yMax = Infinity } = {}) {
  const p = geo.attributes['position'];
  if (p instanceof THREE.BufferAttribute) {
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      const y = p.getY(i);
      if (Math.hypot(x, z) < 1e-4 || y < yMin || y > yMax) continue;
      const s = 1 - k * (0.5 - 0.5 * Math.cos(n * Math.atan2(z, x)));
      p.setX(i, x * s);
      p.setZ(i, z * s);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Extrudes a 2D polygon along Z, centred on z = 0, with a subtle bevel.
 * @param {[number, number][]} points
 * @param {number} depth
 * @param {number} [bevel]
 * @returns {THREE.BufferGeometry}
 */
export function extrude(points, depth, bevel = 0.002) {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(1e-4, depth - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 12,
  });
  g.translate(0, 0, -depth / 2 + bevel);
  return g;
}

/**
 * Flat disc facing +Z.
 * @param {number} r
 * @param {number} [seg]
 * @returns {THREE.BufferGeometry}
 */
export function disc(r, seg = 40) {
  return new THREE.CircleGeometry(r, seg);
}

/**
 * 2D rounded rectangle outline centred on 0.
 * @param {number} w
 * @param {number} h
 * @param {number} r
 * @param {number} [n]
 * @returns {[number, number][]}
 */
export function roundRect(w, h, r, n = 5) {
  /** @type {[number, number][]} */
  const pts = [];
  const hw = w / 2;
  const hh = h / 2;
  const rad = Math.min(r, hw, hh);
  /**
   * @param {number} cx
   * @param {number} cy
   * @param {number} a0
   */
  const corner = (cx, cy, a0) => {
    for (let i = 0; i <= n; i++) {
      const a = a0 + (i / n) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
    }
  };
  corner(hw - rad, hh - rad, 0);
  corner(-hw + rad, hh - rad, Math.PI / 2);
  corner(-hw + rad, -hh + rad, Math.PI);
  corner(hw - rad, -hh + rad, Math.PI * 1.5);
  return pts;
}

/**
 * Physical-scale wood grain UVs for boards or turned pieces.
 * @param {THREE.BufferGeometry} geo
 * @param {{ along?: number, across?: number, off?: [number, number], axis?: [number, number, number] | null }} [opts]
 * @returns {THREE.BufferGeometry}
 */
export function grainUVs(geo, { along = 1.2, across = 0.4, off = [0, 0], axis = null } = {}) {
  const g = geo.index !== null ? geo.toNonIndexed() : geo.clone();
  const pos = g.attributes['position'];
  if (!(pos instanceof THREE.BufferAttribute)) return g;
  const uv = new Float32Array(pos.count * 2);
  const P3 = [V(), V(), V()];
  const n = V();
  /**
   * @param {number} i
   * @param {number} u
   * @param {number} v
   */
  const set = (i, u, v) => {
    uv[i * 2] = u / along + off[0];
    uv[i * 2 + 1] = v / across + off[1];
  };
  if (axis !== null) {
    const ax = V(axis[0], axis[1], axis[2]).normalize();
    const e1 = Math.abs(ax.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0);
    e1.sub(ax.clone().multiplyScalar(e1.dot(ax))).normalize();
    const e2 = ax.clone().cross(e1);
    let lo = Infinity;
    let hi = -Infinity;
    let R = 0;
    const tmp = P3[0] ?? V();
    for (let i = 0; i < pos.count; i++) {
      const p = tmp.fromBufferAttribute(pos, i);
      const h = p.dot(ax);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
      R = Math.max(R, Math.hypot(p.dot(e1), p.dot(e2)));
    }
    const isDisc = hi - lo < R;
    for (let i = 0; i < pos.count; i += 3) {
      for (let j = 0; j < 3; j++) P3[j]?.fromBufferAttribute(pos, i + j);
      const a0 = P3[0] ?? V();
      const a1 = P3[1] ?? V();
      const a2 = P3[2] ?? V();
      n.subVectors(a2, a1).cross(a0.clone().sub(a1)).normalize();
      if (Math.abs(n.dot(ax)) > 0.7) {
        for (let j = 0; j < 3; j++) {
          const pj = P3[j] ?? V();
          set(i + j, pj.dot(e1), pj.dot(e2));
        }
        continue;
      }
      const angs = P3.map(p => Math.atan2(p.dot(e2), p.dot(e1)));
      if (Math.max(...angs) - Math.min(...angs) > Math.PI) {
        for (let j = 0; j < 3; j++) {
          const cur = angs[j] ?? 0;
          if (cur < 0) angs[j] = cur + Math.PI * 2;
        }
      }
      for (let j = 0; j < 3; j++) {
        const pj = P3[j] ?? V();
        const h = pj.dot(ax);
        const arc = (angs[j] ?? 0) * R;
        if (isDisc) set(i + j, arc, h);
        else set(i + j, h, arc);
      }
    }
  } else {
    g.computeBoundingBox();
    const size = g.boundingBox ? g.boundingBox.getSize(V()).toArray() : [1, 1, 1];
    const byLength = [0, 1, 2].toSorted((a, b) => (size[b] ?? 0) - (size[a] ?? 0));
    for (let i = 0; i < pos.count; i += 3) {
      for (let j = 0; j < 3; j++) P3[j]?.fromBufferAttribute(pos, i + j);
      const a0 = P3[0] ?? V();
      const a1 = P3[1] ?? V();
      const a2 = P3[2] ?? V();
      n.subVectors(a2, a1).cross(a0.clone().sub(a1));
      const N = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
      const face = N.indexOf(Math.max(...N));
      const axes = byLength.filter(k => k !== face);
      const ua = axes[0] ?? 0;
      const va = axes[1] ?? 1;
      for (let j = 0; j < 3; j++) {
        const arr = (P3[j] ?? V()).toArray();
        set(i + j, arr[ua] ?? 0, arr[va] ?? 0);
      }
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/**
 * Indexed BufferGeometry from a `[rows][cols]` grid of `[x, y, z]` vertices.
 * @param {[number, number, number][][]} rows
 * @param {boolean} [flip]
 * @returns {THREE.BufferGeometry}
 */
function gridGeo(rows, flip = false) {
  /** @type {number[]} */
  const pos = [];
  /** @type {number[]} */
  const uv = [];
  /** @type {number[]} */
  const idx = [];
  const R = rows.length;
  const C = rows[0]?.length ?? 0;
  for (let j = 0; j < R; j++) {
    const row = rows[j] ?? [];
    for (let i = 0; i < C; i++) {
      const p = row[i] ?? [0, 0, 0];
      pos.push(p[0], p[1], p[2]);
      uv.push(C > 1 ? i / (C - 1) : 0, R > 1 ? j / (R - 1) : 0);
    }
  }
  for (let j = 0; j < R - 1; j++) {
    for (let i = 0; i < C - 1; i++) {
      const a = j * C + i;
      const b = a + 1;
      const c = a + C;
      const d = c + 1;
      if (flip) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Ensures vertex `i`'s normal aligns with `want` by flipping triangle winding if needed.
 * @param {THREE.BufferGeometry} g
 * @param {number} i
 * @param {[number, number, number]} want
 * @returns {THREE.BufferGeometry}
 */
function orientGeo(g, i, want) {
  const n = g.attributes['normal'];
  const idx = g.index;
  if (!(n instanceof THREE.BufferAttribute) || idx === null) return g;
  const dot = n.getX(i) * want[0] + n.getY(i) * want[1] + n.getZ(i) * want[2];
  if (dot >= 0) return g;
  const arr = idx.array;
  for (let t = 0; t < arr.length; t += 3) {
    const tmp = arr[t + 1] ?? 0;
    arr[t + 1] = arr[t + 2] ?? 0;
    arr[t + 2] = tmp;
  }
  idx.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

/**
 * Builds an indexed BufferGeometry from quad vertex/UV tuples.
 * @param {[[number, number, number], [number, number]][][]} quads
 * @returns {THREE.BufferGeometry}
 */
function buildQuadsGeo(quads) {
  /** @type {number[]} */
  const pos = [];
  /** @type {number[]} */
  const uv = [];
  /** @type {number[]} */
  const idx = [];
  for (const q of quads) {
    const base = pos.length / 3;
    for (const [p, u] of q) {
      pos.push(p[0], p[1], p[2]);
      uv.push(u[0], u[1]);
    }
    idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** @param {number} a @param {number} m */
const superCos = (a, m) => Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** m;
/** @param {number} a @param {number} m */
const superSin = (a, m) => Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** m;

/**
 * Bent plywood panel (chair backs, curved shells): `w` chord width, `h` height, `t` thickness,
 * curved in plan with radius `R` towards `+z`. Returns `{ face, rim }` so the rim can show pale ply edges.
 * @param {number} w
 * @param {number} h
 * @param {number} t
 * @param {number} R
 * @param {number} [seg]
 * @returns {{ face: THREE.BufferGeometry, rim: THREE.BufferGeometry }}
 */
export function curvedPanel(w, h, t, R, seg = 18) {
  const th = Math.asin(Math.min(0.999, w / 2 / R));
  /**
   * @param {number} r
   * @param {number} a
   * @param {number} y
   * @returns {[number, number, number]}
   */
  const pt = (r, a, y) => [r * Math.sin(a), y, R - r * Math.cos(a)];
  const ro = R + t / 2;
  const ri = R - t / 2;
  /** @type {[[number, number, number], [number, number]][][]} */
  const face = [];
  /** @type {[[number, number, number], [number, number]][][]} */
  const rim = [];
  for (let i = 0; i < seg; i++) {
    const a0 = -th + (2 * th * i) / seg;
    const a1 = -th + (2 * th * (i + 1)) / seg;
    const u0 = i / seg;
    const u1 = (i + 1) / seg;
    face.push([
      [pt(ri, a0, 0), [u0, 0]],
      [pt(ri, a0, h), [u0, 1]],
      [pt(ri, a1, h), [u1, 1]],
      [pt(ri, a1, 0), [u1, 0]],
    ]);
    face.push([
      [pt(ro, a1, 0), [u1, 0]],
      [pt(ro, a1, h), [u1, 1]],
      [pt(ro, a0, h), [u0, 1]],
      [pt(ro, a0, 0), [u0, 0]],
    ]);
    rim.push([
      [pt(ri, a0, h), [0, 0]],
      [pt(ro, a0, h), [0, 1]],
      [pt(ro, a1, h), [1, 1]],
      [pt(ri, a1, h), [1, 0]],
    ]);
    rim.push([
      [pt(ri, a1, 0), [0, 0]],
      [pt(ro, a1, 0), [0, 1]],
      [pt(ro, a0, 0), [1, 1]],
      [pt(ri, a0, 0), [1, 0]],
    ]);
  }
  /** @type {[number, number][]} */
  const endCaps = [
    [-th, 1],
    [th, -1],
  ];
  for (const [a, s] of endCaps) {
    /** @type {[[number, number, number], [number, number]][]} */
    const q = [
      [pt(ri, a, 0), [0, 0]],
      [pt(ri, a, h), [0, 1]],
      [pt(ro, a, h), [1, 1]],
      [pt(ro, a, 0), [1, 0]],
    ];
    rim.push(s > 0 ? q : q.toReversed());
  }
  return { face: buildQuadsGeo(face), rim: buildQuadsGeo(rim) };
}

/**
 * Concave curved surface strip (curved display glass/screen) of radius `r` centred at `z = zc`.
 * @param {number} w
 * @param {number} h
 * @param {number} r
 * @param {number} zc
 * @param {number} [seg]
 * @param {number | null} [half]
 * @returns {THREE.BufferGeometry}
 */
export function curvedStrip(w, h, r, zc, seg = 24, half = null) {
  const th = half ?? Math.asin(Math.min(0.999, w / 2 / r));
  /** @type {number[]} */
  const pos = [];
  /** @type {number[]} */
  const uv = [];
  /** @type {number[]} */
  const nor = [];
  /** @type {number[]} */
  const idx = [];
  for (let i = 0; i <= seg; i++) {
    const a = -th + (2 * th * i) / seg;
    const s = Math.sin(a);
    const c = Math.cos(a);
    for (const y of [0, h]) {
      pos.push(r * s, y, zc - r * c);
      uv.push(i / seg, h > 0 ? y / h : 0);
      nor.push(-s, 0, c);
    }
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/**
 * Moulded bent-plywood cupped shell (lounge chair seat, backrest, headrest) with exposed rim.
 * @param {number} w
 * @param {number} h
 * @param {number} t
 * @param {{ cup?: number, bow?: number, wall?: number, from?: number, wall0?: number, n?: number, segU?: number, segV?: number }} [opts]
 * @returns {{ face: THREE.BufferGeometry, rim: THREE.BufferGeometry }}
 */
export function scoopShell(
  w,
  h,
  t,
  { cup = 0.04, bow = 0.01, wall = 0, from = 0.8, wall0 = 1, n = 5, segU = 24, segV = 16 } = {},
) {
  const vs = Array.from({ length: segV + 1 }, (_, j) => 0.5 - 0.5 * Math.cos((Math.PI * j) / segV));
  /** @param {number} v */
  const half = v => (w / 2) * Math.max(0, 1 - Math.abs(2 * v - 1) ** n) ** (1 / n);
  /** @param {number} u */
  const rise = u => {
    const x = Math.min(1, Math.max(0, (Math.abs(u) - from) / Math.max(1e-4, 1 - from)));
    return x * x * (3 - 2 * x);
  };
  /**
   * @param {number} u
   * @param {number} v
   * @param {number} off
   * @returns {[number, number, number]}
   */
  const at = (u, v, off) => [
    u * half(v),
    v * h,
    cup * Math.abs(u) ** 2.2 +
      bow * (2 * v - 1) ** 2 +
      wall * rise(u) * (wall0 + (1 - wall0) * v) -
      off,
  ];
  /** @param {number} off */
  const sheet = off =>
    vs.map(v => Array.from({ length: segU + 1 }, (_, i) => at(-1 + (2 * i) / segU, v, off)));
  const mid = Math.floor(segV / 2) * (segU + 1) + Math.floor(segU / 2);
  const front = orientGeo(gridGeo(sheet(0)), mid, [0, 0, 1]);
  const back = orientGeo(gridGeo(sheet(t)), mid, [0, 0, -1]);
  /** @param {number} u */
  const edge = u =>
    vs.map(v => /** @type {[number, number, number][]} */ ([at(u, v, 0), at(u, v, t)]));
  const rimRows = [...edge(-1).toReversed(), ...edge(1)];
  const rim = orientGeo(gridGeo(rimRows), Math.floor(segV / 2) * 2, [-1, 0, 0]);
  return { face: mergeGeometries([front, back]), rim };
}

/**
 * Superellipsoid leather/fabric pillow with planar UVs across the front/top face for tuft decals.
 * @param {number} w
 * @param {number} h
 * @param {number} d
 * @param {{ thin?: 'y' | 'z', e1?: number, e2?: number, crown?: number, curl?: number, segA?: number, segB?: number }} [opts]
 * @returns {THREE.BufferGeometry}
 */
export function pillowGeo(
  w,
  h,
  d,
  { thin = 'y', e1 = 0.55, e2 = 0.22, crown = 0.22, curl = 0, segA = 32, segB = 14 } = {},
) {
  const A = w / 2;
  const T = (thin === 'y' ? h : d) / 2;
  const B = (thin === 'y' ? d : h) / 2;
  /** @type {number[]} */
  const pos = [];
  /** @type {number[]} */
  const uv = [];
  /** @type {number[]} */
  const idx = [];
  for (let j = 0; j <= segB; j++) {
    const phi = -Math.PI / 2 + (Math.PI * j) / segB;
    for (let i = 0; i <= segA; i++) {
      const th = -Math.PI + (2 * Math.PI * i) / segA;
      const pa = A * superCos(phi, e1) * superCos(th, e2);
      const pb = B * superCos(phi, e1) * superSin(th, e2);
      const pt = T * superSin(phi, e1) * (1 + crown * (1 - (pa / A) ** 2) * (1 - (pb / B) ** 2));
      const drop = curl !== 0 ? curl * Math.max(0, (pb / B - 0.3) / 0.7) ** 2 : 0;
      if (thin === 'y') {
        pos.push(pa, pt - drop, pb);
        uv.push(pa / w + 0.5, 0.5 - pb / d);
      } else {
        pos.push(pa, pb, pt);
        uv.push(pa / w + 0.5, pb / h + 0.5);
      }
    }
  }
  for (let j = 0; j < segB; j++) {
    for (let i = 0; i < segA; i++) {
      const a = j * (segA + 1) + i;
      const b = a + 1;
      const c = a + segA + 1;
      const e = c + 1;
      idx.push(a, b, c, b, e, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.attributes['normal'];
  const p = g.attributes['position'];
  const mid = Math.floor(segB / 2) * (segA + 1) + Math.floor(segA / 4);
  if (
    n instanceof THREE.BufferAttribute &&
    p instanceof THREE.BufferAttribute &&
    g.index !== null &&
    n.getX(mid) * p.getX(mid) + n.getY(mid) * p.getY(mid) + n.getZ(mid) * p.getZ(mid) < 0
  ) {
    const arr = g.index.array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1] ?? 0;
      arr[i + 1] = arr[i + 2] ?? 0;
      arr[i + 2] = tmp;
    }
    g.index.needsUpdate = true;
    g.computeVertexNormals();
  }
  return g;
}
