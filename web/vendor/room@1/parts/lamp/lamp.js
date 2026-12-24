// Sculptural floor, table, or mid-century chrome arc lamp with weighted stone/steel base
// resting flush on y = 0, warm glowing shade or lacquered dome + diffuser, and downward light pool.

import { P, THREE, bezier, flute, lathe, registerPart, smoothProfile } from 'room/api.js';

/**
 * @typedef {Parameters<typeof registerPart>[1]} PartBuilder
 * @typedef {Parameters<PartBuilder>[0]} PartKit
 */

const meta = {
  kinds: ['lamp'],
  mount: 'floor',
  freestanding: true,
};

/** @param {unknown} raw */
function resolveBaseMat(raw) {
  if (raw === 'brass') return 'brass';
  if (raw === 'black') return 'blackSteel';
  return 'travertine';
}

/**
 * Builds the continuous-bezier chrome arc lamp with weighted drum base, brass collar,
 * rolled glossy lacquered dome, glowing warm inner wall, and frosted diffuser bowl.
 * @param {PartKit} k
 * @param {RoomObject} o
 */
function buildArcLamp(k, o) {
  const h = o.h ?? 1.88;
  const reach = typeof o['reach'] === 'number' ? o['reach'] : 0.62;
  const R = 0.195;
  const Hd = 0.158;
  const rimY = h - 0.34;
  const topY = rimY + Hd;
  const domeColor = typeof o.color === 'string' && o.color !== '' ? o.color : P.tomato;

  // Weighted rounded matte-black drum base + brass stem collar.
  const baseProf = smoothProfile(
    [
      [0.148, 0],
      [0.156, 0.008],
      [0.156, 0.025],
      [0.144, 0.036],
      [0.058, 0.048],
      [0.028, 0.052],
    ],
    2,
  );
  k.lathe([[0, 0], ...baseProf, [0, 0.052]], 32, {
    mat: 'blackSteel',
    part: 'base',
    noSettle: true,
  });
  k.cyl(0.018, 0.021, 0.026, 18, {
    mat: 'brass',
    pos: [0, 0.065, 0],
    part: 'collar',
    noSettle: true,
  });

  // Telescoping chrome upright stem + continuous cubic-bezier sweeping chrome arc.
  const stemTop = h - 0.42;
  k.cyl(0.012, 0.013, stemTop - 0.078, 14, {
    mat: 'chrome',
    pos: [0, (0.078 + stemTop) / 2, 0],
    part: 'arcChrome',
    noSettle: true,
  });
  k.cyl(0.0155, 0.0155, 0.065, 14, {
    mat: 'chrome',
    pos: [0, stemTop, 0],
    part: 'sleeve',
    noSettle: true,
  });
  const arcPts = bezier(
    new THREE.Vector3(0, stemTop, 0),
    new THREE.Vector3(0, h + 0.1, 0),
    new THREE.Vector3(reach, h + 0.12, 0),
    new THREE.Vector3(reach, topY + 0.006, 0),
    24,
  );
  k.tube(arcPts, 0.0092, 0.0092, 10, { mat: 'chrome', part: 'arcChrome', noSettle: true });

  // Chrome knuckle & finial cap entering the dome crown.
  k.mesh(new THREE.SphereGeometry(0.0155, 12, 10), {
    mat: 'chrome',
    pos: [reach, topY + 0.024, 0],
    part: 'arcChrome',
    noSettle: true,
  });
  k.lathe(
    [
      [0.032, 0],
      [0.032, 0.008],
      [0.024, 0.016],
      [0, 0.018],
    ],
    20,
    { mat: 'chrome', pos: [reach, topY - 0.004, 0], part: 'cap', noSettle: true },
  );

  // Glossy rolled-lip lacquered dome shade.
  /** @type {[number, number][]} */
  const domePts = [
    [R * 0.965, -0.005],
    [R + 0.006, -0.003],
    [R + 0.008, 0.006],
    [R + 0.002, 0.015],
  ];
  for (let i = 1; i <= 9; i++) {
    const a = (i / 9) * (Math.PI / 2);
    domePts.push([
      Math.max(0.001, R * Math.cos(a) * (1 - 0.04 * Math.sin(a * 2))),
      0.015 + (Hd - 0.015) * Math.sin(a),
    ]);
  }
  k.lathe(smoothProfile(domePts, 2), 36, {
    color: domeColor,
    gloss: 0.78,
    shade: 1,
    pos: [reach, rimY, 0],
    part: 'dome',
    noSettle: true,
  });

  // Warm glowing inner shell + frosted diffuser bowl underneath (double-sided so visible looking up).
  k.lathe(
    [
      [R * 0.96, -0.004],
      [R * 0.94, 0.004],
      [R * 0.91, 0.032],
      [R * 0.84, 0.072],
      [0, 0.078],
    ],
    28,
    {
      color: '#ffc59a',
      glow: true,
      shade: 0.4,
      warm: 1,
      side: THREE.DoubleSide,
      pos: [reach, rimY, 0],
      part: 'domeInner',
      noSettle: true,
    },
  );
  k.lathe(
    smoothProfile(
      [
        [0, 0.028],
        [R * 0.42, 0.028],
        [R * 0.52, 0.04],
        [R * 0.56, 0.058],
      ],
      2,
    ),
    24,
    {
      emissive: true,
      color: '#fff4d8',
      side: THREE.DoubleSide,
      pos: [reach, rimY, 0],
      part: 'diffuser',
      noSettle: true,
    },
  );

  if (o.lamp !== false) {
    const lObj = typeof o.lamp === 'object' ? o.lamp : null;
    const rawLightCol = o['lightColor'];
    const rawRange = o['range'];
    const rawIntensity = o['intensity'];
    k.light({
      pos: [reach, rimY - 0.08, 0],
      dir: [0, -1, 0],
      color:
        lObj?.color ??
        (typeof rawLightCol === 'string' && rawLightCol !== '' ? rawLightCol : '#ffba66'),
      range: lObj?.range ?? (typeof rawRange === 'number' ? rawRange : 3.6),
      intensity: lObj?.intensity ?? (typeof rawIntensity === 'number' ? rawIntensity : 1.05),
    });
  }
  k.shadow(0.38, 0.38, [0, 0.002, 0]);
}

