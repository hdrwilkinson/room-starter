// Architectural wall window in four styles (`casement`, `crittall`, `arched`, `full-height`)
// with deep reveal surround, sill, shader-matched glazing bars, and procedural sky view.

import {
  P,
  SKY_VIEWS,
  THREE,
  WINDOW_BARS,
  artTexture,
  budget,
  registerPart,
  skyMaterial,
} from 'room/api.js';

/**
 * @typedef {Parameters<typeof registerPart>[1]} PartBuilder
 * @typedef {Parameters<PartBuilder>[0]} PartKit
 */

const meta = {
  kinds: ['window'],
  mount: 'wall',
  freestanding: false,
};

/**
 * Resolves a valid `WindowStyle` key matching `WINDOW_BARS`.
 * @param {string | undefined} raw
 * @returns {keyof typeof WINDOW_BARS}
 */
function resolveStyle(raw) {
  if (raw === 'crittall' || raw === 'arched' || raw === 'full-height') return raw;
  return 'casement';
}

/**
 * Resolves a valid `SkyView` key matching `SKY_VIEWS`.
 * @param {string | undefined} raw
 * @returns {keyof typeof SKY_VIEWS}
 */
function resolveView(raw) {
  if (
    raw === 'skyline' ||
    raw === 'city' ||
    raw === 'garden' ||
    raw === 'coastal' ||
    raw === 'hills' ||
    raw === 'image'
  ) {
    return raw;
  }
  return 'city';
}

/**
 * Builds an arched ShapeGeometry for the arched window sky pane with 0..1 UVs.
 * @param {number} innerW
 * @param {number} baseH
 * @param {number} archR
 * @returns {THREE.ShapeGeometry}
 */
function archedPaneGeo(innerW, baseH, archR) {
  const hw = innerW / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, baseH);
  shape.absarc(0, baseH, archR, 0, Math.PI, false);
  shape.lineTo(-hw, 0);
  const geo = new THREE.ShapeGeometry(shape, 28);
  const pos = geo.attributes['position'];
  const totalH = Math.max(1e-4, baseH + archR);
  if (pos instanceof THREE.BufferAttribute) {
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = (pos.getX(i) + hw) / Math.max(1e-4, innerW);
      uv[i * 2 + 1] = pos.getY(i) / totalH;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  return geo;
}

/**
 * Extruded semicircular arch frame ring spanning `z = 0..depth`.
 * @param {number} outerR
 * @param {number} innerR
 * @param {number} depth
 * @returns {THREE.ExtrudeGeometry}
 */
function archRingGeo(outerR, innerR, depth) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, 0, Math.PI, false);
  shape.lineTo(-innerR, 0);
  shape.absarc(0, 0, innerR, Math.PI, 0, true);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 28,
  });
}

/**
 * Adds casement glazing bars (2 mullions at ±w/6, 1 proud transom at 0.72 h, brass catch).
 * @param {PartKit} k
 * @param {{ w: number, h: number, innerW: number, innerH: number, yBot: number, color: string, barMat: { color: string, gloss: number, shade: number, metal: number } }} cfg
 */
function addCasementBars(k, { w, h, innerW, innerH, yBot, barMat }) {
  const barW = 0.028;
  const mulX = w / 6;
  const maxX = innerW / 2 - barW;
  const xOff = Math.min(mulX, maxX);
  for (const side of [-1, 1]) {
    k.box(barW, innerH, 0.024, {
      ...barMat,
      pos: [side * xOff, yBot + innerH / 2, 0.032],
      part: side < 0 ? 'mullionL' : 'mullionR',
    });
  }
  const transomY = Math.min(yBot + innerH - 0.12, Math.max(yBot + 0.18, h * 0.72));
  k.box(innerW, 0.036, 0.026, {
    ...barMat,
    pos: [0, transomY, 0.039],
    part: 'transom',
  });
  k.rounded(0.016, 0.068, 0.022, 0.004, {
    mat: 'brass',
    pos: [xOff - 0.018, yBot + (transomY - yBot) * 0.45, 0.056],
    part: 'latch',
  });
}

/**
 * Adds Crittall 3×4 slim steel grid bars (vertical and horizontal stepped apart by 5 mm in Z).
 * @param {PartKit} k
 * @param {{ innerW: number, innerH: number, yBot: number, barMat: { color: string, gloss: number, shade: number, metal: number } }} cfg
 */
