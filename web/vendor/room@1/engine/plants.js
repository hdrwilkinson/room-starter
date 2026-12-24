// Botanical 3D procedural plants: curved folded/cupped/curled leaf meshes anchored cleanly at
// the opaque stalk join (`v = 0`, `vMin <= 0` basal lobes), arching bezier stems & woody trunks,
// and `radial: true` 360-degree canopy distribution for freestanding walkable rooms.

import * as THREE from 'three';
import { hashStr } from './bake.js';
import { bezier, lathe, tubeGeometry } from './geom.js';
import { LEAF_SPECS, leafTexture } from './leaves.js';
import { GREEN, MAT, PATTERN, rng } from './style.js';
import { toonMaterial } from './toon.js';

/** @typedef {import('./leaves.js').LeafSpecies} LeafSpecies */

const D2R = Math.PI / 180;
const UP = new THREE.Vector3(0, 1, 0);

/** @param {number} x @param {number} y @param {number} z */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/**
 * Curved 3D leaf blade with midrib V-fold, cup, tip curl, twist, and wave.
 * Origin `(0, 0, 0)` is the exact opaque stalk join (`v = 0`); `+Y` runs along the midrib,
 * `+Z` is the top face, and `vMin < 0` extends basal heart/monstera lobes below the join.
 * @param {{
 *   species: LeafSpecies,
 *   length: number,
 *   widthK?: number,
 *   fold?: number,
 *   cup?: number,
 *   curl?: number,
 *   twist?: number,
 *   wave?: number,
 *   phase?: number,
 *   rows?: number,
 *   cols?: number,
 * }} o
 * @returns {THREE.BufferGeometry}
 */
