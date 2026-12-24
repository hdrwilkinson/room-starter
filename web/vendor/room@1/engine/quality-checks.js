// Deterministic structural physics, plant-attachment, texture-fidelity, and craftsmanship checks.
// Loaded only by `engine/checks.js` and `bench/bench.js` (never in the visitor initial boot graph).

import * as THREE from 'three';
import { geoTriangles, trisBox } from './settle.js';

/**
 * Tests whether any edge of triangle `ia` in `a` pierces triangle `ib` in `b`.
 * @param {Float32Array} a
 * @param {number} ia
 * @param {Float32Array} b
 * @param {number} ib
 * @returns {boolean}
 */
function edgeHitsTri(a, ia, b, ib) {
  const b0x = b[ib] ?? 0;
  const b0y = b[ib + 1] ?? 0;
  const b0z = b[ib + 2] ?? 0;
  const e1x = (b[ib + 3] ?? 0) - b0x;
  const e1y = (b[ib + 4] ?? 0) - b0y;
  const e1z = (b[ib + 5] ?? 0) - b0z;
  const e2x = (b[ib + 6] ?? 0) - b0x;
  const e2y = (b[ib + 7] ?? 0) - b0y;
  const e2z = (b[ib + 8] ?? 0) - b0z;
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
    if (u < -0.001 || u > 1.001) continue;
    const qx = ty * e1z - tz * e1y;
    const qy = tz * e1x - tx * e1z;
    const qz = tx * e1y - ty * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < -0.001 || u + v > 1.001) continue;
    const s = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (s >= -0.001 && s <= 1.001) return true;
  }
  return false;
}

/**
 * Fast exact triangle-vs-triangle crossing probe: returns true if any edge of `a` pierces a
 * triangle of `b` (or vice versa), so deeply embedded mortise-and-tenon joints report distance 0.
 * @param {Float32Array} ta
 * @param {Float32Array} tb
 * @returns {boolean}
 */
function trisIntersectAny(ta, tb) {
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
      if (edgeHitsTri(ta, i, tb, j) || edgeHitsTri(tb, j, ta, i)) return true;
    }
  }
  return false;
}

/**
 * @typedef {import('./checks.js').BuiltEntry} BuiltEntry
 * @typedef {import('./checks.js').BuiltPiece} BuiltPiece
 * @typedef {import('./checks.js').CheckFinding} CheckFinding
 * @typedef {{
 *   category?: string,
 *   mount?: string,
 *   freestanding?: boolean,
 * }} CraftMeta
 */

/** @param {number} n */
const r3 = n => Math.round(n * 1000) / 1000;
/** @param {number} n */
const cm = n => `${(n * 100).toFixed(1)} cm`;

/**
 * Exact squared Euclidean distance from point `P` to triangle `t[i..i+8]`
 * (Christer Ericson, Real-Time Collision Detection §5.1.5, zero allocations).
 * @param {number} px
 * @param {number} py
 * @param {number} pz
 * @param {Float32Array} t
 * @param {number} i
 * @returns {number}
 */
export function pointToTriDistSq(px, py, pz, t, i) {
  const ax = t[i] ?? 0;
  const ay = t[i + 1] ?? 0;
  const az = t[i + 2] ?? 0;
  const bx = t[i + 3] ?? 0;
  const by = t[i + 4] ?? 0;
  const bz = t[i + 5] ?? 0;
  const cx = t[i + 6] ?? 0;
  const cy = t[i + 7] ?? 0;
  const cz = t[i + 8] ?? 0;

  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const acx = cx - ax;
  const acy = cy - ay;
  const acz = cz - az;
  const apx = px - ax;
  const apy = py - ay;
  const apz = pz - az;

  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return apx * apx + apy * apy + apz * apz;

  const bpx = px - bx;
  const bpy = py - by;
  const bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return bpx * bpx + bpy * bpy + bpz * bpz;

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    const dx = px - (ax + v * abx);
    const dy = py - (ay + v * aby);
    const dz = pz - (az + v * abz);
    return dx * dx + dy * dy + dz * dz;
  }

  const cpx = px - cx;
  const cpy = py - cy;
  const cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return cpx * cpx + cpy * cpy + cpz * cpz;

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    const dx = px - (ax + w * acx);
    const dy = py - (ay + w * acy);
    const dz = pz - (az + w * acz);
    return dx * dx + dy * dy + dz * dz;
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    const dx = px - (bx + w * (cx - bx));
    const dy = py - (by + w * (cy - by));
    const dz = pz - (bz + w * (cz - bz));
    return dx * dx + dy * dy + dz * dz;
  }

  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  const dx = px - (ax + abx * v + acx * w);
  const dy = py - (ay + aby * v + acy * w);
  const dz = pz - (az + abz * v + acz * w);
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Axis-aligned box minimum distance squared between `a` and `b` (0 when overlapping).
 * @param {[number, number, number, number, number, number]} a
 * @param {[number, number, number, number, number, number]} b
 * @returns {number}
 */
