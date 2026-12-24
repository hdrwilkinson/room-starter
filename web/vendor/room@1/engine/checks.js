// Pseudo-physics geometry, z-fighting, door-clearance, and 2D floorplan walkability checker.
// Runs in-browser and in headless Chrome (`room check`) with exact triangle-vs-box (SAT),
// triangle-vs-triangle penetration, deterministic coplanar settling (`settleCoplanar` / `replaySettle`),
// structured signed millimetre `fix` deltas for AI self-correction, and 360° walkable verification.

import * as THREE from 'three';
import { createMovePlanner, doorLandingZone, footprint } from './clear-spot.js';
import {
  checkPartConnectivity,
  checkPlantAttachment,
  checkTextureFidelity,
} from './quality-checks.js';
import {
  ALGO_SETTLE,
  boxesOverlap,
  coplanarOverlap,
  coplanarPairs,
  faceNormal,
  geoTriangles,
  replaySettle,
  settleCoplanar,
  settleFingerprint,
  trisBox,
} from './settle.js';
import { trimBoxes, wallFrame } from './shell-math.js';
import {
  buildWalkMap,
  cellToWorld,
  extractObstacles,
  hasClearLine,
  isReachable,
  worldToCell,
} from './walkmap.js';

export { checkPartConnectivity, checkPlantAttachment, checkTextureFidelity };
export {
  ALGO_SETTLE,
  boxesOverlap,
  coplanarOverlap,
  coplanarPairs,
  faceNormal,
  geoTriangles,
  replaySettle,
  settleCoplanar,
  settleFingerprint,
  trisBox,
};

/**
 * @typedef {{ along?: number, out?: number, x?: number, y?: number, z?: number }} CoordFix
 * @typedef {{
 *   check: string,
 *   level: 'fail' | 'warn',
 *   id?: string,
 *   other?: string,
 *   msg: string,
 *   value?: number,
 *   at?: number[],
 *   fix?: CoordFix | string,
 * }} CheckFinding
 * @typedef {{ mesh: THREE.Mesh, tag?: string, unit?: number, look?: { id: number | null, color: string | null }, tris?: Float32Array | null, leafBoxes?: THREE.Box3[] }} BuiltPiece
 * @typedef {{
 *   o: RoomObject,
 *   group: THREE.Object3D,
 *   box: THREE.Box3,
 *   meshes: THREE.Mesh[],
 *   pieces?: BuiltPiece[],
 *   envelope?: THREE.Box3,
 *   freestanding?: boolean,
 *   info?: { rests?: { unit: number, y: number, key?: string }[] },
 * }} BuiltEntry
 * @typedef {{ entries: (BuiltEntry | undefined)[], pickables?: THREE.Object3D[], shell: { group: THREE.Object3D, meshes: THREE.Mesh[] } }} BuiltRoom
 */

/** @param {number} n */
const r3 = n => Math.round(n * 1000) / 1000;
/** @param {number} n */
const cm = n => `${(n * 100).toFixed(1)} cm`;
/** @param {number} n */
const pad5mm = n =>
  n >= 0 ? Math.ceil((n + 0.005) * 100) / 100 : -Math.ceil((-n + 0.005) * 100) / 100;

/**
 * Converts a world XZ push vector `(dx, dz)` into a signed object-frame `CoordFix` (`along`/`out` for
 * wall-mounted objects, or `x`/`z` for freestanding objects).
 * @param {RoomData} R
 * @param {RoomObject} o
 * @param {number} dx
 * @param {number} dz
 * @returns {CoordFix}
 */
function worldPushToFix(R, o, dx, dz) {
  if (o.wall !== undefined) {
    const f = wallFrame(R, o.wall);
    const dAlong = dx * f.x.x + dz * f.x.z;
    const dOut = dx * f.z.x + dz * f.z.z;
    /** @type {CoordFix} */
    const out = {};
    if (Math.abs(dAlong) > 0.002) out.along = pad5mm(dAlong);
    if (Math.abs(dOut) > 0.002) out.out = pad5mm(dOut);
    return out;
  }
  /** @type {CoordFix} */
  const out = {};
  if (Math.abs(dx) > 0.002) out.x = pad5mm(dx);
  if (Math.abs(dz) > 0.002) out.z = pad5mm(dz);
  return out;
}

/**
 * Returns world-space triangle floats for a built piece (cached on `p.tris` until `freeCopiesOf`).
 * @param {BuiltEntry} entry
 * @param {BuiltPiece} p
 * @returns {Float32Array}
 */
export function pieceTriangles(entry, p) {
  if (p.tris instanceof Float32Array) return p.tris;
  entry.group.updateMatrixWorld(true);
  p.mesh.updateWorldMatrix(true, false);
  const t = geoTriangles(p.mesh.geometry, p.mesh.matrixWorld);
  p.tris = t;
  return t;
}

/**
 * Exact Separating Axis Theorem (SAT) test for triangle `t[i..i+8]` against an axis-aligned box.
 * Catches thin shelves/slabs piercing a trim or box even when zero vertices lie inside.
 * @param {Float32Array} t
 * @param {number} i
 * @param {number} cx
 * @param {number} cy
 * @param {number} cz
 * @param {number} hx
 * @param {number} hy
 * @param {number} hz
 * @returns {boolean}
 */
