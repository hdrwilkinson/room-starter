// SPDX-License-Identifier: MIT
import * as THREE from 'three';
import { wallFrame } from './shell-math.js';

/**
 * @typedef {import('./checks.js').BuiltEntry} BuiltEntry
 * @typedef {import('./checks.js').CoordFix} CoordFix
 * @typedef {{ dx: number, dz: number, fix: CoordFix }} Shift
 * @typedef {{ entry: BuiltEntry, fix: CoordFix | string }} Move
 * @typedef {{ moveOneOf: (candidates: BuiltEntry[]) => Move }} MovePlanner
 */

const STEP = 0.05;
const TOUCH = 0.02;
const WALL_GAP = 0.05;
const SUPPORT_TOL = 0.03;
const NARROW_MIN = 0.33;
const NARROW_MAX = 0.72;
const STAND_RADIUS = 0.36;
const HEADROOM = 0.25;
const FLOOR_CLUTTER = 0.12;
const FIXED_KINDS = new Set(['door', 'window']);
const FLAT_KINDS = new Set(['flat', 'mural', 'rug']);

/** @param {number} n */
const roundCm = n => Math.round(n * 100) / 100;

/**
 * @param {THREE.Box3} a
 * @param {THREE.Box3} b
 */
function floorGap(a, b) {
  const x = Math.max(0, a.min.x - b.max.x, b.min.x - a.max.x);
  const z = Math.max(0, a.min.z - b.max.z, b.min.z - a.max.z);
  return Math.hypot(x, z);
}

/**
 * @param {THREE.Box3} a
 * @param {THREE.Box3} b
 */
function sharesHeight(a, b) {
  return a.min.y < b.max.y - SUPPORT_TOL && a.max.y > b.min.y + SUPPORT_TOL;
}

/**
 * @param {THREE.Box3} outer
 * @param {THREE.Box3} inner
 */
function coversFloorOf(outer, inner) {
  return (
    inner.min.x >= outer.min.x &&
    inner.max.x <= outer.max.x &&
    inner.min.z >= outer.min.z &&
    inner.max.z <= outer.max.z
  );
}

/** @param {BuiltEntry} entry */
export const footprint = entry =>
  (entry.box.max.x - entry.box.min.x) * (entry.box.max.z - entry.box.min.z);

/**
 * @param {RoomData} R
 * @param {RoomObject} door
 * @returns {THREE.Box3}
 */
export function doorLandingZone(R, door) {
  const f = wallFrame(R, door.wall ?? 1);
  const centre = f.origin.clone().addScaledVector(f.x, door.along ?? f.len / 2);
  const near = centre.clone().addScaledVector(f.x, -0.45).addScaledVector(f.z, 0.05).setY(0.1);
  const far = centre.clone().addScaledVector(f.x, 0.45).addScaledVector(f.z, 0.95).setY(2.0);
  return new THREE.Box3().setFromPoints([near, far]);
}

/**
 * @param {BuiltEntry[]} entries
 * @param {RoomData} R
 * @returns {THREE.Box3[]}
 */
function keepOutZones(entries, R) {
  const doors = entries
    .filter(e => e.o.kind === 'door' && e.o.wall !== undefined)
    .map(e => doorLandingZone(R, e.o));
  const stands = [R.startPos ?? [0, 0], ...(R.waypoints ?? []).map(w => w.at)].map(
    ([x, z]) =>
      new THREE.Box3(
        new THREE.Vector3(x - STAND_RADIUS, 0.1, z - STAND_RADIUS),
        new THREE.Vector3(x + STAND_RADIUS, 2.0, z + STAND_RADIUS),
      ),
  );
  return [...doors, ...stands];
}

/**
 * @param {RoomData} R
 * @param {RoomObject} o
 * @returns {Shift[]}
 */
function shiftsNearestFirst(R, o) {
  const wall = o.wall === undefined ? null : wallFrame(R, o.wall);
  const reachX = Math.ceil((wall === null ? R.size.w : wall.len) / STEP);
  const reachZ = wall === null ? Math.ceil(R.size.d / STEP) : 0;
  /** @type {Shift[]} */
  const shifts = [];
  for (let i = -reachX; i <= reachX; i++) {
    for (let k = -reachZ; k <= reachZ; k++) {
      if (i === 0 && k === 0) continue;
      const u = roundCm(i * STEP);
      const v = roundCm(k * STEP);
      shifts.push(
        wall === null
          ? { dx: u, dz: v, fix: { ...(u === 0 ? {} : { x: u }), ...(v === 0 ? {} : { z: v }) } }
          : { dx: u * wall.x.x, dz: u * wall.x.z, fix: { along: u } },
      );
    }
  }
  return shifts.toSorted((a, b) => Math.hypot(a.dx, a.dz) - Math.hypot(b.dx, b.dz));
}

