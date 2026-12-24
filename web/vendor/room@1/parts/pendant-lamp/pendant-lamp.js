// Ceiling-mounted pendant lamp: shade at local y = 0..shadeH (o.y controls exact headroom),
// suspension cord/rod auto-rises to ceiling rose, emitting a warm downward cel light pool.

import { ENAMEL, P, THREE, registerPart, smoothProfile } from 'room/api.js';

/** @typedef {Parameters<Parameters<typeof registerPart>[1]>[0]} PartKit */

const meta = { freestanding: true, mount: 'ceiling' };

/**
 * Resolves hardware metal token key.
 * @param {unknown} raw
 * @returns {'brass' | 'blackSteel' | 'chrome'}
 */
function metalKey(raw) {
  if (raw === 'black') return 'blackSteel';
  if (raw === 'chrome') return 'chrome';
  return 'brass';
}

/**
 * Adds a ceiling canopy rose sitting flush underneath `ceilY`.
 * @param {PartKit} k
 * @param {number} x
 * @param {number} ceilY
 * @param {string} metal
 * @param {string} tag
 */
function addCeilingRose(k, x, ceilY, metal, tag) {
  const roseH = 0.032;
  k.cyl(0.056, 0.044, roseH, 20, {
    mat: metal,
    pos: [x, ceilY - roseH / 2, 0],
    part: `rose${tag}`,
  });
  k.cyl(0.014, 0.011, 0.016, 12, {
    mat: metal,
    pos: [x, ceilY - roseH - 0.008, 0],
    part: `strain${tag}`,
  });
}

/**
 * Builds the classic spun-metal architectural dome pendant (`y = 0 .. shadeH`).
 * @param {PartKit} k
 * @param {{ r: number, shadeH: number, ceilY: number, metal: string, color: string }} cfg
 */
function buildDome(k, { r, shadeH, ceilY, metal, color }) {
  const outerProfile = smoothProfile(
    [
      [r, 0],
      [r * 0.99, shadeH * 0.2],
      [r * 0.88, shadeH * 0.56],
      [r * 0.58, shadeH * 0.86],
      [r * 0.24, shadeH],
    ],
    4,
  );
  k.lathe(outerProfile, 28, {
    color,
    gloss: 0.45,
    shade: 1,
    part: 'domeOuter',
  });

  // Recessed warm glowing inner reflector (offset inward >= 0.008 m so zero coplanar faces).
  const innerProfile = smoothProfile(
    [
      [r * 0.2, shadeH - 0.012],
      [r * 0.52, shadeH * 0.82],
      [r * 0.82, shadeH * 0.54],
      [r * 0.93, shadeH * 0.18],
      [r * 0.93, 0.008],
    ],
    4,
  );
  k.lathe(innerProfile, 24, {
    color: '#fff2d2',
    glow: true,
    shade: 0.35,
    part: 'domeInner',
  });

  // Brass internal lamp-holder stem connecting dome crown directly down into the opal bulb.
  const bulbR = Math.min(0.048, r * 0.26);
  const bulbY = shadeH * 0.36;
  const holderH = Math.max(0.04, shadeH - (bulbY + bulbR * 0.65));
  k.cyl(0.016, 0.02, holderH, 14, {
    mat: metal,
    pos: [0, bulbY + bulbR * 0.65 + holderH / 2, 0],
    part: 'bulbSocket',
  });
  k.mesh(new THREE.SphereGeometry(bulbR, 16, 12), {
    color: '#fff6de',
    glow: true,
    shade: 0.2,
    pos: [0, bulbY, 0],
    part: 'bulb',
  });

  // Brass neck finial & suspension cord up to ceiling rose.
  const neckH = 0.048;
  k.cyl(0.022, 0.036, neckH, 16, {
    mat: metal,
    pos: [0, shadeH + neckH / 2 - 0.004, 0],
    part: 'finial',
  });
  const cordTop = ceilY - 0.044;
  const cordBot = shadeH + neckH - 0.006;
  const cordLen = Math.max(0.06, cordTop - cordBot);
  k.cyl(0.0045, 0.0045, cordLen, 10, {
    mat: 'blackSteel',
    pos: [0, cordBot + cordLen / 2, 0],
    part: 'cord',
  });
  addCeilingRose(k, 0, ceilY, metal, 'Main');
}

