// Thick architectural floating wall shelf (z >= 0 into +z) in oak, walnut, or plaster,
// styled via arrangeRow with a lathed ceramic vessel, leaning framed print, and art books.

import {
  GLAZE,
  P,
  THREE,
  arrangeRow,
  buildBookAtlasMeshes,
  fit,
  makeCanvas,
  planBookRun,
  registerPart,
  release,
  rng,
  smoothProfile,
} from 'room/api.js';

/** @typedef {Parameters<Parameters<typeof registerPart>[1]>[0]} PartKit */

const meta = { freestanding: false, mount: 'wall' };

/**
 * Resolves the shelf plank material token.
 * @param {string | undefined} raw
 * @returns {'oak' | 'walnut' | 'plaster'}
 */
function plankMatKey(raw) {
  if (raw === 'walnut' || raw === 'plaster') return raw;
  return 'oak';
}

/**
 * Draws a crisp modernist geometric cel print for the leaning shelf frame.
 * @param {number} seed
 * @returns {THREE.CanvasTexture}
 */
function makeShelfArtTexture(seed) {
  const [w, h] = fit(192, 256);
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (ctx !== null) {
    const r = rng(seed * 53 + 11);
    const palettes = [
      { bg: P.cream, shapeA: P.terracotta, shapeB: P.sageDeep, ink: P.black },
      { bg: '#efe8da', shapeA: P.cobalt, shapeB: P.mustard, ink: P.black },
      { bg: P.linen, shapeA: P.rust, shapeB: P.walnut, ink: P.black },
    ];
    const pal = palettes[Math.floor(r() * palettes.length)] ?? palettes[0];
    if (pal !== undefined) {
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, w, h);

      // Sun circle.
      ctx.fillStyle = pal.shapeB;
      ctx.beginPath();
      ctx.arc(w * 0.58, h * 0.32, w * 0.2, 0, Math.PI * 2);
      ctx.fill();

      // Architectural arch silhouette.
      ctx.fillStyle = pal.shapeA;
      ctx.beginPath();
      ctx.moveTo(w * 0.2, h * 0.86);
      ctx.lineTo(w * 0.2, h * 0.54);
      ctx.arc(w * 0.5, h * 0.54, w * 0.3, Math.PI, 0);
      ctx.lineTo(w * 0.8, h * 0.86);
      ctx.closePath();
      ctx.fill();

      // Crisp cel ink accent lines.
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(w * 0.14, h * 0.86);
      ctx.lineTo(w * 0.86, h * 0.86);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  release(tex);
  return tex;
}

/**
 * Builds a hand-thrown lathed ceramic vessel resting on `y = baseY`.
 * @param {PartKit} k
 * @param {number} x
 * @param {number} baseY
 * @param {number} z
 * @param {number} height
 * @param {() => number} r
 */
function buildCeramicVessel(k, x, baseY, z, height, r) {
  const glazes = [GLAZE.cream, GLAZE.terracotta, GLAZE.sage, GLAZE.clay];
  const color = glazes[Math.floor(r() * glazes.length)] ?? GLAZE.cream;
  const s = height / 0.22;
  /** @type {[number, number][]} */
  const rawProfile = [
    [0.001, 0],
    [0.036 * s, 0],
    [0.052 * s, 0.055 * s],
    [0.058 * s, 0.115 * s],
    [0.036 * s, 0.165 * s],
    [0.028 * s, 0.195 * s],
    [0.035 * s, 0.22 * s],
    [0.025 * s, 0.22 * s],
    [0.02 * s, 0.185 * s],
  ];
  const profile = smoothProfile(rawProfile, 3);
  k.lathe(profile, 20, {
    color,
    gloss: 0.45,
    shade: 0.92,
    pos: [x, baseY, z],
    part: 'ceramicVessel',
  });
  // Subtle dark interior shadow plug inside the neck.
  k.cyl(0.018 * s, 0.018 * s, 0.006, 14, {
    color: P.black,
    pos: [x, baseY + 0.192 * s, z],
    part: 'vesselInner',
  });
}

/**
 * Builds a leaning small framed art print with hollow frame, recessed mat, and procedural artwork.
 * Every layer is stepped forward >= 0.005 m so zero coplanar overlap occurs.
 * @param {PartKit} k
 * @param {number} x
 * @param {number} baseY
 * @param {number} z
 * @param {number} w
 * @param {number} h
 * @param {number} seed
 */
function buildLeaningFrame(k, x, baseY, z, w, h, seed) {
  const frameD = 0.026;
  const border = 0.016;
  const tilt = (9 * Math.PI) / 180;
  // Lift pivot slightly so the rear-bottom corner rests flush on baseY.
  const pivotY = baseY + (frameD / 2) * Math.sin(tilt);
  const framePivot = k.pivot('leaningArt', [x, pivotY, z]);
  framePivot.rotation.x = -tilt;

  // Single hollow extruded frame (`z = -0.013 .. +0.013`).
  const outer = new THREE.Shape();
  outer.moveTo(-w / 2, 0);
  outer.lineTo(w / 2, 0);
  outer.lineTo(w / 2, h);
  outer.lineTo(-w / 2, h);
  outer.closePath();

  const innerW = w - border * 2;
  const innerH = h - border * 2;
  const hole = new THREE.Path();
  hole.moveTo(-innerW / 2, border);
  hole.lineTo(-innerW / 2, h - border);
  hole.lineTo(innerW / 2, h - border);
  hole.lineTo(innerW / 2, border);
  hole.closePath();
  outer.holes.push(hole);

  const frameGeo = new THREE.ExtrudeGeometry(outer, {
    depth: frameD - 0.004,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 1,
  });
  frameGeo.translate(0, 0, -frameD / 2 + 0.002);
  k.mesh(frameGeo, { mat: 'walnut', parent: framePivot, part: 'artFrame' });

  // Recessed cream mat board (`z = -0.007 .. -0.002`, stepped 6 mm ahead of frame back).
  k.box(innerW - 0.002, innerH - 0.002, 0.005, {
    color: P.cream,
    shade: 0.72,
    pos: [0, h / 2, -0.0045],
    parent: framePivot,
    part: 'artMat',
  });

  // Artwork plane at `z = +0.003` (+0.005 m ahead of mat, recessed 10 mm inside frame front).
  const artW = innerW * 0.76;
  const artH = innerH * 0.78;
  const artGeo = new THREE.PlaneGeometry(artW, artH);
  k.decal(artGeo, makeShelfArtTexture(seed), {
    pos: [0, h / 2, 0.003],
    parent: framePivot,
    part: 'artPrint',
  });
}

/**
 * Builds a curated row of detailed spine-decal art books via `engine/books.js` with recessed
 * cream page blocks and a travertine bookend.
 * @param {PartKit} k
 * @param {number} centerX
 * @param {number} baseY
 * @param {number} z
 * @param {number} maxH
 * @param {() => number} r
 * @param {number} seed
 */
function buildArtBooks(k, centerX, baseY, z, maxH, r, seed) {
  const bookD = 0.145;
  const bookendW = 0.028;
  const runW = 0.132;
  const totalW = runW + 0.004 + bookendW;
  const x0 = centerX - totalW / 2;

  const { books } = planBookRun({
    genre: 'literary',
    r,
    x0,
    x1: x0 + runW,
    shelfY: baseY,
    bayH: Math.min(0.24, maxH + 0.015),
    zFront: z + bookD / 2,
    maxD: bookD,
    openR: false,
  });
  buildBookAtlasMeshes(k, books, {
    maxTexPx: 512,
    prefix: `shelfBk_${seed}`,
  });

  // Sculptural travertine block bookend anchoring the right side of the books.
  k.rounded(bookendW, maxH * 0.56, bookD * 0.68, 0.004, {
    mat: 'travertine',
    pos: [x0 + runW + 0.002 + bookendW / 2, baseY + (maxH * 0.56) / 2, z],
    part: 'bookend',
  });
}

/**
 * Builds a low lathed matte ceramic bowl accent for wider shelves.
 * @param {PartKit} k
 * @param {number} x
 * @param {number} baseY
 * @param {number} z
 */
function buildCeramicBowl(k, x, baseY, z) {
  const profile = smoothProfile(
    [
      [0.001, 0],
      [0.036, 0],
      [0.038, 0.014],
      [0.068, 0.044],
      [0.066, 0.072],
      [0.058, 0.072],
      [0.054, 0.04],
      [0.001, 0.024],
    ],
    3,
  );
  k.lathe(profile, 22, {
    mat: 'ceramicBlack',
    pos: [x, baseY, z],
    part: 'ceramicBowl',
  });
}

/**
 * Builds the wall-mounted floating shelf and curated accents.
 * @param {PartKit} k
 * @param {RoomObject} o
 * @param {RoomData} _R
 */
function build(k, o, _R) {
  const w = o.w ?? 1.1;
  const h = o.h ?? 0.34;
  const d = o.d ?? 0.24;
  const matKey = plankMatKey(o.material);
  const propsMode = typeof o['props'] === 'string' ? o['props'] : 'curated';
  const seed = o.seed ?? 1;
  const r = rng(seed * 97 + 3);

  // Thick architectural floating plank strictly at z = 0 .. d.
  const plankH = 0.042;
  k.rounded(w, plankH, d, 0.004, {
    mat: matKey,
    pos: [0, plankH / 2, d / 2],
    part: 'plank',
  });

  if (propsMode === 'none') return;

  const availH = Math.max(0.18, h - plankH);
  /** @type {Parameters<typeof arrangeRow>[0]} */
  const items = [
    {
      key: 'vessel',
      w: 0.125,
      d: 0.125,
      h: Math.min(0.22, availH * 0.78),
      tone: 'light',
      keep: true,
    },
    {
      key: 'art',
      w: Math.min(0.21, w * 0.24),
      d: 0.085,
      h: Math.min(0.27, availH * 0.94),
      tone: 'mid',
      keep: true,
    },
    { key: 'books', w: 0.16, d: 0.155, h: Math.min(0.21, availH * 0.74), tone: 'pop', keep: true },
  ];
  if (propsMode === 'curated' && w >= 0.85) {
    items.push({ key: 'bowl', w: 0.14, d: 0.14, h: 0.075, tone: 'dark' });
  }

  const layout = arrangeRow(items, {
    x0: -w / 2 + 0.055,
    x1: w / 2 - 0.055,
    depth: [0.025, Math.max(0.18, d - 0.02)],
    r,
    gap: 0.032,
  });

  for (const slot of layout.placed) {
    if (slot.item.key === 'vessel') {
      buildCeramicVessel(k, slot.x, plankH, slot.z, slot.item.h, r);
    } else if (slot.item.key === 'art') {
      // Keep leaning frame safely forward of z = 0 so its tilted top never crosses the wall plane.
      const artZ = Math.max(0.068, Math.min(d - 0.045, slot.z));
      buildLeaningFrame(k, slot.x, plankH, artZ, slot.item.w, slot.item.h, seed);
    } else if (slot.item.key === 'books') {
      buildArtBooks(k, slot.x, plankH, slot.z, slot.item.h, r, seed);
    } else if (slot.item.key === 'bowl') {
      buildCeramicBowl(k, slot.x, plankH, slot.z);
    }
  }
}

registerPart(['floatingShelf'], build, { freestanding: meta.freestanding });

export { build, meta };
