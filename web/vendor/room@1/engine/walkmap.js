// Shared 2D floorplan walkability map (0.05 m grid) used identically by runtime movement (`walk.js`),
// walkable pseudo-physics verification (`checks.js`), and 2D floorplan preview rendering (`walkmap-svg.mjs`).

import * as THREE from 'three';
import { lowerTrimDepth } from './shell-math.js';

export const R_PLAYER = 0.32;
export const WALK_CELL = 0.05;

/**
 * @typedef {{ id: string, kind: string, minX: number, maxX: number, minZ: number, maxZ: number, minY: number, maxY: number }} ObstacleFootprint
 * @typedef {{
 *   cell: number,
 *   cols: number,
 *   rows: number,
 *   minX: number,
 *   minZ: number,
 *   width: number,
 *   depth: number,
 *   playerRadius: number,
 *   start: [number, number],
 *   grid: Uint8Array,
 *   obstacles: ObstacleFootprint[],
 *   reachableCells: number,
 *   reachableArea: number,
 *   roomArea: number,
 * }} WalkMap
 */

/**
 * Even-odd point-in-polygon test in 2D XZ space.
 * @param {number} x
 * @param {number} z
 * @param {[number, number][]} poly
 */
function pointInPolygon(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const pi = poly[i];
    const pj = poly[j];
    if (!pi || !pj) continue;
    const xi = pi[0];
    const zi = pi[1];
    const xj = pj[0];
    const zj = pj[1];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Minimum distance from point `(x, z)` to a 2D polygon's edges.
 * @param {number} x
 * @param {number} z
 * @param {[number, number][]} poly
 */
function distToPolygonEdge(x, z, poly) {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j];
    const b = poly[i];
    if (!a || !b) continue;
    const vx = b[0] - a[0];
    const vz = b[1] - a[1];
    const lenSq = vx * vx + vz * vz;
    const t =
      lenSq > 1e-9 ? Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / lenSq)) : 0;
    const dx = x - (a[0] + t * vx);
    const dz = z - (a[1] + t * vz);
    best = Math.min(best, Math.hypot(dx, dz));
  }
  return best;
}

/**
 * Tests whether `(x, z)` lies inside an author-specified `walkBounds` (rect or polygon) eroded by `pad`.
 * @param {number} x
 * @param {number} z
 * @param {WalkBounds} bounds
 * @param {number} pad
 */
function insideWalkBounds(x, z, bounds, pad) {
  if (Array.isArray(bounds)) {
    return pointInPolygon(x, z, bounds) && distToPolygonEdge(x, z, bounds) >= pad;
  }
  return (
    x >= bounds.minX + pad &&
    x <= bounds.maxX - pad &&
    z >= bounds.minZ + pad &&
    z <= bounds.maxZ - pad
  );
}

/**
 * Extracts per-piece body-height XZ footprints from built room entries.
 * @param {{ entries: ({ o: RoomObject, group: THREE.Object3D, box: THREE.Box3, pieces?: { mesh: THREE.Mesh, tag?: string }[] } | undefined)[] }} room
 * @param {number} eye
 * @returns {ObstacleFootprint[]}
 */
export function extractObstacles(room, eye) {
  /** @type {ObstacleFootprint[]} */
  const obstacles = [];
  // Floor-to-waist obstacles (`min.y < 1.1 m`) block walking paths; overhead fixtures
  // (`min.y >= 1.1 m`, e.g. pendants/sconces) are verified separately by `walk-headroom`.
  const maxBaseY = Math.min(1.1, eye);
  const footY = 0.12;
  const box = new THREE.Box3();

  for (const e of room.entries) {
    if (!e || !e.group.visible) continue;
    const o = e.o;
    if (o.collide === false || o.kind === 'rug' || o.kind === 'flat' || o.kind === 'mural')
      continue;
    const pieces = e.pieces;
    if (Array.isArray(pieces) && pieces.length > 0) {
      let added = false;
      for (const p of pieces) {
        if (p.tag === 'leaf' || p.tag === 'flat') continue;
        p.mesh.updateWorldMatrix(true, false);
        box.setFromObject(p.mesh);
        if (box.isEmpty()) continue;
        if (box.max.y <= footY || box.min.y >= maxBaseY) continue;
        obstacles.push({
          id: o.id,
          kind: o.kind,
          minX: box.min.x,
          maxX: box.max.x,
          minZ: box.min.z,
          maxZ: box.max.z,
          minY: box.min.y,
          maxY: box.max.y,
        });
        added = true;
      }
      if (added) continue;
    }
    if (!e.box.isEmpty() && e.box.max.y > footY && e.box.min.y < maxBaseY) {
      obstacles.push({
        id: o.id,
        kind: o.kind,
        minX: e.box.min.x,
        maxX: e.box.max.x,
        minZ: e.box.min.z,
        maxZ: e.box.max.z,
        minY: e.box.min.y,
        maxY: e.box.max.y,
      });
    }
  }
  return obstacles;
}

