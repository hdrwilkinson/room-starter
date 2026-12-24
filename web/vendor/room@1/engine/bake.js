// Baked fits: deterministic replay of plant fitting and coplanar face settling per room.
// Supports room-scoped baked-fits records via `setBakedFits()` for multi-room sites.

import * as THREE from 'three';

/**
 * @typedef {{ b?: [number, number, number, number, number, number], i?: number, fp?: string, s?: number[][][], plant?: Record<string, unknown> }} BakedObjectRecord
 * @typedef {{ v: number, algo: string, room: string, objects: Record<string, BakedObjectRecord> }} BakedFile
 * @typedef {{ mode: string, on: boolean, record: BakedFile | null, algo: string, saved: Record<string, BakedObjectRecord> | null, replayed: number, live: { id: string, why: string }[] }} BakeSession
 * @typedef {{ int: (v: number) => Hasher, str: (s: string) => Hasher, done: () => string }} Hasher
 */

export const BAKE_ON = true;

const search = typeof globalThis.location !== 'undefined' ? globalThis.location.search : '';
const Q = new URLSearchParams(search).get('bake');
export const mode = Q === 'on' || Q === 'off' || Q === 'record' ? Q : 'on';

/** @type {BakedFile | null} */
let activeBaked = null;

/**
 * Sets the active room's baked-fits record (called by `rooms.js` / `main.js` before building).
 * @param {BakedFile | null} record
 */
export function setBakedFits(record) {
  activeBaked = record;
}

/**
 * 53-bit cyrb53-style deterministic hasher over integers and strings (base 36).
 */
export function hasher() {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  /** @param {number} w */
  const word = w => {
    h1 = Math.imul(h1 ^ w, 2654435761);
    h1 = (h1 << 13) | (h1 >>> 19);
    h2 = Math.imul(h2 ^ w, 1597334677);
    h2 = (h2 << 15) | (h2 >>> 17);
  };
  const h = {
    /** @param {number} v */
    int(v) {
      word(v | 0);
      const hi = Math.floor(v / 4294967296) | 0;
      if (hi !== 0) word(hi ^ 0x5bd1e995);
      return h;
    },
    /** @param {string} s */
    str(s) {
      word(s.length);
      for (let i = 0; i < s.length; i++) word(s.charCodeAt(i));
      return h;
    },
    done() {
      const a = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
      const b = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
      return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
    },
  };
  return h;
}

/** @param {string} s */
export const hashStr = s => hasher().str(s).done();

/** @param {number[]} list */
export const hashInts = list => {
  const h = hasher();
  for (const v of list) h.int(v);
  return h.done();
};

/** @param {number} v */
export const round5 = v => Math.round(v * 1e5);

/**
 * Starts a bake session for one room build.
 * @param {{ algo: string, room: string }} sig
 * @returns {BakeSession}
 */
export function bakeStart({ algo, room }) {
  /** @type {BakeSession} */
  const s = {
    mode,
    on: mode === 'on',
    record: mode === 'record' ? { v: 1, algo, room, objects: {} } : null,
    algo: 'ok',
    saved: null,
    replayed: 0,
    live: [],
  };
  if (s.on) {
    if (
      activeBaked !== null &&
      activeBaked.v === 1 &&
      activeBaked.algo === algo &&
      activeBaked.room === room
    ) {
      s.saved = activeBaked.objects;
    } else {
      s.algo = 'stale';
    }
  }
  if (typeof window !== 'undefined' && window['__bake']) {
    window['__bake'].record = s.record;
  }
  return s;
}

/**
 * @param {BakeSession} s
 * @param {string} id
 * @returns {BakedObjectRecord | null}
 */
export const lookup = (s, id) => (s.saved !== null ? (s.saved[id] ?? null) : null);

/**
 * Returns saved object records when the active bake matches `algo` and `room`.
 * @param {{ algo: string, room: string }} sig
 * @returns {Record<string, BakedObjectRecord> | null}
 */
export const savedObjects = ({ algo, room }) =>
  activeBaked !== null &&
  activeBaked.v === 1 &&
  activeBaked.algo === algo &&
  activeBaked.room === room
    ? activeBaked.objects
    : null;

/** @param {BakeSession} s */
export function warnStale(s) {
  if (!s.on) return;
  if (s.algo === 'stale') {
    console.warn('[bake] stale: fitter, settler, or shell changed; built live. Run room bake');
  } else if (s.live.length > 0) {
    console.warn(`[bake] stale: ${s.live.map(l => l.id).join(', ')} built live. Run room bake`);
  }
}

/**
 * @param {BakeSession} s
 * @param {number} n
 */
export const report = (s, n) => ({
  on: s.on,
  mode: s.mode,
  algo: s.algo,
  replayed: s.replayed,
  of: n,
  live: s.live,
});

/** @type {{ shell: { group: THREE.Object3D }, entries: ({ o: RoomObject, group: THREE.Object3D, box: THREE.Box3, fit?: unknown } | undefined)[] } | null} */
let activeRoom = null;

/** @param {{ shell: { group: THREE.Object3D }, entries: ({ o: RoomObject, group: THREE.Object3D, box: THREE.Box3, fit?: unknown } | undefined)[] } | null} r */
export const setRoom = r => {
  activeRoom = r;
};

/**
 * @param {string} name
 * @param {THREE.BufferAttribute | null} p
 * @param {THREE.BufferAttribute | null} idx
 */
function meshDigest(name, p, idx) {
  const h = hasher();
  /** @param {ArrayBufferView} a */
  const words = a => {
    const u = new Uint32Array(a.buffer, a.byteOffset, (a.byteLength / 4) | 0);
    for (let i = 0; i < u.length; i++) h.int(u[i] ?? 0);
  };
  if (p !== null) words(p.array);
  if (idx !== null) {
    h.int(-1);
    const arr = idx.array;
    words(arr.BYTES_PER_ELEMENT === 4 ? arr : Uint32Array.from(arr));
  }
  return [
    name.replace(/_+\d+$/, ''),
    p !== null ? p.count : 0,
    idx !== null ? idx.count : -1,
    h.done(),
  ];
}

/** @param {THREE.Object3D} group */
function digestsOf(group) {
  /** @type {(string | number)[][]} */
  const out = [];
  group.traverse(x => {
    if (!(x instanceof THREE.Mesh)) return;
    /** @type {unknown} */
    const rawGeo = x.geometry;
    if (rawGeo instanceof THREE.BufferGeometry) {
      /** @type {unknown} */
      const posAttr = rawGeo.getAttribute('position');
      const idxAttr = rawGeo.getIndex();
      out.push(
        meshDigest(
          x.name,
          posAttr instanceof THREE.BufferAttribute ? posAttr : null,
          idxAttr instanceof THREE.BufferAttribute ? idxAttr : null,
        ),
      );
    }
  });
  return out;
}

/** @returns {Record<string, unknown> | null} */
export function digest() {
  if (activeRoom === null) return null;
  /** @type {Record<string, unknown>} */
  const out = { shell: digestsOf(activeRoom.shell.group) };
  for (const e of activeRoom.entries) {
    if (!e) continue;
    out[e.o.id] = {
      m: digestsOf(e.group),
      box: [...e.box.min.toArray(), ...e.box.max.toArray()],
      fit: e.fit ?? null,
    };
  }
  return out;
}

if (typeof window !== 'undefined') {
  window['__bake'] = { mode, BAKE_ON, record: null, digest };
}