function boxDistSq(a, b) {
  const dx = Math.max(0, a[0] - b[3], b[0] - a[3]);
  const dy = Math.max(0, a[1] - b[4], b[1] - a[4]);
  const dz = Math.max(0, a[2] - b[5], b[2] - a[5]);
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Axis-aligned box distance squared from a point `(x, y, z)` to `b`.
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {[number, number, number, number, number, number]} b
 */
function pointBoxDistSq(x, y, z, b) {
  const dx = x < b[0] ? b[0] - x : x > b[3] ? x - b[3] : 0;
  const dy = y < b[1] ? b[1] - y : y > b[4] ? y - b[4] : 0;
  const dz = z < b[2] ? b[2] - z : z > b[5] ? z - b[5] : 0;
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Extracts deduplicated world-space sample vertices + triangle centroids from a triangle buffer.
 * @param {Float32Array} tris
 * @param {number} [maxSamples]
 * @returns {Float32Array}
 */
function samplePointsFromTris(tris, maxSamples = 180) {
  const triCount = Math.floor(tris.length / 9);
  if (triCount === 0) return new Float32Array(0);
  const stride = Math.max(1, Math.floor((triCount * 4) / maxSamples));
  /** @type {number[]} */
  const out = [];
  let idx = 0;
  for (let i = 0; i < tris.length; i += 9) {
    const x0 = tris[i] ?? 0;
    const y0 = tris[i + 1] ?? 0;
    const z0 = tris[i + 2] ?? 0;
    const x1 = tris[i + 3] ?? 0;
    const y1 = tris[i + 4] ?? 0;
    const z1 = tris[i + 5] ?? 0;
    const x2 = tris[i + 6] ?? 0;
    const y2 = tris[i + 7] ?? 0;
    const z2 = tris[i + 8] ?? 0;
    if (idx++ % stride === 0) out.push(x0, y0, z0);
    if (idx++ % stride === 0) out.push(x1, y1, z1);
    if (idx++ % stride === 0) out.push(x2, y2, z2);
    if (idx++ % stride === 0) out.push((x0 + x1 + x2) / 3, (y0 + y1 + y2) / 3, (z0 + z1 + z2) / 3);
  }
  return new Float32Array(out);
}

/**
 * Exact minimum Euclidean distance from point cloud `pts` to triangle soup `tris`, early-exiting
 * once `best <= stopAt`.
 * @param {Float32Array} pts
 * @param {Float32Array} tris
 * @param {[number, number, number, number, number, number]} triBoxB
 * @param {number} [stopAt]
 * @returns {number}
 */
export function minPointCloudToTrisDist(pts, tris, triBoxB, stopAt = 0.002) {
  let bestSq = Infinity;
  const stopSq = stopAt * stopAt;
  for (let p = 0; p < pts.length; p += 3) {
    const px = pts[p] ?? 0;
    const py = pts[p + 1] ?? 0;
    const pz = pts[p + 2] ?? 0;
    if (pointBoxDistSq(px, py, pz, triBoxB) >= bestSq) continue;
    for (let i = 0; i < tris.length; i += 9) {
      const dSq = pointToTriDistSq(px, py, pz, tris, i);
      if (dSq < bestSq) {
        bestSq = dSq;
        if (bestSq <= stopSq) return Math.sqrt(bestSq);
      }
    }
  }
  return Math.sqrt(bestSq);
}

/**
 * Symmetric minimum surface distance between two pieces (sample points of A -> tris of B and vice versa).
 * @param {{ tris: Float32Array, box: [number, number, number, number, number, number], pts: Float32Array }} a
 * @param {{ tris: Float32Array, box: [number, number, number, number, number, number], pts: Float32Array }} b
 * @param {number} [cutoff]
 * @returns {number}
 */
function minPieceSurfaceDist(a, b, cutoff = Infinity) {
  const bDistSq = boxDistSq(a.box, b.box);
  if (bDistSq > cutoff * cutoff) return Infinity;
  const d1 = minPointCloudToTrisDist(a.pts, b.tris, b.box, 0.001);
  if (d1 <= 0.002) return d1;
  const d2 = minPointCloudToTrisDist(b.pts, a.tris, a.box, 0.001);
  const d = Math.min(d1, d2);
  // Deeply embedded mortise-and-tenon joint whose endpoints sit inside a hollow drum: triangles cross!
  if (d > cutoff && bDistSq === 0 && trisIntersectAny(a.tris, b.tris)) return 0;
  return d;
}

/**
 * Reads the primary diffuse/data texture bound to a mesh's material.
 * @param {THREE.Mesh} mesh
 * @returns {THREE.Texture | null}
 */
function getMeshTexture(mesh) {
  const mat = mesh.material;
  if (Array.isArray(mat)) return null;
  if (mat instanceof THREE.ShaderMaterial) {
    const u = mat.uniforms['tMap'];
    return u !== undefined && u.value instanceof THREE.Texture ? u.value : null;
  }
  if ('map' in mat) {
    /** @type {unknown} */
    const m = mat.map;
    return m instanceof THREE.Texture ? m : null;
  }
  return null;
}

/**
 * Inspects an alpha-masked leaf texture to determine the exact opaque V interval `[v0, v1]`
 * (where `alpha >= 128`). Accounts for `flipY` on CanvasTexture vs DataTexture.
 * @param {THREE.Texture | null} tex
 * @returns {[number, number]}
 */
export function getOpaqueVRange(tex) {
  if (tex === null) return [0, 1];
  /** @type {unknown} */
  const cached = tex.userData['opaqueVRange'];
  if (
    Array.isArray(cached) &&
    cached.length === 2 &&
    typeof cached[0] === 'number' &&
    typeof cached[1] === 'number'
  ) {
    return [cached[0], cached[1]];
  }

  /** @type {Uint8ClampedArray | Uint8Array | null} */
  let rgba = null;
  let w = 0;
  let h = 0;
  let flipY = tex.flipY;

  /** @type {unknown} */
  const img = tex.image;
  if (
    typeof HTMLCanvasElement !== 'undefined' &&
    img instanceof HTMLCanvasElement &&
    img.width > 1 &&
    img.height > 1
  ) {
    w = img.width;
    h = img.height;
    const ctx = img.getContext('2d', { willReadFrequently: true });
    if (ctx !== null) {
      rgba = ctx.getImageData(0, 0, w, h).data;
    }
  } else if (
    typeof img === 'object' &&
    img !== null &&
    'data' in img &&
    'width' in img &&
    'height' in img &&
    (img.data instanceof Uint8Array || img.data instanceof Uint8ClampedArray) &&
    typeof img.width === 'number' &&
    typeof img.height === 'number' &&
    img.width > 1 &&
    img.height > 1
  ) {
    rgba = img.data;
    w = img.width;
    h = img.height;
    flipY = tex.flipY;
  }

  if (rgba === null || w === 0 || h === 0) return [0, 1];

  let vMin = 1;
  let vMax = 0;
  for (let y = 0; y < h; y++) {
    let rowOpaque = false;
    for (let x = 0; x < w; x++) {
      if ((rgba[(y * w + x) * 4 + 3] ?? 0) >= 128) {
        rowOpaque = true;
        break;
      }
    }
    if (rowOpaque) {
      const v = flipY ? 1 - (y + 0.5) / h : (y + 0.5) / h;
      if (v < vMin) vMin = v;
      if (v > vMax) vMax = v;
    }
  }
  /** @type {[number, number]} */
  const res = vMin <= vMax ? [vMin, vMax] : [0, 1];
  tex.userData['opaqueVRange'] = res;
  return res;
}

/**
 * Clips a triangle polygon `[(THREE.Vector3, number)...]` against half-space `v >= lo` or `v <= hi`.
 * @param {[THREE.Vector3, number][]} poly
 * @param {number} bound
 * @param {boolean} keepGreater
 * @returns {[THREE.Vector3, number][]}
 */
function clipPolyV(poly, bound, keepGreater) {
  /** @type {[THREE.Vector3, number][]} */
  const out = [];
  const eps = 1e-4;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (!a || !b) continue;
    const va = a[1];
    const vb = b[1];
    const aIn = keepGreater ? va >= bound - eps : va <= bound + eps;
    const bIn = keepGreater ? vb >= bound - eps : vb <= bound + eps;
    if (aIn && bIn) {
      out.push(b);
    } else if (aIn && !bIn) {
      const t = Math.abs(vb - va) > 1e-6 ? (bound - va) / (vb - va) : 0;
      out.push([a[0].clone().lerp(b[0], t), bound]);
    } else if (!aIn && bIn) {
      const t = Math.abs(vb - va) > 1e-6 ? (bound - va) / (vb - va) : 0;
      out.push([a[0].clone().lerp(b[0], t), bound], b);
    }
  }
  return out;
}

/**
 * Extracts exact world-space triangles clipped strictly to the opaque UV band `[v0, v1]` of a leaf mesh.
 * @param {THREE.Mesh} mesh
 * @param {number} v0
 * @param {number} v1
 * @returns {Float32Array}
 */
function opaqueLeafTriangles(mesh, v0, v1) {
  mesh.updateWorldMatrix(true, false);
  const g = mesh.geometry;
  const pos = g.attributes['position'];
  const uv = g.attributes['uv'];
  if (!(pos instanceof THREE.BufferAttribute)) return new Float32Array(0);
  const idx = g.index;
  const n = idx !== null ? idx.count : pos.count;
  const m = mesh.matrixWorld;
  /** @type {number[]} */
  const out = [];

  for (let i = 0; i < n; i += 3) {
    const i0 = idx !== null ? idx.getX(i) : i;
    const i1 = idx !== null ? idx.getX(i + 1) : i + 1;
    const i2 = idx !== null ? idx.getX(i + 2) : i + 2;
    const pA = new THREE.Vector3().fromBufferAttribute(pos, i0).applyMatrix4(m);
    const pB = new THREE.Vector3().fromBufferAttribute(pos, i1).applyMatrix4(m);
    const pC = new THREE.Vector3().fromBufferAttribute(pos, i2).applyMatrix4(m);
    const uv0 = uv instanceof THREE.BufferAttribute ? uv.getY(i0) : 0.5;
    const uv1 = uv instanceof THREE.BufferAttribute ? uv.getY(i1) : 0.5;
    const uv2 = uv instanceof THREE.BufferAttribute ? uv.getY(i2) : 0.5;

    let poly = clipPolyV(
      [
        [pA, uv0],
        [pB, uv1],
        [pC, uv2],
      ],
      v0,
      true,
    );
    if (poly.length < 3) continue;
    poly = clipPolyV(poly, v1, false);
    if (poly.length < 3) continue;
    const anchor = poly[0]?.[0];
    if (!anchor) continue;
    for (let k = 1; k + 1 < poly.length; k++) {
      const b = poly[k]?.[0];
      const c = poly[k + 1]?.[0];
      if (!b || !c) continue;
      out.push(anchor.x, anchor.y, anchor.z, b.x, b.y, b.z, c.x, c.y, c.z);
    }
  }
  return new Float32Array(out);
}

/**
 * Finds the two topological end-clusters of a slender tube or rod mesh (in world space).
 * For open tubes (`tubeGeometry`), detects exact boundary half-edges and splits into the 2 end rings;
 * for closed cylinders/rods, uses 2-pass farthest-point diameter along the principal axis.
 * @param {THREE.Mesh} mesh
 * @returns {{
 *   span: number,
 *   radius: number,
 *   endA: Float32Array,
 *   endB: Float32Array,
 *   centerA: [number, number, number],
 *   centerB: [number, number, number],
 * } | null}
 */
export function extractMemberEnds(mesh) {
  mesh.updateWorldMatrix(true, false);
  const g = mesh.geometry;
  const pos = g.attributes['position'];
  if (!(pos instanceof THREE.BufferAttribute) || pos.count < 6) return null;

  const nVerts = pos.count;
  const worldPos = new Float32Array(nVerts * 3);
  const v = new THREE.Vector3();
  const m = mesh.matrixWorld;
  for (let i = 0; i < nVerts; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(m);
    worldPos[i * 3] = v.x;
    worldPos[i * 3 + 1] = v.y;
    worldPos[i * 3 + 2] = v.z;
  }

  // 2-pass farthest-point search for the member's principal axis span.
  let p0 = 0;
  let farIdx = 0;
  let bestD = -1;
  const x0 = worldPos[0] ?? 0;
  const y0 = worldPos[1] ?? 0;
  const z0 = worldPos[2] ?? 0;
  for (let i = 1; i < nVerts; i++) {
    const dx = (worldPos[i * 3] ?? 0) - x0;
    const dy = (worldPos[i * 3 + 1] ?? 0) - y0;
    const dz = (worldPos[i * 3 + 2] ?? 0) - z0;
    const d = dx * dx + dy * dy + dz * dz;
    if (d > bestD) {
      bestD = d;
      p0 = i;
    }
  }
  bestD = -1;
  const ax = worldPos[p0 * 3] ?? 0;
  const ay = worldPos[p0 * 3 + 1] ?? 0;
  const az = worldPos[p0 * 3 + 2] ?? 0;
  for (let i = 0; i < nVerts; i++) {
    const dx = (worldPos[i * 3] ?? 0) - ax;
    const dy = (worldPos[i * 3 + 1] ?? 0) - ay;
    const dz = (worldPos[i * 3 + 2] ?? 0) - az;
    const d = dx * dx + dy * dy + dz * dz;
    if (d > bestD) {
      bestD = d;
      farIdx = i;
    }
  }
  const bx = worldPos[farIdx * 3] ?? 0;
  const by = worldPos[farIdx * 3 + 1] ?? 0;
  const bz = worldPos[farIdx * 3 + 2] ?? 0;
  const span = Math.hypot(bx - ax, by - ay, bz - az);
  if (span < 0.05) return null;

  // Compute max transverse radius from the axis line (using nearest point on chord for straight,
  // or local ring radius for curved open tubes).
  const dirX = (bx - ax) / span;
  const dirY = (by - ay) / span;
  const dirZ = (bz - az) / span;

  // Detect open-tube boundary vertices via quantized position edge counts (handles UV seam dupes).
  /** @type {Map<string, number>} */
  const posIds = new Map();
  const vCanon = new Int32Array(nVerts);
  for (let i = 0; i < nVerts; i++) {
    const qk = `${Math.round((worldPos[i * 3] ?? 0) * 2000)},${Math.round((worldPos[i * 3 + 1] ?? 0) * 2000)},${Math.round((worldPos[i * 3 + 2] ?? 0) * 2000)}`;
    let cid = posIds.get(qk);
    if (cid === undefined) {
      cid = posIds.size;
      posIds.set(qk, cid);
    }
    vCanon[i] = cid;
  }

  /** @type {Map<string, { a: number, b: number, count: number }>} */
  const edgeCounts = new Map();
  const idx = g.index;
  const nIdx = idx !== null ? idx.count : nVerts;
  for (let i = 0; i < nIdx; i += 3) {
    const c0 = vCanon[idx !== null ? idx.getX(i) : i] ?? 0;
    const c1 = vCanon[idx !== null ? idx.getX(i + 1) : i + 1] ?? 0;
    const c2 = vCanon[idx !== null ? idx.getX(i + 2) : i + 2] ?? 0;
    /** @type {[number, number][]} */
    const edges = [
      [c0, c1],
      [c1, c2],
      [c2, c0],
    ];
    for (const [u, w] of edges) {
      if (u === w) continue;
      const lo = u < w ? u : w;
      const hi = u < w ? w : u;
      const ek = `${lo}:${hi}`;
      const rec = edgeCounts.get(ek);
      if (rec === undefined) edgeCounts.set(ek, { a: lo, b: hi, count: 1 });
      else rec.count++;
    }
  }

  /** @type {Map<number, number[]>} */
  const boundaryAdj = new Map();
  for (const e of edgeCounts.values()) {
    if (e.count !== 1) continue;
    let la = boundaryAdj.get(e.a);
    if (la === undefined) {
      la = [];
      boundaryAdj.set(e.a, la);
    }
    la.push(e.b);
    let lb = boundaryAdj.get(e.b);
    if (lb === undefined) {
      lb = [];
      boundaryAdj.set(e.b, lb);
    }
    lb.push(e.a);
  }

  /** @type {number[][]} */
  const loops = [];
  if (boundaryAdj.size >= 6) {
    /** @type {Set<number>} */
    const visited = new Set();
    for (const start of boundaryAdj.keys()) {
      if (visited.has(start)) continue;
      const comp = [];
      const stack = [start];
      visited.add(start);
      while (stack.length > 0) {
        const cur = stack.pop();
        if (cur === undefined) break;
        comp.push(cur);
        for (const nxt of boundaryAdj.get(cur) ?? []) {
          if (!visited.has(nxt)) {
            visited.add(nxt);
            stack.push(nxt);
          }
        }
      }
      if (comp.length >= 3) loops.push(comp);
    }
  }

  /**
   * Maps canonical vertex IDs back to world coords + centroid + ring radius.
   * @param {number[]} vertIndices
   */
  const packCluster = vertIndices => {
    const arr = new Float32Array(vertIndices.length * 3);
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let i = 0; i < vertIndices.length; i++) {
      const vi = vertIndices[i] ?? 0;
      const vx = worldPos[vi * 3] ?? 0;
      const vy = worldPos[vi * 3 + 1] ?? 0;
      const vz = worldPos[vi * 3 + 2] ?? 0;
      arr[i * 3] = vx;
      arr[i * 3 + 1] = vy;
      arr[i * 3 + 2] = vz;
      cx += vx;
      cy += vy;
      cz += vz;
    }
    const cnt = Math.max(1, vertIndices.length);
    cx /= cnt;
    cy /= cnt;
    cz /= cnt;
    let rad = 0;
    for (let i = 0; i < vertIndices.length; i++) {
      const d = Math.hypot(
        (arr[i * 3] ?? 0) - cx,
        (arr[i * 3 + 1] ?? 0) - cy,
        (arr[i * 3 + 2] ?? 0) - cz,
      );
      if (d > rad) rad = d;
    }
    return { arr, center: /** @type {[number, number, number]} */ ([cx, cy, cz]), rad };
  };

  // Case 1: Exact 2-loop open tube (tubeGeometry, straight OR curved horseshoe/arch/hoop!).
  if (loops.length === 2) {
    /** @type {Map<number, number>} */
    const canonToVert = new Map();
    for (let i = 0; i < nVerts; i++) {
      const c = vCanon[i] ?? 0;
      if (!canonToVert.has(c)) canonToVert.set(c, i);
    }
    const loop0 = (loops[0] ?? []).map(c => canonToVert.get(c) ?? 0);
    const loop1 = (loops[1] ?? []).map(c => canonToVert.get(c) ?? 0);
    const cA = packCluster(loop0);
    const cB = packCluster(loop1);
    const tubeRadius = Math.max(cA.rad, cB.rad);
    return {
      span,
      radius: tubeRadius,
      endA: cA.arr,
      endB: cB.arr,
      centerA: cA.center,
      centerB: cB.center,
    };
  }

  // Case 2: Closed straight rod / splayed leg / cylinder — project vertices onto principal chord.
  let maxPerp = 0;
  const endThresh = Math.max(0.012, span * 0.06);
  /** @type {number[]} */
  const endAIdx = [];
  /** @type {number[]} */
  const endBIdx = [];
  for (let i = 0; i < nVerts; i++) {
    const dx = (worldPos[i * 3] ?? 0) - ax;
    const dy = (worldPos[i * 3 + 1] ?? 0) - ay;
    const dz = (worldPos[i * 3 + 2] ?? 0) - az;
    const proj = dx * dirX + dy * dirY + dz * dirZ;
    const perp = Math.hypot(dx - proj * dirX, dy - proj * dirY, dz - proj * dirZ);
    if (perp > maxPerp) maxPerp = perp;
    if (proj <= endThresh) endAIdx.push(i);
    else if (proj >= span - endThresh) endBIdx.push(i);
  }
  if (endAIdx.length === 0 || endBIdx.length === 0) return null;
  const cA = packCluster(endAIdx);
  const cB = packCluster(endBIdx);
  return {
    span,
    radius: maxPerp,
    endA: cA.arr,
    endB: cB.arr,
    centerA: cA.center,
    centerB: cB.center,
  };
}

