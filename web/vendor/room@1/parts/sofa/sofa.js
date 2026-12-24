// Freestanding 360-degree sofa with straight or L-chaise layout, timber plinth, tapered legs,
// sculpted rounded armrests, solid finished back panel, plush cushions, scatter pillows, and throw.

import { FABRIC, P, registerPart, rng, THREE, WOOD } from 'room/api.js';

/** @typedef {Parameters<typeof registerPart>[1]} PartBuilder */
/** @typedef {Parameters<PartBuilder>[0]} PartKit */
/** @typedef {{ color: string, gloss: number, shade: number, warm?: number }} FabricLook */

const meta = { freestanding: true };

/**
 * Resolves a FABRIC token key or optional hex override into toon material properties.
 * @param {string | undefined} key
 * @param {string | undefined} hex
 * @param {string} fallbackKey
 * @returns {FabricLook}
 */
function resolveFabric(key, hex, fallbackKey) {
  const fb = FABRIC[fallbackKey] ?? {
    color: P.cream,
    band: P.brass,
    gloss: 0,
    shade: 0.75,
    warm: 0.6,
  };
  const tok = key !== undefined && key !== '' ? (FABRIC[key] ?? fb) : fb;
  const color = hex !== undefined && hex !== '' ? hex : tok.color;
  return {
    color,
    gloss: tok.gloss,
    shade: tok.shade,
    ...(tok.warm !== undefined ? { warm: tok.warm } : {}),
  };
}

/**
 * Resolves a swatch string (either a FABRIC key or a hex color).
 * @param {string} val
 * @returns {FabricLook}
 */
function resolveSwatch(val) {
  const tok = FABRIC[val];
  if (tok !== undefined) {
    return {
      color: tok.color,
      gloss: tok.gloss,
      shade: tok.shade,
      ...(tok.warm !== undefined ? { warm: tok.warm } : {}),
    };
  }
  return { color: val, gloss: 0.04, shade: 0.85, warm: 0.4 };
}

/**
 * Tapered splayed leg cylinder with horizontal bottom (y = 0) and top (y = h) caps.
 * @param {number} rBot
 * @param {number} rTop
 * @param {number} h
 * @param {number} dx
 * @param {number} dz
 */
function splayedLegGeo(rBot, rTop, h, dx, dz) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, 12);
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
 * Adds tapered legs and timber plinth (extended for L-chaise when active).
 * @param {PartKit} k
 * @param {{ w: number, d: number, legH: number, plinthH: number, woodMat: string, legMat: string, chaiseSide: number, chaiseW: number, chaiseExtra: number }} cfg
 */
function addBase(k, cfg) {
  const { w, d, legH, plinthH, woodMat, legMat, chaiseSide, chaiseW, chaiseExtra } = cfg;
  const pw = w - 0.06;
  const pd = d - 0.06;
  const plinthY = legH + plinthH / 2;

  k.rounded(pw, plinthH, pd, 0.008, { mat: woodMat, pos: [0, plinthY, 0], part: 'plinth' });

  const lx = pw / 2 - 0.09;
  const lz = pd / 2 - 0.09;
  /** @type {[number, number, number, number, string][]} */
  const legSpecs = [
    [-lx - 0.025, -lz - 0.02, 0.025, 0.02, 'legBL'],
    [lx + 0.025, -lz - 0.02, -0.025, 0.02, 'legBR'],
    [-lx - 0.025, lz + 0.02, 0.025, -0.02, 'legFL'],
    [lx + 0.025, lz + 0.02, -0.025, -0.02, 'legFR'],
  ];
  if (w >= 2.0) legSpecs.push([0, 0, 0, 0, 'legMid']);

  for (const [fx, fz, dx, dz, part] of legSpecs) {
    k.mesh(splayedLegGeo(0.015, 0.026, legH + 0.006, dx, dz), {
      mat: legMat,
      pos: [fx, 0, fz],
      part,
    });
  }

  if (chaiseSide !== 0) {
    const innerW = w - 0.3;
    const cx = chaiseSide * (innerW / 2 - chaiseW / 2);
    const cz = pd / 2 + chaiseExtra / 2 + 0.005;
    const cPlinthW = chaiseW - 0.04;
    const cPlinthD = chaiseExtra - 0.01;
    k.rounded(cPlinthW, plinthH - 0.006, cPlinthD, 0.008, {
      mat: woodMat,
      pos: [cx, plinthY, cz],
      part: 'plinthChaise',
    });
    const fz = pd / 2 + chaiseExtra - 0.09;
    const cOff = cPlinthW / 2 - 0.08;
    k.mesh(splayedLegGeo(0.015, 0.026, legH + 0.006, 0.02, -0.02), {
      mat: legMat,
      pos: [cx - cOff, 0, fz + 0.02],
      part: 'legCL',
    });
    k.mesh(splayedLegGeo(0.015, 0.026, legH + 0.006, -0.02, -0.02), {
      mat: legMat,
      pos: [cx + cOff, 0, fz + 0.02],
      part: 'legCR',
    });
  }
}