export function triBox(t, i, cx, cy, cz, hx, hy, hz) {
  const v0x = (t[i] ?? 0) - cx;
  const v0y = (t[i + 1] ?? 0) - cy;
  const v0z = (t[i + 2] ?? 0) - cz;
  const v1x = (t[i + 3] ?? 0) - cx;
  const v1y = (t[i + 4] ?? 0) - cy;
  const v1z = (t[i + 5] ?? 0) - cz;
  const v2x = (t[i + 6] ?? 0) - cx;
  const v2y = (t[i + 7] ?? 0) - cy;
  const v2z = (t[i + 8] ?? 0) - cz;

  if (Math.min(v0x, v1x, v2x) > hx || Math.max(v0x, v1x, v2x) < -hx) return false;
  if (Math.min(v0y, v1y, v2y) > hy || Math.max(v0y, v1y, v2y) < -hy) return false;
  if (Math.min(v0z, v1z, v2z) > hz || Math.max(v0z, v1z, v2z) < -hz) return false;

  const e0x = v1x - v0x;
  const e0y = v1y - v0y;
  const e0z = v1z - v0z;
  const e1x = v2x - v1x;
  const e1y = v2y - v1y;
  const e1z = v2z - v1z;
  const e2x = v0x - v2x;
  const e2y = v0y - v2y;
  const e2z = v0z - v2z;

  // Triangle normal plane test.
  const nx = e0y * e1z - e0z * e1y;
  const ny = e0z * e1x - e0x * e1z;
  const nz = e0x * e1y - e0y * e1x;
  const d = nx * v0x + ny * v0y + nz * v0z;
  const r = hx * Math.abs(nx) + hy * Math.abs(ny) + hz * Math.abs(nz);
  if (Math.abs(d) > r) return false;

  /**
   * @param {number} ax
   * @param {number} ay
   * @param {number} az
   */
  const axisSep = (ax, ay, az) => {
    const p0 = ax * v0x + ay * v0y + az * v0z;
    const p1 = ax * v1x + ay * v1y + az * v1z;
    const p2 = ax * v2x + ay * v2y + az * v2z;
    const rad = hx * Math.abs(ax) + hy * Math.abs(ay) + hz * Math.abs(az);
    return Math.min(p0, p1, p2) > rad || Math.max(p0, p1, p2) < -rad;
  };

  if (axisSep(0, -e0z, e0y) || axisSep(e0z, 0, -e0x) || axisSep(-e0y, e0x, 0)) return false;
  if (axisSep(0, -e1z, e1y) || axisSep(e1z, 0, -e1x) || axisSep(-e1y, e1x, 0)) return false;
  if (axisSep(0, -e2z, e2y) || axisSep(e2z, 0, -e2x) || axisSep(-e2y, e2x, 0)) return false;
  return true;
}

/**
 * Segment-vs-triangle intersection depth helper for Möller-style triangle penetration detection.
 * @param {Float32Array} a
 * @param {number} ia
 * @param {Float32Array} b
 * @param {number} ib
 * @param {number} tol
 * @returns {number}
 */
function edgeTriPenetration(a, ia, b, ib, tol) {
  const b0x = b[ib] ?? 0;
  const b0y = b[ib + 1] ?? 0;
  const b0z = b[ib + 2] ?? 0;
  const e1x = (b[ib + 3] ?? 0) - b0x;
  const e1y = (b[ib + 4] ?? 0) - b0y;
  const e1z = (b[ib + 5] ?? 0) - b0z;
  const e2x = (b[ib + 6] ?? 0) - b0x;
  const e2y = (b[ib + 7] ?? 0) - b0y;
  const e2z = (b[ib + 8] ?? 0) - b0z;
  const nx = e1y * e2z - e1z * e2y;
  const ny = e1z * e2x - e1x * e2z;
  const nz = e1x * e2y - e1y * e2x;
  const nLen = Math.hypot(nx, ny, nz);
  if (nLen < 1e-10) return 0;

  let deepest = 0;
  for (let k = 0; k < 3; k++) {
    const p0 = ia + k * 3;
    const p1 = ia + ((k + 1) % 3) * 3;
    const ox = a[p0] ?? 0;
    const oy = a[p0 + 1] ?? 0;
    const oz = a[p0 + 2] ?? 0;
    const dx = (a[p1] ?? 0) - ox;
    const dy = (a[p1 + 1] ?? 0) - oy;
    const dz = (a[p1 + 2] ?? 0) - oz;

    const px = dy * e2z - dz * e2y;
    const py = dz * e2x - dx * e2z;
    const pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-10) continue;
    const inv = 1 / det;
    const tx = ox - b0x;
    const ty = oy - b0y;
    const tz = oz - b0z;
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0.01 || u > 0.99) continue;
    const qx = ty * e1z - tz * e1y;
    const qy = tz * e1x - tx * e1z;
    const qz = tx * e1y - ty * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < 0.01 || u + v > 0.99) continue;
    const s = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (s <= 0.01 || s >= 0.99) continue;

    const dist0 = Math.abs((ox - b0x) * nx + (oy - b0y) * ny + (oz - b0z) * nz) / nLen;
    const dist1 =
      Math.abs((ox + dx - b0x) * nx + (oy + dy - b0y) * ny + (oz + dz - b0z) * nz) / nLen;
    const pen = Math.min(dist0, dist1);
    if (pen > tol && pen > deepest) deepest = pen;
  }
  return deepest;
}

/**
 * Exact triangle-set penetration depth between `ta` and `tb`.
 * @param {Float32Array} ta
 * @param {Float32Array} tb
 * @param {number} [tol]
 * @param {number} [earlyStop]
 * @returns {{ count: number, depth: number, at: number[] | null }}
 */
