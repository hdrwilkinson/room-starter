// Deterministic room disposal: tears down every GPU geometry, material, non-shared texture,
// decal, art cache entry, walk controller, and timer before loading the next room.

import * as THREE from 'three';
import { clearArtCache } from './art-loader.js';
import { setBakedFits, setRoom } from './bake.js';
import { runDisposers } from './build-state.js';
import { clearRoomDecals } from './decals.js';
import { clearPendingRelease } from './texmem.js';

/**
 * @typedef {{
 *   disposed: boolean,
 *   scene: THREE.Scene,
 *   renderer?: THREE.WebGLRenderer | null,
 *   directRT?: THREE.WebGLRenderTarget | null,
 *   tagsRoot?: HTMLElement | null,
 *   onUnmount?: (() => void) | null,
 *   walkDispose?: (() => void) | null,
 * }} DisposableSession
 *
 * @typedef {{
 *   geometries: number,
 *   materials: number,
 *   textures: number,
 *   sharedKept: number,
 * }} DisposeReport
 */

/**
 * Collects every texture referenced by a Three.js Material (standard maps + ShaderMaterial uniforms).
 * @param {THREE.Material} mat
 * @returns {THREE.Texture[]}
 */
function texturesOfMaterial(mat) {
  /** @type {THREE.Texture[]} */
  const out = [];
  if ('map' in mat && mat.map instanceof THREE.Texture) out.push(mat.map);
  if ('alphaMap' in mat && mat.alphaMap instanceof THREE.Texture) out.push(mat.alphaMap);
  if ('normalMap' in mat && mat.normalMap instanceof THREE.Texture) out.push(mat.normalMap);
  if ('roughnessMap' in mat && mat.roughnessMap instanceof THREE.Texture)
    out.push(mat.roughnessMap);
  if ('metalnessMap' in mat && mat.metalnessMap instanceof THREE.Texture)
    out.push(mat.metalnessMap);
  if ('emissiveMap' in mat && mat.emissiveMap instanceof THREE.Texture) out.push(mat.emissiveMap);
  if ('aoMap' in mat && mat.aoMap instanceof THREE.Texture) out.push(mat.aoMap);
  if ('bumpMap' in mat && mat.bumpMap instanceof THREE.Texture) out.push(mat.bumpMap);
  if ('lightMap' in mat && mat.lightMap instanceof THREE.Texture) out.push(mat.lightMap);
  if (mat instanceof THREE.ShaderMaterial) {
    for (const u of Object.values(mat.uniforms)) {
      if (u.value instanceof THREE.Texture) out.push(u.value);
    }
  }
  return out;
}

/**
 * Strictly disposes every GPU and JS resource owned by a mounted room session.
 * Shared textures (`tex.userData['shared'] === true`) are preserved across room swaps.
 * @param {DisposableSession | null} session
 * @returns {DisposeReport}
 */
export function disposeRoom(session) {
  /** @type {DisposeReport} */
  const report = { geometries: 0, materials: 0, textures: 0, sharedKept: 0 };
  if (session === null || session.disposed) return report;
  session.disposed = true;

  runDisposers();
  session.onUnmount?.();
  session.walkDispose?.();
  session.tagsRoot?.replaceChildren();

  if (session.directRT) {
    session.directRT.dispose();
    session.directRT = null;
  }

  /** @type {Set<{ dispose: () => void }>} */
  const seenGeo = new Set();
  /** @type {Set<THREE.Material>} */
  const seenMat = new Set();
  /** @type {Set<THREE.Texture>} */
  const seenTex = new Set();

  session.scene.traverse(obj => {
    if (!(obj instanceof THREE.Mesh)) return;
    /** @type {unknown} */
    const rawGeo = obj.geometry;
    if (rawGeo instanceof THREE.BufferGeometry && !seenGeo.has(rawGeo)) {
      seenGeo.add(rawGeo);
      rawGeo.dispose();
      report.geometries++;
    }
    /** @type {unknown} */
    const rawMat = obj.material;
    const mats = Array.isArray(rawMat) ? rawMat : [rawMat];
    for (const m of mats) {
      if (!(m instanceof THREE.Material) || seenMat.has(m)) continue;
      seenMat.add(m);
      for (const tex of texturesOfMaterial(m)) {
        if (seenTex.has(tex)) continue;
        seenTex.add(tex);
        if (tex.userData['shared'] === true) {
          report.sharedKept++;
        } else {
          clearPendingRelease(tex);
          tex.dispose();
          report.textures++;
        }
      }
      m.dispose();
      report.materials++;
    }
  });

  session.scene.clear();
  clearRoomDecals();
  clearArtCache();
  setRoom(null);
  setBakedFits(null);
  session.renderer?.renderLists.dispose();
  return report;
}
