// Sculpted 360-degree potted plant: custom lathed/fluted planter resting on y = 0 + soil disc
// paired with `buildPlant(k, ...)` foliage using `radial: o.radial !== false`.

import {
  GLAZE,
  GREEN,
  THREE,
  buildPlant,
  flute,
  lathe,
  registerPart,
  smoothProfile,
} from 'room/api.js';

/**
 * @typedef {Parameters<typeof registerPart>[1]} PartBuilder
 * @typedef {Parameters<PartBuilder>[0]} PartKit
 * @typedef {'monstera' | 'fiddle' | 'rubber' | 'olive' | 'palm' | 'pothos' | 'snake'} PlantSpecies
 * @typedef {'terracotta' | 'ceramic' | 'stone' | 'charcoal'} PotStyle
 */

const meta = {
  kinds: ['plant'],
  mount: 'floor',
  freestanding: true,
};

const RUBBER_GREENS = ['#21412a', '#2b4d33', '#365838', '#463834'];
const OLIVE_GREENS = ['#637c54', '#728c62', '#526b46', '#839970'];

/**
 * @param {string | undefined} raw
 * @returns {PlantSpecies}
 */
function resolveSpecies(raw) {
  if (
    raw === 'fiddle' ||
    raw === 'rubber' ||
    raw === 'olive' ||
    raw === 'palm' ||
    raw === 'pothos' ||
    raw === 'snake'
  ) {
    return raw;
  }
  return 'monstera';
}

/**
 * @param {string | undefined} raw
 * @returns {PotStyle}
 */
function resolvePot(raw) {
  if (raw === 'ceramic' || raw === 'stone' || raw === 'charcoal') return raw;
  return 'terracotta';
}

/**
 * Builds the custom planter pot (with saucer or fluted belly) strictly resting on `y = 0`.
 * @param {PartKit} k
 * @param {PotStyle} pot
 * @param {number} potR
 * @param {number} potH
 * @param {string | undefined} customColor
 * @returns {THREE.Mesh}
 */
function buildPlanter(k, pot, potR, potH, customColor) {
  if (pot === 'terracotta') {
    const saucerH = 0.026;
    const saucerGeo = lathe(
      [
        [0, 0],
        [potR * 0.86, 0],
        null,
        [potR * 0.86, 0],
        [potR * 1.04, saucerH],
        [potR * 0.96, saucerH],
        null,
        [potR * 0.96, saucerH],
        [potR * 0.82, 0.008],
        [0, 0.008],
      ],
      24,
    );
    k.mesh(saucerGeo, {
      mat: 'terracottaDark',
      ...(customColor !== undefined ? { color: customColor } : {}),
      part: 'saucer',
    });

    const y0 = 0.01;
    const potGeo = lathe(
      [
        [0, y0],
        [potR * 0.74, y0],
        null,
        [potR * 0.74, y0],
        [potR * 0.94, potH * 0.82],
        [potR * 1.04, potH * 0.84],
        [potR * 1.04, potH],
        null,
        [potR * 1.04, potH],
        [potR * 0.88, potH],
        [potR * 0.84, potH * 0.82],
      ],
      24,
    );
    return k.mesh(potGeo, {
      mat: 'terracotta',
      ...(customColor !== undefined ? { color: customColor } : {}),
      part: 'pot',
    });
  }

  if (pot === 'ceramic') {
    const belly = smoothProfile(
      [
        [potR * 0.76, 0.014],
        [potR * 1.02, potH * 0.34],
        [potR * 1.06, potH * 0.68],
        [potR * 0.98, potH * 0.94],
      ],
      4,
    );
    const potGeo = lathe(
      [
        [0, 0],
        [potR * 0.74, 0],
        null,
        [potR * 0.74, 0],
        ...belly,
        [potR * 0.96, potH],
        null,
        [potR * 0.96, potH],
        [potR * 0.86, potH],
        [potR * 0.84, potH * 0.82],
      ],
      32,
    );
    flute(potGeo, 22, 0.032, { yMin: 0.025, yMax: potH * 0.9 });
    return k.mesh(potGeo, {
      mat: 'ceramic',
      color: customColor ?? GLAZE.cream,
      part: 'pot',
    });
  }

  if (pot === 'stone') {
    const potGeo = lathe(
      [
        [0, 0],
        [potR * 0.8, 0],
        null,
        [potR * 0.8, 0],
        [potR * 0.8, 0.018],
        null,
        [potR * 0.8, 0.018],
        [potR * 0.98, 0.032],
        [potR * 1.01, potH * 0.55],
        [potR * 0.98, potH],
        null,
        [potR * 0.98, potH],
        [potR * 0.86, potH],
        [potR * 0.85, potH * 0.82],
      ],
      26,
    );
    return k.mesh(potGeo, {
      mat: 'travertine',
      ...(customColor !== undefined ? { color: customColor } : {}),
      part: 'pot',
    });
  }

  // Charcoal architectural planter with subtle brass rim band.
  const potGeo = lathe(
    [
      [0, 0],
      [potR * 0.78, 0],
      null,
      [potR * 0.78, 0],
      [potR * 0.96, potH * 0.92],
      [potR * 0.96, potH],
      null,
      [potR * 0.96, potH],
      [potR * 0.86, potH],
      [potR * 0.84, potH * 0.82],
    ],
    24,
  );
  const mesh = k.mesh(potGeo, {
    mat: 'ceramicBlack',
    ...(customColor !== undefined ? { color: customColor } : {}),
    part: 'pot',
  });
  k.lathe(
    [
      [potR * 0.968, potH * 0.86],
      [potR * 0.99, potH * 0.86],
      [potR * 0.99, potH * 0.91],
      [potR * 0.968, potH * 0.91],
    ],
    24,
    { mat: 'brass', part: 'rimBand' },
  );
  return mesh;
}