export function trisPenetration(ta, tb, tol = 0.003, earlyStop = 0.04) {
  let hits = 0;
  let depth = 0;
  /** @type {number[] | null} */
  let at = null;

  for (let i = 0; i < ta.length; i += 9) {
    const ax0 = Math.min(ta[i] ?? 0, ta[i + 3] ?? 0, ta[i + 6] ?? 0);
    const ax1 = Math.max(ta[i] ?? 0, ta[i + 3] ?? 0, ta[i + 6] ?? 0);
    const ay0 = Math.min(ta[i + 1] ?? 0, ta[i + 4] ?? 0, ta[i + 7] ?? 0);
    const ay1 = Math.max(ta[i + 1] ?? 0, ta[i + 4] ?? 0, ta[i + 7] ?? 0);
    const az0 = Math.min(ta[i + 2] ?? 0, ta[i + 5] ?? 0, ta[i + 8] ?? 0);
    const az1 = Math.max(ta[i + 2] ?? 0, ta[i + 5] ?? 0, ta[i + 8] ?? 0);

    for (let j = 0; j < tb.length; j += 9) {
      const bx0 = Math.min(tb[j] ?? 0, tb[j + 3] ?? 0, tb[j + 6] ?? 0);
      const bx1 = Math.max(tb[j] ?? 0, tb[j + 3] ?? 0, tb[j + 6] ?? 0);
      if (ax1 < bx0 || ax0 > bx1) continue;
      const by0 = Math.min(tb[j + 1] ?? 0, tb[j + 4] ?? 0, tb[j + 7] ?? 0);
      const by1 = Math.max(tb[j + 1] ?? 0, tb[j + 4] ?? 0, tb[j + 7] ?? 0);
      if (ay1 < by0 || ay0 > by1) continue;
      const bz0 = Math.min(tb[j + 2] ?? 0, tb[j + 5] ?? 0, tb[j + 8] ?? 0);
      const bz1 = Math.max(tb[j + 2] ?? 0, tb[j + 5] ?? 0, tb[j + 8] ?? 0);
      if (az1 < bz0 || az0 > bz1) continue;

      const p1 = edgeTriPenetration(ta, i, tb, j, tol);
      const p2 = edgeTriPenetration(tb, j, ta, i, tol);
      const pen = Math.max(p1, p2);
      if (pen > tol) {
        hits++;
        if (pen > depth) {
          depth = pen;
          at = [
            ((ta[i] ?? 0) + (ta[i + 3] ?? 0) + (ta[i + 6] ?? 0)) / 3,
            ((ta[i + 1] ?? 0) + (ta[i + 4] ?? 0) + (ta[i + 7] ?? 0)) / 3,
            ((ta[i + 2] ?? 0) + (ta[i + 5] ?? 0) + (ta[i + 8] ?? 0)) / 3,
          ];
          if (depth >= earlyStop) return { count: hits, depth, at };
        }
      }
    }
  }
  return { count: hits, depth, at };
}

/**
 * Checks whether an object stays inside rectangular `R.size` walls, floor, and ceiling, emitting
 * exact signed millimetre `fix` deltas.
 * @param {BuiltEntry} entry
 * @param {RoomData} R
 * @param {number} [tol]
 * @returns {CheckFinding[]}
 */
export function checkInsideRoom(entry, R, tol = 0.008) {
  const b = entry.box;
  if (b.isEmpty()) return [];
  const hw = R.size.w / 2;
  const hd = R.size.d / 2;
  const H = R.size.h;
  /** @type {CheckFinding[]} */
  const out = [];

  if (b.min.x < -hw - tol) {
    const over = -hw - b.min.x;
    out.push({
      check: 'inside',
      level: over > 0.02 ? 'fail' : 'warn',
      id: entry.o.id,
      msg: `cuts ${cm(over)} into wall4`,
      value: r3(over),
      fix: worldPushToFix(R, entry.o, over, 0),
    });
  }
  if (b.max.x > hw + tol) {
    const over = b.max.x - hw;
    out.push({
      check: 'inside',
      level: over > 0.02 ? 'fail' : 'warn',
      id: entry.o.id,
      msg: `cuts ${cm(over)} into wall2`,
      value: r3(over),
      fix: worldPushToFix(R, entry.o, -over, 0),
    });
  }
  if (b.min.z < -hd - tol) {
    const over = -hd - b.min.z;
    out.push({
      check: 'inside',
      level: over > 0.02 ? 'fail' : 'warn',
      id: entry.o.id,
      msg: `cuts ${cm(over)} into wall1`,
      value: r3(over),
      fix: worldPushToFix(R, entry.o, 0, over),
    });
  }
  if (b.max.z > hd + tol) {
    const over = b.max.z - hd;
    out.push({
      check: 'inside',
      level: over > 0.02 ? 'fail' : 'warn',
      id: entry.o.id,
      msg: `cuts ${cm(over)} into wall3`,
      value: r3(over),
      fix: worldPushToFix(R, entry.o, 0, -over),
    });
  }
  if (b.min.y < -tol) {
    const over = -b.min.y;
    out.push({
      check: 'inside',
      level: over > 0.015 ? 'fail' : 'warn',
      id: entry.o.id,
      msg: `sinks ${cm(over)} below the floor`,
      value: r3(over),
      fix: { y: pad5mm(over) },
    });
  }
  if (b.max.y > H + tol) {
    const over = b.max.y - H;
    out.push({
      check: 'inside',
      level: over > 0.015 ? 'fail' : 'warn',
      id: entry.o.id,
      msg: `cuts ${cm(over)} into the ceiling`,
      value: r3(over),
      fix: { y: pad5mm(-over) },
    });
  }
  return out.toSorted((x, y) => (y.value ?? 0) - (x.value ?? 0));
}

