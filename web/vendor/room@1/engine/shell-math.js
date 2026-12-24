// Rectangular room wall frames, TRIMS_FOR(shell, H), object placement, and bake room keys.
// Shared cleanly across build.js, checks.js, walkmap.js, order.js, and api.js (zero cycles).

import * as THREE from 'three';
import { hashStr } from './bake.js';

/**
 * @typedef {{ y: [number, number], z: number }} TrimBand
 * @typedef {{ origin: THREE.Vector3, x: THREE.Vector3, z: THREE.Vector3, rot: number, len: number, perp: number }} WallFrame
 * @typedef {{ pos: THREE.Vector3, rot: number }} Placement
 */

export const DEFAULT_PANEL_HEIGHT = 0.95;

/**
 * Returns wall trim collision bands `[{ y: [y0, y1], z }]` for a room shell and ceiling height `H`.
 * When `shell` is undefined, returns the classic reeded dado + brass rail + stepped cornice profile.
 * @param {RoomShell | undefined} shell
 * @param {number} H
 * @returns {TrimBand[]}
 */
export function TRIMS_FOR(shell, H) {
  const trim = shell?.trim ?? 'deco-reeded';
  const cornice = shell?.cornice ?? 'stepped';
  const panelH = shell?.panelHeight ?? DEFAULT_PANEL_HEIGHT;
  /** @type {TrimBand[]} */
  const bands = [];

  if (trim === 'deco-reeded') {
    bands.push({ y: [0, 0.12], z: 0.025 });
    bands.push({ y: [0.12, panelH], z: 0.015 });
    bands.push({ y: [panelH, panelH + 0.025], z: 0.032 });
  } else if (trim === 'wainscot') {
    bands.push({ y: [0, 0.11], z: 0.024 });
    bands.push({ y: [0.11, panelH], z: 0.018 });
    bands.push({ y: [panelH, panelH + 0.028], z: 0.034 });
  } else if (trim === 'baseboard-only') {
    bands.push({ y: [0, 0.1], z: 0.018 });
  }

  if (shell?.pictureRail === true) {
    bands.push({ y: [H - 0.36, H - 0.32], z: 0.022 });
  }

  if (cornice === 'stepped') {
    bands.push({ y: [H - 0.14, H], z: 0.065 });
  } else if (cornice === 'simple') {
    bands.push({ y: [H - 0.08, H], z: 0.04 });
  }

  return bands;
}

/**
 * Maximum lower trim depth protruding from the walls below standing eye height.
 * @param {RoomShell | undefined} shell
 * @param {number} H
 * @param {number} [eye]
 * @returns {number}
 */
export function lowerTrimDepth(shell, H, eye = 1.58) {
  let maxZ = 0;
  for (const band of TRIMS_FOR(shell, H)) {
    if (band.y[0] < eye) maxZ = Math.max(maxZ, band.z);
  }
  return maxZ;
}

/**
 * Coordinate frame of wall `n` (1=North/-Z, 2=East/+X, 3=South/+Z, 4=West/-X) for any rectangular `w × d × h` room.
 * - Walls 1 & 3 span `size.w` along X at `z = ±size.d / 2`.
 * - Walls 2 & 4 span `size.d` along Z at `x = ±size.w / 2`.
 * @param {RoomData} R
 * @param {number} n
 * @returns {WallFrame}
 */
export function wallFrame(R, n) {
  const w = R.size.w;
  const d = R.size.d;
  const hw = w / 2;
  const hd = d / 2;
  if (n === 1) {
    return {
      origin: new THREE.Vector3(-hw, 0, -hd),
      x: new THREE.Vector3(1, 0, 0),
      z: new THREE.Vector3(0, 0, 1),
      rot: 0,
      len: w,
      perp: d,
    };
  }
  if (n === 2) {
    return {
      origin: new THREE.Vector3(hw, 0, -hd),
      x: new THREE.Vector3(0, 0, 1),
      z: new THREE.Vector3(-1, 0, 0),
      rot: -Math.PI / 2,
      len: d,
      perp: w,
    };
  }
  if (n === 3) {
    return {
      origin: new THREE.Vector3(hw, 0, hd),
      x: new THREE.Vector3(-1, 0, 0),
      z: new THREE.Vector3(0, 0, -1),
      rot: Math.PI,
      len: w,
      perp: d,
    };
  }
  return {
    origin: new THREE.Vector3(-hw, 0, hd),
    x: new THREE.Vector3(0, 0, -1),
    z: new THREE.Vector3(1, 0, 0),
    rot: Math.PI / 2,
    len: d,
    perp: w,
  };
}