/**
 * @param {BuiltEntry[]} entries
 * @param {RoomData} R
 * @returns {MovePlanner}
 */
export function createMovePlanner(entries, R) {
  const zones = keepOutZones(entries, R);
  const eye = R.eye ?? 1.58;
  /** @type {Map<BuiltEntry, { fix: CoordFix, box: THREE.Box3 }>} */
  const planned = new Map();
  /** @type {Set<BuiltEntry>} */
  const stuck = new Set();
  const floor = new THREE.Box3(
    new THREE.Vector3(-R.size.w / 2 + WALL_GAP, -Infinity, -R.size.d / 2 + WALL_GAP),
    new THREE.Vector3(R.size.w / 2 - WALL_GAP, Infinity, R.size.d / 2 - WALL_GAP),
  );

  /** @param {BuiltEntry} e */
  const boxOf = e => planned.get(e)?.box ?? e.box;

  /** @param {BuiltEntry} e */
  const narrowsWalkway = e =>
    R.mode === 'walk' &&
    e.o.collide !== false &&
    e.box.min.y < eye + HEADROOM &&
    e.box.max.y > FLOOR_CLUTTER;

  /**
   * @param {BuiltEntry} mover
   * @returns {CoordFix | null}
   */
  const search = mover => {
    const others = entries.filter(
      e => e !== mover && !e.box.isEmpty() && !FLAT_KINDS.has(e.o.kind),
    );
    const solid = others.filter(e => sharesHeight(mover.box, boxOf(e))).map(boxOf);
    const beside = narrowsWalkway(mover) ? others.filter(narrowsWalkway).map(boxOf) : [];
    const blocked = zones.filter(z => sharesHeight(mover.box, z));
    const support = others
      .map(boxOf)
      .find(
        b =>
          mover.box.min.y > SUPPORT_TOL &&
          Math.abs(b.max.y - mover.box.min.y) <= SUPPORT_TOL &&
          coversFloorOf(b, mover.box),
      );
    const onWall = mover.o.wall !== undefined;
    const box = new THREE.Box3();
    /** @type {{ fix: CoordFix, box: THREE.Box3 } | null} */
    let tight = null;

    for (const { dx, dz, fix } of shiftsNearestFirst(R, mover.o)) {
      box.copy(mover.box).translate(new THREE.Vector3(dx, 0, dz));
      const inside = onWall
        ? insideAlongWall(R, mover.o, box)
        : coversFloorOf(support ?? floor, box);
      if (!inside) continue;
      if (blocked.some(z => floorGap(box, z) === 0)) continue;
      if (solid.some(b => floorGap(box, b) < TOUCH)) continue;
      const narrow = beside.some(b => {
        const gap = floorGap(box, b);
        return gap > NARROW_MIN && gap < NARROW_MAX;
      });
      if (!narrow) {
        planned.set(mover, { fix, box: box.clone() });
        return fix;
      }
      tight ??= { fix, box: box.clone() };
    }
    if (tight === null) return null;
    planned.set(mover, tight);
    return tight.fix;
  };

  return {
    moveOneOf(candidates) {
      const movable = candidates.filter(e => !FIXED_KINDS.has(e.o.kind));
      const already = movable.find(e => planned.has(e));
      const settled = already === undefined ? undefined : planned.get(already);
      if (already !== undefined && settled !== undefined)
        return { entry: already, fix: settled.fix };
      for (const entry of movable) {
        if (stuck.has(entry)) continue;
        const fix = search(entry);
        if (fix !== null) return { entry, fix };
        stuck.add(entry);
      }
      const entry = movable[0] ?? candidates[0];
      if (entry === undefined) throw new Error('moveOneOf needs at least one object');
      return {
        entry,
        fix: `No free spot is big enough for ${entry.o.id}: make it smaller or remove something near it`,
      };
    },
  };
}

/**
 * @param {RoomData} R
 * @param {RoomObject} o
 * @param {THREE.Box3} box
 */
function insideAlongWall(R, o, box) {
  const alongX = o.wall === 1 || o.wall === 3;
  const half = (alongX ? R.size.w : R.size.d) / 2 - WALL_GAP;
  return alongX ? box.min.x >= -half && box.max.x <= half : box.min.z >= -half && box.max.z <= half;
}