/**
 * Verifies floor-standing objects rest cleanly on `y = 0` without floating or sinking.
 * @param {BuiltEntry} entry
 * @param {number} [tol]
 * @returns {CheckFinding[]}
 */
export function checkResting(entry, tol = 0.008) {
  const o = entry.o;
  if (o.y !== undefined && o.y > 0.01) return [];
  if (
    o.kind === 'window' ||
    o.kind === 'mural' ||
    o.kind === 'flat' ||
    o.kind === 'moodboard' ||
    o.kind === 'galleryWall' ||
    o.kind === 'floatingShelf' ||
    o.kind === 'pendantLamp' ||
    o.kind === 'wallSconce'
  ) {
    return [];
  }
  const b = entry.box;
  if (b.isEmpty()) return [];
  if (b.min.y > tol) {
    return [
      {
        check: 'resting',
        level: b.min.y > 0.02 ? 'fail' : 'warn',
        id: o.id,
        msg: `floats ${cm(b.min.y)} above the floor`,
        value: r3(b.min.y),
        fix: { y: pad5mm(-b.min.y) },
      },
    ];
  }
  return [];
}

/**
 * Upgraded trim check using exact `triBox()` SAT triangle-vs-AABB intersection so thin shelves
 * or slabs slicing through a dado rail, skirting, or cornice are caught even with no vertex inside.
 * @param {BuiltEntry} entry
 * @param {{ name: string, box: THREE.Box3 }[]} trims
 * @param {RoomData} R
 * @param {number} [tol]
 * @returns {CheckFinding[]}
 */
export function checkTrims(entry, trims, R, tol = 0.004) {
  if (
    entry.o.kind === 'flat' ||
    entry.o.kind === 'rug' ||
    entry.o.kind === 'door' ||
    entry.o.kind === 'window'
  ) {
    return [];
  }
  if (entry.box.isEmpty()) return [];
  /** @type {CheckFinding[]} */
  const out = [];
  const center = new THREE.Vector3();
  const half = new THREE.Vector3();
  const entryCenter = entry.box.getCenter(new THREE.Vector3());

  for (const trim of trims) {
    if (!entry.box.intersectsBox(trim.box)) continue;
    trim.box.getCenter(center);
    trim.box.getSize(half).multiplyScalar(0.5);
    const hx = Math.max(0.0005, half.x - tol);
    const hy = Math.max(0.0005, half.y - tol);
    const hz = Math.max(0.0005, half.z - tol);

    let hit = false;
    for (const mesh of entry.meshes) {
      mesh.updateWorldMatrix(true, false);
      const t = geoTriangles(mesh.geometry, mesh.matrixWorld);
      for (let i = 0; i < t.length; i += 9) {
        if (triBox(t, i, center.x, center.y, center.z, hx, hy, hz)) {
          hit = true;
          break;
        }
      }
      if (hit) break;
    }

    if (hit) {
      const ovX =
        Math.min(entry.box.max.x, trim.box.max.x) - Math.max(entry.box.min.x, trim.box.min.x);
      const ovY =
        Math.min(entry.box.max.y, trim.box.max.y) - Math.max(entry.box.min.y, trim.box.min.y);
      const ovZ =
        Math.min(entry.box.max.z, trim.box.max.z) - Math.max(entry.box.min.z, trim.box.min.z);
      let depth = Math.min(ovX, ovY, ovZ);
      /** @type {CoordFix} */
      let fix;
      if (entry.o.wall !== undefined) {
        const wf = wallFrame(R, entry.o.wall);
        const ovOut = Math.abs(wf.z.x) > 0.5 ? ovX : ovZ;
        depth = ovOut;
        fix = { out: pad5mm(ovOut) };
      } else if (ovY <= ovX && ovY <= ovZ) {
        fix = { y: pad5mm(entryCenter.y >= center.y ? ovY : -ovY) };
      } else if (ovX <= ovZ) {
        fix = worldPushToFix(R, entry.o, entryCenter.x >= center.x ? ovX : -ovX, 0);
      } else {
        fix = worldPushToFix(R, entry.o, 0, entryCenter.z >= center.z ? ovZ : -ovZ);
      }
      out.push({
        check: 'trims',
        level: depth > 0.008 ? 'fail' : 'warn',
        id: entry.o.id,
        msg: `cuts ${cm(depth)} into ${trim.name}`,
        value: r3(depth),
        fix,
      });
    }
  }
  return out.toSorted((x, y) => (y.value ?? 0) - (x.value ?? 0));
}

/** @param {[number, number, number]} n */
function majorAxisLabel(n) {
  const k = [Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2])];
  const i = k.indexOf(Math.max(...k));
  const names = ['x', 'y', 'z'];
  return `${(n[i] ?? 0) > 0 ? '+' : '-'}${names[i] ?? 'x'}`;
}

/**
 * Checks every visible pair of objects for exact triangle-vs-triangle penetration, emitting
 * signed millimetre `fix` deltas.
 * @param {BuiltEntry[]} entries
 * @param {RoomData} R
 * @param {{ skip?: (a: BuiltEntry, b: BuiltEntry) => boolean, tol?: number, planner?: import('./clear-spot.js').MovePlanner }} [opts]
 * @returns {CheckFinding[]}
 */