/**
 * Verifies every plant's opaque leaf blades attach cleanly to their stems (or soil for stemless
 * rosettes like snake plant) and that every stem terminates inside an opaque leaf blade.
 * Catches alpha-padding air gaps between stems and leaves!
 * @param {BuiltEntry} entry
 * @param {{ tol?: number }} [opts]
 * @returns {CheckFinding[]}
 */
export function checkPlantAttachment(entry, { tol = 0.008 } = {}) {
  if (entry.o.kind !== 'plant') return [];
  const pieces = entry.pieces ?? [];
  if (pieces.length === 0) return [];
  entry.group.updateMatrixWorld(true);

  /** @type {{ piece: BuiltPiece, tris: Float32Array, pts: Float32Array, box: [number, number, number, number, number, number] }[]} */
  const supportList = [];
  /** @type {{ piece: BuiltPiece, tris: Float32Array, pts: Float32Array, box: [number, number, number, number, number, number] }[]} */
  const stemList = [];
  /** @type {{ piece: BuiltPiece, tris: Float32Array, pts: Float32Array, box: [number, number, number, number, number, number], v0: number }[]} */
  const leafList = [];

  for (const p of pieces) {
    if (p.mesh.name === 'shadow' || p.tag === 'flat') continue;
    p.mesh.updateWorldMatrix(true, false);
    const isLeaf = p.tag === 'leaf' || p.mesh.name.startsWith('leaf:');
    if (isLeaf) {
      const tex = getMeshTexture(p.mesh);
      const [v0, v1] = getOpaqueVRange(tex);
      const t = opaqueLeafTriangles(p.mesh, v0, v1);
      if (t.length === 0) continue;
      const b = trisBox(t);
      const pts = samplePointsFromTris(t, 120);
      leafList.push({ piece: p, tris: t, pts, box: b, v0 });
    } else {
      const t = geoTriangles(p.mesh.geometry, p.mesh.matrixWorld);
      if (t.length === 0) continue;
      const b = trisBox(t);
      const pts = samplePointsFromTris(t, 120);
      const item = { piece: p, tris: t, pts, box: b };
      supportList.push(item);
      if (/stem|trunk|cane|vine|branch/i.test(p.mesh.name) && p.tag !== 'shoot') {
        stemList.push(item);
      }
    }
  }

  if (leafList.length === 0) return [];

  /** @type {CheckFinding[]} */
  const out = [];
  const targets = stemList.length > 0 ? stemList : supportList;

  // 1. Every leaf's OPAQUE alpha pixels must touch a stem (or soil/pot if stemless).
  let detachedLeaves = 0;
  let worstLeafGap = 0;
  /** @type {string | null} */
  let worstLeafName = null;
  for (const leaf of leafList) {
    let best = Infinity;
    for (const sup of targets) {
      if (boxDistSq(leaf.box, sup.box) >= best * best) continue;
      const d = minPieceSurfaceDist(leaf, sup, Math.min(best, tol + 0.01));
      if (d < best) best = d;
      if (best <= tol) break;
    }
    if (best > tol) {
      detachedLeaves++;
      if (best > worstLeafGap) {
        worstLeafGap = best;
        worstLeafName = leaf.piece.mesh.name;
      }
    }
  }
  if (detachedLeaves > 0) {
    out.push({
      check: 'plant-detach',
      level: 'fail',
      id: entry.o.id,
      msg: `${detachedLeaves}/${leafList.length} leaf blade(s) float disconnected from stems/soil (worst ${worstLeafName ?? 'leaf'}: ${cm(worstLeafGap)} gap from opaque pixels)`,
      value: r3(worstLeafGap),
      fix: 'Anchor opaque leaf pixels (vMin <= 0 / base at stem tip) directly onto stem tips with zero transparent gap',
    });
  }

  // 2. Every stem's distal tip must terminate on an opaque leaf blade (and base in soil/trunk).
  if (stemList.length > 0 && leafList.length > 0) {
    let bareStems = 0;
    let worstStemGap = 0;
    for (const stem of stemList) {
      const ends = extractMemberEnds(stem.piece.mesh);
      if (ends === null) continue;
      // Top / distal end has higher Y (or farther from pot center).
      const tipEnd = ends.centerA[1] >= ends.centerB[1] ? ends.endA : ends.endB;
      let best = Infinity;
      for (const leaf of leafList) {
        const d = minPointCloudToTrisDist(tipEnd, leaf.tris, leaf.box, 0.002);
        if (d < best) best = d;
        if (best <= tol + 0.008) break;
      }
      if (best > tol + 0.008) {
        bareStems++;
        if (best > worstStemGap) worstStemGap = best;
      }
    }
    if (bareStems > 0) {
      out.push({
        check: 'plant-detach',
        level: 'fail',
        id: entry.o.id,
        msg: `${bareStems}/${stemList.length} plant stem(s) terminate in mid-air (worst ${cm(worstStemGap)} from any opaque leaf blade)`,
        value: r3(worstStemGap),
        fix: 'Extend stem tip into the opaque leaf base or tag decorative bare shoots with tag: "shoot"',
      });
    }
  }

  return out;
}

