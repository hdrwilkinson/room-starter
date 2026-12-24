// Hinged architectural door (`panelled`, `arched`, `french`, `flush`) with architrave frame,
// `parts.leaf` swing pivot, brass/matte hardware, and optional engraved room nameplate plaque.

import { FRAME, P, THREE, fit, makeCanvas, registerPart, release } from 'room/api.js';

/**
 * @typedef {Parameters<typeof registerPart>[1]} PartBuilder
 * @typedef {Parameters<PartBuilder>[0]} PartKit
 */

const meta = { kinds: ['door'], mount: 'wall', freestanding: false };

/** @param {string | undefined} raw @returns {DoorStyle} */
function resolveStyle(raw) {
  return raw === 'arched' || raw === 'french' || raw === 'flush' ? raw : 'panelled';
}

/** @param {number} leafW @param {number} baseH @param {number} depth */
function archedLeafGeo(leafW, baseH, depth) {
  const r = leafW / 2;
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(leafW, 0);
  s.lineTo(leafW, baseH);
  s.absarc(r, baseH, r, 0, Math.PI, false);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 24 });
}

/** @param {number} outerR @param {number} innerR @param {number} depth */
function archFrameGeo(outerR, innerR, depth) {
  const s = new THREE.Shape();
  s.absarc(0, 0, outerR, 0, Math.PI, false);
  s.lineTo(-innerR, 0);
  s.absarc(0, 0, innerR, Math.PI, 0, true);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 24 });
}