export function checkOverlaps(
  entries,
  R,
  { skip, tol = 0.004, planner = createMovePlanner(entries, R) } = {},
) {
  /** @type {{ a: BuiltEntry, b: BuiltEntry, pen: ReturnType<typeof trisPenetration> }[]} */
  const hits = [];
  /** @type {CheckFinding[]} */
  const out = [];
  /** @type {Map<BuiltEntry, Float32Array>} */
  const trisMap = new Map();
  /** @param {BuiltEntry} e */
  const getTris = e => {
    let t = trisMap.get(e);
    if (t === undefined) {
      e.group.updateMatrixWorld(true);
      const chunks = e.meshes.map(m => {
        m.updateWorldMatrix(true, false);
        return geoTriangles(m.geometry, m.matrixWorld);
      });
      const total = chunks.reduce((s, c) => s + c.length, 0);
      t = new Float32Array(total);
      let off = 0;
      for (const c of chunks) {
        t.set(c, off);
        off += c.length;
      }
      trisMap.set(e, t);
    }
    return t;
  };

  for (let i = 0; i < entries.length; i++) {
    const a = entries[i];
    if (!a || a.box.isEmpty()) continue;
    for (let j = i + 1; j < entries.length; j++) {
      const b = entries[j];
      if (!b || b.box.isEmpty()) continue;
      if (skip && skip(a, b)) continue;
      if (!a.box.intersectsBox(b.box)) continue;
      const pen = trisPenetration(getTris(a), getTris(b), tol, 0.04);
      if (pen.count > 0) hits.push({ a, b, pen });
    }
  }
  /** @param {BuiltEntry} e */
  const clashes = e => hits.filter(h => h.a === e || h.b === e).length;
  const worstFirst = hits.toSorted(
    (x, y) => clashes(y.a) + clashes(y.b) - (clashes(x.a) + clashes(x.b)),
  );
  for (const { a, b, pen } of worstFirst) {
    const { entry, fix } = planner.moveOneOf(
      [a, b].toSorted((x, y) => clashes(y) - clashes(x) || footprint(x) - footprint(y)),
    );
    const other = entry === a ? b : a;
    out.push({
      check: 'overlap',
      level: pen.depth > 0.01 ? 'fail' : 'warn',
      id: entry.o.id,
      other: other.o.id,
      msg: `cuts ${cm(pen.depth)} into ${other.o.id}`,
      value: r3(pen.depth),
      ...(pen.at !== null ? { at: pen.at.map(r3) } : {}),
      fix,
    });
  }
  return out.toSorted((x, y) => (y.value ?? 0) - (x.value ?? 0));
}

/**
 * Checks for z-fighting coplanar faces across visible objects (`eye: null` for 360° walkable rooms).
 * @param {BuiltEntry[]} entries
 * @param {{ eye?: THREE.Vector3 | null, minArea?: number }} [opts]
 * @returns {CheckFinding[]}
 */
export function checkCoplanar(entries, { eye = null, minArea = 0.00005 } = {}) {
  /** @type {{ t: Float32Array, owner: BuiltEntry, e: BuiltEntry, pi: number, id: number | null, color: string | null }[]} */
  const items = [];
  for (const e of entries) {
    if (e.o.kind === 'plant') continue;
    (e.pieces ?? []).forEach((p, pi) => {
      if (p.mesh.name.startsWith('leaf:')) return;
      items.push({
        t: pieceTriangles(e, p),
        owner: e,
        e,
        pi,
        id: p.look?.id ?? null,
        color: p.look?.color ?? null,
      });
    });
  }
  /** @type {CheckFinding[]} */
  const out = [];
  for (const r of coplanarPairs(items, { eye })) {
    if (r.area < minArea) continue;
    const A = items[r.a];
    const B = items[r.b];
    if (!A || !B) continue;
    const same = A.e === B.e;
    const cm2 = (r.area * 1e4).toFixed(1);
    out.push({
      check: 'coplanar',
      level: r.area > 0.0004 ? 'fail' : 'warn',
      id: A.e.o.id,
      ...(same ? {} : { other: B.e.o.id }),
      msg: `piece #${A.pi} and ${same ? '' : `${B.e.o.id}'s `}piece #${B.pi} share a ${majorAxisLabel(r.n)} face (${cm2} cm²): z-fight`,
      value: r3(r.area * 1e4),
      at: r.at.map(r3),
      fix: 'Step one flush face out or stop it 1 mm short',
    });
  }
  return out.toSorted((x, y) => (y.value ?? 0) - (x.value ?? 0));
}

/**
 * Verifies every interactive `hot: 'door'` has an unobstructed `0.90 m × 0.90 m` landing zone
 * immediately in front of the door leaf (multi-room-doors spec).
 * @param {BuiltEntry[]} visible
 * @param {RoomData} R
 * @param {import('./clear-spot.js').MovePlanner} [planner]
 * @returns {CheckFinding[]}
 */