/**
 * Builds the exact surface-contact graph across every solid piece of a part and fails if any
 * piece floats detached from the grounded structure (`floor`, `wall`, `ceiling`, or `surface`).
 * @param {BuiltEntry} entry
 * @param {{ mount?: string, tol?: number }} [opts]
 * @returns {CheckFinding[]}
 */
export function checkPartConnectivity(entry, { mount = 'floor', tol = 0.016 } = {}) {
  const kind = entry.o.kind;
  if (
    kind === 'plant' ||
    kind === 'rug' ||
    kind === 'flat' ||
    kind === 'glb' ||
    kind === 'galleryWall' ||
    kind === 'moodboard' ||
    kind === 'mural'
  ) {
    return [];
  }
  const pieces = (entry.pieces ?? []).filter(
    p => p.mesh.name !== 'shadow' && p.tag !== 'flat' && p.tag !== 'leaf',
  );
  if (pieces.length < 2) return [];
  entry.group.updateMatrixWorld(true);

  const items = pieces
    .map(p => {
      p.mesh.updateWorldMatrix(true, false);
      const tris = geoTriangles(p.mesh.geometry, p.mesh.matrixWorld);
      if (tris.length === 0) return null;
      const box = trisBox(tris);
      const pts = samplePointsFromTris(tris, 160);
      return { piece: p, tris, box, pts };
    })
    .filter(x => x !== null);
  if (items.length < 2) return [];

  // Overall part bounds for identifying grounded pieces.
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  for (const it of items) {
    if (it.box[1] < minY) minY = it.box[1];
    if (it.box[4] > maxY) maxY = it.box[4];
    if (it.box[2] < minZ) minZ = it.box[2];
  }

  /** @type {Set<number>} */
  const grounded = new Set();
  for (let i = 0; i < items.length; i++) {
    const b = items[i]?.box;
    if (!b) continue;
    if (mount === 'wall') {
      if (b[2] <= minZ + 0.04) grounded.add(i);
    } else if (mount === 'ceiling') {
      if (b[4] >= maxY - 0.04) grounded.add(i);
    } else {
      if (b[1] <= minY + 0.03) grounded.add(i);
    }
  }
  if (grounded.size === 0) grounded.add(0);

  // BFS via exact surface-to-surface contact (`<= tol`).
  const queue = [...grounded];
  const visited = new Set(grounded);
  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur === undefined) break;
    const A = items[cur];
    if (!A) continue;
    for (let j = 0; j < items.length; j++) {
      if (visited.has(j)) continue;
      const B = items[j];
      if (!B) continue;
      if (minPieceSurfaceDist(A, B, tol) <= tol) {
        visited.add(j);
        queue.push(j);
      }
    }
  }

  if (visited.size === items.length) return [];

  /** @type {CheckFinding[]} */
  const out = [];
  for (let i = 0; i < items.length; i++) {
    if (visited.has(i)) continue;
    const floating = items[i];
    if (!floating) continue;
    let nearest = Infinity;
    for (const gIdx of visited) {
      const G = items[gIdx];
      if (!G) continue;
      const d = minPieceSurfaceDist(floating, G, nearest);
      if (d < nearest) nearest = d;
    }
    out.push({
      check: 'connectivity',
      level: 'fail',
      id: entry.o.id,
      msg: `piece "${floating.piece.mesh.name}" floats ${cm(nearest)} detached from grounded structure`,
      value: r3(nearest),
      at: [
        r3((floating.box[0] + floating.box[3]) / 2),
        r3((floating.box[1] + floating.box[4]) / 2),
        r3((floating.box[2] + floating.box[5]) / 2),
      ],
      fix: `Attach "${floating.piece.mesh.name}" cleanly into its supporting piece (gap <= ${(tol * 100).toFixed(1)} cm)`,
    });
  }
  return out.toSorted((a, b) => (b.value ?? 0) - (a.value ?? 0)).slice(0, 6);
}