/**
 * Adds upholstered deck, sculpted rounded armrests, and architectural 360-degree solid back.
 * @param {PartKit} k
 * @param {{ w: number, d: number, h: number, deckY: number, deckH: number, armW: number, armH: number, backT: number, fab: FabricLook, chaiseSide: number, chaiseW: number, chaiseExtra: number }} cfg
 */
function addCarcass(k, cfg) {
  const { w, d, h, deckY, deckH, armW, armH, backT, fab, chaiseSide, chaiseW, chaiseExtra } = cfg;
  const innerW = w - armW * 2;
  const backH = Math.max(0.46, h - deckY - 0.05);

  // Upholstered lower seat deck between the arms (inset 0.006 from back frame).
  k.rounded(innerW - 0.008, deckH, d - backT - 0.014, 0.02, {
    ...fab,
    pos: [0, deckY + deckH / 2, backT / 2 + 0.005],
    part: 'deck',
  });

  if (chaiseSide !== 0) {
    const cx = chaiseSide * (innerW / 2 - chaiseW / 2);
    k.rounded(chaiseW - 0.012, deckH - 0.006, chaiseExtra - 0.01, 0.02, {
      ...fab,
      pos: [cx, deckY + deckH / 2, d / 2 + chaiseExtra / 2 + 0.006],
      part: 'deckChaise',
    });
  }

  // Sculpted rounded armrests (stop cleanly in front of rear panel to avoid coplanar backs).
  const armD = d - backT - 0.006;
  const armCenterZ = backT / 2 + 0.003;
  const armBaseH = armH - armW * 0.45;
  for (const side of [-1, 1]) {
    const ax = side * (w / 2 - armW / 2);
    const tag = side < 0 ? 'armL' : 'armR';
    k.rounded(armW, armBaseH, armD, 0.024, {
      ...fab,
      pos: [ax, deckY + armBaseH / 2, armCenterZ],
      part: tag,
    });
    // Rounded bolster crown along the armrest top.
    const capGeo = new THREE.CylinderGeometry(armW * 0.48, armW * 0.48, armD - 0.016, 16);
    capGeo.rotateX(Math.PI / 2);
    k.mesh(capGeo, {
      ...fab,
      pos: [ax, deckY + armBaseH, armCenterZ],
      part: tag,
    });
  }

  // Full-width architectural upholstered back panel (solid finished 180-degree rear).
  const backCenterZ = -d / 2 + backT / 2;
  k.rounded(w, backH, backT, 0.028, {
    ...fab,
    pos: [0, deckY + backH / 2, backCenterZ],
    part: 'backPanel',
  });

  // Subtle vertical tailored seam pilasters on the rear face (+0.006 proud of backPanel).
  const ribs = w >= 2.0 ? 2 : 1;
  for (let i = 0; i < ribs; i++) {
    const rx = ribs === 1 ? 0 : (i === 0 ? -1 : 1) * (innerW / 6);
    k.rounded(0.014, backH - 0.09, 0.01, 0.004, {
      ...fab,
      shade: Math.min(1, fab.shade + 0.1),
      pos: [rx, deckY + backH / 2, -d / 2 - 0.004],
      part: `backSeam${i}`,
    });
  }
}

/**
 * Adds a folded throw blanket draped cleanly over the non-chaise armrest.
 * @param {PartKit} k
 * @param {{ throwOpt: string | boolean, chaiseSide: number, w: number, d: number, armW: number, armH: number, deckY: number, backT: number }} cfg
 */
function addThrowDrape(k, cfg) {
  const { throwOpt, chaiseSide, w, d, armW, armH, deckY, backT } = cfg;
  if (throwOpt === false) return;
  const throwLook =
    typeof throwOpt === 'string' && throwOpt !== ''
      ? resolveSwatch(throwOpt)
      : resolveSwatch(P.linen);
  const tSide = chaiseSide === 1 ? -1 : 1;
  const armX = tSide * (w / 2 - armW / 2);
  const armTopY = deckY + armH + 0.008;
  const armD = d - backT - 0.006;
  const tz = backT / 2 + 0.06;
  const tLen = Math.min(0.42, armD * 0.58);
  const tThick = 0.022;

  k.rounded(armW + 0.036, tThick, tLen, 0.009, {
    ...throwLook,
    pos: [armX, armTopY + tThick / 2, tz],
    part: 'throwTop',
  });
  const outerH = armH * 0.62;
  k.rounded(tThick, outerH, tLen - 0.012, 0.008, {
    ...throwLook,
    pos: [armX + tSide * (armW / 2 + tThick / 2 + 0.008), armTopY - outerH / 2 + 0.004, tz],
    part: 'throwOuter',
  });
  const innerH = armH - 0.26;
  if (innerH > 0.06) {
    k.rounded(tThick, innerH, tLen - 0.018, 0.008, {
      ...throwLook,
      pos: [armX - tSide * (armW / 2 + tThick / 2 + 0.008), armTopY - innerH / 2 + 0.004, tz],
      part: 'throwInner',
    });
  }
}

