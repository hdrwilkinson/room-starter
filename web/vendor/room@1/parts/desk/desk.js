// Freestanding 360-degree study/studio desk (`w: 1.4, h: 0.75, d: 0.7`) with chamfered
// timber top, tapered brass-ferruled legs, finished modesty back apron, twin drawers,
// stitched leather desk pad, bevelled keyboard & mouse, e-paper tablet, stacked books,
// glazed mug on coaster, and turned walnut pen cup.

import {
  GLAZE,
  P,
  THREE,
  WOOD,
  deskPadTexture,
  extrude,
  keyboardTexture,
  mugGlazeTexture,
  placeClosedBook,
  registerPart,
  rng,
  roundRect,
  smoothProfile,
} from 'room/api.js';

/**
 * @typedef {Parameters<typeof registerPart>[1]} PartBuilder
 * @typedef {Parameters<PartBuilder>[0]} PartKit
 */

const meta = {
  kinds: ['desk'],
  mount: 'floor',
  freestanding: true,
};

/** @param {string | undefined} raw */
function resolveWood(raw) {
  return raw !== undefined && raw in WOOD ? raw : 'oak';
}

/**
 * Adds a sleek brass/black drawer pull standing proud on the `+z` drawer front.
 * @param {PartKit} k
 * @param {{ x: number, y: number, zFront: number, hwMat: string, tag: string }} cfg
 */
function addDrawerPull(k, { x, y, zFront, hwMat, tag }) {
  const span = 0.11;
  const standoff = 0.018;
  for (const side of [-1, 1]) {
    k.cyl(0.0045, 0.0045, standoff, 10, {
      mat: hwMat,
      pos: [x + side * (span / 2 - 0.008), y, zFront + standoff / 2],
      rot: [Math.PI / 2, 0, 0],
      part: `${tag}post${side < 0 ? 'L' : 'R'}`,
    });
  }
  k.rounded(span, 0.01, 0.01, 0.003, {
    mat: hwMat,
    pos: [x, y, zFront + standoff + 0.005],
    part: `${tag}bar`,
  });
}

/**
 * Adds a stoneware glazed mug with handle and espresso surface on a cork coaster.
 * @param {PartKit} k
 * @param {{ x: number, y: number, z: number }} cfg
 */
function addDeskMug(k, { x, y, z }) {
  k.cyl(0.048, 0.048, 0.004, 22, {
    mat: 'cork',
    pos: [x, y + 0.002, z],
    part: 'coaster',
    noSettle: true,
  });
  const mH = 0.088;
  const mR = 0.039;
  const mugY = y + 0.0045;
  const prof = smoothProfile(
    [
      [mR * 0.9, 0],
      [mR, mH * 0.35],
      [mR * 0.98, mH],
    ],
    3,
  );
  k.lathe(
    [[0, 0], ...prof, null, [mR * 0.98, mH], [mR * 0.85, mH], [mR * 0.82, 0.01], [0, 0.01]],
    20,
    {
      map: mugGlazeTexture({ pattern: 'dip', base: GLAZE.cream, ink: GLAZE.oxblood, seed: 7 }),
      color: '#ffffff',
      gloss: 0.52,
      shade: 0.95,
      pos: [x, mugY, z],
      part: 'mug',
      noSettle: true,
    },
  );
  // Curved stoneware mug handle.
  const hPts = [
    new THREE.Vector3(x + mR * 0.92, mugY + mH * 0.76, z),
    new THREE.Vector3(x + mR + 0.025, mugY + mH * 0.72, z),
    new THREE.Vector3(x + mR + 0.026, mugY + mH * 0.3, z),
    new THREE.Vector3(x + mR * 0.92, mugY + mH * 0.24, z),
  ];
  k.tube(hPts, 0.0055, 0.0055, 8, { color: GLAZE.cream, gloss: 0.5, part: 'mug', noSettle: true });
  k.cyl(mR * 0.82, mR * 0.82, 0.002, 18, {
    color: '#5c3520',
    gloss: 0.6,
    pos: [x, mugY + mH * 0.85, z],
    part: 'mugCoffee',
    noSettle: true,
  });
}

/**
 * Adds a stitched tan leather desk pad, bevelled wedge aluminium keyboard & mouse,
 * e-paper slate tablet with stylus, stacked cloth books, glazed mug, and walnut pen cup.
 * @param {PartKit} k
 * @param {{ w: number, d: number, topY: number }} cfg
 */
