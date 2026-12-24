// Runtime walkable navigation: Matterport-style tap-to-glide along WalkMap shortest paths,
// smooth desktop WASD sliding strictly inside bounded 2D walkable area, and floor target ring.

import * as THREE from 'three';
import { clampToReachable, findWalkPath, isReachable } from './walkmap.js';

/**
 * @typedef {import('./walkmap.js').WalkMap} WalkMap
 * @typedef {{
 *   pos: THREE.Vector3,
 *   target: THREE.Vector3,
 *   vel: THREE.Vector3,
 *   path: [number, number][],
 *   keys: Set<string>,
 *   eyeY: number,
 *   map: WalkMap | null,
 *   ring: THREE.Mesh | null,
 *   ringAge: number,
 *   settledMs: number,
 * }} WalkController
 */

const WALK_SPEED = 2.2;
const SPRING_W = 5.5;
const ARRIVE_EPS = 0.004;

/**
 * Creates a WalkController anchored at `startPos` with standing `eyeY`.
 * @param {[number, number]} startPos
 * @param {number} eyeY
 * @returns {WalkController}
 */
export function createWalkController(startPos, eyeY) {
  return {
    pos: new THREE.Vector3(startPos[0], eyeY, startPos[1]),
    target: new THREE.Vector3(startPos[0], eyeY, startPos[1]),
    vel: new THREE.Vector3(),
    path: [],
    keys: new Set(),
    eyeY,
    map: null,
    ring: null,
    ringAge: 1,
    settledMs: 1000,
  };
}

/**
 * Attaches a built WalkMap and optional floor target ring mesh to the scene.
 * @param {WalkController} ctrl
 * @param {WalkMap} map
 * @param {THREE.Scene} scene
 */
export function attachWalkMap(ctrl, map, scene) {
  ctrl.map = map;
  const clamped = clampToReachable(map, ctrl.pos.x, ctrl.pos.z);
  ctrl.pos.set(clamped[0], ctrl.eyeY, clamped[1]);
  ctrl.target.copy(ctrl.pos);
  ctrl.path = [];

  if (ctrl.ring === null) {
    const geo = new THREE.RingGeometry(0.11, 0.145, 28);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x1d1612,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 0.008;
    mesh.visible = false;
    mesh.name = 'walk:targetRing';
    scene.add(mesh);
    ctrl.ring = mesh;
  }
}

/**
 * Disposes walk controller scene helpers (called in `disposeRoom()`).
 * @param {WalkController} ctrl
 */
export function disposeWalkController(ctrl) {
  if (ctrl.ring !== null) {
    ctrl.ring.geometry.dispose();
    if (ctrl.ring.material instanceof THREE.Material) ctrl.ring.material.dispose();
    ctrl.ring.parent?.remove(ctrl.ring);
    ctrl.ring = null;
  }
  ctrl.keys.clear();
  ctrl.path = [];
  ctrl.map = null;
}

/**
 * Commands a tap/click glide to world `(x, z)`, clamped inside the bounded 2D walkable area
 * and routed smoothly around intermediate furniture.
 * @param {WalkController} ctrl
 * @param {number} x
 * @param {number} z
 * @param {boolean} [instant]
 * @returns {[number, number]}
 */
export function walkTo(ctrl, x, z, instant = false) {
  const path = ctrl.map
    ? findWalkPath(ctrl.map, [ctrl.pos.x, ctrl.pos.z], [x, z])
    : /** @type {[number, number][]} */ ([[x, z]]);
  const dest = path.at(-1) ?? [x, z];
  if (instant) {
    ctrl.pos.set(dest[0], ctrl.eyeY, dest[1]);
    ctrl.target.copy(ctrl.pos);
    ctrl.vel.set(0, 0, 0);
    ctrl.path = [];
    ctrl.settledMs = 1000;
    return dest;
  }
  ctrl.path = path;
  const first = path[0] ?? dest;
  ctrl.target.set(first[0], ctrl.eyeY, first[1]);
  ctrl.settledMs = 0;
  if (ctrl.ring !== null) {
    ctrl.ring.position.set(dest[0], 0.008, dest[1]);
    ctrl.ring.visible = true;
    ctrl.ringAge = 0;
  }
  return dest;
}

/**
 * True while the visitor is actively walking or within the 150 ms settle window.
 * @param {WalkController} ctrl
 * @returns {boolean}
 */
export function isWalking(ctrl) {
  if (ctrl.keys.size > 0 || ctrl.path.length > 0) return true;
  if (ctrl.pos.distanceToSquared(ctrl.target) > ARRIVE_EPS * ARRIVE_EPS) return true;
  return ctrl.settledMs < 150;
}

/**
 * Clamps a neck-parallax camera offset so turning near a wall or furniture never leaves `walkMap`.
 * @param {WalkController} ctrl
 * @param {number} baseX
 * @param {number} baseZ
 * @param {number} offX
 * @param {number} offZ
 * @returns {[number, number]}
 */