const SKIP_JOINT_NAME =
  /^(shadow|leaf:|stem|book|spine|pen|stylus|glasses|magnifier|candle|knob|pull|handle|lever|escutcheon|card|frieze|lamp|bulb|shade|diffuser|cord|tassel|wire|glass|mirror|art|print|photo|swatch|pin|tape|note|mug|cup|coaster|bowl|vase|vessel|ceramicVessel|urn|bust|globe|clock|dial|needle|gauge|wand|spout|faucet|portafilter|steam|pillow|headPillow|cushion)/i;

/**
 * Verifies every slender structural member (chair/table legs, posts, rails, stretchers, back
 * splats, hoops, arches, frame struts) has BOTH ends properly joined to either the mount plane
 * (`floor`/`wall`/`ceiling`) or another structural piece — catching dangling posts and misaligned
 * rails like an unjoined wishbone chair back post!
 * @param {BuiltEntry} entry
 * @param {{ mount?: string, category?: string, tol?: number }} [opts]
 * @returns {CheckFinding[]}
 */
export function checkStructuralJoints(entry, { mount = 'floor', category = '', tol = 0.018 } = {}) {
  if (
    entry.o.kind === 'plant' ||
    entry.o.kind === 'rug' ||
    entry.o.kind === 'flat' ||
    entry.o.kind === 'glb' ||
    category === 'greenery' ||
    category === 'presentation'
  ) {
    return [];
  }
  const pieces = (entry.pieces ?? []).filter(
    p => p.mesh.name !== 'shadow' && p.tag !== 'flat' && p.tag !== 'leaf',
  );
  if (pieces.length < 2) return [];
  entry.group.updateMatrixWorld(true);

  const items = pieces
    .map(p => {
      p.mesh.updateWorldMatrix(true, false);
      const tris = geoTriangles(p.mesh.geometry, p.mesh.matrixWorld);
      if (tris.length === 0) return null;
      const box = trisBox(tris);
      const maxDim = Math.max(box[3] - box[0], box[4] - box[1], box[5] - box[2]);
      return { piece: p, tris, box, maxDim };
    })
    .filter(x => x !== null);

  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  for (const it of items) {
    if (it.box[1] < minY) minY = it.box[1];
    if (it.box[4] > maxY) maxY = it.box[4];
    if (it.box[2] < minZ) minZ = it.box[2];
  }

  /** @type {CheckFinding[]} */
  const out = [];

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!it) continue;
    const name = it.piece.mesh.name;
    if (it.piece.tag === 'prop' || it.piece.tag === 'cantilever' || SKIP_JOINT_NAME.test(name)) {
      continue;
    }

    const ends = extractMemberEnds(it.piece.mesh);
    if (ends === null) continue;
    // Focus strictly on slender structural rods/posts/legs/rails/splats (length >= 15cm, slender).
    if (ends.span < 0.15 || ends.radius > 0.048) continue;
    if (ends.span / Math.max(0.004, ends.radius * 2) < 3.0) continue;

    /** @type {[string, Float32Array, [number, number, number]][] } */
    const endPairs = [
      ['end A', ends.endA, ends.centerA],
      ['end B', ends.endB, ends.centerB],
    ];

    for (const [label, pts, center] of endPairs) {
      const endBox = trisBox(pts);
      // Anchored to mount plane?
      if (mount === 'floor' && endBox[1] <= minY + 0.025) continue;
      if (mount === 'wall' && endBox[2] <= minZ + 0.035) continue;
      if (mount === 'ceiling' && endBox[4] >= maxY - 0.035) continue;

      let best = Infinity;
      for (let j = 0; j < items.length; j++) {
        if (j === i) continue;
        const other = items[j];
        if (!other) continue;
        // Ignore same-part end-cap spheres (< 4.5 cm) so a cap sphere can't mask a floating post,
        // while allowing real distinct-named mounting posts/brackets (>= 2.2 cm).
        if (other.maxDim < 0.022 || (other.piece.mesh.name === name && other.maxDim < 0.045)) {
          continue;
        }
        if (boxDistSq(endBox, other.box) >= best * best) continue;
        const d = minPointCloudToTrisDist(pts, other.tris, other.box, 0.002);
        if (d < best) best = d;
        if (best <= tol) break;
      }
      if (best > tol) {
        // Also recognize deep tenon penetration into another solid as a valid anchored joint.
        for (let j = 0; j < items.length; j++) {
          if (j === i) continue;
          const other = items[j];
          if (!other || other.maxDim < 0.022) continue;
          if (boxDistSq(endBox, other.box) === 0 && trisIntersectAny(it.tris, other.tris)) {
            best = 0;
            break;
          }
        }
      }

      if (best > tol) {
        out.push({
          check: 'open-joint',
          level: 'fail',
          id: entry.o.id,
          msg: `structural member "${name}" (${label}) terminates in mid-air ${cm(best)} from nearest piece`,
          value: r3(best),
          at: center.map(r3),
          fix: `Extend or align "${name}" so both ends meet a joint or mount plane (gap <= ${(tol * 100).toFixed(1)} cm)`,
        });
      }
    }
  }
  return out.toSorted((a, b) => (b.value ?? 0) - (a.value ?? 0)).slice(0, 8);
}