/**
 * Adds plush seat cushions, angled backrest cushions, and accent scatter pillows.
 * @param {PartKit} k
 * @param {{ seats: number, innerW: number, d: number, seatY: number, seatH: number, backT: number, fab: FabricLook, chaiseSide: number, chaiseExtra: number, cushions: string[], r: () => number }} cfg
 */
function addSoftFurnishings(k, cfg) {
  const { seats, innerW, d, seatY, seatH, backT, fab, chaiseSide, chaiseExtra, cushions, r } = cfg;
  const gap = 0.014;
  const cw = (innerW - gap * (seats + 1)) / seats;
  const seatD = d - backT - 0.045;
  const seatZ = backT / 2 + 0.014;
  const backCushH = 0.36;
  const backCushT = 0.14;

  for (let i = 0; i < seats; i++) {
    const cx = -innerW / 2 + gap + cw / 2 + i * (cw + gap);
    const isChaise = (chaiseSide === -1 && i === 0) || (chaiseSide === 1 && i === seats - 1);
    const cDepth = isChaise ? seatD + chaiseExtra : seatD;
    const cZ = isChaise ? seatZ + chaiseExtra / 2 : seatZ;

    k.cushion(cw, seatH, cDepth, {
      ...fab,
      pos: [cx, seatY + seatH / 2, cZ],
      part: `seat${i}`,
    });

    k.cushion(cw - 0.016, backCushT, backCushH, {
      ...fab,
      pos: [cx, seatY + seatH + backCushH * 0.44, -d / 2 + backT + backCushT * 0.56],
      rot: [Math.PI / 2 - 0.17, 0, 0],
      part: `back${i}`,
    });
  }

  const maxAccent = Math.min(cushions.length, 3);
  for (let i = 0; i < maxAccent; i++) {
    const sw = cushions[i];
    if (sw === undefined || sw === '') continue;
    const look = resolveSwatch(sw);
    const side = i % 2 === 0 ? -1 : 1;
    const px = side * (innerW / 2 - 0.17 - Math.floor(i / 2) * 0.16);
    const py = seatY + seatH + 0.145;
    const pz = -d / 2 + backT + 0.22 + (r() - 0.5) * 0.02;
    k.cushion(0.34, 0.1, 0.32, {
      ...look,
      pos: [px, py, pz],
      rot: [Math.PI / 2 - 0.24, -side * (0.38 + (r() - 0.5) * 0.08), side * 0.08],
      part: `accent${i}`,
    });
  }
}

/**
 * Resolves timber & leg finish tokens from object options.
 * @param {RoomObject} o
 */
function resolveFinishes(o) {
  const woodMat = o.wood !== undefined && WOOD[o.wood] !== undefined ? o.wood : 'walnut';
  const legMat =
    o.legs !== undefined && (WOOD[o.legs] !== undefined || o.legs === 'brass') ? o.legs : woodMat;
  return { woodMat, legMat, fab: resolveFabric(o.fabric, o.color, 'boucle') };
}

/** @type {PartBuilder} */
function build(k, o, _R) {
  const r = rng(o.seed ?? 11);
  const seats = o.seats === 2 ? 2 : 3;
  const chaiseSide = o.shape === 'l-left' ? -1 : o.shape === 'l-right' ? 1 : 0;

  const w = o.w ?? (seats === 2 ? 1.68 : 2.28);
  const d = o.d ?? 0.92;
  const h = o.h ?? 0.8;
  const armW = 0.15;
  const backT = 0.11;
  const legH = 0.14;
  const plinthH = 0.06;
  const deckY = legH + plinthH;
  const deckH = 0.09;
  const seatY = deckY + deckH;
  const seatH = 0.15;
  const armH = 0.4;
  const innerW = w - armW * 2;
  const chaiseW = innerW / seats;
  const chaiseExtra = chaiseSide !== 0 ? 0.56 : 0;

  const { woodMat, legMat, fab } = resolveFinishes(o);
  const cushions = o.cushions ?? [P.terracotta, P.sageDeep];
  const throwOpt = o.throw ?? true;

  addBase(k, { w, d, legH, plinthH, woodMat, legMat, chaiseSide, chaiseW, chaiseExtra });
  addCarcass(k, {
    w,
    d,
    h,
    deckY,
    deckH,
    armW,
    armH,
    backT,
    fab,
    chaiseSide,
    chaiseW,
    chaiseExtra,
  });
  addSoftFurnishings(k, {
    seats,
    innerW,
    d,
    seatY,
    seatH,
    backT,
    fab,
    chaiseSide,
    chaiseExtra,
    cushions,
    r,
  });
  addThrowDrape(k, { throwOpt, chaiseSide, w, d, armW, armH, deckY, backT });

  k.shadow(w * 0.92, d * 0.88, [0, 0.002, 0]);
}

registerPart(['sofa'], build, meta);

export { build, meta };
