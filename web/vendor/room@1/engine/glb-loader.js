// Lightweight, zero-dependency glTF 2.0 binary (.glb) loader that converts SketchUp/Blender/Rhino
// meshes straight into cel-shaded toonMaterial with per-submesh ink IDs, capPx texture budgeting,
// and normalized w/h/d sizing. Lazy-imported only when a room places `kind: 'glb'`.

import * as THREE from 'three';
import { fit } from './budget.js';
import { makeCanvas, release } from './texmem.js';
import { toonMaterial } from './toon.js';

const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

/** @type {Record<string, number>} */
const TYPE_COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

/**
 * @param {unknown} v
 * @returns {v is Record<string, unknown>}
 */
function isRecord(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Safely narrows an unknown array to `unknown[]` without triggering `no-unsafe-assignment`.
 * @param {unknown} v
 * @returns {unknown[]}
 */
function asArray(v) {
  if (!Array.isArray(v)) return [];
  /** @type {unknown[]} */
  const out = [];
  for (let i = 0; i < v.length; i++) out.push(v[i]);
  return out;
}

/**
 * Reads an accessor's numeric array from a GLB binary chunk.
 * @param {Record<string, unknown>} json
 * @param {Uint8Array} bin
 * @param {number} index
 * @returns {Float32Array | Uint16Array | Uint32Array | Uint8Array | null}
 */
function readAccessor(json, bin, index) {
  const accessors = asArray(json['accessors']);
  const views = asArray(json['bufferViews']);
  const acc = accessors[index];
  if (!isRecord(acc)) return null;
  const viewIdx = typeof acc['bufferView'] === 'number' ? acc['bufferView'] : -1;
  const view = views[viewIdx];
  if (!isRecord(view)) return null;

  const compType = typeof acc['componentType'] === 'number' ? acc['componentType'] : 5126;
  const typeName = typeof acc['type'] === 'string' ? acc['type'] : 'SCALAR';
  const count = typeof acc['count'] === 'number' ? acc['count'] : 0;
  const comps = TYPE_COMPONENTS[typeName] ?? 1;
  const byteOffset =
    (typeof view['byteOffset'] === 'number' ? view['byteOffset'] : 0) +
    (typeof acc['byteOffset'] === 'number' ? acc['byteOffset'] : 0);
  const stride = typeof view['byteStride'] === 'number' ? view['byteStride'] : 0;
  const elemSize =
    compType === 5126 || compType === 5125 ? 4 : compType === 5123 || compType === 5122 ? 2 : 1;
  const total = count * comps;

  if (stride === 0 || stride === comps * elemSize) {
    const start = bin.byteOffset + byteOffset;
    const slice = bin.buffer.slice(start, start + total * elemSize);
    if (compType === 5126) return new Float32Array(slice);
    if (compType === 5125) return new Uint32Array(slice);
    if (compType === 5123) return new Uint16Array(slice);
    return new Uint8Array(slice);
  }

  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const out = new Float32Array(total);
  for (let i = 0; i < count; i++) {
    const base = byteOffset + i * stride;
    for (let c = 0; c < comps; c++) {
      const off = base + c * elemSize;
      out[i * comps + c] =
        compType === 5126
          ? dv.getFloat32(off, true)
          : compType === 5123
            ? dv.getUint16(off, true)
            : dv.getUint8(off);
    }
  }
  return out;
}

/**
 * Decodes an embedded GLB image through `capPx` + `texmem.js` release.
 * @param {Record<string, unknown>} json
 * @param {Uint8Array} bin
 * @param {number} texIdx
 * @returns {Promise<THREE.Texture | null>}
 */
async function decodeTexture(json, bin, texIdx) {
  const textures = asArray(json['textures']);
  const images = asArray(json['images']);
  const views = asArray(json['bufferViews']);
  const texDef = textures[texIdx];
  if (!isRecord(texDef) || typeof texDef['source'] !== 'number') return null;
  const imgDef = images[texDef['source']];
  if (!isRecord(imgDef) || typeof imgDef['bufferView'] !== 'number') return null;
  const view = views[imgDef['bufferView']];
  if (!isRecord(view)) return null;

  const offset = typeof view['byteOffset'] === 'number' ? view['byteOffset'] : 0;
  const length = typeof view['byteLength'] === 'number' ? view['byteLength'] : 0;
  const mime = typeof imgDef['mimeType'] === 'string' ? imgDef['mimeType'] : 'image/png';
  const bytes = bin.slice(offset, offset + length);
  if (typeof globalThis.createImageBitmap !== 'function') return null;

  const blob = new Blob([bytes], { type: mime });
  const bmp = await globalThis.createImageBitmap(blob);
  const [w, h] = fit(bmp.width, bmp.height);
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (ctx !== null) ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  release(tex);
  return tex;
}

/**
 * Parses a binary `.glb` buffer into a cel-shaded Three.js Group normalized to `[w, h, d]`.
 * @param {ArrayBuffer} buffer
 * @param {{ w?: number, h?: number, d?: number, stretch?: boolean, groupId?: number, startPart?: number }} [opts]
 * @returns {Promise<{ group: THREE.Group, meshes: THREE.Mesh[], tris: number }>}
 */
export async function parseGlbCel(buffer, opts = {}) {
  const dv = new DataView(buffer);
  if (buffer.byteLength < 20 || dv.getUint32(0, true) !== GLB_MAGIC) {
    throw new Error('Invalid GLB header (expected glTF binary magic)');
  }
  const version = dv.getUint32(4, true);
  if (version !== 2) throw new Error(`Unsupported GLB version ${version} (expected 2)`);

  let offset = 12;
  /** @type {Record<string, unknown> | null} */
  let json = null;
  let bin = new Uint8Array(0);
  while (offset + 8 <= buffer.byteLength) {
    const chunkLen = dv.getUint32(offset, true);
    const chunkType = dv.getUint32(offset + 4, true);
    offset += 8;
    if (chunkType === CHUNK_JSON) {
      const text = new TextDecoder().decode(new Uint8Array(buffer, offset, chunkLen));
      /** @type {unknown} */
      const parsed = JSON.parse(text);
      if (isRecord(parsed)) json = parsed;
    } else if (chunkType === CHUNK_BIN) {
      bin = new Uint8Array(buffer, offset, chunkLen);
    }
    offset += chunkLen;
  }
  if (json === null) throw new Error('GLB file missing JSON chunk');

  const materials = asArray(json['materials']);
  const meshesDef = asArray(json['meshes']);
  const nodesDef = asArray(json['nodes']);

  /** @type {Map<number, THREE.Texture | null>} */
  const texCache = new Map();
  const root = new THREE.Group();
  const groupId = opts.groupId ?? 1;
  let partCounter = opts.startPart ?? 1;
  /** @type {THREE.Mesh[]} */
  const builtMeshes = [];
  let totalTris = 0;

  /**
   * @param {number} meshIdx
   * @param {THREE.Matrix4} matrix
   */
  const buildMesh = async (meshIdx, matrix) => {
    const mDef = meshesDef[meshIdx];
    if (!isRecord(mDef)) return;
    const primitives = asArray(mDef['primitives']);
    for (const prim of primitives) {
      if (!isRecord(prim) || !isRecord(prim['attributes'])) continue;
      const attrs = prim['attributes'];
      const posIdx = typeof attrs['POSITION'] === 'number' ? attrs['POSITION'] : -1;
      if (posIdx < 0) continue;
      const posArr = readAccessor(json, bin, posIdx);
      if (!(posArr instanceof Float32Array)) continue;

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      const normIdx = typeof attrs['NORMAL'] === 'number' ? attrs['NORMAL'] : -1;
      const normArr = normIdx >= 0 ? readAccessor(json, bin, normIdx) : null;
      if (normArr instanceof Float32Array) {
        geo.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
      } else {
        geo.computeVertexNormals();
      }
      const uvIdx = typeof attrs['TEXCOORD_0'] === 'number' ? attrs['TEXCOORD_0'] : -1;
      const uvArr = uvIdx >= 0 ? readAccessor(json, bin, uvIdx) : null;
      if (uvArr instanceof Float32Array) {
        geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
      } else {
        geo.setAttribute(
          'uv',
          new THREE.BufferAttribute(new Float32Array((posArr.length / 3) * 2), 2),
        );
      }

      if (typeof prim['indices'] === 'number') {
        const idxArr = readAccessor(json, bin, prim['indices']);
        if (idxArr !== null) {
          geo.setIndex(new THREE.BufferAttribute(idxArr, 1));
          totalTris += idxArr.length / 3;
        }
      } else {
        totalTris += posArr.length / 9;
      }

      geo.applyMatrix4(matrix);

      // Extract PBR base colour / roughness / metalness and convert to cel toonMaterial.
      const matIdx = typeof prim['material'] === 'number' ? prim['material'] : -1;
      const matDef = matIdx >= 0 ? materials[matIdx] : undefined;
      const pbr =
        isRecord(matDef) && isRecord(matDef['pbrMetallicRoughness'])
          ? matDef['pbrMetallicRoughness']
          : null;
      let r = 0.86;
      let gCol = 0.83;
      let b = 0.78;
      if (pbr) {
        const f = asArray(pbr['baseColorFactor']);
        if (typeof f[0] === 'number') r = f[0];
        if (typeof f[1] === 'number') gCol = f[1];
        if (typeof f[2] === 'number') b = f[2];
      }
      const rough =
        pbr && typeof pbr['roughnessFactor'] === 'number' ? pbr['roughnessFactor'] : 0.7;
      const metal = pbr && typeof pbr['metallicFactor'] === 'number' ? pbr['metallicFactor'] : 0;
      const gloss = Math.max(0, Math.min(1, 1 - rough));

      /** @type {THREE.Texture | null} */
      let map = null;
      if (
        pbr &&
        isRecord(pbr['baseColorTexture']) &&
        typeof pbr['baseColorTexture']['index'] === 'number'
      ) {
        const ti = pbr['baseColorTexture']['index'];
        if (!texCache.has(ti)) texCache.set(ti, await decodeTexture(json, bin, ti));
        map = texCache.get(ti) ?? null;
      }

      const vCount = posArr.length / 3;
      const colors = new Float32Array(vCount * 3);
      const aMat = new Float32Array(vCount * 4);
      const aId = new Float32Array(vCount);
      const idVal = ((groupId * 32 + (partCounter % 31) + 1) & 255) / 255;
      partCounter++;
      for (let i = 0; i < vCount; i++) {
        colors[i * 3] = r;
        colors[i * 3 + 1] = gCol;
        colors[i * 3 + 2] = b;
        aMat[i * 4] = gloss;
        aMat[i * 4 + 1] = 1;
        aMat[i * 4 + 2] = metal;
        aMat[i * 4 + 3] = 0;
        aId[i] = idVal;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.setAttribute('aMat', new THREE.BufferAttribute(aMat, 4));
      geo.setAttribute('aId', new THREE.BufferAttribute(aId, 1));

      const mesh = new THREE.Mesh(geo, toonMaterial({ map, side: THREE.DoubleSide }));
      mesh.name = `glb:${meshIdx}:${builtMeshes.length}`;
      root.add(mesh);
      builtMeshes.push(mesh);
    }
  };

  /**
   * @param {number} nodeIdx
   * @param {THREE.Matrix4} parentMat
   */
  const visitNode = async (nodeIdx, parentMat) => {
    const node = nodesDef[nodeIdx];
    if (!isRecord(node)) return;
    const local = new THREE.Matrix4();
    const matArr = asArray(node['matrix']);
    if (matArr.length === 16) {
      const m = matArr.map(x => (typeof x === 'number' ? x : 0));
      local.fromArray(m);
    } else {
      const t = asArray(node['translation']);
      const q = asArray(node['rotation']);
      const s = asArray(node['scale']);
      local.compose(
        new THREE.Vector3(
          typeof t[0] === 'number' ? t[0] : 0,
          typeof t[1] === 'number' ? t[1] : 0,
          typeof t[2] === 'number' ? t[2] : 0,
        ),
        new THREE.Quaternion(
          typeof q[0] === 'number' ? q[0] : 0,
          typeof q[1] === 'number' ? q[1] : 0,
          typeof q[2] === 'number' ? q[2] : 0,
          typeof q[3] === 'number' ? q[3] : 1,
        ),
        new THREE.Vector3(
          typeof s[0] === 'number' ? s[0] : 1,
          typeof s[1] === 'number' ? s[1] : 1,
          typeof s[2] === 'number' ? s[2] : 1,
        ),
      );
    }
    const world = parentMat.clone().multiply(local);
    if (typeof node['mesh'] === 'number') await buildMesh(node['mesh'], world);
    for (const ch of asArray(node['children'])) {
      if (typeof ch === 'number') await visitNode(ch, world);
    }
  };

  const scenes = asArray(json['scenes']);
  const sceneIdx = typeof json['scene'] === 'number' ? json['scene'] : 0;
  const activeScene = scenes[sceneIdx];
  const rootNodes =
    isRecord(activeScene) && Array.isArray(activeScene['nodes'])
      ? asArray(activeScene['nodes'])
      : nodesDef.map((_, idx) => idx);
  for (const nIdx of rootNodes) {
    if (typeof nIdx === 'number') await visitNode(nIdx, new THREE.Matrix4());
  }

  // Normalize base-centre to (0, 0, 0) and scale to declared w/h/d.
  const box = new THREE.Box3().setFromObject(root);
  if (!box.isEmpty()) {
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const tx = -center.x;
    const ty = -box.min.y;
    const tz = -center.z;
    const sx = opts.w !== undefined && size.x > 1e-5 ? opts.w / size.x : null;
    const sy = opts.h !== undefined && size.y > 1e-5 ? opts.h / size.y : null;
    const sz = opts.d !== undefined && size.z > 1e-5 ? opts.d / size.z : null;
    const scales = [sx, sy, sz].filter(v => v !== null);
    const uniform = scales.length > 0 ? Math.min(...scales) : 1;
    const scaleX = opts.stretch === true ? (sx ?? uniform) : uniform;
    const scaleY = opts.stretch === true ? (sy ?? uniform) : uniform;
    const scaleZ = opts.stretch === true ? (sz ?? uniform) : uniform;

    for (const mesh of builtMeshes) {
      mesh.geometry.translate(tx, ty, tz);
      mesh.geometry.scale(scaleX, scaleY, scaleZ);
    }
  }

  return { group: root, meshes: builtMeshes, tris: Math.round(totalTris) };
}

/**
 * Fetches a same-origin `.glb` file and converts it into cel-shaded meshes.
 * @param {string} url
 * @param {{ w?: number, h?: number, d?: number, stretch?: boolean, groupId?: number, startPart?: number }} [opts]
 */
export async function loadGlb(url, opts = {}) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch GLB ${url}: HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  return await parseGlbCel(buf, opts);
}
