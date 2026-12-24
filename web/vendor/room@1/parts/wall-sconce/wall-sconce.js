// Wall-mounted architectural sconce (z >= 0 into +z): brass or plaster backplate at z = 0..0.02,
// curved brass arm, warm glowing globe / pleated / cylinder diffuser, and warm light pool.

import { THREE, bezier, flute, lathe, registerPart, smoothProfile } from 'room/api.js';

/** @typedef {Parameters<Parameters<typeof registerPart>[1]>[0]} PartKit */

const meta = { freestanding: false, mount: 'wall' };

/**
 * Resolves the backplate material token key.
 * @param {unknown} raw
 * @returns {'brass' | 'plaster' | 'blackSteel'}
 */
function finishMatKey(raw) {
  if (raw === 'plaster') return 'plaster';
  if (raw === 'black') return 'blackSteel';
  return 'brass';
}

/**
 * Adds a round bevelled wall backplate at `z = 0..0.018` plus mounting stem collar.
 * @param {PartKit} k
 * @param {number} plateY
 * @param {string} plateMat
 * @param {string} armMat
 */
function buildRoundBackplate(k, plateY, plateMat, armMat) {
  const plateD = 0.018;
  k.cyl(0.052, 0.056, plateD, 24, {
    mat: plateMat,
    pos: [0, plateY, plateD / 2],
    rot: [Math.PI / 2, 0, 0],
    part: 'backplate',
  });
  // Stepped collar projecting forward from the backplate face.
  const collarD = 0.016;
  k.cyl(0.014, 0.018, collarD, 16, {
    mat: armMat,
    pos: [0, plateY, plateD + collarD / 2],
    rot: [Math.PI / 2, 0, 0],
    part: 'collar',
  });
}

/**
 * Builds the opal glass globe wall sconce with curved brass swan-neck arm.
 * @param {PartKit} k
 * @param {{ plateMat: string, armMat: string }} cfg
 * @returns {{ glowY: number, glowZ: number }}
 */
function buildGlobeSconce(k, { plateMat, armMat }) {
  const plateY = 0.11;
  buildRoundBackplate(k, plateY, plateMat, armMat);

  // Curved brass arm sweeping forward and upward from the collar to the globe gallery.
  const armPts = bezier(
    new THREE.Vector3(0, plateY, 0.03),
    new THREE.Vector3(0, plateY - 0.015, 0.125),
    new THREE.Vector3(0, plateY + 0.025, 0.14),
    new THREE.Vector3(0, 0.18, 0.14),
    14,
  );
  k.tube(armPts, 0.0075, 0.0075, 10, {
    mat: armMat,
    part: 'arm',
  });

  // Brass gallery cup cradling the opal globe.
  k.cyl(0.032, 0.018, 0.028, 18, {
    mat: armMat,
    pos: [0, 0.186, 0.14],
    part: 'gallery',
  });

  // Glowing frosted opal glass globe (`z = 0.066 .. 0.214`, safely >= 0).
  const globeR = 0.074;
  const globeY = 0.258;
  const globeZ = 0.14;
  k.mesh(new THREE.SphereGeometry(globeR, 22, 16), {
    color: '#fff3d6',
    glow: true,
    shade: 0.28,
    gloss: 0.5,
    pos: [0, globeY, globeZ],
    part: 'globe',
  });

  return { glowY: globeY, glowZ: globeZ };
}

/**
 * Builds the pleated fabric shade sconce with curved brass arm and scalloped flutes.
 * @param {PartKit} k
 * @param {{ plateMat: string, armMat: string }} cfg
 * @returns {{ glowY: number, glowZ: number }}
 */