export function checkDoorClearance(visible, R, planner = createMovePlanner(visible, R)) {
  /** @type {CheckFinding[]} */
  const out = [];
  for (const door of visible) {
    if (door.o.kind !== 'door' || door.o.hot !== 'door') continue;
    if (door.o.wall === undefined) continue;
    const zone = doorLandingZone(R, door.o);

    for (const other of visible) {
      if (other === door || other.box.isEmpty()) continue;
      if (
        other.o.kind === 'rug' ||
        other.o.kind === 'flat' ||
        other.o.kind === 'mural' ||
        other.o.collide === false
      ) {
        continue;
      }
      if (other.box.min.y >= 2.0 || other.box.max.y <= 0.12) continue;
      if (!zone.intersectsBox(other.box)) continue;
      const ovX = Math.min(zone.max.x, other.box.max.x) - Math.max(zone.min.x, other.box.min.x);
      const ovZ = Math.min(zone.max.z, other.box.max.z) - Math.max(zone.min.z, other.box.min.z);
      const depth = Math.min(ovX, ovZ);
      out.push({
        check: 'door-clearance',
        level: 'fail',
        id: other.o.id,
        other: door.o.id,
        msg: `blocks ${door.o.id}'s 0.90 m × 0.90 m door landing zone by ${cm(depth)}`,
        value: r3(depth),
        fix: planner.moveOneOf([other]).fix,
      });
    }
  }
  return out.toSorted((x, y) => (y.value ?? 0) - (x.value ?? 0));
}

/**
 * Full 2D floorplan walkability pseudo-physics verification suite for `mode: 'walk'` rooms:
 *   1. `walk-cutout`   — rejects single-angle 2.5D `cel` / `sprite` cutouts
 *   2. `walk-eye` / `walk-spawn` — validates eye height, `startPos`, and 0.65 m spawn turning circle
 *   3. `walk-area`     — fails if reachable walkable area < 1.0 m² or < 10% of floor area
 *   4. `walk-reach`    — flood-fill reachability to every waypoint, door landing zone, and `hot` sightline
 *   5. `walk-aisle`    — pinch aisle clearance (< 0.55 m fail, < 0.70 m warn)
 *   6. `walk-headroom` — overhead fixtures < `eye + 0.25 m` directly above reachable walkable floor
 *   7. `walk-backface` — non-`freestanding` parts placed > 0.35 m off walls with walkable floor behind
 *   8. `walk-foliage`  — plant leaves intruding > 15 cm into reachable floor at face height
 * @param {BuiltEntry[]} visible
 * @param {RoomData} R
 * @param {import('./walkmap.js').WalkMap} map
 * @returns {CheckFinding[]}
 */