function addDeskProps(k, { w, d, topY }) {
  const y0 = topY + 0.0006;

  // Stitched tan leather desk pad centered in front work zone.
  const padW = Math.min(0.76, w * 0.54);
  const padD = Math.min(0.32, d * 0.46);
  const padT = 0.004;
  const padZ = d * 0.14;
  k.rounded(padW, padT, padD, 0.0015, {
    mat: 'padLeather',
    pos: [0, y0 + padT / 2, padZ],
    part: 'deskPad',
    noSettle: true,
  });
  const padTop = new THREE.PlaneGeometry(padW - 0.004, padD - 0.004);
  padTop.rotateX(-Math.PI / 2);
  k.decal(padTop, deskPadTexture({ seed: 3 }), {
    gloss: 0.22,
    shade: 0.9,
    pos: [0, y0 + padT + 0.0008, padZ],
    part: 'deskPad',
    noSettle: true,
  });

  // Bevelled wedge aluminium keyboard + crisp 6-row keycap decal sharing the same `part` ID.
  const kx = -0.04;
  const kz = padZ - 0.015;
  const KW = 0.278;
  const KD = 0.114;
  const f = 0.0042;
  const bk = 0.0108;
  const bv = 0.0012;
  const wedge = extrude(
    [
      [-KD / 2 + bv, bv],
      [KD / 2 - bv, bv],
      [KD / 2 - bv, bk - bv],
      [-KD / 2 + bv, f - bv],
    ],
    KW,
    bv,
  );
  wedge.rotateY(Math.PI / 2);
  wedge.translate(kx, y0 + padT + 0.0008, kz);
  k.mesh(wedge, { mat: 'aluminium', part: 'keyboard', noSettle: true });

  const slope = Math.atan2(bk - f, KD);
  const kbTop = new THREE.PlaneGeometry(KW - 0.005, KD / Math.cos(slope) - 0.005);
  kbTop.rotateX(-Math.PI / 2 + slope);
  kbTop.translate(kx, y0 + padT + (f + bk) / 2 + 0.0016, kz);
  k.decal(kbTop, keyboardTexture(), { gloss: 0.3, shade: 0.85, part: 'keyboard', noSettle: true });

  // Sculpted sleek mouse to right of keyboard.
  const mx = kx + 0.24;
  const mz = kz + 0.01;
  k.rounded(0.054, 0.0032, 0.106, 0.0014, {
    mat: 'aluminium',
    pos: [mx, y0 + padT + 0.0024, mz],
    rot: [0, -0.1, 0],
    part: 'mouse',
    noSettle: true,
  });
  const mShell = new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  mShell.scale(0.027, 0.016, 0.053);
  mShell.rotateY(-0.1);
  mShell.translate(mx, y0 + padT + 0.004, mz);
  k.mesh(mShell, { mat: 'keycap', part: 'mouse', noSettle: true });

  // Paper tablet & stylus on the right side of the desk.
  const tabX = Math.min(w / 2 - 0.16, padW / 2 + 0.15);
  const tabZ = padZ + 0.01;
  const tabW = 0.18;
  const tabD = 0.245;
  const tabT = 0.0055;
  k.rounded(tabW, tabT, tabD, 0.0018, {
    mat: 'aluminium',
    pos: [tabX, y0 + tabT / 2, tabZ],
    rot: [0, -0.08, 0],
    part: 'tablet',
    noSettle: true,
  });
  const glassShape = new THREE.ShapeGeometry(
    new THREE.Shape(
      roundRect(tabW - 0.008, tabD - 0.008, 0.004).map(([px, py]) => new THREE.Vector2(px, py)),
    ),
  );
  glassShape.rotateX(-Math.PI / 2);
  glassShape.rotateY(-0.08);
  glassShape.translate(tabX, y0 + tabT + 0.0008, tabZ);
  k.mesh(glassShape, { mat: 'slate', part: 'tablet', noSettle: true });

  const pageGeo = new THREE.PlaneGeometry(tabW - 0.022, tabD - 0.032);
  pageGeo.rotateX(-Math.PI / 2);
  pageGeo.rotateY(-0.08);
  pageGeo.translate(tabX, y0 + tabT + 0.0016, tabZ - 0.004);
  k.mesh(pageGeo, { color: '#eae7de', gloss: 0.02, shade: 0.45, part: 'tablet', noSettle: true });

  k.cyl(0.0042, 0.0042, 0.16, 10, {
    mat: 'darkSteel',
    pos: [tabX + tabW / 2 + 0.02, y0 + 0.0045, tabZ + 0.01],
    rot: [Math.PI / 2, 0, -0.06],
    part: 'stylus',
    noSettle: true,
  });

  // Two stacked cloth monographs with recessed cream page blocks at back-left.
  const bkX = -w / 2 + 0.22;
  const bkZ = -d / 2 + 0.16;
  placeClosedBook(k, {
    x: bkX,
    y: y0,
    z: bkZ,
    w: 0.16,
    t: 0.032,
    d: 0.225,
    color: P.rust,
    yaw: Math.PI / 2 + 0.04,
    part: 'deskBook0',
  });
  placeClosedBook(k, {
    x: bkX + 0.008,
    y: y0 + 0.033,
    z: bkZ - 0.004,
    w: 0.145,
    t: 0.026,
    d: 0.2,
    color: P.mustard,
    yaw: Math.PI / 2 - 0.06,
    part: 'deskBook1',
  });

  // Glazed mug on cork coaster to left of the desk pad.
  addDeskMug(k, { x: Math.max(-w / 2 + 0.11, -padW / 2 - 0.12), y: y0, z: padZ + 0.04 });

  // Turned oiled-walnut pen cup with 5 angled pens/pencils at back-right.
  const cupX = w / 2 - 0.18;
  const cupZ = -d / 2 + 0.15;
  const cupH = 0.098;
  const cupR = 0.034;
  k.lathe(
    [
      [0, 0.002],
      [cupR - 0.003, 0],
      [cupR, 0.004],
      [cupR, cupH - 0.003],
      [cupR - 0.002, cupH],
      [cupR - 0.006, cupH],
      [cupR - 0.006, 0.012],
      [0, 0.012],
    ],
    20,
    { mat: 'walnut', pos: [cupX, y0, cupZ], part: 'penCup', noSettle: true },
  );
  const r = rng(8);
  const pens = [
    { col: P.tomato, rad: 0.0042, cap: P.tomato },
    { col: '#20232b', rad: 0.0038, cap: '#20232b' },
    { col: P.mustard, rad: 0.004, cap: '#e88a8a' },
    { col: P.cobalt, rad: 0.0038, cap: P.cobalt },
    { col: '#f1e5d2', rad: 0.0042, cap: '#f1e5d2' },
  ];
  pens.forEach((p, i) => {
    const a = (i / pens.length) * Math.PI * 2 + r();
    const lean = 0.012 + r() * 0.012;
    const p0 = new THREE.Vector3(
      cupX + Math.cos(a) * 0.012,
      y0 + 0.014,
      cupZ + Math.sin(a) * 0.012,
    );
    const p1 = new THREE.Vector3(
      p0.x + Math.cos(a) * lean * 2.8,
      y0 + cupH + 0.046 + r() * 0.025,
      p0.z + Math.sin(a) * lean * 2.8,
    );
    k.tube([p0, p1], p.rad, p.rad, 6, {
      color: p.col,
      gloss: 0.35,
      part: `pen${i}`,
      noSettle: true,
    });
    k.mesh(new THREE.SphereGeometry(p.rad * 1.05, 8, 6), {
      color: p.cap,
      gloss: 0.2,
      pos: [p1.x, p1.y, p1.z],
      part: `penCap${i}`,
      noSettle: true,
    });
  });
}