/**
 * Span length (metres) of wall `n`.
 * @param {RoomData} R
 * @param {number} n
 * @returns {number}
 */
export function wallSpan(R, n) {
  return n === 1 || n === 3 ? R.size.w : R.size.d;
}

/**
 * World-space trim collision boxes across all 4 rectangular walls.
 * @param {RoomData} R
 * @returns {{ name: string, box: THREE.Box3 }[]}
 */
export function trimBoxes(R) {
  const trims = TRIMS_FOR(R.shell, R.size.h);
  /** @type {{ name: string, box: THREE.Box3 }[]} */
  const out = [];
  for (let n = 1; n <= 4; n++) {
    const f = wallFrame(R, n);
    for (const band of trims) {
      const a = f.origin.clone().setY(band.y[0]);
      const b = f.origin
        .clone()
        .addScaledVector(f.x, f.len)
        .addScaledVector(f.z, band.z)
        .setY(band.y[1]);
      out.push({
        name: `wall${n} trim (${Math.round(band.y[0] * 100)}–${Math.round(band.y[1] * 100)} cm)`,
        box: new THREE.Box3().setFromPoints([a, b]),
      });
    }
  }
  return out;
}

/**
 * Computes world position and Y rotation (radians) of a `RoomObject` from wall, corner, or free x/z fields.
 * @param {RoomData} R
 * @param {RoomObject} o
 * @returns {Placement}
 */
export function placement(R, o) {
  const y = o.y ?? 0;
  const turnRad = ((o.turn ?? 0) * Math.PI) / 180;
  if (o.wall !== undefined) {
    const f = wallFrame(R, o.wall);
    const along = o.along ?? f.len / 2;
    const out = o.out ?? 0;
    const pos = f.origin.clone().addScaledVector(f.x, along).addScaledVector(f.z, out).setY(y);
    return { pos, rot: f.rot + turnRad };
  }
  if (Array.isArray(o.corner)) {
    const [a, b] = o.corner;
    const fa = wallFrame(R, a);
    const fb = wallFrame(R, b);
    // Corner where wall `a` meets wall `b` (the origin of `b` when consecutive clockwise).
    const cornerPt = (a % 4) + 1 === b ? fb.origin.clone() : fa.origin.clone();
    const diag = fa.z.clone().add(fb.z).normalize();
    const out = o.out ?? 0;
    const pos = cornerPt.addScaledVector(diag, out).setY(y);
    const rot = Math.atan2(diag.x, diag.z) + turnRad;
    return { pos, rot };
  }
  const pos = new THREE.Vector3(o.x ?? 0, y, o.z ?? 0);
  return { pos, rot: turnRad };
}

/**
 * Room-wide wall planes and trim obstacles used by plant fitting (`fitUnits`).
 * @param {RoomData} R
 */
export function roomConstraints(R) {
  const hw = R.size.w / 2;
  const hd = R.size.d / 2;
  const H = R.size.h;
  const trims = trimBoxes(R);
  return {
    bounds: new THREE.Box3(new THREE.Vector3(-hw, 0, -hd), new THREE.Vector3(hw, H, hd)),
    trims,
  };
}

/**
 * Deterministic fingerprint of room dimensions, eye height, and shell trim profile for bake invalidation.
 * @param {RoomData} R
 * @returns {string}
 */
export function roomKey(R) {
  const eye = R.eye ?? (R.mode === 'walk' ? 1.58 : 1.2);
  const trims = TRIMS_FOR(R.shell, R.size.h);
  return hashStr(JSON.stringify([R.size.w, R.size.d, R.size.h, eye, trims]));
}

/**
 * Resolves a wall spec for wall number 1..4 from either an array or record on `ROOM.walls`.
 * @param {RoomData} R
 * @param {number} n
 * @returns {WallSpec}
 */
export function wallSpec(R, n) {
  if (Array.isArray(R.walls)) {
    return R.walls[n - 1] ?? { name: `Wall ${n}`, color: '#e9e2d2' };
  }
  return R.walls[n] ?? { name: `Wall ${n}`, color: '#e9e2d2' };
}
