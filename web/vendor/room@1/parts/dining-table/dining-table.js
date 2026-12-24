// Freestanding 360-degree dining table (h = 0.75 m) in rect, oval, or round silhouettes
// with bevelled timber or stone top and splayed tapered legs or fluted pedestals resting at y = 0.

import { extrude, flute, lathe, registerPart, roundRect, STONE, THREE, WOOD } from 'room/api.js';

/** @typedef {Parameters<typeof registerPart>[1]} PartBuilder */
/** @typedef {Parameters<PartBuilder>[0]} PartKit */

const meta = { freestanding: true };

/**
 * Generates a CCW 2D ellipse polygon centred on the origin.
 * @param {number} rx
 * @param {number} rz
 * @param {number} seg
 * @returns {[number, number][]}
 */
function ellipsePoints(rx, rz, seg) {
  /** @type {[number, number][]} */
  const pts = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    pts.push([Math.cos(a) * rx, Math.sin(a) * rz]);
  }
  return pts;
}

/**
 * Tapered splayed leg with strictly horizontal floor foot at y = 0 and top joint at y = h.
 * @param {number} rBot
 * @param {number} rTop
 * @param {number} h
 * @param {number} dx
 * @param {number} dz
 */
function splayedLegGeo(rBot, rTop, h, dx, dz) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, 16);
  g.translate(0, h / 2, 0);
  const pos = g.attributes['position'];
  if (pos instanceof THREE.BufferAttribute) {
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getY(i) / h;
      pos.setX(i, pos.getX(i) + dx * t);
      pos.setZ(i, pos.getZ(i) + dz * t);
    }
    g.computeVertexNormals();
  }
  return g;
}

/**
 * Fluted architectural pedestal column resting strictly flush at y = 0.
 * @param {number} rFoot
 * @param {number} rShaft
 * @param {number} rCap
 * @param {number} h
 * @param {number} flutes
 */
function flutedPedestalGeo(rFoot, rShaft, rCap, h, flutes) {
  /** @type {([number, number] | null)[]} */
  const profile = [
    [0, 0],
    [rFoot, 0],
    null,
    [rFoot, 0],
    [rFoot, 0.028],
    [rFoot * 0.86, 0.052],
    [rShaft, 0.08],
    [rShaft * 0.96, h * 0.55],
    [rShaft * 1.02, h - 0.06],
    [rCap, h - 0.024],
    [rCap, h],
    null,
    [rCap, h],
    [0, h],
  ];
  const geo = lathe(profile, Math.max(36, flutes * 2));
  return flute(geo, flutes, 0.055, { yMin: 0.065, yMax: h - 0.055 });
}

/**
 * Adds the bevelled tabletop (top surface at exact y = h).
 * @param {PartKit} k
 * @param {'rect' | 'oval' | 'round'} shape
 * @param {number} w
 * @param {number} d
 * @param {number} h
 * @param {number} topT
 * @param {string} topMat
 * @param {number} seed
 */
function addTabletop(k, shape, w, d, h, topT, topMat, seed) {
  const yBot = h - topT;
  const bevel = 0.006;

  if (shape === 'round') {
    const rad = Math.min(w, d) / 2;
    /** @type {([number, number] | null)[]} */
    const profile = [
      [0, yBot],
      [rad - 0.032, yBot],
      null,
      [rad - 0.032, yBot],
      [rad - 0.006, yBot + topT * 0.45],
      [rad, yBot + topT * 0.7],
      [rad, h - 0.007],
      [rad - 0.006, h],
      null,
      [rad - 0.006, h],
      [0, h],
    ];
    k.mesh(lathe(profile, 48), { mat: topMat, seed, part: 'tabletop' });
    return;
  }

  const pts =
    shape === 'oval'
      ? ellipsePoints(w / 2 - bevel, d / 2 - bevel, 44)
      : roundRect(w - bevel * 2, d - bevel * 2, 0.055, 6);
  const topGeo = extrude(pts, topT, bevel);
  topGeo.rotateX(-Math.PI / 2);
  k.mesh(topGeo, {
    mat: topMat,
    seed,
    pos: [0, yBot + topT / 2, 0],
    part: 'tabletop',
  });
}

/**
 * Adds recessed apron frame and four splayed tapered timber legs (rectangular dining table).
 * @param {PartKit} k
 * @param {number} w
 * @param {number} d
 * @param {number} underY
 * @param {string} baseMat
 * @param {number} seed
 */