/**
 * Builds the weighted base and slender brass stem, returning the top socket height.
 * @param {PartKit} k
 * @param {{ isTable: boolean, h: number, baseMat: string, shadeBot: number }} cfg
 * @returns {number}
 */
function buildStand(k, { isTable, h, baseMat, shadeBot }) {
  if (isTable) {
    const bodyH = Math.max(0.18, shadeBot + 0.02);
    const bodyProf = smoothProfile(
      [
        [0.088, 0.008],
        [0.112, bodyH * 0.38],
        [0.098, bodyH * 0.72],
        [0.036, bodyH * 0.94],
      ],
      4,
    );
    k.lathe(
      [
        [0, 0],
        [0.086, 0],
        null,
        [0.086, 0],
        ...bodyProf,
        [0.034, bodyH],
        null,
        [0.034, bodyH],
        [0, bodyH],
      ],
      28,
      { mat: baseMat, part: 'base' },
    );
    const neckH = Math.max(0.05, h * 0.14);
    k.cyl(0.013, 0.024, neckH, 16, {
      mat: 'brass',
      pos: [0, bodyH + neckH / 2, 0],
      part: 'collar',
    });
    return bodyH + neckH;
  }

  const discH = 0.038;
  k.lathe(
    [
      [0, 0],
      [0.158, 0],
      null,
      [0.158, 0],
      [0.152, discH * 0.76],
      [0.14, discH],
      null,
      [0.14, discH],
      [0, discH],
    ],
    28,
    { mat: baseMat, part: 'base' },
  );
  const collarH = 0.032;
  k.lathe(
    [
      [0.044, discH],
      [0.038, discH + collarH * 0.55],
      [0.018, discH + collarH],
    ],
    20,
    { mat: 'brass', part: 'collar' },
  );
  const socketY = shadeBot + 0.11;
  const stemH = Math.max(0.3, socketY - (discH + collarH));
  k.cyl(0.0095, 0.011, stemH, 14, {
    mat: 'brass',
    pos: [0, discH + collarH + stemH / 2, 0],
    part: 'stem',
  });

  const chainLen = 0.095;
  k.cyl(0.0022, 0.0022, chainLen, 8, {
    mat: 'brass',
    pos: [0.018, socketY - chainLen / 2, 0],
    part: 'pullChain',
    tag: 'prop',
  });
  k.mesh(new THREE.SphereGeometry(0.0085, 10, 8), {
    mat: 'brass',
    pos: [0.018, socketY - chainLen - 0.004, 0],
    part: 'pullBead',
    tag: 'prop',
  });
  // Short horizontal brass pull-chain exit collar linking pull chain cleanly to socket stem.
  k.cyl(0.004, 0.004, 0.02, 8, {
    mat: 'brass',
    pos: [0.01, socketY - 0.006, 0],
    rot: [0, 0, Math.PI / 2],
    part: 'pullCollar',
  });

  return socketY;
}

/**
 * Builds the thick-walled glowing drum/tapered shade (plain linen or fluted pleated), brass
 * harp & spider arms physically joining socket to shade & finial, and glowing bulb.
 * @param {PartKit} k
 * @param {{ shadeBot: number, shadeTop: number, rBot: number, rTop: number, pleated: boolean, shadeColor: string, socketY: number }} cfg
 */