/**
 * Builds the 2D walkability occupancy & flood-fill map for a room.
 * Cell values: `0 = blocked`, `1 = free (disconnected)`, `2 = reachable from startPos`.
 * @param {{ entries: ({ o: RoomObject, group: THREE.Object3D, box: THREE.Box3, pieces?: { mesh: THREE.Mesh, tag?: string }[] } | undefined)[] }} room
 * @param {RoomData} R
 * @param {{ cell?: number, radius?: number }} [opts]
 * @returns {WalkMap}
 */
export function buildWalkMap(room, R, { cell = WALK_CELL, radius = R_PLAYER } = {}) {
  const w = R.size.w;
  const d = R.size.d;
  const eye = R.eye ?? (R.mode === 'walk' ? 1.58 : 1.2);
  const minX = -w / 2;
  const minZ = -d / 2;
  const cols = Math.max(1, Math.ceil(w / cell));
  const rows = Math.max(1, Math.ceil(d / cell));
  const grid = new Uint8Array(cols * rows);

  const wallPad = radius + lowerTrimDepth(R.shell, R.size.h, eye);
  const obstacles = extractObstacles(room, eye);
  const noWalk = R.noWalk ?? [];
  const walkBounds = R.walkBounds;

  for (let row = 0; row < rows; row++) {
    const z = minZ + (row + 0.5) * cell;
    if (z < minZ + wallPad || z > minZ + d - wallPad) continue;
    for (let col = 0; col < cols; col++) {
      const x = minX + (col + 0.5) * cell;
      if (x < minX + wallPad || x > minX + w - wallPad) continue;
      if (walkBounds !== undefined && !insideWalkBounds(x, z, walkBounds, radius)) continue;

      let blocked = false;
      for (const nw of noWalk) {
        if (
          x >= nw.x - nw.w / 2 - radius &&
          x <= nw.x + nw.w / 2 + radius &&
          z >= nw.z - nw.d / 2 - radius &&
          z <= nw.z + nw.d / 2 + radius
        ) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      for (const ob of obstacles) {
        if (
          x >= ob.minX - radius &&
          x <= ob.maxX + radius &&
          z >= ob.minZ - radius &&
          z <= ob.maxZ + radius
        ) {
          blocked = true;
          break;
        }
      }
      if (!blocked) grid[row * cols + col] = 1;
    }
  }

  const start = R.startPos ?? [0, 0];
  const sc = Math.max(0, Math.min(cols - 1, Math.floor((start[0] - minX) / cell)));
  const sr = Math.max(0, Math.min(rows - 1, Math.floor((start[1] - minZ) / cell)));
  let reachableCells = 0;

  if ((grid[sr * cols + sc] ?? 0) === 1) {
    const queue = new Int32Array(cols * rows);
    let head = 0;
    let tail = 0;
    const startIdx = sr * cols + sc;
    grid[startIdx] = 2;
    queue[tail++] = startIdx;
    reachableCells = 1;
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ];
    while (head < tail) {
      const idx = queue[head++] ?? 0;
      const r0 = Math.floor(idx / cols);
      const c0 = idx - r0 * cols;
      for (const [dc, dr] of dirs) {
        const nc = c0 + (dc ?? 0);
        const nr = r0 + (dr ?? 0);
        if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
        // Prevent diagonal corner cutting through two adjacent blocked cells.
        if (dc !== 0 && dr !== 0) {
          if ((grid[r0 * cols + nc] ?? 0) === 0 || (grid[nr * cols + c0] ?? 0) === 0) continue;
        }
        const nIdx = nr * cols + nc;
        if (grid[nIdx] === 1) {
          grid[nIdx] = 2;
          queue[tail++] = nIdx;
          reachableCells++;
        }
      }
    }
  }

  return {
    cell,
    cols,
    rows,
    minX,
    minZ,
    width: w,
    depth: d,
    playerRadius: radius,
    start: [start[0], start[1]],
    grid,
    obstacles,
    reachableCells,
    reachableArea: reachableCells * cell * cell,
    roomArea: w * d,
  };
}

/**
 * Converts world `(x, z)` to grid cell coordinates `[col, row]`.
 * @param {WalkMap} map
 * @param {number} x
 * @param {number} z
 * @returns {[number, number]}
 */
export function worldToCell(map, x, z) {
  return [
    Math.max(0, Math.min(map.cols - 1, Math.floor((x - map.minX) / map.cell))),
    Math.max(0, Math.min(map.rows - 1, Math.floor((z - map.minZ) / map.cell))),
  ];
}

/**
 * Converts grid cell `[col, row]` to world centre `[x, z]`.
 * @param {WalkMap} map
 * @param {number} col
 * @param {number} row
 * @returns {[number, number]}
 */
export function cellToWorld(map, col, row) {
  return [map.minX + (col + 0.5) * map.cell, map.minZ + (row + 0.5) * map.cell];
}