function addFourLegBase(k, w, d, underY, baseMat, seed) {
  const apronH = 0.062;
  const apronT = 0.028;
  const insetX = 0.12;
  const insetZ = 0.1;
  const aw = w - insetX * 2;
  const ad = d - insetZ * 2;
  const ay = underY - apronH / 2;

  // Front & back long apron rails; left & right short rails stop cleanly inside long rails.
  k.rounded(aw, apronH, apronT, 0.004, {
    mat: baseMat,
    seed,
    pos: [0, ay, ad / 2 - apronT / 2],
    part: 'apronF',
  });
  k.rounded(aw, apronH, apronT, 0.004, {
    mat: baseMat,
    seed,
    pos: [0, ay, -ad / 2 + apronT / 2],
    part: 'apronB',
  });
  k.rounded(apronT, apronH - 0.006, ad - apronT * 2 - 0.008, 0.004, {
    mat: baseMat,
    seed,
    pos: [-aw / 2 + apronT / 2, ay, 0],
    part: 'apronL',
  });
  k.rounded(apronT, apronH - 0.006, ad - apronT * 2 - 0.008, 0.004, {
    mat: baseMat,
    seed,
    pos: [aw / 2 - apronT / 2, ay, 0],
    part: 'apronR',
  });

  // Four tapered splayed legs meeting inside the apron corners and splaying gently outward to y = 0.
  const topX = aw / 2 - 0.045;
  const topZ = ad / 2 - 0.045;
  const splayX = 0.065;
  const splayZ = 0.045;
  /** @type {[number, number, string][]} */
  const corners = [
    [-1, -1, 'legBL'],
    [1, -1, 'legBR'],
    [-1, 1, 'legFL'],
    [1, 1, 'legFR'],
  ];
  for (const [sx, sz, part] of corners) {
    const fx = sx * (topX + splayX);
    const fz = sz * (topZ + splayZ);
    k.mesh(splayedLegGeo(0.025, 0.038, underY - 0.004, -sx * splayX, -sz * splayZ), {
      mat: baseMat,
      seed: seed + 1,
      pos: [fx, 0, fz],
      part,
    });
    // Brushed brass tapered foot ferrule grounding each splayed timber leg.
    const ferrH = 0.042;
    k.cyl(0.0268, 0.0256, ferrH, 14, {
      mat: 'brass',
      pos: [
        fx - sx * splayX * (ferrH / 2 / underY),
        ferrH / 2,
        fz - sz * splayZ * (ferrH / 2 / underY),
      ],
      part: `ferrule_${part}`,
    });
  }
}

/**
 * Adds twin architectural fluted pedestals linked by an under-slab beam, low stretcher,
 * and brushed brass plinth reveal bands.
 * @param {PartKit} k
 * @param {number} w
 * @param {number} d
 * @param {number} underY
 * @param {string} pedMat
 * @param {number} seed
 */
function addTwinPedestalBase(k, w, d, underY, pedMat, seed) {
  const spanX = w * 0.27;
  const shaftR = Math.min(0.145, d * 0.15);
  for (const side of [-1, 1]) {
    k.mesh(flutedPedestalGeo(shaftR * 1.42, shaftR, shaftR * 1.25, underY - 0.022, 18), {
      mat: pedMat,
      seed: seed + (side < 0 ? 2 : 4),
      pos: [side * spanX, 0, 0],
      part: side < 0 ? 'pedestalL' : 'pedestalR',
    });
    k.cyl(shaftR * 1.44, shaftR * 1.44, 0.016, 28, {
      mat: 'brass',
      pos: [side * spanX, 0.012, 0],
      part: side < 0 ? 'plinthBandL' : 'plinthBandR',
    });
  }
  k.rounded(spanX * 2 + shaftR * 2.2, 0.022, shaftR * 1.9, 0.006, {
    mat: pedMat,
    seed: seed + 5,
    pos: [0, underY - 0.011, 0],
    part: 'mountPlate',
  });
  k.rounded(spanX * 2 - shaftR * 1.6, 0.044, 0.072, 0.014, {
    mat: pedMat,
    seed: seed + 6,
    pos: [0, 0.14, 0],
    part: 'stretcher',
  });
}

/** @type {Record<'rect' | 'oval' | 'round', [number, number]>} */
const SHAPE_DIMS = { rect: [1.9, 0.95], oval: [2.0, 1.05], round: [1.3, 1.3] };

/**
 * Resolves tabletop and pedestal/base material tokens from object options.
 * @param {RoomObject} o
 */
function resolveMaterials(o) {
  const woodMat = o.wood !== undefined && WOOD[o.wood] !== undefined ? o.wood : 'oak';
  const stoneMat =
    o.material !== undefined && STONE[o.material] !== undefined ? o.material : undefined;
  return {
    woodMat,
    stoneMat,
    topMat: stoneMat ?? woodMat,
    pedMat: stoneMat !== undefined && o.wood === undefined ? stoneMat : woodMat,
  };
}

/** @type {PartBuilder} */
function build(k, o, _R) {
  const seed = o.seed ?? 31;
  const shape = o.shape === 'round' || o.shape === 'oval' ? o.shape : 'rect';
  const { woodMat, stoneMat, topMat, pedMat } = resolveMaterials(o);

  const [defW, defD] = SHAPE_DIMS[shape];
  const w = o.w ?? defW;
  const d = o.d ?? defD;
  const h = o.h ?? 0.75;
  const topT = 0.042;
  const underY = h - topT;

  addTabletop(k, shape, w, d, h, topT, topMat, seed);

  if (shape === 'round') {
    const rad = Math.min(w, d) / 2;
    k.mesh(flutedPedestalGeo(rad * 0.44, rad * 0.25, rad * 0.34, underY - 0.018, 24), {
      mat: pedMat,
      seed: seed + 2,
      pos: [0, 0, 0],
      part: 'pedestal',
    });
    // Brushed brass base plinth ring + recessed under-slab shadow collar for crisp articulation.
    k.cyl(rad * 0.448, rad * 0.448, 0.018, 32, {
      mat: 'brass',
      pos: [0, 0.014, 0],
      part: 'plinthBand',
    });
    k.cyl(rad * 0.38, rad * 0.34, 0.02, 28, {
      mat: 'brass',
      pos: [0, underY - 0.01, 0],
      part: 'topCollar',
    });
  } else if (shape === 'oval' || stoneMat !== undefined) {
    addTwinPedestalBase(k, w, d, underY, pedMat, seed);
  } else {
    addFourLegBase(k, w, d, underY, woodMat, seed + 2);
  }

  k.shadow(w * 0.88, d * 0.86, [0, 0.002, 0]);
}

registerPart(['diningTable'], build, meta);

export { build, meta };