/**
 * Checks texture repeat integrity (no `ShaderMaterial` silently ignoring `tex.repeat`),
 * world-space texel density (`px / metre`), and non-blank procedural CanvasTextures.
 * @param {THREE.Mesh[]} meshes
 * @param {{ id?: string, floorMinPxPerM?: number, wallMinPxPerM?: number, propMinPxPerM?: number }} [opts]
 * @returns {CheckFinding[]}
 */
export function checkTextureFidelity(
  meshes,
  { id = 'shell', floorMinPxPerM = 160, wallMinPxPerM = 120, propMinPxPerM = 65 } = {},
) {
  /** @type {CheckFinding[]} */
  const out = [];
  /** @type {Set<string>} */
  const checkedBlank = new Set();

  for (const mesh of meshes) {
    if (
      mesh.name === 'shadow' ||
      mesh.userData['alpha'] === true ||
      mesh.name.startsWith('leaf:')
    ) {
      continue;
    }
    const tex = getMeshTexture(mesh);
    if (tex === null) continue;

    const mat = mesh.material;
    const isShader = mat instanceof THREE.ShaderMaterial;
    let effRepX = 1;
    let effRepY = 1;

    // 1. Shader repeat integrity: catch textures with repeat != [1,1] ignored by custom ShaderMaterial!
    const wantsRepeat =
      Math.abs(tex.repeat.x - 1) > 1e-3 ||
      Math.abs(tex.repeat.y - 1) > 1e-3 ||
      Math.abs(tex.offset.x) > 1e-3 ||
      Math.abs(tex.offset.y) > 1e-3;

    if (isShader) {
      /** @type {unknown} */
      const uRep = mat.uniforms['uUvRepeat']?.value;
      const shaderUsesRepeat = mat.vertexShader.includes('uUvRepeat');
      if (shaderUsesRepeat && uRep instanceof THREE.Vector2) {
        effRepX = Math.abs(uRep.x);
        effRepY = Math.abs(uRep.y);
      } else {
        effRepX = 1;
        effRepY = 1;
      }
      if (
        wantsRepeat &&
        (!shaderUsesRepeat ||
          !(uRep instanceof THREE.Vector2) ||
          Math.abs(uRep.x - tex.repeat.x) > 1e-2 ||
          Math.abs(uRep.y - tex.repeat.y) > 1e-2)
      ) {
        out.push({
          check: 'tex-repeat-ignored',
          level: 'fail',
          id,
          msg: `texture repeat [${tex.repeat.x.toFixed(1)}, ${tex.repeat.y.toFixed(1)}] on "${mesh.name}" is ignored by ShaderMaterial`,
          fix: 'Bind uUvRepeat/uUvOffset in toonMaterial/emissiveMaterial VERT shader (vUv = uv * uUvRepeat + uUvOffset)',
        });
      }
    } else {
      effRepX = Math.abs(tex.repeat.x);
      effRepY = Math.abs(tex.repeat.y);
    }

    // 2. Non-blank procedural canvas texture check (when live canvas is available).
    if (!checkedBlank.has(tex.uuid)) {
      checkedBlank.add(tex.uuid);
      /** @type {unknown} */
      const img = tex.image;
      if (
        typeof HTMLCanvasElement !== 'undefined' &&
        img instanceof HTMLCanvasElement &&
        img.width >= 16 &&
        img.height >= 16
      ) {
        const ctx = img.getContext('2d', { willReadFrequently: true });
        if (ctx !== null) {
          const px = ctx.getImageData(0, 0, img.width, img.height).data;
          let minL = 255;
          let maxL = 0;
          const stepX = Math.max(1, Math.floor(img.width / 16));
          const stepY = Math.max(1, Math.floor(img.height / 16));
          for (let y = 0; y < img.height; y += stepY) {
            for (let x = 0; x < img.width; x += stepX) {
              const o = (y * img.width + x) * 4;
              const l = (px[o] ?? 0) * 0.3 + (px[o + 1] ?? 0) * 0.59 + (px[o + 2] ?? 0) * 0.11;
              if (l < minL) minL = l;
              if (l > maxL) maxL = l;
            }
          }
          if (maxL - minL < 3) {
            out.push({
              check: 'tex-blank',
              level: 'fail',
              id,
              msg: `procedural texture on "${mesh.name}" rendered blank/flat (luma range ${(maxL - minL).toFixed(1)})`,
              fix: `Verify canvas drawing function for "${mesh.name}" produces visible detail`,
            });
          }
        }
      }
    }

    // 3. World-space texel density (`px / metre`).
    /** @type {unknown} */
    const ps = tex.userData['pixelSize'];
    /** @type {unknown} */
    const texImg = tex.image;
    let texW = 0;
    let texH = 0;
    if (Array.isArray(ps) && typeof ps[0] === 'number' && typeof ps[1] === 'number') {
      texW = ps[0];
      texH = ps[1];
    } else if (
      typeof texImg === 'object' &&
      texImg !== null &&
      'width' in texImg &&
      'height' in texImg &&
      typeof texImg.width === 'number' &&
      typeof texImg.height === 'number'
    ) {
      texW = texImg.width;
      texH = texImg.height;
    }
    if (texW < 16 || texH < 16) continue;

    mesh.updateWorldMatrix(true, false);
    const g = mesh.geometry;
    const pos = g.attributes['position'];
    const uv = g.attributes['uv'];

    /** @type {number[]} */
    const densities = [];
    if (
      pos instanceof THREE.BufferAttribute &&
      uv instanceof THREE.BufferAttribute &&
      pos.count >= 3 &&
      uv.count >= 3 &&
      uv.array.length > 0
    ) {
      const idx = g.index;
      const n = idx !== null ? idx.count : pos.count;
      const v0 = new THREE.Vector3();
      const v1 = new THREE.Vector3();
      const v2 = new THREE.Vector3();
      const stride = Math.max(3, Math.floor(n / 180) * 3);
      for (let i = 0; i < n; i += stride) {
        const i0 = idx !== null ? idx.getX(i) : i;
        const i1 = idx !== null ? idx.getX(i + 1) : i + 1;
        const i2 = idx !== null ? idx.getX(i + 2) : i + 2;
        v0.fromBufferAttribute(pos, i0).applyMatrix4(mesh.matrixWorld);
        v1.fromBufferAttribute(pos, i1).applyMatrix4(mesh.matrixWorld);
        v2.fromBufferAttribute(pos, i2).applyMatrix4(mesh.matrixWorld);
        const e1 = v1.clone().sub(v0);
        const e2 = v2.clone().sub(v0);
        const worldArea = e1.cross(e2).length() * 0.5;
        if (worldArea < 1e-4) continue;
        const du1 = (uv.getX(i1) - uv.getX(i0)) * texW * effRepX;
        const dv1 = (uv.getY(i1) - uv.getY(i0)) * texH * effRepY;
        const du2 = (uv.getX(i2) - uv.getX(i0)) * texW * effRepX;
        const dv2 = (uv.getY(i2) - uv.getY(i0)) * texH * effRepY;
        const texArea = Math.abs(du1 * dv2 - dv1 * du2) * 0.5;
        if (texArea <= 1e-4) continue;
        densities.push(Math.sqrt(texArea / worldArea));
      }
    } else if (g.userData['uvSpan'] !== undefined) {
      /** @type {unknown} */
      const span = g.userData['uvSpan'];
      g.computeBoundingBox();
      if (Array.isArray(span) && g.boundingBox !== null) {
        const wb = g.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
        const sz = wb.getSize(new THREE.Vector3());
        const dims = [sz.x, sz.y, sz.z].toSorted((a, b) => b - a);
        const wSpan = dims[0] ?? 1;
        const hSpan = dims[1] ?? 1;
        if (wSpan > 0.05 && hSpan > 0.05) {
          const pxU = Number(span[0] ?? 1) * texW * effRepX;
          const pxV = Number(span[1] ?? 1) * texH * effRepY;
          densities.push(Math.sqrt((pxU * pxV) / (wSpan * hSpan)));
        }
      }
    }

    if (densities.length === 0) continue;
    densities.sort((a, b) => a - b);
    const medianPxPerM = densities[Math.floor(densities.length / 2)] ?? 0;

    const isFloor = mesh.name === 'shell:floor' || /^floor/i.test(mesh.name);
    const isWall = /^shell:wall/i.test(mesh.name);
    const minReq = isFloor ? floorMinPxPerM : isWall ? wallMinPxPerM : propMinPxPerM;

    if (medianPxPerM < minReq) {
      out.push({
        check: 'texel-density',
        level: 'fail',
        id,
        msg: `"${mesh.name}" texture resolution is only ${Math.round(medianPxPerM)} px/m (minimum ${minReq} px/m) — appears stretched/blurry`,
        value: Math.round(medianPxPerM),
        fix:
          isFloor || isWall
            ? 'Use a higher-res tile (1024×1024) and ensure UV repeat scales cleanly with room dimensions'
            : 'Increase procedural decal canvas size or tile repeat to avoid blurry stretching',
      });
    }
  }
  return out;
}