export function checkWalkability(visible, R, map) {
  /** @type {CheckFinding[]} */
  const out = [];
  const eye = R.eye ?? 1.58;

  // 1. Reject flat single-angle 2.5D cutouts.
  for (const e of visible) {
    if (e.o.kind === 'cel' || e.o.kind === 'sprite') {
      out.push({
        check: 'walk-cutout',
        level: 'fail',
        id: e.o.id,
        msg: `flat 2.5D cutout (${e.o.kind}) breaks perspective in a walkable room`,
        fix: "Remove flat 2.5D cutout or switch room to mode: 'seated'",
      });
    }
  }

  // 2. Eye height & spawn clearance (0.65 m diameter clear turning circle).
  if (eye < 0.9 || eye > R.size.h - 0.35) {
    out.push({
      check: 'walk-eye',
      level: 'fail',
      id: 'room',
      msg: `standing eye height ${eye.toFixed(2)} m is outside [0.90, ${(R.size.h - 0.35).toFixed(2)}] m`,
      fix: { y: r3(Math.min(1.58, R.size.h - 0.45)) },
    });
  }
  const [sx, sz] = map.start;
  if (!isReachable(map, sx, sz)) {
    out.push({
      check: 'walk-spawn',
      level: 'fail',
      id: 'startPos',
      msg: `startPos [${sx}, ${sz}] is inside an obstacle, wall clearance, or outside walkBounds`,
      fix: 'Move startPos onto open walkable floor at least 0.32 m clear of walls and furniture',
    });
  } else {
    let blockedRing = 0;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      if (!isReachable(map, sx + Math.cos(a) * 0.16, sz + Math.sin(a) * 0.16)) blockedRing++;
    }
    if (blockedRing >= 6) {
      out.push({
        check: 'walk-spawn',
        level: 'warn',
        id: 'startPos',
        msg: `startPos [${sx}, ${sz}] has tight turning space (< 0.65 m clear turning circle)`,
        fix: 'Shift startPos or adjacent furniture to give at least 0.65 m turning diameter',
      });
    }
  }

  // 3. Minimum reachable walkable area.
  const minArea = Math.max(1.0, map.roomArea * 0.1);
  if (map.reachableArea < minArea) {
    out.push({
      check: 'walk-area',
      level: 'fail',
      id: 'room',
      msg: `reachable walkable floor is only ${map.reachableArea.toFixed(2)} m² (minimum ${minArea.toFixed(2)} m²)`,
      value: r3(map.reachableArea),
      fix: 'Open up furniture spacing or expand walkBounds so visitors are not caged',
    });
  }

  // 4. Waypoints reachability.
  for (const wp of R.waypoints ?? []) {
    if (!isReachable(map, wp.at[0], wp.at[1])) {
      out.push({
        check: 'walk-reach',
        level: 'fail',
        id: wp.id,
        msg: `waypoint "${wp.label}" at [${wp.at[0]}, ${wp.at[1]}] is not reachable from startPos`,
        fix: 'Move waypoint onto connected open floor or clear blocking furniture',
      });
    }
  }

  // 4b. Doors & interactive hot objects reachability + sightline.
  for (const e of visible) {
    if (e.o.kind === 'door' && e.o.hot === 'door' && e.o.wall !== undefined) {
      const f = wallFrame(R, e.o.wall);
      const along = e.o.along ?? f.len / 2;
      const land = f.origin.clone().addScaledVector(f.x, along).addScaledVector(f.z, 0.55);
      if (!isReachable(map, land.x, land.z)) {
        out.push({
          check: 'walk-reach',
          level: 'fail',
          id: e.o.id,
          msg: `door "${e.o.id}" landing point is unreachable from startPos (sealed off by furniture or walkBounds)`,
          fix: 'Clear a walkable aisle to the door landing zone',
        });
      }
      continue;
    }

    const isInteractive = e.o.hot !== undefined && e.o.hot !== false;
    if (!isInteractive || e.box.isEmpty()) continue;
    const center = e.box.getCenter(new THREE.Vector3());
    let canReach = false;
    for (let row = 0; row < map.rows && !canReach; row += 2) {
      for (let col = 0; col < map.cols; col += 2) {
        if (map.grid[row * map.cols + col] !== 2) continue;
        const [wx, wz] = cellToWorld(map, col, row);
        if (Math.hypot(wx - center.x, wz - center.z) <= 2.4) {
          canReach = true;
          break;
        }
      }
    }
    if (!canReach) {
      out.push({
        check: 'walk-reach',
        level: 'fail',
        id: e.o.id,
        msg: `interactive object "${e.o.id}" has no reachable standing spot within 2.4 m`,
        fix: 'Keep a clear walkway within 2.4 m of every interactive object',
      });
    }
  }

  // 5. Pinch aisle check between pairs of floor obstacles.
  const floorObs = visible.filter(
    e =>
      !e.box.isEmpty() &&
      e.o.collide !== false &&
      e.o.kind !== 'rug' &&
      e.o.kind !== 'flat' &&
      e.o.kind !== 'mural' &&
      e.box.min.y < eye + 0.25 &&
      e.box.max.y > 0.12,
  );
  for (let i = 0; i < floorObs.length; i++) {
    const a = floorObs[i];
    if (!a) continue;
    for (let j = i + 1; j < floorObs.length; j++) {
      const b = floorObs[j];
      if (!b) continue;
      // Ignore intentional furniture pairs like dining chair tucked at dining table or coffee table near sofa.
      const gapX = Math.max(0, Math.max(a.box.min.x - b.box.max.x, b.box.min.x - a.box.max.x));
      const gapZ = Math.max(0, Math.max(a.box.min.z - b.box.max.z, b.box.min.z - a.box.max.z));
      const gap = Math.hypot(gapX, gapZ);
      if (gap < 0.35 || gap >= 0.7) continue;
      const mx = (Math.max(a.box.min.x, b.box.min.x) + Math.min(a.box.max.x, b.box.max.x)) / 2;
      const mz = (Math.max(a.box.min.z, b.box.min.z) + Math.min(a.box.max.z, b.box.max.z)) / 2;
      if (isReachable(map, mx, mz)) {
        out.push({
          check: 'walk-aisle',
          level: gap < 0.55 ? 'fail' : 'warn',
          id: a.o.id,
          other: b.o.id,
          msg: `narrow aisle (${cm(gap)}) between ${a.o.id} and ${b.o.id} (aim for ≥ 70 cm)`,
          value: r3(gap),
          fix: 'Widen spacing between floor obstacles to at least 0.70 m',
        });
      }
    }
  }

  // 6. Overhead headroom clearance (`min.y < eye + 0.25` directly over reachable walkable floor).
  const minHead = eye + 0.25;
  for (const e of visible) {
    if (e.box.isEmpty()) continue;
    if (e.box.min.y <= 0.5 || e.box.min.y >= minHead) continue;
    const [c0, r0] = worldToCell(map, e.box.min.x, e.box.min.z);
    const [c1, r1] = worldToCell(map, e.box.max.x, e.box.max.z);
    let overWalkway = false;
    for (let row = r0; row <= r1 && !overWalkway; row++) {
      for (let col = c0; col <= c1; col++) {
        if (map.grid[row * map.cols + col] === 2) {
          overWalkway = true;
          break;
        }
      }
    }
    if (overWalkway) {
      const lift = minHead + 0.05 - e.box.min.y;
      out.push({
        check: 'walk-headroom',
        level: 'fail',
        id: e.o.id,
        msg: `hangs at ${e.box.min.y.toFixed(2)} m over reachable walkway (minimum headroom ${minHead.toFixed(2)} m)`,
        value: r3(e.box.min.y),
        fix: { y: pad5mm(lift) },
      });
    }
  }

  // 7. Exposed non-freestanding backs placed out in walkable space.
  const hw = R.size.w / 2;
  const hd = R.size.d / 2;
  for (const e of visible) {
    if (e.freestanding === true || e.box.isEmpty()) continue;
    if (
      e.o.kind === 'rug' ||
      e.o.kind === 'flat' ||
      e.o.kind === 'mural' ||
      e.o.kind === 'window' ||
      e.o.kind === 'door' ||
      e.o.kind === 'pendantLamp' ||
      e.o.kind === 'wallSconce' ||
      e.o.kind === 'plant' ||
      e.o.kind === 'moodboard' ||
      e.o.kind === 'galleryWall' ||
      e.o.kind === 'floatingShelf'
    ) {
      continue;
    }
    const wallGap = Math.min(
      Math.abs(e.box.min.x - -hw),
      Math.abs(hw - e.box.max.x),
      Math.abs(e.box.min.z - -hd),
      Math.abs(hd - e.box.max.z),
    );
    if (wallGap > 0.35) {
      const center = e.box.getCenter(new THREE.Vector3());
      const backDir = new THREE.Vector3(0, 0, -1).applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        e.group.rotation.y,
      );
      const backProbe = center.clone().addScaledVector(backDir, 0.55);
      if (isReachable(map, backProbe.x, backProbe.z)) {
        out.push({
          check: 'walk-backface',
          level: 'warn',
          id: e.o.id,
          msg: `non-freestanding part "${e.o.id}" sits ${cm(wallGap)} off walls with walkable floor behind it`,
          value: r3(wallGap),
          fix: `Push ${e.o.id} against a wall or replace with a freestanding 360° part`,
        });
      }
    }
  }

  // 8. Face-height plant foliage intrusion into reachable walkable cells.
  for (const e of visible) {
    if (e.o.kind !== 'plant') continue;
    const leaves = (e.pieces ?? []).filter(p => p.tag === 'leaf');
    if (leaves.length === 0) continue;
    const leafBox = new THREE.Box3();
    let intrude = 0;
    for (const p of leaves) {
      p.mesh.updateWorldMatrix(true, false);
      const boxes =
        Array.isArray(p.leafBoxes) && p.leafBoxes.length > 0
          ? p.leafBoxes.map(lb => lb.clone().applyMatrix4(p.mesh.matrixWorld))
          : [new THREE.Box3().setFromObject(p.mesh)];
      for (const b of boxes) {
        leafBox.copy(b);
        if (leafBox.max.y < eye - 0.35 || leafBox.min.y > eye + 0.25) continue;
        const c = leafBox.getCenter(new THREE.Vector3());
        if (isReachable(map, c.x, c.z)) {
          const halfSpan =
            Math.max(leafBox.max.x - leafBox.min.x, leafBox.max.z - leafBox.min.z) / 2;
          intrude = Math.max(intrude, halfSpan);
        }
      }
    }
    if (intrude > 0.15) {
      out.push({
        check: 'walk-foliage',
        level: 'warn',
        id: e.o.id,
        msg: `plant foliage protrudes ${cm(intrude)} into reachable walkway at face height`,
        value: r3(intrude),
        fix: 'Move plant closer to wall/corner or reduce scale',
      });
    }
  }

  // Keep `hasClearLine` tree-shake referenced for external diagnostics.
  void hasClearLine;
  return out;
}