/**
 * Builds a sculptural ribbed Akari-style washi paper lantern pendant (`y = 0 .. shadeH`).
 * @param {PartKit} k
 * @param {{ r: number, shadeH: number, ceilY: number, metal: string }} cfg
 */
function buildPaperLantern(k, { r, shadeH, ceilY, metal }) {
  const collarH = 0.016;
  // Analytical smooth oblate profile shared identically by both paper skin and outer bamboo ribs.
  /** @param {number} f */
  const radiusAt = f => r * (0.38 + 0.62 * Math.sin(f * Math.PI));
  /** @type {[number, number][]} */
  const bodyProfile = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const y = collarH + f * (shadeH - collarH * 2);
    bodyProfile.push([radiusAt(f), y]);
  }
  k.lathe(bodyProfile, 28, {
    color: '#faf1dc',
    glow: true,
    shade: 0.45,
    gloss: 0.02,
    part: 'lanternPaper',
  });

  // Fine bamboo rib rings offset +0.005 m cleanly outside the exact analytical lantern skin (zero z-fight).
  const ribFracs = [0.22, 0.36, 0.5, 0.64, 0.78];
  for (let i = 0; i < ribFracs.length; i++) {
    const f = ribFracs[i] ?? 0.5;
    const y = collarH + f * (shadeH - collarH * 2);
    const rad = radiusAt(f) + 0.0055;
    const torus = new THREE.TorusGeometry(rad, 0.0032, 6, 24);
    torus.rotateX(Math.PI / 2);
    k.mesh(torus, {
      color: P.walnutDark,
      pos: [0, y, 0],
      part: 'lanternRibs',
    });
  }

  // Dark walnut top & bottom trim collars.
  k.cyl(r * 0.44, r * 0.38, collarH, 20, {
    mat: 'ebony',
    pos: [0, collarH / 2, 0],
    part: 'collarBot',
  });
  k.cyl(r * 0.38, r * 0.44, collarH, 20, {
    mat: 'ebony',
    pos: [0, shadeH - collarH / 2, 0],
    part: 'collarTop',
  });

  const cordTop = ceilY - 0.044;
  const cordLen = Math.max(0.06, cordTop - shadeH);
  k.cyl(0.004, 0.004, cordLen, 10, {
    color: P.cream,
    pos: [0, shadeH + cordLen / 2, 0],
    part: 'cord',
  });
  addCeilingRose(k, 0, ceilY, metal, 'Main');
}

/**
 * Builds a sleek architectural linear bar pendant with twin rods (`y = 0 .. shadeH`).
 * @param {PartKit} k
 * @param {{ barW: number, shadeH: number, ceilY: number, metal: string }} cfg
 */
function buildLinear(k, { barW, shadeH, ceilY, metal }) {
  const diffH = 0.024;
  const bodyH = Math.max(0.04, shadeH - diffH);
  const barD = 0.072;

  // Lower opal acrylic glowing diffuser (inset 6 mm in X/Z so zero coplanar faces with housing).
  k.rounded(barW - 0.016, diffH, barD - 0.012, 0.005, {
    color: '#fff4d8',
    glow: true,
    shade: 0.25,
    pos: [0, diffH / 2, 0],
    part: 'diffuser',
  });

  // Upper metal housing bar.
  k.rounded(barW, bodyH, barD, 0.008, {
    mat: metal,
    pos: [0, diffH + bodyH / 2, 0],
    part: 'housing',
  });

  // Twin slender suspension rods and ceiling roses.
  const rodX = barW * 0.36;
  const cordTop = ceilY - 0.044;
  const cordLen = Math.max(0.06, cordTop - shadeH);
  for (const sx of [-1, 1]) {
    const x = sx * rodX;
    const tag = sx < 0 ? 'L' : 'R';
    k.cyl(0.0085, 0.0085, cordLen, 12, {
      mat: metal,
      pos: [x, shadeH + cordLen / 2, 0],
      part: `rod${tag}`,
    });
    addCeilingRose(k, x, ceilY, metal, tag);
  }
}