/**
 * Selects cel leaf colour per species so rubber and olive have distinct botanical palettes.
 * @param {PlantSpecies} species
 * @param {string} fallback
 * @param {number} unit
 * @returns {string}
 */
function pickLeafColor(species, fallback, unit) {
  if (species === 'rubber') return RUBBER_GREENS[unit % RUBBER_GREENS.length] ?? fallback;
  if (species === 'olive') return OLIVE_GREENS[unit % OLIVE_GREENS.length] ?? fallback;
  return fallback;
}

/** @type {PartBuilder} */
function build(k, o) {
  const species = resolveSpecies(o.species);
  const pot = resolvePot(o.pot);
  const radial = o.radial !== false;
  const h = o.h ?? 1.05;
  const w = o.w ?? 0.52;
  const potH = Math.min(0.32, h * 0.32);
  const potR = Math.min(0.18, w * 0.3);
  const customColor = typeof o.color === 'string' && o.color !== '' ? o.color : undefined;

  const potMesh = buildPlanter(k, pot, potR, potH, customColor);

  // Recessed soil mound cleanly inside inner rim.
  const soilGeo = new THREE.CylinderGeometry(potR * 0.83, potR * 0.82, 0.022, 20);
  soilGeo.translate(0, potH * 0.86, 0);
  k.mesh(soilGeo, { mat: 'soil', part: 'soil' });

  // Delegate stems and 360-degree cel foliage to `buildPlant`, skipping its built-in pot/soil.
  /** @type {Parameters<typeof buildPlant>[0]} */
  const foliageKit = {
    mesh: (geo, spec) => {
      if (spec['part'] === 'pot' || spec['part'] === 'soil') {
        geo.dispose();
        return potMesh;
      }
      const color = typeof spec['color'] === 'string' ? spec['color'] : GREEN.stem;
      const part = typeof spec['part'] === 'string' ? spec['part'] : 'stem';
      const tag = typeof spec['tag'] === 'string' ? spec['tag'] : undefined;
      return k.mesh(geo, { color, part, ...(tag !== undefined ? { tag } : {}) });
    },
    leaf: (geo, mat, col, unit) => k.leaf(geo, mat, pickLeafColor(species, col, unit), unit),
  };

  /** @type {RoomObject} */
  const plantObj = {
    ...o,
    w,
    h,
    radial,
    species: species === 'rubber' ? 'fiddle' : species,
  };
  buildPlant(foliageKit, plantObj, { radial });
  k.shadow(potR * 2.6, potR * 2.6, [0, 0.002, 0]);
}

registerPart(meta.kinds, build, { freestanding: meta.freestanding, mount: meta.mount });

export { build, meta };