/**
 * All-round part craftsmanship gate: catches flat pure-greybox furniture (`BoxGeometry`-only),
 * under-articulated monochrome blocks, missing contact shadows, open/hollow freestanding backs,
 * and untextured raw-box books (should use `engine/books.js` spine atlas).
 * @param {BuiltEntry} entry
 * @param {CraftMeta} [meta]
 * @returns {CheckFinding[]}
 */
export function checkPartCraftsmanship(entry, meta = {}) {
  const kind = entry.o.kind;
  if (kind === 'flat' || kind === 'glb') return [];
  const cat = meta.category ?? '';
  const mount = meta.mount ?? 'floor';
  const freestanding = meta.freestanding ?? entry.freestanding === true;
  const pieces = (entry.pieces ?? []).filter(p => p.mesh.name !== 'shadow' && p.tag !== 'flat');
  if (pieces.length === 0) return [];

  /** @type {CheckFinding[]} */
  const out = [];
  const isHeroCat =
    cat === 'furniture' ||
    cat === 'seating' ||
    cat === 'tables' ||
    cat === 'storage' ||
    cat === 'lighting' ||
    cat === 'greenery';

  // 1. Sculptural silhouette check (non-axis-aligned vertex normals -> rounded, lathed, curved, tubed).
  let totalVerts = 0;
  let sculptedVerts = 0;
  /** @type {Set<number>} */
  const uniqueIds = new Set();
  /** @type {Set<string>} */
  const uniqueFinishes = new Set();

  for (const p of pieces) {
    const g = p.mesh.geometry;
    const norm = g.attributes['normal'];
    if (norm instanceof THREE.BufferAttribute && norm.array.length > 0) {
      totalVerts += norm.count;
      for (let i = 0; i < norm.count; i++) {
        const nx = Math.abs(norm.getX(i));
        const ny = Math.abs(norm.getY(i));
        const nz = Math.abs(norm.getZ(i));
        if (Math.max(nx, ny, nz) < 0.995) sculptedVerts++;
      }
    }
    const aId = g.attributes['aId'];
    if (aId instanceof THREE.BufferAttribute && aId.array.length > 0) {
      const stride = Math.max(1, Math.floor(aId.count / 64));
      for (let i = 0; i < aId.count; i += stride) {
        uniqueIds.add(Math.round(aId.getX(i) * 255));
      }
    } else if (p.look?.id !== null && p.look?.id !== undefined) {
      uniqueIds.add(Math.round(p.look.id * 255));
    }

    const tex = getMeshTexture(p.mesh);
    const colAttr = g.attributes['color'];
    const matAttr = g.attributes['aMat'];
    const colSig =
      colAttr instanceof THREE.BufferAttribute && colAttr.count > 0
        ? `${Math.round(colAttr.getX(0) * 12)},${Math.round(colAttr.getY(0) * 12)},${Math.round(colAttr.getZ(0) * 12)}`
        : (p.look?.color ?? 'c');
    const matSig =
      matAttr instanceof THREE.BufferAttribute && matAttr.count > 0
        ? `${Math.round(matAttr.getX(0) * 4)}:${Math.round(matAttr.getZ(0) * 2)}`
        : 'm';
    uniqueFinishes.add(`${tex !== null ? `tex:${tex.uuid}` : 'flat'}|${colSig}|${matSig}`);
  }

  if (isHeroCat && totalVerts > 0 && sculptedVerts / totalVerts < 0.05) {
    out.push({
      check: 'craft-greybox',
      level: 'fail',
      id: entry.o.id,
      msg: `part is pure sharp-box greybox (${Math.round((sculptedVerts / totalVerts) * 100)}% sculpted normals; need >= 5%)`,
      value: r3(sculptedVerts / totalVerts),
      fix: 'Use roundedBox, lathe, tube, extrude, pillowGeo, or scoopShell so edges catch cel light',
    });
  }

  // 2. Articulated joinery & sub-component count (`aId`).
  const minParts = isHeroCat || cat === 'architecture' ? 4 : kind === 'rug' ? 1 : 2;
  if (uniqueIds.size < minParts) {
    out.push({
      check: 'craft-detail',
      level: 'fail',
      id: entry.o.id,
      msg: `only ${uniqueIds.size} distinct articulated part ID(s) (minimum ${minParts} for ${cat || kind})`,
      value: uniqueIds.size,
      fix: 'Break structure into distinct named `part` sub-components (frame, legs, trim, hardware, top) for crisp ink joinery',
    });
  }

  // 3. Material & finish diversity.
  if (isHeroCat && uniqueFinishes.size < 2) {
    out.push({
      check: 'craft-material',
      level: 'fail',
      id: entry.o.id,
      msg: 'single monochrome flat finish — needs contrasting material, hardware, grain, or glaze accent',
      value: uniqueFinishes.size,
      fix: 'Pair primary timber/stone/fabric with secondary trim, brass/steel hardware, cushion contrast, or procedural decal',
    });
  }

  // 4. Floor grounding contact shadow on freestanding floor furniture.
  if (mount === 'floor' && freestanding && kind !== 'rug' && kind !== 'door' && kind !== 'window') {
    const hasShadow = entry.group.getObjectByName('shadow') !== undefined;
    if (!hasShadow) {
      out.push({
        check: 'craft-shadow',
        level: 'fail',
        id: entry.o.id,
        msg: 'freestanding floor part is missing a contact shadow (`k.shadow(...)`)',
        fix: 'Add `k.shadow(w, d, [0, 0.002, 0])` so the piece grounds cleanly on the floor',
      });
    }
  }

  // 5. 360° back-face completeness on freestanding parts (catches hollow/open rear faces).
  const size = entry.box.getSize(new THREE.Vector3());
  if (
    freestanding &&
    size.x >= 0.4 &&
    size.y >= 0.4 &&
    size.z >= 0.12 &&
    kind !== 'rug' &&
    kind !== 'plant' &&
    kind !== 'lamp' &&
    kind !== 'pendantLamp'
  ) {
    const rearCutZ = entry.box.min.z + Math.max(0.08, size.z * 0.35);
    let backMinX = Infinity;
    let backMaxX = -Infinity;
    let backCount = 0;
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const n = new THREE.Vector3();
    for (const p of pieces) {
      p.mesh.updateWorldMatrix(true, false);
      const t = geoTriangles(p.mesh.geometry, p.mesh.matrixWorld);
      for (let i = 0; i < t.length; i += 9) {
        const zAvg = ((t[i + 2] ?? 0) + (t[i + 5] ?? 0) + (t[i + 8] ?? 0)) / 3;
        if (zAvg > rearCutZ) continue;
        e1.set(
          (t[i + 3] ?? 0) - (t[i] ?? 0),
          (t[i + 4] ?? 0) - (t[i + 1] ?? 0),
          (t[i + 5] ?? 0) - (t[i + 2] ?? 0),
        );
        e2.set(
          (t[i + 6] ?? 0) - (t[i] ?? 0),
          (t[i + 7] ?? 0) - (t[i + 1] ?? 0),
          (t[i + 8] ?? 0) - (t[i + 2] ?? 0),
        );
        n.crossVectors(e1, e2);
        const len = n.length();
        if (len < 1e-7) continue;
        if (n.z / len < -0.25) {
          backCount++;
          const x0 = Math.min(t[i] ?? 0, t[i + 3] ?? 0, t[i + 6] ?? 0);
          const x1 = Math.max(t[i] ?? 0, t[i + 3] ?? 0, t[i + 6] ?? 0);
          if (x0 < backMinX) backMinX = x0;
          if (x1 > backMaxX) backMaxX = x1;
        }
      }
    }
    const backSpan = backCount > 0 ? backMaxX - backMinX : 0;
    if (backCount === 0 || backSpan < size.x * 0.45) {
      out.push({
        check: 'craft-backface',
        level: 'fail',
        id: entry.o.id,
        msg: `freestanding 360° part has incomplete back geometry (rear -Z coverage ${Math.round((backSpan / Math.max(0.01, size.x)) * 100)}%, need >= 45%)`,
        value: r3(backSpan / Math.max(0.01, size.x)),
        fix: 'Add solid finished back panels / rear framing so the piece looks complete from 180°',
      });
    }
  }

  // 6. Book spine craftsmanship: books must wear procedural spine decals (`engine/books.js`), not raw flat color boxes.
  let rawBooks = 0;
  for (const p of pieces) {
    const nm = p.mesh.name;
    if (/^(book|spine)\d*$/i.test(nm) && !/bookend|bookcase|bookshelf/i.test(nm)) {
      if (getMeshTexture(p.mesh) === null) rawBooks++;
    }
  }
  if (rawBooks > 0) {
    out.push({
      check: 'craft-books',
      level: 'fail',
      id: entry.o.id,
      msg: `${rawBooks} book piece(s) are plain untextured monochrome boxes instead of detailed book spines`,
      value: rawBooks,
      fix: 'Use `buildBookAtlasMeshes` or `placeClosedBook` from `room/api.js` (engine/books.js) for packed spine decals & recessed pages',
    });
  }

  return out;
}