/**
 * Builds the four tapered legs with brass/black ferrules resting on `y = 0` and side stretchers.
 * @param {PartKit} k
 * @param {{ bodyW: number, bodyD: number, apronBotY: number, wood: string, hwMat: string }} cfg
 */
function addLegs(k, { bodyW, bodyD, apronBotY, wood, hwMat }) {
  const ferruleH = 0.044;
  const legUpperH = Math.max(0.2, apronBotY - ferruleH);
  const legX = bodyW / 2 - 0.042;
  const legZ = bodyD / 2 - 0.042;
  /** @type {[number, number, string][]} */
  const corners = [
    [-legX, legZ, 'FL'],
    [legX, legZ, 'FR'],
    [-legX, -legZ, 'BL'],
    [legX, -legZ, 'BR'],
  ];
  for (const [cx, cz, label] of corners) {
    k.cyl(0.0155, 0.014, ferruleH, 14, {
      mat: hwMat,
      pos: [cx, ferruleH / 2, cz],
      part: `foot${label}`,
    });
    k.cyl(0.025, 0.0155, legUpperH, 14, {
      mat: wood,
      pos: [cx, ferruleH + legUpperH / 2, cz],
      part: `leg${label}`,
    });
  }
  const stretchLen = Math.max(0.1, legZ * 2 - 0.04);
  for (const side of [-1, 1]) {
    k.cyl(0.011, 0.011, stretchLen, 10, {
      mat: wood,
      pos: [side * legX, 0.16, 0],
      rot: [Math.PI / 2, 0, 0],
      part: side < 0 ? 'stretchL' : 'stretchR',
    });
  }
}