function addCrittallBars(k, { innerW, innerH, yBot, barMat }) {
  const barT = 0.018;
  for (let i = 1; i <= 2; i++) {
    const x = -innerW / 2 + (innerW * i) / 3;
    k.box(barT, innerH, 0.018, {
      ...barMat,
      pos: [x, yBot + innerH / 2, 0.028],
      part: `cVert${i}`,
    });
  }
  for (let j = 1; j <= 3; j++) {
    const y = yBot + (innerH * j) / 4;
    k.box(innerW, barT, 0.018, {
      ...barMat,
      pos: [0, y, 0.034],
      part: `cHoriz${j}`,
    });
  }
}

/**
 * Adds arched window mullions (center vertical + spring-line transom + radial fanlight ribs).
 * @param {PartKit} k
 * @param {{ innerW: number, baseH: number, archR: number, yBot: number, barMat: { color: string, gloss: number, shade: number, metal: number } }} cfg
 */
function addArchedBars(k, { innerW, baseH, archR, yBot, barMat }) {
  const springY = yBot + baseH;
  const totalInnerH = baseH + archR;
  k.box(0.026, totalInnerH, 0.022, {
    ...barMat,
    pos: [0, yBot + totalInnerH / 2, 0.031],
    part: 'archMullion',
  });
  k.box(innerW, 0.03, 0.024, {
    ...barMat,
    pos: [0, springY, 0.038],
    part: 'archTransom',
  });
  const startR = 0.032;
  const ribLen = Math.max(0.05, archR - startR - 0.02);
  const midR = startR + ribLen * 0.5;
  for (const ang of [Math.PI / 4, (3 * Math.PI) / 4]) {
    k.box(0.016, ribLen, 0.016, {
      ...barMat,
      pos: [Math.cos(ang) * midR, springY + Math.sin(ang) * midR, 0.024],
      rot: [0, 0, ang - Math.PI / 2],
      part: ang < Math.PI / 2 ? 'fanRibR' : 'fanRibL',
    });
  }
}

/**
 * Adds rectangular reveal surround, projecting sill, and optional outer architrave trim.
 * @param {PartKit} k
 * @param {{ style: keyof typeof WINDOW_BARS, w: number, h: number, frameT: number, frameD: number, sillH: number, apronH: number, frameMat: { color: string, gloss: number, shade: number, metal: number } }} cfg
 */
function addRectSurround(k, cfg) {
  const { style, w, h, frameT, frameD, sillH, apronH, frameMat } = cfg;
  const sillTop = apronH + sillH;
  const jambH = Math.max(0.1, h - sillTop);
  const innerW = Math.max(0.2, w - 2 * frameT);

  if (apronH > 0) {
    k.box(w - 0.04, apronH, frameD + 0.02, {
      ...frameMat,
      pos: [0, apronH / 2, (frameD + 0.02) / 2],
      part: 'apron',
    });
  }
  const sillW = style === 'full-height' ? w : w + 0.08;
  const sillD = style === 'full-height' ? frameD + 0.014 : frameD + 0.052;
  k.rounded(sillW, sillH, sillD, 0.005, {
    ...frameMat,
    pos: [0, apronH + sillH / 2, sillD / 2],
    part: 'sill',
  });
  k.box(frameT, jambH, frameD, {
    ...frameMat,
    pos: [-w / 2 + frameT / 2, sillTop + jambH / 2, frameD / 2],
    part: 'jambL',
  });
  k.box(frameT, jambH, frameD, {
    ...frameMat,
    pos: [w / 2 - frameT / 2, sillTop + jambH / 2, frameD / 2],
    part: 'jambR',
  });
  k.box(innerW, frameT, frameD, {
    ...frameMat,
    pos: [0, h - frameT / 2, frameD / 2],
    part: 'head',
  });
  if (style === 'casement') {
    const trimW = 0.042;
    const trimD = 0.016;
    const trimZ = frameD + trimD / 2;
    const trimSideH = Math.max(0.1, jambH - trimW);
    k.box(trimW, trimSideH, trimD, {
      ...frameMat,
      pos: [-w / 2 - trimW / 2 + 0.012, sillTop + trimSideH / 2, trimZ],
      part: 'trimL',
    });
    k.box(trimW, trimSideH, trimD, {
      ...frameMat,
      pos: [w / 2 + trimW / 2 - 0.012, sillTop + trimSideH / 2, trimZ],
      part: 'trimR',
    });
    k.box(w + trimW * 2 - 0.024, trimW, trimD, {
      ...frameMat,
      pos: [0, h - trimW / 2, trimZ],
      part: 'trimTop',
    });
  }
}

/**
 * Builds the arched window reveal, semicircular arch head, arched sky pane, and fanlight bars.
 * @param {PartKit} k
 * @param {{ w: number, h: number, frameT: number, frameD: number, apronH: number, sillH: number, innerW: number, frameMat: { color: string, gloss: number, shade: number, metal: number }, skyMat: THREE.ShaderMaterial }} cfg
 */