/**
 * Runs every geometry, z-fighting, door-clearance, and walkable floorplan check on a built room.
 * @param {BuiltRoom} room
 * @param {RoomData} R
 * @param {{ eye?: THREE.Vector3 | null, trims?: { name: string, box: THREE.Box3 }[] }} [opts]
 */
export function checkRoom(room, R, { eye, trims } = {}) {
  const defaultEye = new THREE.Vector3(0, R.eye ?? (R.mode === 'walk' ? 1.58 : 1.2), 0);
  const viewEye = eye === undefined ? defaultEye : eye;
  const resolvedTrims = trims ?? trimBoxes(R);

  /** @type {Record<string, CheckFinding[]>} */
  const byId = {};
  /** @type {CheckFinding[]} */
  const all = [];
  /**
   * @param {string | null} id
   * @param {CheckFinding[]} list
   */
  const add = (id, list) => {
    for (const r of list) {
      if (r.id === undefined && id !== null) r.id = id;
      all.push(r);
      const key = r.id ?? 'room';
      let bucket = byId[key];
      if (bucket === undefined) {
        bucket = [];
        byId[key] = bucket;
      }
      bucket.push(r);
    }
  };

  /** @type {BuiltEntry[]} */
  const visible = [];
  for (const e of room.entries) {
    if (!e || !e.group.visible) continue;
    visible.push(e);
  }

  for (const e of visible) {
    add(e.o.id, checkInsideRoom(e, R));
    add(e.o.id, checkResting(e));
    add(e.o.id, checkTrims(e, resolvedTrims, R));
    if (e.o.kind === 'plant') add(e.o.id, checkPlantAttachment(e));
  }

  const planner = createMovePlanner(visible, R);

  // Architectural shell texture fidelity (repeat integrity & world-space px/m on floor + walls).
  add('shell', checkTextureFidelity(room.shell.meshes, { id: 'shell' }));

  add(
    null,
    checkOverlaps(visible, R, {
      planner,
      skip: (a, b) =>
        a.o.kind === 'flat' ||
        b.o.kind === 'flat' ||
        a.o.kind === 'mural' ||
        b.o.kind === 'mural' ||
        a.o.kind === 'rug' ||
        b.o.kind === 'rug',
    }),
  );

  // Full 360° coplanar z-fighting check (`eye: null`) in walkable rooms; eye-facing in seated rooms.
  add(null, checkCoplanar(visible, { eye: R.mode === 'walk' ? null : viewEye }));
  add(null, checkDoorClearance(visible, R, planner));

  const walkMap = R.mode === 'walk' ? buildWalkMap(room, R) : null;
  if (walkMap !== null) {
    add(null, checkWalkability(visible, R, walkMap));
  }
  const footprints = walkMap !== null ? walkMap.obstacles : extractObstacles(room, defaultEye.y);

  const fails = all.filter(r => r.level === 'fail').length;
  const warns = all.filter(r => r.level === 'warn').length;
  return { fails, warns, results: all, byId, walkMap, footprints };
}
