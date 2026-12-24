// Freestanding 360-degree architectural coffee table with bevelled stone/timber top,
// fluted central pedestal or twin sculptural drum legs resting at y = 0, and styled art books.

import {
  BOOKS,
  GLAZE,
  STONE,
  THREE,
  WOOD,
  extrude,
  flute,
  lathe,
  mugGlazeTexture,
  placeClosedBook,
  placeReadingGlasses,
  registerPart,
  rng,
  roundRect,
  smoothProfile,
} from 'room/api.js';

/** @typedef {Parameters<typeof registerPart>[1]} PartBuilder */
/** @typedef {Parameters<PartBuilder>[0]} PartKit */

const meta = { freestanding: true };

/**
 * Generates a CCW 2D ellipse polygon centred at the origin.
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
 * Resolves table material token from `o.material` / `o.top` (supporting STONE & WOOD).
 * @param {string | undefined} raw
 * @returns {string}
 */
function resolveMaterial(raw) {
  if (raw !== undefined && (STONE[raw] !== undefined || WOOD[raw] !== undefined)) {
    return raw;
  }
  return 'travertine';
}

/**
 * Builds a sculptural fluted pedestal or drum leg resting strictly flush at y = 0.
 * @param {number} rFoot
 * @param {number} rWaist
 * @param {number} rCap
 * @param {number} h
 * @param {number} flutes
 */
function flutedDrumGeo(rFoot, rWaist, rCap, h, flutes) {
  /** @type {([number, number] | null)[]} */
  const profile = [
    [0, 0],
    [rFoot, 0],
    null,
    [rFoot, 0],
    [rFoot, 0.022],
    [rWaist, 0.036],
    [rWaist, h - 0.034],
    [rCap, h - 0.018],
    [rCap, h],
    null,
    [rCap, h],
    [0, h],
  ];
  const geo = lathe(profile, Math.max(36, flutes * 2));
  return flute(geo, flutes, 0.055, { yMin: 0.03, yMax: h - 0.028 });
}

/**
 * Builds the thick bevelled tabletop resting cleanly on top of the base (top surface at y = h).
 * @param {PartKit} k
 * @param {'oval' | 'round' | 'rect'} shape
 * @param {number} w
 * @param {number} d
 * @param {number} h
 * @param {number} topT
 * @param {string} matKey
 * @param {number} seed
 */
function addTabletop(k, shape, w, d, h, topT, matKey, seed) {
  const yBot = h - topT;
  const bevel = 0.008;

  if (shape === 'round') {
    const rad = Math.min(w, d) / 2;
    /** @type {([number, number] | null)[]} */
    const profile = [
      [0, yBot],
      [rad - 0.028, yBot],
      null,
      [rad - 0.028, yBot],
      [rad - 0.006, yBot + topT * 0.42],
      [rad, yBot + topT * 0.65],
      [rad, h - 0.009],
      [rad - 0.008, h],
      null,
      [rad - 0.008, h],
      [0, h],
    ];
    k.mesh(lathe(profile, 44), { mat: matKey, seed, part: 'tabletop' });
    return;
  }

  const pts =
    shape === 'oval'
      ? ellipsePoints(w / 2 - bevel, d / 2 - bevel, 40)
      : roundRect(w - bevel * 2, d - bevel * 2, Math.min(0.07, Math.min(w, d) * 0.14), 6);
  const topGeo = extrude(pts, topT, bevel);
  topGeo.rotateX(-Math.PI / 2);
  k.mesh(topGeo, {
    mat: matKey,
    seed,
    pos: [0, yBot + topT / 2, 0],
    part: 'tabletop',
  });

  // Recessed shadow reveal apron plate beneath the tabletop.
  const subPts =
    shape === 'oval'
      ? ellipsePoints(w * 0.41, d * 0.36, 32)
      : roundRect(w * 0.78, d * 0.66, 0.04, 4);
  const subGeo = extrude(subPts, 0.018, 0.002);
  subGeo.rotateX(-Math.PI / 2);
  k.mesh(subGeo, {
    mat: matKey,
    seed: seed + 1,
    pos: [0, yBot - 0.009, 0],
    part: 'apronPlate',
  });
}

/**
 * Adds stacked art monographs with recessed cream page blocks, folded tortoiseshell
 * reading glasses, a dip-glazed ceramic mug on a cork coaster, and a footed stoneware bowl.
 * @param {PartKit} k
 * @param {number} topY
 * @param {number} w
 * @param {number} d
 * @param {() => number} r
 */