/** @type {PartBuilder} */
function build(k, o) {
  const wood = resolveWood(o.wood);
  const w = o.w ?? 1.4;
  const h = o.h ?? 0.75;
  const d = o.d ?? 0.7;
  const hwMat = o['accent'] === 'black' ? 'blackSteel' : 'brass';

  const topT = 0.032;
  const apronH = 0.108;
  const modH = 0.22;
  const bodyW = Math.max(0.7, w - 0.1);
  const bodyD = Math.max(0.42, d - 0.09);
  const sideT = 0.022;
  const topBotY = h - topT;
  const apronBotY = topBotY - apronH;

  // Chamfered timber desktop (`y = topBotY .. h`).
  k.rounded(w, topT, d, 0.008, { mat: wood, pos: [0, h - topT / 2, 0], part: 'top' });

  // Finished 360-degree modesty / back apron panel + rear architectural inset detail.
  k.box(bodyW, modH, sideT, {
    mat: wood,
    pos: [0, topBotY - modH / 2, -bodyD / 2 + sideT / 2],
    part: 'backApron',
  });
  k.box(bodyW - 0.16, modH - 0.06, 0.005, {
    mat: wood,
    pos: [0, topBotY - modH / 2, -bodyD / 2 - 0.0025],
    part: 'backDetail',
  });

  // Left and right apron sides strictly forward of the back apron.
  const sideDepth = bodyD - sideT - 0.012;
  const sideZ = -bodyD / 2 + sideT + sideDepth / 2;
  for (const side of [-1, 1]) {
    k.box(sideT, apronH, sideDepth, {
      mat: wood,
      pos: [side * (bodyW / 2 - sideT / 2), apronBotY + apronH / 2, sideZ],
      part: side < 0 ? 'apronL' : 'apronR',
    });
  }

  // Bottom drawer tray and center divider cleanly inside the apron box.
  const innerW = bodyW - sideT * 2;
  const trayT = 0.016;
  k.box(innerW, trayT, sideDepth, {
    mat: wood,
    pos: [0, apronBotY + trayT / 2, sideZ],
    part: 'tray',
  });
  k.box(0.018, apronH - trayT, sideDepth - 0.01, {
    mat: wood,
    pos: [0, apronBotY + trayT + (apronH - trayT) / 2, sideZ],
    part: 'divider',
  });

  // Two chamfered drawer fronts stepped +0.008 m proud on `+z` with brass pulls.
  const drawerW = (bodyW - 0.036) / 2;
  const drawerH = apronH - 0.012;
  const drawerD = 0.02;
  const drawerZ = bodyD / 2 - 0.012 + drawerD / 2;
  for (const side of [-1, 1]) {
    const dx = side * (drawerW / 2 + 0.007);
    const dy = apronBotY + apronH / 2;
    const tag = side < 0 ? 'drawerL' : 'drawerR';
    k.rounded(drawerW, drawerH, drawerD, 0.003, { mat: wood, pos: [dx, dy, drawerZ], part: tag });
    addDrawerPull(k, { x: dx, y: dy, zFront: drawerZ + drawerD / 2, hwMat, tag });
  }

  addLegs(k, { bodyW, bodyD, apronBotY, wood, hwMat });

  if (o['props'] !== false) {
    addDeskProps(k, { w, d, topY: h });
  }
  k.shadow(w * 0.94, d * 0.9, [0, 0.002, 0]);
}

registerPart(meta.kinds, build, { freestanding: meta.freestanding, mount: meta.mount });

export { build, meta };