export function leafGeometry(o) {
  const spec = LEAF_SPECS[o.species];
  const L = o.length;
  const vMin = spec.vMin;
  const W = spec.aspect * (1 - vMin) * L * (o.widthK ?? 1);
  const rows = o.rows ?? 10;
  const cols = o.cols ?? 6;
  const curl = o.curl ?? 0.3;
  const fold = Math.tan((o.fold ?? 10) * D2R);
  const cup = o.cup ?? 0.04;
  const twist = o.twist ?? 0;
  const wave = o.wave ?? 0;
  const phase = o.phase ?? 0;

  const pos = new Float32Array((rows + 1) * (cols + 1) * 3);
  const uv = new Float32Array((rows + 1) * (cols + 1) * 2);
  /** @type {number[]} */
  const idx = [];

  /**
   * @param {number} v
   * @returns {[number, number, number]}
   */
  const spine = v => {
    if (v <= 0) return [v * L, 0, 0];
    let y = 0;
    let z = 0;
    const n = 14;
    const ds = v / n;
    for (let k = 0; k < n; k++) {
      const s = (k + 0.5) * ds;
      const th = curl * s * s;
      y += Math.cos(th) * ds * L;
      z -= Math.sin(th) * ds * L;
    }
    return [y, z, curl * v * v];
  };

  for (let i = 0; i <= rows; i++) {
    const v = vMin + ((1 - vMin) * i) / rows;
    const [py, pz, th] = spine(v);
    const phi = twist * Math.max(v, 0);
    const cs = Math.cos(phi);
    const sn = Math.sin(phi);
    const st = Math.sin(th);
    const ct = Math.cos(th);
    for (let j = 0; j <= cols; j++) {
      const u = -1 + (2 * j) / cols;
      const x = (u * W) / 2;
      const off =
        Math.abs(x) * fold +
        cup * u * u * W * 0.5 +
        wave * L * Math.sin(v * 3 * Math.PI * 2 + phase) * u * u;
      const a = x * cs - off * sn;
      const b = x * sn + off * cs;
      const k = i * (cols + 1) + j;
      pos[k * 3] = a;
      pos[k * 3 + 1] = py + b * st;
      pos[k * 3 + 2] = pz + b * ct;
      uv[k * 2] = (u + 1) / 2;
      uv[k * 2 + 1] = (v - vMin) / (1 - vMin);
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j;
      const b = a + 1;
      const c = a + cols + 1;
      const d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Places a leaf built at the origin onto `at`, pointing its midrib along `dir` and its top face
 * toward `face`, rolled by `roll` radians around the midrib.
 * @param {THREE.BufferGeometry} geo
 * @param {THREE.Vector3} at
 * @param {THREE.Vector3} dir
 * @param {THREE.Vector3} face
 * @param {number} [roll]
 * @returns {THREE.BufferGeometry}
 */
export function placeLeaf(geo, at, dir, face, roll = 0) {
  const T = dir.clone().normalize();
  let N = face.clone().addScaledVector(T, -face.dot(T));
  if (N.lengthSq() < 1e-6) {
    N = Math.abs(T.y) < 0.9 ? UP.clone().addScaledVector(T, -T.y) : V(0, 0, 1);
  }
  N.normalize();
  if (roll !== 0) N.applyAxisAngle(T, roll);
  const X = V().crossVectors(T, N);
  geo.applyMatrix4(new THREE.Matrix4().makeBasis(X, T, N).setPosition(at));
  return geo;
}

/**
 * Picks leaf azimuth angles, supporting both directional (`radial: false`) and 360-degree
 * golden-angle distribution (`radial: true`, freestanding walkable rooms).
 * @param {number} count
 * @param {() => number} r
 * @param {boolean} radial
 * @returns {number[]}
 */
export function distributeAzimuths(count, r, radial) {
  /** @type {number[]} */
  const out = [];
  const golden = 137.508 * D2R;
  for (let i = 0; i < count; i++) {
    if (radial) {
      out.push(i * golden + (r() - 0.5) * 0.24);
    } else {
      const spread = ((i * golden) % (Math.PI * 1.4)) - Math.PI * 0.7;
      out.push(spread + (r() - 0.5) * 0.22);
    }
  }
  return out;
}

/**
 * @typedef {{
 *   mesh: (geo: THREE.BufferGeometry, spec: Record<string, unknown>) => THREE.Mesh,
 *   leaf: (geo: THREE.BufferGeometry, mat: THREE.Material, col: string, unit: number) => THREE.Mesh,
 * }} PlantKit
 */

/**
 * Builds a complete potted plant with real botanical anatomy: tapered pot + soil, arching
 * cubic-bezier stems/woody trunks whose tips embed directly into opaque leaf bases (zero air gap!).
 * @param {PlantKit} k
 * @param {RoomObject} o
 * @param {{ radial?: boolean }} [opts]
 */
export function buildPlant(k, o, opts = {}) {
  const seed = typeof o.seed === 'number' ? o.seed : 42;
  const r = rng(seed * 73 + 19);
  /** @type {LeafSpecies} */
  const species =
    o.species === 'fiddle' ||
    o.species === 'pothos' ||
    o.species === 'snake' ||
    o.species === 'olive' ||
    o.species === 'palm'
      ? o.species
      : 'monstera';
  const radial = opts.radial === true || o.radial === true;
  const h = o.h ?? 1.05;
  const w = o.w ?? 0.54;
  const potH = Math.min(0.32, h * 0.3);
  const potR = Math.min(0.18, w * 0.3);
  const soilY = potH * 0.87;

  // Tapered pot with rolled rim (skipped by parts/plant/plant.js when custom planter is used).
  const potMat = o.pot === 'ceramic' ? 'ceramic' : o.pot === 'seagrass' ? 'seagrass' : 'terracotta';
  const potGeo = lathe(
    [
      [0, 0],
      [potR * 0.78, 0],
      null,
      [potR * 0.78, 0],
      [potR * 0.96, potH * 0.85],
      [potR * 1.04, potH * 0.88],
      [potR * 1.04, potH],
      null,
      [potR * 1.04, potH],
      [potR * 0.88, potH],
      [potR * 0.86, potH * 0.86],
    ],
    22,
  );
  k.mesh(potGeo, { mat: potMat, part: 'pot' });
  const soilGeo = new THREE.CylinderGeometry(potR * 0.88, potR * 0.86, 0.02, 18);
  soilGeo.translate(0, soilY, 0);
  k.mesh(soilGeo, { mat: 'soil', part: 'soil' });

  const tex = leafTexture(species);
  const pat =
    species === 'pothos'
      ? PATTERN.variegation
      : species === 'snake'
        ? PATTERN.margin
        : PATTERN.vein;
  const leafMat = toonMaterial({ map: tex, leaf: { pattern: pat }, side: THREE.DoubleSide });
  const greens = [GREEN.deep, GREEN.dark, GREEN.mid, GREEN.fresh];

  if (species === 'snake') {
    const n = 12;
    const azs = distributeAzimuths(n, r, radial);
    for (let i = 0; i < n; i++) {
      const t = Math.sqrt((i + 0.5) / n);
      const az = azs[i] ?? 0;
      const out = V(Math.sin(az), 0, Math.cos(az));
      const base = V(
        out.x * potR * (0.1 + 0.58 * t),
        soilY - 0.015,
        out.z * potR * (0.1 + 0.58 * t),
      );
      const lean = (4 + 14 * t) * D2R;
      const len = (h - soilY) * (0.96 - 0.42 * t) * (0.88 + r() * 0.2);
      const geo = leafGeometry({
        species: 'snake',
        length: len,
        widthK: 1.15 + r() * 0.25,
        fold: 15,
        cup: 0.08,
        curl: -0.02 + r() * 0.14,
        twist: 0.12 + r() * 0.35,
        rows: 8,
        cols: 3,
      });
      const dir = V(out.x * Math.sin(lean), Math.cos(lean), out.z * Math.sin(lean)).normalize();
      const face = V(out.x * 0.85, 0.2, out.z * 0.85).normalize();
      placeLeaf(geo, base, dir, face, (r() - 0.5) * 0.28);
      k.leaf(geo, leafMat, GREEN.snake, i);
    }
    return;
  }

  if (species === 'olive' || species === 'fiddle') {
    // Woody architectural trunk rising cleanly from soil with branching boughs & attached foliage.
    const isOlive = species === 'olive';
    const trunkTop = h * (isOlive ? 0.66 : 0.72);
    const trunkPts = bezier(
      V(0, soilY - 0.015, 0),
      V(0.03, soilY + (trunkTop - soilY) * 0.35, 0.015),
      V(-0.025, soilY + (trunkTop - soilY) * 0.7, -0.015),
      V(0.01, trunkTop, 0.01),
      12,
    );
    const barkColor = MAT['bark']?.color ?? '#6e563e';
    k.mesh(tubeGeometry(trunkPts, isOlive ? 0.02 : 0.026, isOlive ? 0.011 : 0.014, 7), {
      color: barkColor,
      part: 'trunk',
      tag: 'shoot',
    });

    const n = isOlive ? 16 : 9;
    const azs = distributeAzimuths(n, r, radial);
    for (let i = 0; i < n; i++) {
      const frac = 0.42 + (i / Math.max(1, n - 1)) * 0.58;
      const az = azs[i] ?? 0;
      const out = V(Math.sin(az), 0, Math.cos(az));
      const idxNode = Math.min(trunkPts.length - 1, Math.round(frac * (trunkPts.length - 1)));
      const node = (
        trunkPts[idxNode] ??
        trunkPts[trunkPts.length - 1] ??
        V(0, trunkTop, 0)
      ).clone();
      const reach = isOlive
        ? w * (0.14 + (1 - frac * 0.35) * 0.22)
        : 0.04 + (1 - frac * 0.5) * 0.05;
      const lift = isOlive ? 0.07 + (1 - frac * 0.3) * 0.14 : 0.03 + frac * 0.05;
      const tip = node.clone().addScaledVector(out, reach).addScaledVector(UP, lift);
      const mid = node
        .clone()
        .lerp(tip, 0.5)
        .addScaledVector(UP, lift * 0.25);
      k.mesh(tubeGeometry(bezier(node, mid, tip, tip, 5), isOlive ? 0.0055 : 0.006, 0.0038, 4), {
        color: isOlive ? barkColor : GREEN.stem,
        part: `stem${i}`,
      });

      const leafLen = isOlive
        ? 0.165 + r() * 0.045
        : (0.28 + (1 - frac) * 0.12) * (0.9 + r() * 0.16);
      const droop = (isOlive ? -24 + frac * 48 : -16 + frac * 42) * D2R;
      const dir = V(out.x * Math.cos(droop), Math.sin(droop), out.z * Math.cos(droop)).normalize();
      const face = isOlive
        ? V(out.x * 0.68, 0.72, out.z * 0.68).normalize()
        : V(out.x * 0.45, 0.88, out.z * 0.45).normalize();
      const geo = leafGeometry({
        species,
        length: leafLen,
        widthK: isOlive ? 1.32 : 1,
        fold: isOlive ? 12 : 10,
        cup: 0.06,
        curl: isOlive ? 0.25 + r() * 0.2 : 0.28 + r() * 0.22,
        twist: (r() - 0.5) * 0.35,
        wave: isOlive ? 0 : 0.014,
        phase: i,
        rows: 5,
        cols: 4,
      });
      // Embed stem tip 6 mm into opaque leaf base so there is zero gap!
      const leafAt = tip.clone().addScaledVector(dir, -0.006);
      placeLeaf(geo, leafAt, dir, face, (r() - 0.5) * 0.32);
      k.leaf(geo, leafMat, greens[i % greens.length] ?? GREEN.mid, i);
    }
    return;
  }

  if (species === 'palm') {
    const n = 11;
    const azs = distributeAzimuths(n, r, radial);
    for (let i = 0; i < n; i++) {
      const tier = i / Math.max(1, n - 1);
      const az = azs[i] ?? 0;
      const out = V(Math.sin(az), 0, Math.cos(az));
      const base = V(out.x * potR * 0.22, soilY - 0.015, out.z * potR * 0.22);
      const stemLen = (h - potH) * (0.36 + 0.24 * tier);
      const elev = (38 + 30 * tier) * D2R;
      const tip = base
        .clone()
        .addScaledVector(out, Math.cos(elev) * stemLen)
        .addScaledVector(UP, Math.sin(elev) * stemLen);
      const c1 = base.clone().addScaledVector(UP, stemLen * 0.45);
      const c2 = tip.clone().addScaledVector(out, -stemLen * 0.2);
      k.mesh(tubeGeometry(bezier(base, c1, c2, tip, 8), 0.007, 0.0045, 5), {
        color: GREEN.stem,
        part: `stem${i}`,
      });

      const frondLen = (h - potH) * (0.52 + 0.16 * (1 - tier)) * (0.9 + r() * 0.18);
      const dir = V(
        out.x * Math.cos(elev * 0.65),
        Math.sin(elev * 0.65),
        out.z * Math.cos(elev * 0.65),
      ).normalize();
      const face = V(out.x * 0.3, 0.94, out.z * 0.3).normalize();
      const geo = leafGeometry({
        species: 'palm',
        length: frondLen,
        widthK: 0.92,
        fold: 14,
        cup: 0.08,
        curl: 1.05 + (1 - tier) * 0.75,
        twist: (r() - 0.5) * 0.25,
        rows: 7,
        cols: 3,
      });
      placeLeaf(geo, tip.clone().addScaledVector(dir, -0.008), dir, face, (r() - 0.5) * 0.25);
      k.leaf(geo, leafMat, i % 2 === 0 ? GREEN.fern : GREEN.mid, i);
    }
    return;
  }

  // Monstera & Pothos: graceful arching cubic-bezier petioles + broad curved botanical blades.
  const isPothos = species === 'pothos';
  const countLeaves = isPothos ? 16 : 10;
  const azs = distributeAzimuths(countLeaves, r, radial);
  const availH = Math.max(0.32, h - potH);

  for (let i = 0; i < countLeaves; i++) {
    const age = i / Math.max(1, countLeaves - 1);
    const az = azs[i] ?? 0;
    const out = V(Math.sin(az), 0, Math.cos(az));
    const elev = (isPothos ? 18 + age * 46 : 28 + age * 38) * D2R;
    const reach = availH * (isPothos ? 0.52 - age * 0.12 : 0.72 - age * 0.16) * (0.88 + r() * 0.22);
    const base = V(
      out.x * potR * (0.18 + 0.32 * r()),
      soilY - 0.015,
      out.z * potR * (0.18 + 0.32 * r()),
    );
    const tip = base
      .clone()
      .addScaledVector(out, Math.cos(elev) * reach * 0.78)
      .addScaledVector(UP, Math.sin(elev) * reach);
    const c1 = base
      .clone()
      .addScaledVector(UP, reach * 0.42)
      .addScaledVector(out, reach * 0.14);
    const c2 = tip
      .clone()
      .addScaledVector(UP, -reach * 0.08)
      .addScaledVector(out, -reach * 0.24);
    k.mesh(
      tubeGeometry(
        bezier(base, c1, c2, tip, 7),
        isPothos ? 0.0045 : 0.0085,
        isPothos ? 0.0032 : 0.0055,
        5,
      ),
      {
        color: GREEN.stem,
        part: `stem${i}`,
      },
    );

    const bladeL = isPothos
      ? 0.12 + (1 - age) * 0.05 + r() * 0.03
      : Math.min(0.34, Math.max(0.2, availH * (0.36 - age * 0.07))) * (0.88 + r() * 0.2);
    const droop = (isPothos ? -28 + age * 44 : -26 + age * 28) * D2R;
    const dir = V(out.x * Math.cos(droop), Math.sin(droop), out.z * Math.cos(droop)).normalize();
    const face = V(out.x * 0.42, 0.9, out.z * 0.42).normalize();
    const geo = leafGeometry({
      species,
      length: bladeL,
      fold: 10,
      cup: 0.045,
      curl: 0.32 + r() * 0.32,
      twist: (r() - 0.5) * 0.28,
      wave: isPothos ? 0 : 0.008,
      phase: i,
      rows: 6,
      cols: 4,
    });
    // Origin (0,0,0) of leafGeometry is v=0 inside the opaque blade; embed stem tip 6 mm into midrib!
    placeLeaf(geo, tip.clone().addScaledVector(dir, -0.006), dir, face, (r() - 0.5) * 0.28);
    const col =
      species === 'monstera'
        ? age > 0.85
          ? GREEN.mid
          : i % 2 === 0
            ? GREEN.deep
            : GREEN.dark
        : (greens[i % greens.length] ?? GREEN.mid);
    k.leaf(geo, leafMat, col, i);
  }

  // Young unfurling pale shoot in the heart of a monstera pot (explicitly tagged 'shoot').
  if (species === 'monstera') {
    const shootPts = bezier(
      V(0, soilY - 0.015, 0.01),
      V(0, soilY + availH * 0.18, 0.02),
      V(0.012, soilY + availH * 0.34, 0.025),
      V(0.02, soilY + availH * 0.44, 0.04),
      8,
    );
    k.mesh(tubeGeometry(shootPts, 0.01, 0.003, 6), {
      color: GREEN.young,
      part: 'shoot',
      tag: 'shoot',
    });
  }
}

export const ALGO_FIT = hashStr(
  [leafGeometry, placeLeaf, distributeAzimuths, buildPlant].map(String).join(''),
);
