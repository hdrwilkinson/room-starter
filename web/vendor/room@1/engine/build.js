// Room shell & object builder: rectangular `w × d × h` architectural shells (`ROOM.shell`),
// procedural geometry kit (`makeKit`), deterministic coplanar settling, and registry dispatch.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { artTexture } from './art-loader.js';
import { hasher, lookup } from './bake.js';
import { fit } from './budget.js';
import { withBuildContext } from './build-state.js';
import { ALGO_SETTLE, replaySettle, settleCoplanar, settleFingerprint } from './settle.js';
import { floorTexture, stoneTexture, wallFinishTexture, woodTexture } from './decals.js';
import { cushionBox, grainUVs, lathe, roundedBox, tubeGeometry } from './geom.js';
import { ALGO_FIT } from './plants.js';
import { getPart, getPartMeta } from './registry.js';
import { DEFAULT_PANEL_HEIGHT, placement, roomKey, wallFrame, wallSpec } from './shell-math.js';
import { MAT, P, STONE, WOOD } from './style.js';
import { freeCopiesOf, makeCanvas, release, snapshotPieceLook } from './texmem.js';
import { objectDone } from './timeline.js';
import { emissiveMaterial, shadowMaterial, toonMaterial } from './toon.js';

/**
 * @typedef {{
 *   mesh: (geo: THREE.BufferGeometry, spec?: MeshSpec) => THREE.Mesh,
 *   box: (w: number, h: number, d: number, spec?: MeshSpec) => THREE.Mesh,
 *   rounded: (w: number, h: number, d: number, r?: number, spec?: MeshSpec) => THREE.Mesh,
 *   cushion: (w: number, h: number, d: number, spec?: MeshSpec) => THREE.Mesh,
 *   cyl: (rTop: number, rBot: number, h: number, seg?: number, spec?: MeshSpec) => THREE.Mesh,
 *   lathe: (profile: ([number, number] | null)[], seg?: number, spec?: MeshSpec) => THREE.Mesh,
 *   tube: (pts: THREE.Vector3[], r0: number, r1?: number, seg?: number, spec?: MeshSpec) => THREE.Mesh,
 *   decal: (geo: THREE.BufferGeometry, tex: THREE.Texture, spec?: MeshSpec) => THREE.Mesh,
 *   leaf: (geo: THREE.BufferGeometry, mat: THREE.Material, col: string, unit: number) => THREE.Mesh,
 *   pivot: (name: string, pos?: [number, number, number]) => THREE.Group,
 *   light: (spec: LampSpec) => void,
 *   shadow: (w: number, d: number, pos?: [number, number, number]) => THREE.Mesh,
 *   parts: Record<string, THREE.Object3D>,
 *   group: THREE.Group,
 *   meshes: THREE.Mesh[],
 *   pieces: import('./checks.js').BuiltPiece[],
 *   lights: LampSpec[],
 * }} PartKit
 *
 * @typedef {{
 *   color?: string,
 *   mat?: string,
 *   gloss?: number,
 *   shade?: number,
 *   metal?: number,
 *   warm?: number,
 *   grain?: boolean,
 *   part?: string,
 *   pos?: [number, number, number],
 *   rot?: [number, number, number],
 *   parent?: THREE.Object3D,
 *   map?: THREE.Texture | null,
 *   material?: THREE.Material,
 *   emissive?: boolean,
 *   glow?: boolean,
 *   lift?: number,
 *   side?: THREE.Side,
 *   tag?: string,
 *   noSettle?: boolean,
 *   unit?: number,
 *   seed?: number,
 *   name?: string,
 * }} MeshSpec
 *
 * @typedef {{ pos: [number, number, number], dir?: [number, number, number], color?: string, range?: number, intensity?: number }} LampSpec
 */

export const ALGO_ALL = `${ALGO_FIT}:${ALGO_SETTLE}`;

/** @type {THREE.CanvasTexture | null} */
let sharedShadowTex = null;

/**
 * Shared soft radial contact-shadow texture (marked shared so multi-room transitions reuse it).
 * @returns {THREE.CanvasTexture}
 */