/**
 * True when world `(x, z)` sits inside a reachable walkable cell (`grid === 2`).
 * @param {WalkMap} map
 * @param {number} x
 * @param {number} z
 * @returns {boolean}
 */
export function isReachable(map, x, z) {
  if (x < map.minX || x > map.minX + map.width || z < map.minZ || z > map.minZ + map.depth) {
    return false;
  }
  const [c, r] = worldToCell(map, x, z);
  return map.grid[r * map.cols + c] === 2;
}

/**
 * Clamps world `(x, z)` to the nearest reachable walkable cell (or returns `[x, z]` if already reachable).
 * @param {WalkMap} map
 * @param {number} x
 * @param {number} z
 * @returns {[number, number]}
 */
export function clampToReachable(map, x, z) {
  if (isReachable(map, x, z)) return [x, z];
  let bestD = Infinity;
  /** @type {[number, number]} */
  let best = [map.start[0], map.start[1]];
  for (let row = 0; row < map.rows; row++) {
    for (let col = 0; col < map.cols; col++) {
      if (map.grid[row * map.cols + col] !== 2) continue;
      const [wx, wz] = cellToWorld(map, col, row);
      const d = (wx - x) * (wx - x) + (wz - z) * (wz - z);
      if (d < bestD) {
        bestD = d;
        best = [wx, wz];
      }
    }
  }
  return best;
}

/**
 * True if every sample along segment `(x0, z0) -> (x1, z1)` lies inside reachable cells.
 * @param {WalkMap} map
 * @param {number} x0
 * @param {number} z0
 * @param {number} x1
 * @param {number} z1
 * @returns {boolean}
 */
export function hasClearLine(map, x0, z0, x1, z1) {
  const dist = Math.hypot(x1 - x0, z1 - z0);
  const steps = Math.max(1, Math.ceil(dist / (map.cell * 0.5)));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (!isReachable(map, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)) return false;
  }
  return true;
}

/**
 * Finds a smoothed (string-pulled) shortest walkable path from `from` to `to` strictly inside `map`.
 * Returns `[[x, z], ...]` ending at the clamped reachable target.
 * @param {WalkMap} map
 * @param {[number, number]} from
 * @param {[number, number]} to
 * @returns {[number, number][]}
 */
export function findWalkPath(map, from, to) {
  const start = clampToReachable(map, from[0], from[1]);
  const goal = clampToReachable(map, to[0], to[1]);
  if (hasClearLine(map, start[0], start[1], goal[0], goal[1])) return [goal];

  const [sc, sr] = worldToCell(map, start[0], start[1]);
  const [gc, gr] = worldToCell(map, goal[0], goal[1]);
  const startIdx = sr * map.cols + sc;
  const goalIdx = gr * map.cols + gc;
  if (startIdx === goalIdx) return [goal];

  const n = map.cols * map.rows;
  const parent = new Int32Array(n).fill(-1);
  const visited = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  visited[startIdx] = 1;
  queue[tail++] = startIdx;

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ];

  let found = false;
  while (head < tail) {
    const idx = queue[head++] ?? 0;
    if (idx === goalIdx) {
      found = true;
      break;
    }
    const r0 = Math.floor(idx / map.cols);
    const c0 = idx - r0 * map.cols;
    for (const [dc, dr] of dirs) {
      const nc = c0 + (dc ?? 0);
      const nr = r0 + (dr ?? 0);
      if (nc < 0 || nc >= map.cols || nr < 0 || nr >= map.rows) continue;
      const nIdx = nr * map.cols + nc;
      if (visited[nIdx] === 1 || map.grid[nIdx] !== 2) continue;
      if (dc !== 0 && dr !== 0) {
        if (map.grid[r0 * map.cols + nc] !== 2 || map.grid[nr * map.cols + c0] !== 2) continue;
      }
      visited[nIdx] = 1;
      parent[nIdx] = idx;
      queue[tail++] = nIdx;
    }
  }

  if (!found) return [goal];

  /** @type {[number, number][]} */
  const raw = [];
  let cur = goalIdx;
  while (cur !== -1 && cur !== startIdx) {
    const r = Math.floor(cur / map.cols);
    const c = cur - r * map.cols;
    raw.push(cellToWorld(map, c, r));
    cur = parent[cur] ?? -1;
  }
  raw.reverse();
  if (raw.length > 0) raw[raw.length - 1] = goal;

  // String-pulling: greedily skip intermediate grid cells whenever clear straight line exists.
  /** @type {[number, number][]} */
  const smooth = [];
  let anchor = start;
  let i = 0;
  while (i < raw.length) {
    let furthest = i;
    for (let j = raw.length - 1; j > i; j--) {
      const pt = raw[j];
      if (pt && hasClearLine(map, anchor[0], anchor[1], pt[0], pt[1])) {
        furthest = j;
        break;
      }
    }
    const nextPt = raw[furthest] ?? goal;
    smooth.push(nextPt);
    anchor = nextPt;
    i = furthest + 1;
  }
  return smooth;
}