/**
 * Builds a mid-century opal glass globe pendant on a rigid metal stem (`y = 0 .. shadeH`).
 * @param {PartKit} k
 * @param {{ shadeH: number, ceilY: number, metal: string }} cfg
 */
function buildGlobe(k, { shadeH, ceilY, metal }) {
  const rad = shadeH / 2;
  k.mesh(new THREE.SphereGeometry(rad, 24, 18), {
    color: '#fff4dc',
    glow: true,
    shade: 0.3,
    gloss: 0.55,
    pos: [0, rad, 0],
    part: 'opalGlobe',
  });

  // Stepped metal gallery collar atop the globe.
  const capH = 0.042;
  k.cyl(rad * 0.24, rad * 0.4, capH, 20, {
    mat: metal,
    pos: [0, shadeH - 0.008 + capH / 2, 0],
    part: 'galleryCap',
  });

  // Rigid stem rod up to ceiling rose.
  const stemBot = shadeH + capH - 0.01;
  const stemTop = ceilY - 0.044;
  const stemLen = Math.max(0.06, stemTop - stemBot);
  k.cyl(0.007, 0.007, stemLen, 12, {
    mat: metal,
    pos: [0, stemBot + stemLen / 2, 0],
    part: 'stem',
  });
  addCeilingRose(k, 0, ceilY, metal, 'Main');
}

/**
 * Resolves the pendant style option with `'dome'` fallback.
 * @param {string | undefined} raw
 * @returns {'dome' | 'paper-lantern' | 'linear' | 'globe'}
 */
function resolveStyle(raw) {
  if (raw === 'paper-lantern' || raw === 'linear' || raw === 'globe') return raw;
  return 'dome';
}

/**
 * Computes shade height for the chosen pendant style.
 * @param {'dome' | 'paper-lantern' | 'linear' | 'globe'} style
 * @param {number | undefined} customH
 * @returns {number}
 */
function resolveShadeHeight(style, customH) {
  if (style === 'linear') return Math.min(customH ?? 0.09, 0.14);
  if (style === 'paper-lantern') return customH ?? 0.36;
  if (style === 'globe') return customH ?? 0.32;
  return customH ?? 0.28;
}

/**
 * Dispatches pendant shade geometry for the chosen style.
 * @param {PartKit} k
 * @param {'dome' | 'paper-lantern' | 'linear' | 'globe'} style
 * @param {RoomObject} o
 * @param {{ shadeH: number, ceilY: number, metal: string }} dims
 */
function buildShade(k, style, o, { shadeH, ceilY, metal }) {
  if (style === 'paper-lantern') {
    buildPaperLantern(k, { r: (o.w ?? 0.44) / 2, shadeH, ceilY, metal });
    return;
  }
  if (style === 'linear') {
    buildLinear(k, { barW: o.w ?? 1.15, shadeH, ceilY, metal });
    return;
  }
  if (style === 'globe') {
    buildGlobe(k, { shadeH, ceilY, metal });
    return;
  }
  const color = typeof o.color === 'string' && o.color !== '' ? o.color : ENAMEL.forest;
  buildDome(k, { r: (o.w ?? 0.44) / 2, shadeH, ceilY, metal, color });
}

/**
 * Builds the ceiling-mounted pendant lamp and registers its warm downward lamp pool.
 * @param {PartKit} k
 * @param {RoomObject} o
 * @param {RoomData} [R]
 */
function build(k, o, R) {
  const style = resolveStyle(o.style);
  const metal = metalKey(o['metal']);
  const shadeH = resolveShadeHeight(style, o.h);
  const roomH = R?.size.h ?? 3.1;
  const ceilY = Math.max(shadeH + 0.15, roomH - (o.y ?? 2.25));

  buildShade(k, style, o, { shadeH, ceilY, metal });

  const lampOpt = typeof o.lamp === 'object' ? o.lamp : undefined;
  k.light({
    pos: [0, shadeH * 0.35, 0],
    dir: [0, -1, 0],
    color: lampOpt?.color ?? '#ffbe6e',
    range: lampOpt?.range ?? 3.8,
    intensity: lampOpt?.intensity ?? 1,
  });
}

registerPart(['pendantLamp'], build, { freestanding: meta.freestanding });

export { build, meta };