function buildArchedWindow(k, cfg) {
  const { w, h, frameT, frameD, apronH, sillH, innerW, frameMat, skyMat } = cfg;
  const sillTop = apronH + sillH;
  const outerR = w / 2;
  const innerR = innerW / 2;
  const springY = Math.max(sillTop + 0.18, h - outerR);
  const baseH = Math.max(0.18, springY - sillTop);

  k.box(w - 0.04, apronH, frameD + 0.02, {
    ...frameMat,
    pos: [0, apronH / 2, (frameD + 0.02) / 2],
    part: 'apron',
  });
  k.rounded(w + 0.08, sillH, frameD + 0.052, 0.005, {
    ...frameMat,
    pos: [0, apronH + sillH / 2, (frameD + 0.052) / 2],
    part: 'sill',
  });
  k.box(frameT, baseH, frameD, {
    ...frameMat,
    pos: [-w / 2 + frameT / 2, sillTop + baseH / 2, frameD / 2],
    part: 'jambL',
  });
  k.box(frameT, baseH, frameD, {
    ...frameMat,
    pos: [w / 2 - frameT / 2, sillTop + baseH / 2, frameD / 2],
    part: 'jambR',
  });
  k.mesh(archRingGeo(outerR, innerR, frameD), {
    ...frameMat,
    pos: [0, springY, 0],
    part: 'archHead',
  });
  k.mesh(archedPaneGeo(innerW, baseH, innerR), {
    material: skyMat,
    pos: [0, sillTop, 0.012],
    tag: 'flat',
    part: 'sky',
  });
  addArchedBars(k, { innerW, baseH, archR: innerR, yBot: sillTop, barMat: frameMat });
}

/**
 * Resolves frame dimensions and material properties for a window style.
 * @param {keyof typeof WINDOW_BARS} style
 * @param {RoomObject} o
 */
function frameConfig(style, o) {
  const isSteel = style === 'crittall';
  const isFull = style === 'full-height';
  const frameColor =
    typeof o.frameColor === 'string' && o.frameColor !== ''
      ? o.frameColor
      : isSteel
        ? P.black
        : P.white;
  return {
    frameMat: {
      color: frameColor,
      gloss: isSteel ? 0.3 : 0.14,
      shade: 0.9,
      metal: isSteel ? 0.35 : 0,
    },
    frameColor,
    frameT: isSteel ? 0.042 : isFull ? 0.048 : 0.058,
    frameD: isSteel ? 0.064 : 0.084,
    apronH: isFull ? 0 : 0.014,
    sillH: isFull ? 0.026 : 0.032,
  };
}

/** @type {PartBuilder} */
function build(k, o) {
  const style = resolveStyle(o.style);
  const view = resolveView(o.view);
  void WINDOW_BARS[style];
  void SKY_VIEWS[view];

  const w = o.w ?? 1.25;
  const h = o.h ?? (style === 'full-height' ? 2.1 : 1.45);
  const { frameMat, frameColor, frameT, frameD, apronH, sillH } = frameConfig(style, o);
  const sillTop = apronH + sillH;
  const innerW = Math.max(0.2, w - 2 * frameT);

  const skyTex =
    view === 'image' && typeof o.skyImg === 'string' && o.skyImg !== ''
      ? artTexture(o.skyImg, { small: budget.name !== 'full' })
      : null;
  const skyMat = skyMaterial({ view, skyTex });

  if (style === 'arched') {
    buildArchedWindow(k, { w, h, frameT, frameD, apronH, sillH, innerW, frameMat, skyMat });
    return;
  }

  addRectSurround(k, { style, w, h, frameT, frameD, sillH, apronH, frameMat });

  const innerH = Math.max(0.2, h - sillTop - frameT);
  k.mesh(new THREE.PlaneGeometry(innerW, innerH), {
    material: skyMat,
    pos: [0, sillTop + innerH / 2, 0.012],
    tag: 'flat',
    part: 'sky',
  });

  if (style === 'casement') {
    addCasementBars(k, {
      w,
      h,
      innerW,
      innerH,
      yBot: sillTop,
      color: frameColor,
      barMat: frameMat,
    });
  } else if (style === 'crittall') {
    addCrittallBars(k, { innerW, innerH, yBot: sillTop, barMat: frameMat });
  } else {
    k.box(0.03, innerH, 0.03, {
      ...frameMat,
      pos: [0, sillTop + innerH / 2, 0.036],
      part: 'centerMullion',
    });
  }
}

registerPart(meta.kinds, build, { freestanding: meta.freestanding, mount: meta.mount });

export { build, meta };
