// Freestanding gallery display plinth resting flush at y = 0 in travertine, carrara, terrazzo,
// plaster, or oak, with optional brass museum plaque and sculptural vase / arch / maquette topper.

import {
  GLAZE,
  P,
  THREE,
  bezier,
  fit,
  flute,
  lathe,
  makeCanvas,
  registerPart,
  release,
  smoothProfile,
} from 'room/api.js';

/** @typedef {Parameters<Parameters<typeof registerPart>[1]>[0]} PartKit */

const meta = { freestanding: true, mount: 'floor' };

/**
 * Resolves the pedestal material token key.
 * @param {string | undefined} raw
 * @returns {'travertine' | 'carrara' | 'terrazzo' | 'plaster' | 'oak'}
 */
function plinthMatKey(raw) {
  if (raw === 'carrara' || raw === 'terrazzo' || raw === 'plaster' || raw === 'oak') return raw;
  return 'travertine';
}

/**
 * Draws an engraved brass museum plaque label texture.
 * @param {string} text
 * @returns {THREE.CanvasTexture}
 */
function makePlaqueTexture(text) {
  const [w, h] = fit(256, 96);
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (ctx !== null) {
    ctx.fillStyle = '#d4a644';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#6c4f1c';
    ctx.lineWidth = 3;
    ctx.strokeRect(7, 7, w - 14, h - 14);
    ctx.fillStyle = '#2a2010';
    ctx.font = `bold ${Math.max(11, Math.round(h * 0.24))}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text.slice(0, 16).toUpperCase(), w / 2, h * 0.4);
    ctx.font = `${Math.max(9, Math.round(h * 0.17))}px monospace`;
    ctx.fillText('COLLECTION 01', w / 2, h * 0.7);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  release(tex);
  return tex;
}

/**
 * Builds a monumental fluted ceramic amphora with curved handles resting cleanly on `y = topY`.
 * @param {PartKit} k
 * @param {number} topY
 * @param {string} plinthMat
 */
function buildSculpturalVase(k, topY, plinthMat) {
  const glaze = plinthMat === 'plaster' || plinthMat === 'carrara' ? GLAZE.terracotta : GLAZE.cream;
  const profile = smoothProfile(
    [
      [0.001, 0],
      [0.068, 0],
      [0.074, 0.028],
      [0.118, 0.125],
      [0.112, 0.215],
      [0.056, 0.285],
      [0.048, 0.335],
      [0.064, 0.36],
      [0.048, 0.36],
      [0.04, 0.305],
    ],
    3,
  );
  const vaseGeo = flute(lathe(profile, 24), 16, 0.032, { yMin: 0.03, yMax: 0.25 });
  k.mesh(vaseGeo, {
    color: glaze,
    gloss: 0.38,
    shade: 0.94,
    pos: [0, topY, 0],
    part: 'vaseBody',
  });

  // Recessed dark interior opening disc inside the amphora neck.
  k.cyl(0.036, 0.036, 0.006, 16, {
    color: P.black,
    pos: [0, topY + 0.312, 0],
    part: 'vaseInner',
  });

  // Twin graceful loop handles.
  for (const sx of [-1, 1]) {
    const pts = bezier(
      new THREE.Vector3(sx * 0.052, topY + 0.31, 0),
      new THREE.Vector3(sx * 0.135, topY + 0.305, 0),
      new THREE.Vector3(sx * 0.155, topY + 0.215, 0),
      new THREE.Vector3(sx * 0.106, topY + 0.185, 0),
      12,
    );
    k.tube(pts, 0.009, 0.009, 8, {
      color: glaze,
      gloss: 0.38,
      part: `vaseHandle${sx > 0 ? 'R' : 'L'}`,
    });
  }
}

/**
 * Builds a sculptural carved architectural arch cradling a brushed brass sphere on `y = topY`.
 * @param {PartKit} k
 * @param {number} topY
 * @param {string} plinthMat
 */
function buildSculpturalArch(k, topY, plinthMat) {
  const archW = 0.25;
  const archH = 0.31;
  const archD = 0.088;
  const rim = 0.052;
  const hw = archW / 2;
  const springY = archH - hw;

  const outer = new THREE.Shape();
  outer.moveTo(-hw, 0);
  outer.lineTo(hw, 0);
  outer.lineTo(hw, springY);
  outer.absarc(0, springY, hw, 0, Math.PI, false);
  outer.lineTo(-hw, 0);

  const ihw = hw - rim;
  const hole = new THREE.Path();
  hole.moveTo(-ihw, 0.036);
  hole.lineTo(-ihw, springY);
  hole.absarc(0, springY, ihw, Math.PI, 0, true);
  hole.lineTo(ihw, 0.036);
  hole.lineTo(-ihw, 0.036);
  outer.holes.push(hole);

  const bevel = 0.004;
  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: archD - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 22,
  });
  geo.translate(0, 0, -archD / 2 + bevel);

  k.mesh(geo, {
    mat: plinthMat === 'plaster' ? 'ceramicBlack' : 'plaster',
    pos: [0, topY, 0],
    part: 'sculptureArch',
  });

  // Brushed brass orb resting cleanly on the arch's inner sill (`y = topY + 0.036 + r`).
  const orbR = 0.044;
  k.mesh(new THREE.SphereGeometry(orbR, 20, 14), {
    mat: 'brass',
    pos: [0, topY + 0.036 + orbR, 0],
    part: 'sculptureOrb',
  });
}

/**
 * Builds an architectural pavilion scale model (maquette) resting cleanly on `y = topY`.
 * @param {PartKit} k
 * @param {number} topY
 */
function buildArchitecturalMaquette(k, topY) {
  const baseH = 0.016;
  // Slim walnut presentation base.
  k.rounded(0.35, baseH, 0.31, 0.003, {
    mat: 'walnut',
    pos: [0, topY + baseH / 2, 0],
    part: 'maqBase',
  });

  const deckY = topY + baseH;
  // Stepped travertine site terrace (inset >= 0.02 m from walnut base).
  const terrH = 0.014;
  k.box(0.28, terrH, 0.23, {
    mat: 'travertine',
    pos: [-0.01, deckY + terrH / 2, 0.01],
    part: 'maqTerrace',
  });

  const floorY = deckY + terrH;
  // Main plaster pavilion volume on left half.
  const volH = 0.105;
  k.box(0.135, volH, 0.145, {
    mat: 'plaster',
    pos: [-0.055, floorY + volH / 2, -0.015],
    part: 'maqVolume',
  });

  // Recessed glazed atrium box on right half (stepped 8 mm shorter than roof & 10 mm inset).
  const glassH = 0.088;
  k.box(0.088, glassH, 0.11, {
    mat: 'glass',
    pos: [0.06, floorY + glassH / 2, -0.005],
    part: 'maqGlazing',
  });

  // Four miniature colonnade columns along the front veranda.
  for (let i = 0; i < 4; i++) {
    const cx = -0.105 + i * 0.066;
    k.cyl(0.0055, 0.0055, volH, 10, {
      mat: 'oak',
      pos: [cx, floorY + volH / 2, 0.095],
      part: `maqCol${i}`,
    });
  }

  // Cantilevered architectural roof slab spanning above volume & colonnade.
  const roofH = 0.014;
  k.rounded(0.27, roofH, 0.21, 0.002, {
    mat: 'oak',
    pos: [-0.005, floorY + volH + roofH / 2, 0.015],
    part: 'maqRoof',
  });

  // Sculptural miniature courtyard accent tree in brushed brass.
  k.cyl(0.0035, 0.0035, 0.042, 8, {
    mat: 'brass',
    pos: [0.115, deckY + 0.021, 0.082],
    part: 'maqTreeStem',
  });
  k.mesh(new THREE.SphereGeometry(0.022, 14, 10), {
    color: P.sageDeep,
    pos: [0.115, deckY + 0.052, 0.082],
    part: 'maqTreeCanopy',
  });
}

/**
 * Builds the freestanding gallery plinth pedestal, optional plaque, and top object.
 * @param {PartKit} k
 * @param {RoomObject} o
 * @param {RoomData} _R
 */
function build(k, o, _R) {
  const w = o.w ?? 0.48;
  const h = o.h ?? 1.05;
  const d = o.d ?? 0.48;
  const matKey = plinthMatKey(o.material);
  const rawTop = o['topObject'];
  const topObject =
    rawTop === 'arch' || rawTop === 'maquette' || rawTop === 'none' ? rawTop : 'vase';
  const showPlaque = o['plaque'] !== false;

  // Recessed shadow-gap toe-kick base resting dead flush at y = 0.
  const baseH = 0.04;
  k.box(w - 0.048, baseH, d - 0.048, {
    mat: 'ebony',
    pos: [0, baseH / 2, 0],
    part: 'toeKick',
  });

  // Monolithic gallery column body (`y = 0.040 .. h - 0.018`).
  const capH = 0.018;
  const colH = Math.max(0.2, h - baseH - capH);
  k.rounded(w, colH, d, 0.006, {
    mat: matKey,
    pos: [0, baseH + colH / 2, 0],
    part: 'column',
  });

  // Stepped display cap slab inset 7 mm on all four vertical faces (`y = h - 0.018 .. h`).
  k.rounded(w - 0.014, capH, d - 0.014, 0.003, {
    mat: matKey,
    pos: [0, h - capH / 2, 0],
    part: 'cap',
  });

  // Optional brushed brass museum plaque mounted proud on front face (`z = d/2 + 0.005 .. +0.011`).
  if (showPlaque) {
    const plaqueY = h - 0.14;
    const plaqueW = Math.min(0.15, w * 0.36);
    const plaqueH = 0.054;
    k.rounded(plaqueW, plaqueH, 0.006, 0.0015, {
      mat: 'brass',
      pos: [0, plaqueY, d / 2 + 0.008],
      part: 'plaquePlate',
    });
    const labelText = typeof o.label === 'string' && o.label !== '' ? o.label : 'STUDY NO. 01';
    k.decal(
      new THREE.PlaneGeometry(plaqueW - 0.008, plaqueH - 0.008),
      makePlaqueTexture(labelText),
      {
        pos: [0, plaqueY, d / 2 + 0.015],
        part: 'plaqueText',
      },
    );
  }

  // Sculptural gallery piece resting cleanly at `y = h`.
  if (topObject === 'vase') {
    buildSculpturalVase(k, h, matKey);
  } else if (topObject === 'arch') {
    buildSculpturalArch(k, h, matKey);
  } else if (topObject === 'maquette') {
    buildArchitecturalMaquette(k, h);
  }

  k.shadow(w * 0.96, d * 0.96);
}

registerPart(['plinth'], build, { freestanding: meta.freestanding });

export { build, meta };