/** @param {string} label */
function plaqueTexture(label) {
  const [cw, ch] = fit(256, 96);
  const canvas = makeCanvas(cw, ch);
  const ctx = canvas.getContext('2d');
  if (ctx !== null) {
    ctx.fillStyle = FRAME.mount;
    ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = FRAME.giltDeep;
    ctx.lineWidth = Math.max(2, cw * 0.016);
    const pad = Math.round(cw * 0.04);
    ctx.strokeRect(pad, pad, cw - pad * 2, ch - pad * 2);
    ctx.fillStyle = P.ebony;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.max(12, Math.round(ch * 0.34))}px Georgia, serif`;
    ctx.fillText(label.slice(0, 22).toUpperCase(), cw / 2, ch / 2 + 1, cw - pad * 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  release(tex);
  return tex;
}

/**
 * Builds the stationary frame, architrave casing, threshold, and dark reveal backing.
 * @param {PartKit} k
 * @param {{ style: DoorStyle, w: number, h: number, leafW: number, leafH: number, frameColor: string, hwMat: string }} cfg
 */
function buildFrame(k, { style, w, h, leafW, leafH, frameColor, hwMat }) {
  const jambT = 0.04;
  const jambD = 0.078;
  const f = { color: frameColor, gloss: 0.14, shade: 0.85 };

  k.box(leafW - 0.004, 0.01, 0.066, { mat: hwMat, pos: [0, 0.005, 0.042], part: 'threshold' });

  if (style === 'arched') {
    const outerR = w / 2;
    const innerR = leafW / 2;
    const springY = Math.max(1.2, h - outerR - 0.044);
    const revealBaseH = Math.max(1.1, springY - 0.01);
    // Arched reveal matching the curved doorway silhouette (zero black rectangular spandrel voids).
    k.mesh(archedLeafGeo(leafW, revealBaseH, 0.008), {
      color: '#1b1917',
      gloss: 0,
      shade: 0.5,
      pos: [-leafW / 2, 0.01, 0],
      part: 'reveal',
    });
    const trimInnerR = innerR + 0.01;
    const trimOuterR = outerR + 0.044;
    const trimW = trimOuterR - trimInnerR;
    const trimCenterX = (trimInnerR + trimOuterR) / 2;
    for (const s of [-1, 1]) {
      const t = s < 0 ? 'L' : 'R';
      const jx = s * (w / 2 - jambT / 2);
      k.box(jambT, springY, jambD, { ...f, pos: [jx, springY / 2, jambD / 2], part: `jamb${t}` });
      k.box(trimW, springY, 0.016, {
        ...f,
        pos: [s * trimCenterX, springY / 2, jambD + 0.008],
        part: `trim${t}`,
      });
    }
    k.mesh(archFrameGeo(outerR, innerR, jambD), { ...f, pos: [0, springY, 0], part: 'archJamb' });
    k.mesh(archFrameGeo(trimOuterR, trimInnerR, 0.016), {
      ...f,
      pos: [0, springY, jambD],
      part: 'archTrim',
    });
    return;
  }

  k.box(leafW, leafH, 0.008, {
    color: '#1b1917',
    gloss: 0,
    shade: 0.5,
    pos: [0, 0.01 + leafH / 2, 0.004],
    part: 'reveal',
  });

  const headH = 0.054;
  const sideH = h - headH;
  const trimW = 0.056;
  const trimD = 0.018;
  for (const s of [-1, 1]) {
    const t = s < 0 ? 'L' : 'R';
    k.box(jambT, sideH, jambD, {
      ...f,
      pos: [s * (w / 2 - jambT / 2), sideH / 2, jambD / 2],
      part: `jamb${t}`,
    });
    k.box(trimW, sideH, trimD, {
      ...f,
      pos: [s * (w / 2 + trimW / 2 - 0.012), sideH / 2, jambD + trimD / 2],
      part: `trim${t}`,
    });
  }
  k.box(w, headH, jambD, { ...f, pos: [0, h - headH / 2, jambD / 2], part: 'jambTop' });
  k.box(w + trimW * 2 - 0.024, headH, trimD + 0.004, {
    ...f,
    pos: [0, h - headH / 2, jambD + (trimD + 0.004) / 2],
    part: 'trimTop',
  });
}

/**
 * Adds a 4-panel timber door leaf with recessed core and proud rails/stiles inside `leaf`.
 * @param {PartKit} k
 * @param {THREE.Group} leaf
 * @param {{ leafW: number, leafH: number, y0: number, leafD: number, color: string }} cfg
 */
function buildPanelledLeaf(k, leaf, { leafW, leafH, y0, leafD, color }) {
  const stileW = 0.105;
  const midW = 0.08;
  const botH = 0.2;
  const midH = 0.13;
  const topH = 0.12;
  const inner = Math.max(0.2, leafW - stileW * 2);
  const spec = { parent: leaf, color, gloss: 0.18, shade: 0.95 };
  const cz = leafD / 2;

  k.box(inner - 0.004, leafH - botH - topH + 0.008, leafD - 0.014, {
    ...spec,
    shade: 0.85,
    pos: [leafW / 2, y0 + botH + (leafH - botH - topH) / 2, cz],
    part: 'core',
  });
  k.box(stileW, leafH, leafD, { ...spec, pos: [stileW / 2, y0 + leafH / 2, cz], part: 'stileL' });
  k.box(stileW, leafH, leafD, {
    ...spec,
    pos: [leafW - stileW / 2, y0 + leafH / 2, cz],
    part: 'stileR',
  });

  const lockY = y0 + leafH * 0.44;
  k.box(inner, botH, leafD, { ...spec, pos: [leafW / 2, y0 + botH / 2, cz], part: 'railBot' });
  k.box(inner, midH, leafD, { ...spec, pos: [leafW / 2, lockY, cz], part: 'railMid' });
  k.box(inner, topH, leafD, {
    ...spec,
    pos: [leafW / 2, y0 + leafH - topH / 2, cz],
    part: 'railTop',
  });

  const lowSpan = Math.max(0.1, lockY - midH / 2 - (y0 + botH));
  const hiSpan = Math.max(0.1, y0 + leafH - topH - (lockY + midH / 2));
  k.box(midW, lowSpan, leafD, {
    ...spec,
    pos: [leafW / 2, y0 + botH + lowSpan / 2, cz],
    part: 'muntinLow',
  });
  k.box(midW, hiSpan, leafD, {
    ...spec,
    pos: [leafW / 2, lockY + midH / 2 + hiSpan / 2, cz],
    part: 'muntinHi',
  });

  const pW = Math.max(0.06, (inner - midW) / 2 - 0.044);
  const xs = [stileW + (inner - midW) / 4, leafW - stileW - (inner - midW) / 4];
  const bands = [
    { y: y0 + botH + lowSpan / 2, h: Math.max(0.08, lowSpan - 0.05) },
    { y: lockY + midH / 2 + hiSpan / 2, h: Math.max(0.08, hiSpan - 0.05) },
  ];
  xs.forEach((px, xi) => {
    bands.forEach((b, bi) => {
      k.box(pW, b.h, 0.006, {
        ...spec,
        pos: [px, b.y, leafD - 0.004],
        part: `panel${xi}_${bi}`,
      });
    });
  });
}

/**
 * Adds a glazed French door leaf with lower kick panel and 2×3 glass panes inside `leaf`.
 * @param {PartKit} k
 * @param {THREE.Group} leaf
 * @param {{ leafW: number, leafH: number, y0: number, leafD: number, color: string }} cfg
 */
function buildFrenchLeaf(k, leaf, { leafW, leafH, y0, leafD, color }) {
  const stileW = 0.095;
  const kickH = 0.56;
  const topH = 0.1;
  const innerW = Math.max(0.2, leafW - stileW * 2);
  const glassH = Math.max(0.4, leafH - kickH - topH);
  const spec = { parent: leaf, color, gloss: 0.18, shade: 0.95 };
  const cz = leafD / 2;

  k.box(stileW, leafH, leafD, { ...spec, pos: [stileW / 2, y0 + leafH / 2, cz], part: 'stileL' });
  k.box(stileW, leafH, leafD, {
    ...spec,
    pos: [leafW - stileW / 2, y0 + leafH / 2, cz],
    part: 'stileR',
  });
  k.box(innerW, kickH, leafD, { ...spec, pos: [leafW / 2, y0 + kickH / 2, cz], part: 'kick' });
  k.box(innerW, topH, leafD, {
    ...spec,
    pos: [leafW / 2, y0 + leafH - topH / 2, cz],
    part: 'railTop',
  });
  k.box(innerW - 0.004, glassH - 0.004, 0.008, {
    parent: leaf,
    mat: 'glass',
    pos: [leafW / 2, y0 + kickH + glassH / 2, cz],
    part: 'glass',
  });
  k.box(0.022, glassH, 0.01, {
    ...spec,
    pos: [leafW / 2, y0 + kickH + glassH / 2, cz + 0.009],
    part: 'frVert',
  });
  for (let i = 1; i <= 2; i++) {
    k.box(innerW, 0.022, 0.008, {
      ...spec,
      pos: [leafW / 2, y0 + kickH + (glassH * i) / 3, cz + 0.018],
      part: `frHoriz${i}`,
    });
  }
}

/**
 * Dispatches door leaf geometry by style inside the `leaf` hinge pivot.
 * @param {PartKit} k
 * @param {THREE.Group} leaf
 * @param {{ style: DoorStyle, w: number, h: number, leafW: number, leafH: number, y0: number, leafD: number, color: string, hwMat: string }} cfg
 */
function buildLeafBody(k, leaf, cfg) {
  const { style, w, h, leafW, leafH, y0, leafD, color, hwMat } = cfg;
  if (style === 'panelled') {
    buildPanelledLeaf(k, leaf, { leafW, leafH, y0, leafD, color });
    return;
  }
  if (style === 'french') {
    buildFrenchLeaf(k, leaf, { leafW, leafH, y0, leafD, color });
    return;
  }
  if (style === 'arched') {
    const baseH = Math.max(1.1, h - w / 2 - 0.044 - y0);
    k.mesh(archedLeafGeo(leafW, baseH, leafD), {
      parent: leaf,
      color,
      gloss: 0.18,
      shade: 0.95,
      pos: [0, y0, 0],
      part: 'archLeaf',
    });
    k.rounded(leafW - 0.24, baseH * 0.52, 0.008, 0.003, {
      parent: leaf,
      color,
      gloss: 0.14,
      shade: 0.88,
      pos: [leafW / 2, y0 + baseH * 0.36, leafD + 0.005],
      part: 'archPanel',
    });
    return;
  }
  k.rounded(leafW - 0.004, leafH, leafD, 0.004, {
    parent: leaf,
    color,
    gloss: 0.16,
    shade: 0.92,
    pos: [leafW / 2, y0 + leafH / 2, leafD / 2],
    part: 'flushLeaf',
  });
  for (const frac of [0.22, 0.78]) {
    k.box(0.012, leafH - 0.16, 0.006, {
      parent: leaf,
      mat: hwMat,
      pos: [leafW * frac, y0 + leafH / 2, leafD + 0.004],
      part: frac < 0.5 ? 'inlayL' : 'inlayR',
    });
  }
}

/**
 * Adds lever handle, circular rose, keyhole escutcheon, hinges, and optional plaque onto `leaf`.
 * @param {PartKit} k
 * @param {THREE.Group} leaf
 * @param {{ leafW: number, leafH: number, y0: number, leafD: number, hwMat: string, plaqueText: string }} cfg
 */
function addHardwareAndPlaque(k, leaf, { leafW, leafH, y0, leafD, hwMat, plaqueText }) {
  const hx = leafW - 0.078;
  const hy = y0 + 0.99;
  const hw = { parent: leaf, mat: hwMat };

  k.cyl(0.027, 0.027, 0.008, 16, {
    ...hw,
    pos: [hx, hy, leafD + 0.005],
    rot: [Math.PI / 2, 0, 0],
    part: 'rose',
  });
  k.cyl(0.01, 0.01, 0.044, 12, {
    ...hw,
    pos: [hx, hy, leafD + 0.028],
    rot: [Math.PI / 2, 0, 0],
    part: 'stem',
  });
  k.rounded(0.12, 0.018, 0.016, 0.006, {
    ...hw,
    pos: [hx - 0.048, hy, leafD + 0.052],
    part: 'lever',
  });
  k.cyl(0.016, 0.016, 0.006, 14, {
    ...hw,
    pos: [hx, hy - 0.088, leafD + 0.004],
    rot: [Math.PI / 2, 0, 0],
    part: 'keyhole',
  });

  for (const fy of [0.24, 1.04, leafH - 0.24]) {
    k.cyl(0.008, 0.008, 0.068, 10, {
      ...hw,
      pos: [0.004, y0 + fy, leafD + 0.006],
      part: `hinge${Math.round(fy * 10)}`,
    });
  }
  if (plaqueText !== '') {
    const py = Math.min(y0 + leafH - 0.42, 1.52);
    k.rounded(0.22, 0.084, 0.008, 0.002, {
      ...hw,
      pos: [leafW / 2, py, leafD + 0.005],
      part: 'plaqueBase',
    });
    k.decal(new THREE.PlaneGeometry(0.196, 0.066), plaqueTexture(plaqueText), {
      parent: leaf,
      pos: [leafW / 2, py, leafD + 0.014],
      tag: 'flat',
      shade: 0.65,
      gloss: 0.12,
      part: 'plaqueFace',
    });
  }
}

/** @param {RoomObject} o */
function resolvePlaque(o) {
  const raw = o['plaque'];
  if (typeof raw === 'string') return raw.trim();
  if (raw === true && typeof o.label === 'string') return o.label.trim();
  return '';
}

/** @type {PartBuilder} */
function build(k, o) {
  const style = resolveStyle(o.style);
  const w = o.w ?? 0.96;
  const h = o.h ?? 2.12;
  const color = typeof o.color === 'string' && o.color !== '' ? o.color : P.racing;
  const frameColor =
    typeof o.frameColor === 'string' && o.frameColor !== '' ? o.frameColor : P.white;
  const hwMat =
    o['hardware'] === 'black' ? 'blackSteel' : o['hardware'] === 'chrome' ? 'chrome' : 'brass';
  const leafW = Math.max(0.55, w - 0.08);
  const y0 = 0.014;
  const leafH = Math.max(1.6, h - 0.058 - y0);
  const leafD = 0.04;

  buildFrame(k, { style, w, h, leafW, leafH: leafH + y0 - 0.01, frameColor, hwMat });
  const leaf = k.pivot('leaf', [-w / 2 + 0.04, 0, 0.03]);
  buildLeafBody(k, leaf, { style, w, h, leafW, leafH, y0, leafD, color, hwMat });
  addHardwareAndPlaque(k, leaf, { leafW, leafH, y0, leafD, hwMat, plaqueText: resolvePlaque(o) });
}

registerPart(meta.kinds, build, { freestanding: meta.freestanding, mount: meta.mount });

export { build, meta };