export function clampParallax(ctrl, baseX, baseZ, offX, offZ) {
  if (ctrl.map === null) return [baseX + offX, baseZ + offZ];
  const tx = baseX + offX;
  const tz = baseZ + offZ;
  if (isReachable(ctrl.map, tx, tz)) return [tx, tz];
  return [baseX, baseZ];
}

/**
 * Advances walking physics by `dt` seconds (both `WASD` slide and tap-to-glide springs).
 * @param {WalkController} ctrl
 * @param {number} dt
 * @param {number} camYawDeg
 * @returns {boolean} true if `pos` moved this frame
 */
export function stepWalk(ctrl, dt, camYawDeg) {
  const stepDt = Math.min(dt, 0.05);
  const prevX = ctrl.pos.x;
  const prevZ = ctrl.pos.z;

  // Fade out floor click target ring over 0.35 s.
  if (ctrl.ring !== null && ctrl.ring.visible) {
    ctrl.ringAge += stepDt;
    const p = Math.min(1, ctrl.ringAge / 0.35);
    const scale = 0.7 + p * 0.65;
    ctrl.ring.scale.set(scale, 1, scale);
    if (ctrl.ring.material instanceof THREE.MeshBasicMaterial) {
      ctrl.ring.material.opacity = (1 - p) * 0.65;
    }
    if (p >= 1) ctrl.ring.visible = false;
  }

  // Desktop WASD horizontal stepping relative to camera yaw.
  let moveF = 0;
  let moveR = 0;
  if (ctrl.keys.has('KeyW')) moveF += 1;
  if (ctrl.keys.has('KeyS')) moveF -= 1;
  if (ctrl.keys.has('KeyD')) moveR += 1;
  if (ctrl.keys.has('KeyA')) moveR -= 1;

  if (moveF !== 0 || moveR !== 0) {
    ctrl.path = [];
    const len = Math.hypot(moveF, moveR);
    const rad = (camYawDeg * Math.PI) / 180;
    const fx = Math.sin(rad);
    const fz = -Math.cos(rad);
    const rx = Math.cos(rad);
    const rz = Math.sin(rad);
    const dx = ((fx * moveF + rx * moveR) / len) * WALK_SPEED * stepDt;
    const dz = ((fz * moveF + rz * moveR) / len) * WALK_SPEED * stepDt;

    let nx = ctrl.pos.x + dx;
    let nz = ctrl.pos.z + dz;
    if (ctrl.map !== null) {
      if (!isReachable(ctrl.map, nx, nz)) {
        // Slide smoothly along whichever axis remains inside the bounded walkable area.
        if (isReachable(ctrl.map, nx, ctrl.pos.z)) {
          nz = ctrl.pos.z;
        } else if (isReachable(ctrl.map, ctrl.pos.x, nz)) {
          nx = ctrl.pos.x;
        } else {
          const clamped = clampToReachable(ctrl.map, nx, nz);
          nx = clamped[0];
          nz = clamped[1];
        }
      }
    }
    ctrl.pos.set(nx, ctrl.eyeY, nz);
    ctrl.target.copy(ctrl.pos);
    ctrl.vel.set(0, 0, 0);
    ctrl.settledMs = 0;
    return Math.hypot(ctrl.pos.x - prevX, ctrl.pos.z - prevZ) > 1e-6;
  }

  // Smooth spring glide along current path waypoint.
  const dx = ctrl.target.x - ctrl.pos.x;
  const dz = ctrl.target.z - ctrl.pos.z;
  const dist = Math.hypot(dx, dz);

  if (dist > ARRIVE_EPS) {
    const f = Math.exp(-SPRING_W * stepDt);
    const nx = ctrl.target.x - dx * f;
    const nz = ctrl.target.z - dz * f;
    if (ctrl.map === null || isReachable(ctrl.map, nx, nz)) {
      ctrl.pos.set(nx, ctrl.eyeY, nz);
    } else {
      const clamped = clampToReachable(ctrl.map, nx, nz);
      ctrl.pos.set(clamped[0], ctrl.eyeY, clamped[1]);
    }
    ctrl.settledMs = 0;
    if (
      ctrl.path.length > 1 &&
      Math.hypot(ctrl.target.x - ctrl.pos.x, ctrl.target.z - ctrl.pos.z) < 0.08
    ) {
      ctrl.path.shift();
      const next = ctrl.path[0];
      if (next) ctrl.target.set(next[0], ctrl.eyeY, next[1]);
    }
    return true;
  }

  if (ctrl.path.length > 1) {
    ctrl.path.shift();
    const next = ctrl.path[0];
    if (next) {
      ctrl.target.set(next[0], ctrl.eyeY, next[1]);
      ctrl.settledMs = 0;
      return true;
    }
  }
  ctrl.path = [];
  ctrl.pos.copy(ctrl.target);
  ctrl.settledMs = Math.min(1000, ctrl.settledMs + stepDt * 1000);
  return false;
}