function buildPleatedSconce(k, { plateMat, armMat }) {
  const plateY = 0.1;
  buildRoundBackplate(k, plateY, plateMat, armMat);

  const armZ = 0.135;
  const armPts = bezier(
    new THREE.Vector3(0, plateY, 0.03),
    new THREE.Vector3(0, plateY - 0.01, 0.115),
    new THREE.Vector3(0, plateY + 0.035, armZ),
    new THREE.Vector3(0, 0.21, armZ),
    14,
  );
  k.tube(armPts, 0.007, 0.007, 10, {
    mat: armMat,
    part: 'arm',
  });

  // Brass candle socket stem inside the shade.
  k.cyl(0.012, 0.015, 0.05, 14, {
    mat: armMat,
    pos: [0, 0.2, armZ],
    part: 'socket',
  });

  // Flared accordion-pleated warm linen shade (`z_min = 0.043 >= 0`).
  const shadeBotY = 0.175;
  const shadeH = 0.155;
  const shadeProfile = smoothProfile(
    [
      [0.092, 0],
      [0.082, shadeH * 0.35],
      [0.066, shadeH * 0.72],
      [0.048, shadeH],
    ],
    4,
  );
  const pleatedGeo = flute(lathe(shadeProfile, 44), 22, 0.055);
  k.mesh(pleatedGeo, {
    color: '#faebd0',
    glow: true,
    shade: 0.42,
    gloss: 0.04,
    pos: [0, shadeBotY, armZ],
    side: THREE.DoubleSide,
    part: 'pleatedShade',
  });

  // Central brass shade riser + 3 spider spokes joining socket cleanly to shade & top finial.
  const topY = shadeBotY + shadeH;
  const riserH = topY + 0.008 - 0.2;
  k.cyl(0.005, 0.005, riserH, 10, {
    mat: armMat,
    pos: [0, 0.2 + riserH / 2, armZ],
    part: 'shadeRiser',
  });
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2;
    k.box(0.052, 0.004, 0.004, {
      mat: armMat,
      pos: [Math.cos(ang) * 0.025, topY - 0.012, armZ + Math.sin(ang) * 0.025],
      rot: [0, -ang, 0],
      part: `spider${i}`,
    });
  }

  // Delicate brass top collar finial ring seated cleanly atop the shade riser.
  k.cyl(0.014, 0.022, 0.018, 14, {
    mat: armMat,
    pos: [0, topY + 0.007, armZ],
    part: 'finial',
  });

  return { glowY: shadeBotY + shadeH * 0.45, glowZ: armZ };
}

/**
 * Builds an architectural cylindrical wall sconce with brass standoffs and glowing opal tube.
 * @param {PartKit} k
 * @param {{ plateMat: string, armMat: string }} cfg
 * @returns {{ glowY: number, glowZ: number }}
 */
function buildCylinderSconce(k, { plateMat, armMat }) {
  // Architectural rectangular backplate at z = 0..0.018.
  k.rounded(0.088, 0.25, 0.018, 0.004, {
    mat: plateMat,
    pos: [0, 0.17, 0.009],
    part: 'backplate',
  });

  const tubeZ = 0.092;
  // Twin curved/horizontal brass standoffs linking backplate to cylinder caps.
  for (const [idx, sy] of [
    ['Bot', 0.055],
    ['Top', 0.285],
  ]) {
    if (typeof sy !== 'number' || typeof idx !== 'string') continue;
    k.cyl(0.0065, 0.0065, tubeZ - 0.018, 10, {
      mat: armMat,
      pos: [0, sy, 0.018 + (tubeZ - 0.018) / 2],
      rot: [Math.PI / 2, 0, 0],
      part: `standoff${idx}`,
    });
  }

  // Brass bottom & top end caps framing the glowing opal cylinder.
  k.cyl(0.044, 0.044, 0.024, 20, {
    mat: armMat,
    pos: [0, 0.048, tubeZ],
    part: 'capBot',
  });
  k.cyl(0.044, 0.044, 0.024, 20, {
    mat: armMat,
    pos: [0, 0.292, tubeZ],
    part: 'capTop',
  });

  // Glowing frosted opal glass cylinder (slightly slimmer radius than caps for crisp cel silhouette).
  k.cyl(0.039, 0.039, 0.22, 24, {
    color: '#fff1d2',
    glow: true,
    shade: 0.3,
    gloss: 0.45,
    pos: [0, 0.17, tubeZ],
    part: 'opalCylinder',
  });

  return { glowY: 0.17, glowZ: tubeZ + 0.02 };
}

/**
 * Builds the wall-mounted sconce and emits its warm directional wall-wash light pool.
 * @param {PartKit} k
 * @param {RoomObject} o
 * @param {RoomData} _R
 */
function build(k, o, _R) {
  const style = o.style === 'pleated' || o.style === 'cylinder' ? o.style : 'globe';
  const plateMat = finishMatKey(o['finish']);
  const armMat = plateMat === 'blackSteel' ? 'blackSteel' : 'brass';

  const anchor =
    style === 'pleated'
      ? buildPleatedSconce(k, { plateMat, armMat })
      : style === 'cylinder'
        ? buildCylinderSconce(k, { plateMat, armMat })
        : buildGlobeSconce(k, { plateMat, armMat });

  const lampOpt = typeof o.lamp === 'object' ? o.lamp : undefined;
  k.light({
    pos: [0, anchor.glowY, anchor.glowZ],
    dir: [0, -0.35, 0.94],
    color: lampOpt?.color ?? '#ffc072',
    range: lampOpt?.range ?? 2.8,
    intensity: lampOpt?.intensity ?? 0.9,
  });
}

registerPart(['wallSconce'], build, { freestanding: meta.freestanding });

export { build, meta };