export function getSharedShadowTexture() {
  if (sharedShadowTex !== null) return sharedShadowTex;
  const [w, h] = fit(128, 128);
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  if (ctx !== null) {
    const cx = w / 2;
    const cy = h / 2;
    const grad = ctx.createRadialGradient(cx, cy, w * 0.05, cx, cy, w * 0.47);
    grad.addColorStop(0, 'rgba(0,0,0,0.52)');
    grad.addColorStop(0.6, 'rgba(0,0,0,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.userData['shared'] = true;
  release(tex);
  sharedShadowTex = tex;
  return tex;
}

const STANDARD_ATTR_SIG = 'aId,aMat,color,normal,position,uv';

/** @param {THREE.BufferGeometry} g */
function hasStandardAttrs(g) {
  return Object.keys(g.attributes).toSorted().join(',') === STANDARD_ATTR_SIG;
}

/**
 * Merges a bucket of compatible meshes sharing one material into a single BufferGeometry & Mesh.
 * @param {{ mesh: THREE.Mesh, piece: import('./checks.js').BuiltPiece, matrix: THREE.Matrix4 }[]} items
 * @param {THREE.Group} group
 * @param {THREE.Material} material
 * @param {{ name: string, tag?: string, alpha?: boolean, leafBoxes?: THREE.Box3[] }} opts
 * @returns {{ mesh: THREE.Mesh, piece: import('./checks.js').BuiltPiece } | null}
 */
function mergeMeshBucket(items, group, material, opts) {
  if (items.length === 0) return null;
  /** @type {THREE.BufferGeometry[]} */
  const clones = [];
  for (const item of items) {
    const g = item.mesh.geometry.clone();
    g.applyMatrix4(item.matrix);
    clones.push(g);
  }
  /** @type {THREE.BufferGeometry | null} */
  let merged = null;
  try {
    merged = mergeGeometries(clones, false);
  } catch {
    merged = null;
  }
  for (const g of clones) g.dispose();
  if (merged === null) return null;

  for (const item of items) {
    item.mesh.removeFromParent();
    item.mesh.geometry.dispose();
  }
  const mesh = new THREE.Mesh(merged, material);
  mesh.name = opts.name;
  if (opts.alpha === true) mesh.userData['alpha'] = true;
  group.add(mesh);

  /** @type {import('./checks.js').BuiltPiece} */
  const piece = {
    mesh,
    ...(opts.tag !== undefined ? { tag: opts.tag } : {}),
    ...(opts.leafBoxes !== undefined ? { leafBoxes: opts.leafBoxes } : {}),
  };
  snapshotPieceLook(piece);
  return { mesh, piece };
}

/**
 * Stamps per-vertex `color`, `aMat`, and `aId` onto a BufferGeometry for `toon.js` and `ink.js`.
 * @param {THREE.BufferGeometry} geo
 * @param {{ color: string, gloss: number, shade: number, metal: number, warm: number, idByte: number }} spec
 */
function paintGeometry(geo, { color, gloss, shade, metal, warm, idByte }) {
  const pos = geo.attributes['position'];
  if (!(pos instanceof THREE.BufferAttribute)) return;
  const n = pos.count;
  const col = new THREE.Color(color);
  const colors = new Float32Array(n * 3);
  const mats = new Float32Array(n * 4);
  const ids = new Float32Array(n);
  const idNorm = (idByte & 255) / 255;
  for (let i = 0; i < n; i++) {
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
    mats[i * 4] = gloss;
    mats[i * 4 + 1] = shade;
    mats[i * 4 + 2] = metal;
    mats[i * 4 + 3] = warm;
    ids[i] = idNorm;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aMat', new THREE.BufferAttribute(mats, 4));
  geo.setAttribute('aId', new THREE.BufferAttribute(ids, 1));
  if (geo.attributes['uv'] === undefined) {
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  }
  if (geo.attributes['normal'] === undefined) geo.computeVertexNormals();
}

/**
 * Creates a procedural geometry builder kit for a room object or shell.
 * @param {THREE.Group} group
 * @param {number} groupId
 * @param {{ seed?: number }} [opts]
 * @returns {PartKit & { settleAndFinish: (bakeSession?: import('./bake.js').BakeSession | null, objId?: string) => void, mergeStatic: (opts?: { includeChildren?: boolean }) => void }}
 */
export function makeKit(group, groupId, { seed = 1 } = {}) {
  /** @type {THREE.Mesh[]} */
  const meshes = [];
  /** @type {import('./checks.js').BuiltPiece[]} */
  const pieces = [];
  /** @type {Record<string, THREE.Object3D>} */
  const parts = {};
  /** @type {LampSpec[]} */
  const lights = [];
  /** @type {Map<string, number>} */
  const partIds = new Map();
  /** @type {Map<string, THREE.ShaderMaterial>} */
  const matCache = new Map();
  let nextPartId = 1;
  /** @type {{ geo: THREE.BufferGeometry, off: [number, number, number] }[]} */
  const settleTargets = [];

  /** @param {string | undefined} name */
  const partByte = name => {
    const key = name ?? `p${nextPartId}`;
    let p = partIds.get(key);
    if (p === undefined) {
      p = (nextPartId % 31) + 1;
      nextPartId++;
      partIds.set(key, p);
    }
    return ((groupId & 7) * 32 + p) & 255;
  };

  /**
   * @param {THREE.BufferGeometry} rawGeo
   * @param {MeshSpec} [spec]
   * @returns {THREE.Mesh}
   */
  const addMesh = (rawGeo, spec = {}) => {
    const tok =
      spec.mat !== undefined ? (MAT[spec.mat] ?? WOOD[spec.mat] ?? STONE[spec.mat]) : undefined;
    const baseColor = spec.color ?? tok?.color ?? P.white;
    const gloss = spec.gloss ?? tok?.gloss ?? 0.08;
    const shade = spec.shade ?? tok?.shade ?? 1;
    const metal = spec.metal ?? tok?.metal ?? 0;
    const warm = spec.warm ?? tok?.warm ?? 0;
    const useGrain = spec.grain === true || tok?.grain === true;
    const stoneKind = tok?.stone;
    const pieceSeed = spec.seed ?? seed;

    let geo = rawGeo;
    /** @type {THREE.Texture | null} */
    let map = spec.map ?? null;
    if (map === null && useGrain) {
      const offU = ((((pieceSeed * 17) % 19) + 19) % 19) * 0.053;
      const offV = ((((pieceSeed * 31) % 17) + 17) % 17) * 0.059;
      geo = grainUVs(rawGeo, { off: [offU, offV] });
      // Share 1 GPU wood texture per base color across the entire room; per-piece UV offset gives plank variety.
      map = woodTexture(baseColor, 1);
    } else if (
      map === null &&
      (stoneKind === 'travertine' ||
        stoneKind === 'carrara' ||
        stoneKind === 'terrazzo' ||
        stoneKind === 'slate' ||
        stoneKind === 'concrete')
    ) {
      const offU = ((((pieceSeed * 13) % 17) + 17) % 17) * 0.059;
      const offV = ((((pieceSeed * 29) % 13) + 13) % 13) * 0.077;
      geo = grainUVs(rawGeo, { along: 1.0, across: 1.0, off: [offU, offV] });
      map = stoneTexture(stoneKind, baseColor, 7);
    }

    const idByte = partByte(spec.part);
    paintGeometry(geo, {
      color: map !== null && (useGrain || stoneKind !== undefined) ? '#ffffff' : baseColor,
      gloss,
      shade,
      metal,
      warm,
      idByte,
    });

    /** @type {THREE.Material} */
    let mat;
    if (spec.material !== undefined) {
      mat = spec.material;
    } else {
      const mapKey = map !== null ? map.uuid : 'none';
      const liftVal = spec.lift ?? 0;
      const matKey =
        spec.emissive === true
          ? `emissive|${mapKey}|${baseColor}|${liftVal}`
          : `toon|${mapKey}|${spec.glow === true ? 1 : 0}|${spec.side ?? 'def'}|${liftVal}`;
      let cached = matCache.get(matKey);
      if (cached === undefined) {
        cached =
          spec.emissive === true
            ? emissiveMaterial({ map, color: baseColor })
            : toonMaterial({
                map,
                glow: spec.glow === true,
                side: spec.side ?? null,
              });
        if (spec.lift !== undefined && cached.uniforms['uLift']) {
          cached.uniforms['uLift'].value = spec.lift;
        }
        matCache.set(matKey, cached);
      }
      mat = cached;
    }

    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = spec.name ?? spec.part ?? `piece_${meshes.length}`;
    if (spec.pos !== undefined) mesh.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    if (spec.rot !== undefined) mesh.rotation.set(spec.rot[0], spec.rot[1], spec.rot[2]);
    (spec.parent ?? group).add(mesh);
    meshes.push(mesh);

    /** @type {import('./checks.js').BuiltPiece} */
    const piece = {
      mesh,
      ...(spec.tag !== undefined ? { tag: spec.tag } : {}),
      ...(spec.unit !== undefined ? { unit: spec.unit } : {}),
    };
    snapshotPieceLook(piece);
    pieces.push(piece);
    if (
      spec.tag !== 'flat' &&
      spec.tag !== 'leaf' &&
      spec.noSettle !== true &&
      spec.parent === undefined &&
      spec.rot === undefined
    ) {
      settleTargets.push({ geo, off: spec.pos ?? [0, 0, 0] });
    }
    return mesh;
  };

  /** @type {PartKit & { settleAndFinish: (bakeSession?: import('./bake.js').BakeSession | null, objId?: string) => void, mergeStatic: (opts?: { includeChildren?: boolean }) => void }} */
  const kit = {
    mesh: addMesh,
    box: (w, h, d, spec = {}) => addMesh(new THREE.BoxGeometry(w, h, d), spec),
    rounded: (w, h, d, r = 0.008, spec = {}) => addMesh(roundedBox(w, h, d, r), spec),
    cushion: (w, h, d, spec = {}) => addMesh(cushionBox(w, h, d), spec),
    cyl: (rTop, rBot, h, seg = 18, spec = {}) =>
      addMesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), spec),
    lathe: (profile, seg = 24, spec = {}) => addMesh(lathe(profile, seg), spec),
    tube: (pts, r0, r1 = r0, seg = 6, spec = {}) => addMesh(tubeGeometry(pts, r0, r1, seg), spec),
    decal: (geo, tex, spec = {}) =>
      addMesh(geo, { ...spec, map: tex, color: spec.color ?? '#ffffff' }),
    leaf: (geo, mat, col, unit) => {
      paintGeometry(geo, {
        color: col,
        gloss: 0.35,
        shade: 1,
        metal: 0,
        warm: 0,
        // Group leaves into 3 canopy clusters so ink outlines form clean botanical silhouettes
        // rather than dense pixel-wide shards around every overlapping leaf blade.
        idByte: partByte(`leaf${unit % 3}`),
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `leaf:${unit}`;
      mesh.userData['alpha'] = true;
      group.add(mesh);
      meshes.push(mesh);
      pieces.push({ mesh, tag: 'leaf', unit });
      return mesh;
    },
    pivot: (name, pos = [0, 0, 0]) => {
      const p = new THREE.Group();
      p.name = `pivot:${name}`;
      p.position.set(pos[0], pos[1], pos[2]);
      group.add(p);
      parts[name] = p;
      return p;
    },
    light: spec => {
      lights.push(spec);
    },
    shadow: (w, d, pos = [0, 0.002, 0]) => {
      const g = new THREE.PlaneGeometry(w, d);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, shadowMaterial(getSharedShadowTexture()));
      m.position.set(pos[0], pos[1], pos[2]);
      m.name = 'shadow';
      group.add(m);
      return m;
    },
    parts,
    group,
    meshes,
    pieces,
    lights,
    settleAndFinish(bakeSession = null, objId = '') {
      if (settleTargets.length < 2) return;
      const fp = settleFingerprint(settleTargets, hasher()).done();
      const saved = bakeSession !== null && objId !== '' ? lookup(bakeSession, objId) : null;
      if (saved !== null && saved.fp === fp) {
        if (!Array.isArray(saved.s) || replaySettle(settleTargets, saved.s)) {
          if (bakeSession !== null) bakeSession.replayed++;
          return;
        }
      }
      /** @type {number[][][] | null} */
      const log = bakeSession?.record !== null && bakeSession !== null ? [] : null;
      settleCoplanar(settleTargets, { log });
      if (bakeSession?.record && objId !== '') {
        bakeSession.record.objects[objId] = {
          ...bakeSession.record.objects[objId],
          fp,
          ...(log !== null && log.length > 0 ? { s: log } : {}),
        };
      }
      if (bakeSession !== null && bakeSession.on && objId !== '') {
        bakeSession.live.push({ id: objId, why: 'settle' });
      }
    },
    mergeStatic({ includeChildren = false } = {}) {
      if (pieces.length < 2) return;
      group.updateMatrixWorld(true);
      const invGroup = new THREE.Matrix4().copy(group.matrixWorld).invert();
      const localBox = new THREE.Box3();

      /** @type {Map<string, { mat: THREE.Material, tag?: string, alpha?: boolean, items: { mesh: THREE.Mesh, piece: import('./checks.js').BuiltPiece, matrix: THREE.Matrix4, box?: THREE.Box3 }[] }>} */
      const buckets = new Map();
      /** @type {Set<THREE.Mesh>} */
      const candidates = new Set();

      for (const piece of pieces) {
        const mesh = piece.mesh;
        if (!includeChildren && mesh.parent !== group) continue;
        if (piece.tag === 'flat') continue;
        /** @type {unknown} */
        const alphaVal = mesh.userData['alpha'];
        if (alphaVal !== undefined && alphaVal !== false && alphaVal !== true) continue;
        const mat = mesh.material;
        if (Array.isArray(mat) || !(mat instanceof THREE.Material)) continue;
        const g = mesh.geometry;
        if (!hasStandardAttrs(g)) continue;

        const matrix =
          mesh.parent === group
            ? (mesh.updateMatrix(), mesh.matrix.clone())
            : new THREE.Matrix4().multiplyMatrices(invGroup, mesh.matrixWorld);
        const indexed = g.index !== null ? 'i' : 'n';

        if (piece.tag === 'leaf') {
          g.computeBoundingBox();
          const b = g.boundingBox ? g.boundingBox.clone().applyMatrix4(matrix) : new THREE.Box3();
          const key = `leaf|${mat.uuid}|${indexed}`;
          let bucket = buckets.get(key);
          if (bucket === undefined) {
            bucket = { mat, tag: 'leaf', alpha: true, items: [] };
            buckets.set(key, bucket);
          }
          bucket.items.push({ mesh, piece, matrix, box: b });
          candidates.add(mesh);
          continue;
        }

        if (alphaVal === true) continue;
        let yBand = 'all';
        if (!includeChildren) {
          g.computeBoundingBox();
          if (g.boundingBox !== null) {
            localBox.copy(g.boundingBox).applyMatrix4(matrix);
            yBand = localBox.max.y <= 0.12 ? 'low' : localBox.min.y >= 1.1 ? 'high' : 'body';
          }
        }
        const key = `solid|${mat.uuid}|${yBand}|${indexed}`;
        let bucket = buckets.get(key);
        if (bucket === undefined) {
          bucket = { mat, items: [] };
          buckets.set(key, bucket);
        }
        bucket.items.push({ mesh, piece, matrix });
        candidates.add(mesh);
      }

      /** @type {Set<THREE.Mesh>} */
      const replaced = new Set();
      /** @type {THREE.Mesh[]} */
      const addedMeshes = [];
      /** @type {import('./checks.js').BuiltPiece[]} */
      const addedPieces = [];
      let mergedIdx = 0;

      for (const bucket of buckets.values()) {
        if (bucket.items.length < 2) continue;
        const leafBoxes =
          bucket.tag === 'leaf'
            ? bucket.items.map(it => it.box).filter(b => b !== undefined)
            : undefined;
        const res = mergeMeshBucket(bucket.items, group, bucket.mat, {
          name: bucket.tag === 'leaf' ? `leaf:merged_${mergedIdx++}` : `merged_${mergedIdx++}`,
          ...(bucket.tag !== undefined ? { tag: bucket.tag } : {}),
          ...(bucket.alpha === true ? { alpha: true } : {}),
          ...(leafBoxes !== undefined && leafBoxes.length > 0 ? { leafBoxes } : {}),
        });
        if (res === null) continue;
        for (const item of bucket.items) replaced.add(item.mesh);
        addedMeshes.push(res.mesh);
        addedPieces.push(res.piece);
      }

      if (replaced.size === 0) return;

      const keptMeshes = meshes.filter(m => !replaced.has(m));
      const keptPieces = pieces.filter(p => !replaced.has(p.mesh));
      meshes.length = 0;
      meshes.push(...keptMeshes, ...addedMeshes);
      pieces.length = 0;
      pieces.push(...keptPieces, ...addedPieces);

      if (includeChildren) {
        for (const child of group.children.slice()) {
          if (child instanceof THREE.Group && child.children.length === 0) {
            child.removeFromParent();
          }
        }
      }
      void candidates;
    },
  };
  return kit;
}

/**
 * Builds the architectural room shell for any rectangular `w × d × h` room from `ROOM.shell`.
 * Group ID is 0 (environment shell) so looks can paint walls softly without interior lines.
 * @param {RoomData} R
 * @param {{ merge?: boolean }} [opts]
 * @returns {{ group: THREE.Group, meshes: THREE.Mesh[] }}
 */
export function buildShell(R, { merge = true } = {}) {
  const group = new THREE.Group();
  group.name = 'room:shell';
  const kit = makeKit(group, 0, { seed: 7 });
  const W = R.size.w;
  const D = R.size.d;
  const H = R.size.h;
  const shell = R.shell;
  const trimStyle = shell?.trim ?? 'deco-reeded';
  const corniceStyle = shell?.cornice ?? 'stepped';
  const panelH = shell?.panelHeight ?? DEFAULT_PANEL_HEIGHT;
  const floorStyle = shell?.floor ?? 'oak-boards';
  const ceilingColor = shell?.ceilingColor ?? '#f3ece0';

  // Floor plane.
  const floorGeo = new THREE.PlaneGeometry(W, D);
  floorGeo.rotateX(-Math.PI / 2);
  kit.decal(floorGeo, floorTexture(floorStyle, shell?.floorColor, W, D), {
    part: 'floor',
    shade: 0.55,
    gloss: floorStyle === 'terrazzo' || floorStyle === 'checker-tile' ? 0.25 : 0.08,
    name: 'shell:floor',
  });

  // Ceiling plane.
  const ceilGeo = new THREE.PlaneGeometry(W, D);
  ceilGeo.rotateX(Math.PI / 2);
  ceilGeo.translate(0, H, 0);
  kit.mesh(ceilGeo, {
    color: ceilingColor,
    shade: 0.35,
    gloss: 0,
    warm: 0.6,
    part: 'ceiling',
    name: 'shell:ceiling',
  });

  // Optional ceiling beams.
  if (shell?.beams && shell.beams.count > 0) {
    const countBeams = shell.beams.count;
    const axis = shell.beams.axis ?? 'x';
    const beamColor = shell.beams.color ?? P.oak;
    for (let i = 0; i < countBeams; i++) {
      const frac = (i + 1) / (countBeams + 1) - 0.5;
      if (axis === 'x') {
        kit.box(W - 0.02, 0.12, 0.1, {
          color: beamColor,
          grain: true,
          pos: [0, H - 0.06, frac * D],
          part: `beam${i}`,
        });
      } else {
        kit.box(0.1, 0.12, D - 0.02, {
          color: beamColor,
          grain: true,
          pos: [frac * W, H - 0.06, 0],
          part: `beam${i}`,
        });
      }
    }
  }

  // Four rectangular walls + trims + cornice.
  for (let n = 1; n <= 4; n++) {
    const f = wallFrame(R, n);
    const ws = wallSpec(R, n);
    const wg = new THREE.Group();
    wg.name = `shell:wall${n}`;
    wg.position.copy(f.origin);
    wg.rotation.y = f.rot;
    group.add(wg);

    const wallGeo = new THREE.PlaneGeometry(f.len, H);
    wallGeo.translate(f.len / 2, H / 2, 0);
    const fin = ws.finish ?? 'paint';
    const finTex = wallFinishTexture(fin, ws.color, ws.finishColor, f.len, H);
    if (finTex !== null) {
      kit.decal(wallGeo, finTex, {
        parent: wg,
        shade: 0.4,
        gloss: fin === 'finger-tile' ? 0.45 : 0.05,
        part: `wall${n}`,
        name: `shell:wall${n}`,
      });
    } else {
      kit.mesh(wallGeo, {
        parent: wg,
        color: ws.color,
        shade: 0.35,
        gloss: 0,
        warm: 0.5,
        part: `wall${n}`,
        name: `shell:wall${n}`,
      });
    }

    const trimCol = shell?.trimColor ?? (trimStyle === 'deco-reeded' ? P.green : ws.color);
    const skirtCol = shell?.skirtingColor ?? (trimStyle === 'deco-reeded' ? P.greenDark : P.white);
    const railCol = shell?.railColor ?? P.brass;
    const cornCol = shell?.corniceColor ?? P.white;
    const trimSpan = Math.max(0.1, f.len - 0.01);

    if (trimStyle === 'deco-reeded') {
      kit.box(trimSpan, 0.12, 0.024, {
        parent: wg,
        color: skirtCol,
        shade: 0.55,
        pos: [f.len / 2, 0.06, 0.012],
        part: `skirt${n}`,
      });
      kit.box(trimSpan, Math.max(0.1, panelH - 0.12), 0.014, {
        parent: wg,
        color: trimCol,
        shade: 0.5,
        pos: [f.len / 2, 0.12 + (panelH - 0.12) / 2, 0.007],
        part: `panel${n}`,
      });
      kit.box(trimSpan, 0.024, 0.032, {
        parent: wg,
        color: railCol,
        ...(shell?.railColor === undefined || shell.railColor === '' ? { mat: 'brass' } : {}),
        pos: [f.len / 2, panelH + 0.012, 0.016],
        part: `rail${n}`,
      });
    } else if (trimStyle === 'wainscot') {
      kit.box(trimSpan, 0.11, 0.024, {
        parent: wg,
        color: skirtCol,
        shade: 0.5,
        pos: [f.len / 2, 0.055, 0.012],
        part: `skirt${n}`,
      });
      kit.box(trimSpan, Math.max(0.1, panelH - 0.11), 0.016, {
        parent: wg,
        color: trimCol,
        shade: 0.45,
        pos: [f.len / 2, 0.11 + (panelH - 0.11) / 2, 0.008],
        part: `panel${n}`,
      });
      kit.box(trimSpan, 0.026, 0.032, {
        parent: wg,
        color: skirtCol,
        shade: 0.5,
        pos: [f.len / 2, panelH + 0.013, 0.016],
        part: `rail${n}`,
      });
    } else if (trimStyle === 'baseboard-only') {
      kit.box(trimSpan, 0.1, 0.018, {
        parent: wg,
        color: skirtCol,
        shade: 0.45,
        pos: [f.len / 2, 0.05, 0.009],
        part: `skirt${n}`,
      });
    }

    if (shell?.pictureRail === true) {
      kit.box(trimSpan, 0.03, 0.02, {
        parent: wg,
        color: cornCol,
        shade: 0.45,
        pos: [f.len / 2, H - 0.34, 0.01],
        part: `picrail${n}`,
      });
    }

    if (corniceStyle === 'stepped') {
      kit.box(trimSpan, 0.06, 0.064, {
        parent: wg,
        color: cornCol,
        shade: 0.4,
        pos: [f.len / 2, H - 0.03, 0.032],
        part: `cornTop${n}`,
      });
      kit.box(trimSpan, 0.05, 0.04, {
        parent: wg,
        color: cornCol,
        shade: 0.45,
        pos: [f.len / 2, H - 0.085, 0.02],
        part: `cornMid${n}`,
      });
      kit.box(trimSpan, 0.03, 0.02, {
        parent: wg,
        color: cornCol,
        shade: 0.5,
        pos: [f.len / 2, H - 0.125, 0.01],
        part: `cornBot${n}`,
      });
    } else if (corniceStyle === 'simple') {
      kit.box(trimSpan, 0.07, 0.038, {
        parent: wg,
        color: cornCol,
        shade: 0.45,
        pos: [f.len / 2, H - 0.035, 0.019],
        part: `corn${n}`,
      });
    }
  }

  if (merge) kit.mergeStatic({ includeChildren: true });
  freeCopiesOf({ meshes: kit.meshes, pieces: kit.pieces });
  return { group, meshes: kit.meshes };
}

/**
 * Counts triangles across a list of meshes.
 * @param {THREE.Mesh[]} meshes
 */
function countTris(meshes) {
  let tris = 0;
  for (const m of meshes) {
    const g = m.geometry;
    const pos = g.attributes['position'];
    tris +=
      (g.index !== null ? g.index.count : pos instanceof THREE.BufferAttribute ? pos.count : 0) / 3;
  }
  return Math.round(tris);
}

/**
 * Builds one room object through the part registry (with built-in fallback for `flat`),
 * settles flush faces, and computes its world bounding box.
 * @param {RoomData} R
 * @param {RoomObject} o
 * @param {number} groupId
 * @param {import('./bake.js').BakeSession | null} [bakeSession]
 * @param {{ merge?: boolean }} [opts]
 * @returns {Promise<import('./checks.js').BuiltEntry & { parts: Record<string, THREE.Object3D>, lights: LampSpec[], tris: number }>}
 */
export async function buildObject(R, o, groupId, bakeSession = null, { merge = true } = {}) {
  const t0 = performance.now();
  const group = new THREE.Group();
  group.name = `obj:${o.id}`;
  const { pos, rot } = placement(R, o);
  group.position.copy(pos);
  group.rotation.y = rot;
  if (o.scale !== undefined && o.scale !== 1) group.scale.setScalar(o.scale);

  const kit = makeKit(group, groupId, { seed: o.seed ?? 1 });
  const builder = getPart(o.kind);
  const meta = getPartMeta(o.kind);

  await withBuildContext({ id: o.id, deferred: false }, async () => {
    if (builder !== null) {
      await builder(kit, o, R);
    } else if (o.kind === 'flat') {
      const w = o.w ?? 0.6;
      const h = o.h ?? 0.8;
      const plane = new THREE.PlaneGeometry(w, h);
      plane.translate(0, h / 2, 0.012);
      if (typeof o.img === 'string' && o.img !== '') {
        kit.decal(plane, artTexture(o.img), { tag: 'flat', part: 'art' });
      } else {
        kit.mesh(plane, { color: o.color ?? P.cream, tag: 'flat', part: 'art' });
      }
    } else {
      const w = o.w ?? 0.5;
      const h = o.h ?? 0.5;
      const d = o.d ?? 0.5;
      kit.rounded(w, h, d, 0.01, {
        color: o.color ?? P.linen,
        pos: [0, h / 2, 0],
        part: 'fallback',
      });
    }
  });

  kit.settleAndFinish(bakeSession, o.id);
  if (merge) kit.mergeStatic();
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  const tris = countTris(kit.meshes);

  if (bakeSession?.record) {
    bakeSession.record.objects[o.id] = {
      ...bakeSession.record.objects[o.id],
      b: [
        Math.round(box.min.x * 1000),
        Math.round(box.min.y * 1000),
        Math.round(box.min.z * 1000),
        Math.round(box.max.x * 1000),
        Math.round(box.max.y * 1000),
        Math.round(box.max.z * 1000),
      ],
      i: groupId,
    };
  }

  objectDone({
    id: o.id,
    kind: o.kind,
    t: t0,
    ms: performance.now() - t0,
    tris,
  });

  return {
    o,
    group,
    box,
    meshes: kit.meshes,
    pieces: kit.pieces,
    parts: kit.parts,
    lights: kit.lights,
    tris,
    ...(meta.freestanding === true ? { freestanding: true } : {}),
  };
}

/**
 * Returns bake signature for a room.
 * @param {RoomData} R
 */
export function bakeSignature(R) {
  return { algo: ALGO_ALL, room: roomKey(R) };
}