/**
 * Inspects rendered inked WebGL framebuffer cells (`hero`, `front`, `side`, `back`) to verify
 * every view renders visibly, with crisp readable ink contours and multi-tone cel shading.
 * @param {WebGLRenderingContext | WebGL2RenderingContext} gl
 * @param {number} fbWidth
 * @param {number} fbHeight
 * @param {number} dpr
 * @param {{ name: string, vx: number, vy: number, cw: number, ch: number, kind?: string, wall?: boolean, view?: string, thinSide?: boolean }[]} cells
 * @param {string} id
 * @param {Uint8Array | null} [preInkPixels]
 * @returns {CheckFinding[]}
 */
export function checkRenderedCells(gl, fbWidth, fbHeight, dpr, cells, id, preInkPixels = null) {
  /** @type {CheckFinding[]} */
  const out = [];
  for (const cell of cells) {
    // Wall-mounted parts have a single-sided bench wall behind them; skip 180-deg back pixel check.
    if (cell.wall === true && cell.view === 'back') continue;
    const x0 = Math.max(0, Math.round(cell.vx * dpr));
    const y0 = Math.max(0, Math.round(cell.vy * dpr));
    const w = Math.max(1, Math.round(cell.cw * dpr));
    const h = Math.max(1, Math.round(cell.ch * dpr));
    if (y0 + h > fbHeight + 2) continue;

    const buf = new Uint8Array(w * h * 4);
    gl.readPixels(x0, y0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);

    // Sample backdrop color from the 4 cell corners.
    const bgR = buf[0] ?? 236;
    const bgG = buf[1] ?? 228;
    const bgB = buf[2] ?? 212;
    const step = Math.max(1, Math.floor(Math.min(w, h) / 140));
    let sampled = 0;
    let fgCount = 0;
    let inkCount = 0;
    /** @type {Set<number>} */
    const toneBins = new Set();

    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        sampled++;
        const o = (y * w + x) * 4;
        const r = buf[o] ?? 0;
        const g = buf[o + 1] ?? 0;
        const b = buf[o + 2] ?? 0;
        // Skip parchment backdrop & floor plinth disc colors.
        const dBg = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
        const dDisc = Math.abs(r - 223) + Math.abs(g - 214) + Math.abs(b - 197);
        const dWall = Math.abs(r - 244) + Math.abs(g - 239) + Math.abs(b - 228);
        if (dBg < 18 || dDisc < 16 || dWall < 12) continue;
        fgCount++;
        if (preInkPixels !== null) {
          const po = ((y0 + y) * fbWidth + (x0 + x)) * 4;
          const pr = preInkPixels[po] ?? r;
          const pg = preInkPixels[po + 1] ?? g;
          const pb = preInkPixels[po + 2] ?? b;
          const preL = pr * 0.3 + pg * 0.59 + pb * 0.11;
          const postL = r * 0.3 + g * 0.59 + b * 0.11;
          // True ink pixel = darkened into dark ink by ink.js post-pass (ignores AA fringes & dark ebony wood).
          if (postL < 55 && preL - postL > 24) inkCount++;
        } else if (r < 32 && g < 29 && b < 28) {
          inkCount++;
        }
        const bin = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
        toneBins.add(bin);
      }
    }

    const fill = sampled > 0 ? fgCount / sampled : 0;
    // PerspectiveCamera uses vertical FOV, so horizontal widening of 1-column bench ribbons only
    // adds empty backdrop on left/right. Normalize to the centered square (h × h) framing region!
    const squareFill = fill * Math.max(1, w / Math.max(1, h));
    const inkRatio = fgCount > 0 ? inkCount / fgCount : 0;
    const minFill = cell.thinSide === true ? 0.003 : 0.012;
    if (squareFill < minFill) {
      out.push({
        check: 'render-visibility',
        level: 'fail',
        id,
        msg: `view "${cell.name}" rendered nearly blank (${(squareFill * 100).toFixed(1)}% foreground fill)`,
        value: r3(squareFill),
        fix: 'Verify geometry normals, front/back faces, and framing are visible from this angle',
      });
      continue;
    }
    const isSlender =
      cell.thinSide === true ||
      cell.kind === 'lamp' ||
      cell.kind === 'pendantLamp' ||
      cell.kind === 'wallSconce';
    const maxInk = isSlender ? 0.88 : 0.72;
    if (cell.kind !== 'rug' && inkRatio > maxInk) {
      out.push({
        check: 'render-ink-soup',
        level: 'fail',
        id,
        msg: `view "${cell.name}" is over-inked (${Math.round(inkRatio * 100)}% dark ink pixels inside silhouette)`,
        value: r3(inkRatio),
        fix: 'Merge fine neighbouring sub-parts onto shared `part` IDs so ink lines stay crisp rather than solid black',
      });
    }
    if (cell.kind !== 'rug' && cell.thinSide !== true && toneBins.size < 3) {
      out.push({
        check: 'render-tonal-flat',
        level: 'fail',
        id,
        msg: `view "${cell.name}" is tonally flat (only ${toneBins.size} colour band(s))`,
        value: toneBins.size,
        fix: 'Add bevelled geometry, shade contrast, or material accents visible from this angle',
      });
    }
  }
  return out;
}