function addStylingProps(k, topY, w, d, r) {
  const bx = -w * 0.17;
  const bz = d * 0.05;
  const books = [
    {
      bw: 0.3,
      bh: 0.032,
      bd: 0.23,
      col: BOOKS.literary[3] ?? '#2e4466',
      yaw: 0.12 + (r() - 0.5) * 0.08,
    },
    {
      bw: 0.26,
      bh: 0.026,
      bd: 0.2,
      col: BOOKS.literary[2] ?? '#9c4a34',
      yaw: -0.08 + (r() - 0.5) * 0.1,
    },
    {
      bw: 0.22,
      bh: 0.022,
      bd: 0.17,
      col: BOOKS.literary[0] ?? '#e3d6b8',
      yaw: 0.06 + (r() - 0.5) * 0.1,
    },
  ];

  let curY = topY + 0.001;
  books.forEach((bk, i) => {
    placeClosedBook(k, {
      x: bx + i * 0.01,
      y: curY,
      z: bz - i * 0.006,
      w: bk.bw,
      t: bk.bh,
      d: bk.bd,
      color: bk.col,
      yaw: bk.yaw,
      part: `artBook${i}`,
    });
    curY += bk.bh + 0.0012;
  });

  // Folded tortoiseshell reading glasses resting atop the art monograph stack.
  placeReadingGlasses(k, { x: bx + 0.02, y: curY, z: bz - 0.01, yaw: -0.26, part: 'glasses' });

  // Dip-glazed ceramic coffee mug on a cork coaster beside the bowl.
  const mx = w * 0.09;
  const mz = d * 0.16;
  k.cyl(0.048, 0.048, 0.004, 20, {
    mat: 'cork',
    pos: [mx, topY + 0.0025, mz],
    part: 'coaster',
    noSettle: true,
  });
  const mH = 0.084;
  const mR = 0.038;
  const mugY = topY + 0.005;
  const mugProf = smoothProfile(
    [
      [mR * 0.88, 0],
      [mR * 1.04, mH * 0.38],
      [mR * 0.96, mH],
    ],
    3,
  );
  k.lathe(
    [[0, 0], ...mugProf, null, [mR * 0.96, mH], [mR * 0.84, mH], [mR * 0.8, 0.01], [0, 0.01]],
    18,
    {
      map: mugGlazeTexture({ pattern: 'dip', base: GLAZE.cream, ink: GLAZE.forest, seed: 4 }),
      color: '#ffffff',
      gloss: 0.52,
      shade: 0.95,
      pos: [mx, mugY, mz],
      part: 'mug',
      noSettle: true,
    },
  );
  k.tube(
    [
      new THREE.Vector3(mx + mR * 0.9, mugY + mH * 0.74, mz),
      new THREE.Vector3(mx + mR + 0.024, mugY + mH * 0.7, mz),
      new THREE.Vector3(mx + mR + 0.024, mugY + mH * 0.3, mz),
      new THREE.Vector3(mx + mR * 0.9, mugY + mH * 0.24, mz),
    ],
    0.0052,
    0.0052,
    8,
    { color: GLAZE.cream, gloss: 0.5, part: 'mug', noSettle: true },
  );
  k.cyl(mR * 0.8, mR * 0.8, 0.002, 16, {
    color: '#9a6238',
    gloss: 0.45,
    pos: [mx, mugY + mH * 0.86, mz],
    part: 'mugCoffee',
    noSettle: true,
  });

  // Sculptural ceramic footed vessel resting beside the book stack.
  /** @type {([number, number] | null)[]} */
  const bowlProfile = [
    [0, 0],
    [0.052, 0],
    null,
    [0.052, 0],
    [0.046, 0.022],
    [0.095, 0.048],
    [0.105, 0.072],
    [0.096, 0.076],
    [0.086, 0.052],
    [0.045, 0.032],
    [0, 0.03],
  ];
  k.mesh(lathe(bowlProfile, 24), {
    color: GLAZE.clay,
    gloss: 0.35,
    shade: 0.9,
    warm: 0.6,
    pos: [w * 0.22, topY + 0.001, -d * 0.09],
    part: 'ceramicBowl',
    noSettle: true,
  });
}

/**
 * Adds either a central fluted pedestal (round) or twin fluted drums + stretcher (oval/rect).
 * @param {PartKit} k
 * @param {'oval' | 'round' | 'rect'} shape
 * @param {number} w
 * @param {number} d
 * @param {number} baseH
 * @param {string} matKey
 * @param {number} seed
 */
function addBase(k, shape, w, d, baseH, matKey, seed) {
  if (shape === 'round') {
    const rad = Math.min(w, d) / 2;
    k.mesh(flutedDrumGeo(rad * 0.44, rad * 0.37, rad * 0.42, baseH, 22), {
      mat: matKey,
      seed: seed + 3,
      pos: [0, 0, 0],
      part: 'pedestal',
    });
    return;
  }
  const drumR = Math.min(0.145, d * 0.22);
  const spanX = w * 0.28;
  for (const side of [-1, 1]) {
    k.mesh(flutedDrumGeo(drumR + 0.012, drumR, drumR + 0.008, baseH, 18), {
      mat: matKey,
      seed: seed + (side < 0 ? 3 : 5),
      pos: [side * spanX, 0, 0],
      part: side < 0 ? 'drumL' : 'drumR',
    });
    k.cyl(drumR + 0.015, drumR + 0.015, 0.014, 24, {
      mat: 'brass',
      pos: [side * spanX, 0.01, 0],
      part: side < 0 ? 'plinthL' : 'plinthR',
    });
  }
  k.rounded(spanX * 2 - drumR * 1.4, 0.042, 0.095, 0.012, {
    mat: matKey,
    seed: seed + 7,
    pos: [0, 0.085, 0],
    part: 'stretcher',
  });
}

/** @type {Record<'oval' | 'round' | 'rect', [number, number]>} */
const SHAPE_DIMS = { oval: [1.24, 0.68], round: [0.9, 0.9], rect: [1.2, 0.66] };

/** @type {PartBuilder} */
function build(k, o, _R) {
  const seed = o.seed ?? 23;
  const r = rng(seed);
  const shape = o.shape === 'round' || o.shape === 'rect' ? o.shape : 'oval';
  const matKey = resolveMaterial(o.material ?? o.top);
  const [defW, defD] = SHAPE_DIMS[shape];
  const w = o.w ?? defW;
  const d = o.d ?? defD;
  const h = o.h ?? 0.38;
  const topT = 0.048;
  const baseH = shape === 'round' ? h - topT : h - topT - 0.018;

  addTabletop(k, shape, w, d, h, topT, matKey, seed);
  addBase(k, shape, w, d, baseH, matKey, seed);

  if (o['books'] !== false) {
    addStylingProps(k, h, w, d, r);
  }

  k.shadow(w * 0.86, d * 0.84, [0, 0.002, 0]);
}

registerPart(['coffeeTable'], build, meta);

export { build, meta };