function buildShade(k, { shadeBot, shadeTop, rBot, rTop, pleated, shadeColor, socketY }) {
  const wall = 0.006;
  const shadeGeo = lathe(
    [
      [rBot - wall, shadeBot],
      [rBot, shadeBot],
      null,
      [rBot, shadeBot],
      [rTop, shadeTop],
      null,
      [rTop, shadeTop],
      [rTop - wall, shadeTop],
      null,
      [rTop - wall, shadeTop],
      [rBot - wall, shadeBot],
    ],
    pleated ? 56 : 32,
  );
  if (pleated) {
    flute(shadeGeo, 28, 0.042, { yMin: shadeBot + 0.005, yMax: shadeTop - 0.005 });
  }
  k.mesh(shadeGeo, {
    color: shadeColor,
    glow: true,
    gloss: 0.04,
    shade: 0.55,
    warm: 0.9,
    part: 'shade',
  });

  const bulbY = Math.min(shadeTop - 0.06, Math.max(shadeBot + 0.06, socketY + 0.032));
  // Brass lamp-holder socket cup & harp riser linking the stand solidly to the spider & finial.
  k.cyl(0.018, 0.016, 0.034, 14, {
    mat: 'brass',
    pos: [0, socketY + 0.008, 0],
    part: 'socketCup',
  });
  k.mesh(new THREE.SphereGeometry(0.03, 12, 10), {
    emissive: true,
    color: '#fff4d9',
    pos: [0, bulbY, 0],
    part: 'bulb',
  });

  const armLen = Math.max(0.06, rTop - 0.004);
  const armY = shadeTop - 0.025;
  // Twin curved brass harp arms spanning cleanly from the socket saddle up to the finial washer.
  const harpR = 0.052;
  for (const s of [-1, 1]) {
    const harpPts = [
      new THREE.Vector3(0, socketY + 0.004, 0),
      new THREE.Vector3(s * harpR, socketY + 0.015, 0),
      new THREE.Vector3(s * harpR, (socketY + armY) * 0.55, 0),
      new THREE.Vector3(0, armY, 0),
    ];
    k.tube(harpPts, 0.0035, 0.0035, 6, { mat: 'brass', part: s < 0 ? 'harpL' : 'harpR' });
  }

  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2;
    k.box(armLen, 0.0045, 0.0045, {
      mat: 'brass',
      pos: [Math.cos(ang) * (armLen / 2), armY, Math.sin(ang) * (armLen / 2)],
      rot: [0, -ang, 0],
      part: `spider${i}`,
    });
  }
  k.cyl(0.012, 0.012, 0.024, 12, {
    mat: 'brass',
    pos: [0, armY + 0.012, 0],
    part: 'finial',
  });
}

/**
 * Emits the warm downward lamp pool unless `o.lamp === false`.
 * @param {PartKit} k
 * @param {RoomObject} o
 * @param {{ shadeBot: number, shadeH: number, isTable: boolean }} cfg
 */
function emitLight(k, o, { shadeBot, shadeH, isTable }) {
  if (o.lamp === false) return;
  const shadeY = shadeBot + shadeH * 0.45;
  const rawLightCol = o['lightColor'];
  const defaultCol =
    typeof rawLightCol === 'string' && rawLightCol !== '' ? rawLightCol : '#ffba66';
  const rawRange = o['range'];
  const defaultRange = typeof rawRange === 'number' ? rawRange : isTable ? 2.6 : 3.4;
  const rawIntensity = o['intensity'];
  const defaultIntensity = typeof rawIntensity === 'number' ? rawIntensity : 1;
  const lObj = typeof o.lamp === 'object' ? o.lamp : null;

  k.light({
    pos: [0, shadeY, 0],
    dir: [0, -1, 0],
    color: lObj?.color ?? defaultCol,
    range: lObj?.range ?? defaultRange,
    intensity: lObj?.intensity ?? defaultIntensity,
  });
}

/** @type {PartBuilder} */
function build(k, o) {
  if (o.style === 'arc') {
    buildArcLamp(k, o);
    return;
  }
  const isTable = o.style === 'table';
  const baseMat = resolveBaseMat(o['base']);
  const pleated = o['shade'] === 'pleated';
  const shadeColor = typeof o.color === 'string' && o.color !== '' ? o.color : P.shade;
  const h = o.h ?? (isTable ? 0.56 : 1.58);

  const shadeH = isTable ? Math.min(0.24, h * 0.42) : Math.min(0.32, h * 0.22);
  const shadeTop = h - 0.012;
  const shadeBot = Math.max(0.2, shadeTop - shadeH);
  const rBot = isTable ? 0.165 : 0.21;
  const rTop = isTable ? 0.115 : 0.155;

  const socketY = buildStand(k, { isTable, h, baseMat, shadeBot });
  buildShade(k, { shadeBot, shadeTop, rBot, rTop, pleated, shadeColor, socketY });
  emitLight(k, o, { shadeBot, shadeH, isTable });
  const shW = isTable ? 0.28 : 0.42;
  k.shadow(shW, shW, [0, 0.002, 0]);
}

registerPart(meta.kinds, build, { freestanding: meta.freestanding, mount: meta.mount });

export { build, meta };
