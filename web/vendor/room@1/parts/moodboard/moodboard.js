// Architectural moodboard (z >= 0 into +z): cork/linen/plaster backing, hollow outer frame,
// pinned inspiration images/sketches, masking tape corners, and tactile raised swatch tiles.
// Every parallel layer is stepped forward >= 0.005 m so zero coplanar z-fighting occurs.

import {
  FABRIC,
  MAT,
  P,
  THREE,
  artTexture,
  fit,
  makeCanvas,
  registerPart,
  release,
  rng,
} from 'room/api.js';

/** @typedef {Parameters<Parameters<typeof registerPart>[1]>[0]} PartKit */
/** @typedef {{ img?: string, color?: string, focus?: string, caption?: string }} PinItem */
/** @typedef {(ctx: CanvasRenderingContext2D, w: number, h: number) => void} SketchPainter */

const meta = { freestanding: false, mount: 'wall' };

/** @type {ShowcaseSwatch[]} */
const DEFAULT_SWATCHES = [
  { name: 'TRAVERTINE', color: '#e6dcc8', finish: 'stone' },
  { name: 'BOUCLE', color: '#ede6d8', finish: 'fabric' },
  { name: 'SMOKED OAK', color: '#8a5232', finish: 'wood' },
  { name: 'SAGE VELVET', color: '#6f8b5b', finish: 'fabric' },
  { name: 'AGED BRASS', color: '#d9a93a', finish: 'metal' },
];

/**
 * Resolves frame material token key.
 * @param {string | undefined} raw
 * @returns {'oak' | 'walnut' | 'brass' | 'blackSteel'}
 */
function frameMatKey(raw) {
  if (raw === 'walnut') return 'walnut';
  if (raw === 'brass') return 'brass';
  if (raw === 'black') return 'blackSteel';
  return 'oak';
}

/**
 * Builds a single hollow extruded rectangular outer frame spanning `z = 0 .. depth`.
 * @param {number} w @param {number} h @param {number} border @param {number} depth
 */
function makeHollowFrame(w, h, border, depth) {
  const outer = new THREE.Shape([
    new THREE.Vector2(-w / 2, 0),
    new THREE.Vector2(w / 2, 0),
    new THREE.Vector2(w / 2, h),
    new THREE.Vector2(-w / 2, h),
  ]);
  const iw = w - border * 2;
  outer.holes.push(
    new THREE.Path([
      new THREE.Vector2(-iw / 2, border),
      new THREE.Vector2(-iw / 2, h - border),
      new THREE.Vector2(iw / 2, h - border),
      new THREE.Vector2(iw / 2, border),
    ]),
  );
  const bevel = 0.002;
  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: Math.max(0.004, depth - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
  });
  geo.translate(0, 0, bevel);
  return geo;
}

/**
 * Draws a procedural cork, Belgian linen, or lime plaster backing texture.
 * @param {'cork' | 'linen' | 'plaster'} kind
 * @param {number} seed
 * @returns {THREE.CanvasTexture}
 */
function makeBackingTexture(kind, seed) {
  const [w, h] = fit(384, 256);
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (ctx !== null) {
    const r = rng(seed * 61 + 17);
    if (kind === 'cork') {
      ctx.fillStyle = MAT['cork']?.color ?? '#b98c5b';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 400; i++) {
        ctx.fillStyle = r() < 0.5 ? '#966b40' : '#d2aa7a';
        ctx.globalAlpha = 0.28 + r() * 0.25;
        ctx.fillRect(r() * w, r() * h, 2 + r() * 5, 2 + r() * 4);
      }
    } else if (kind === 'linen') {
      ctx.fillStyle = FABRIC['linen']?.color ?? '#e8ddc6';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#d3c4a7';
      ctx.globalAlpha = 0.35;
      for (let y = 0; y < h; y += 5) ctx.fillRect(0, y, w, 1);
      for (let x = 0; x < w; x += 6) ctx.fillRect(x, 0, 1, h);
    } else {
      ctx.fillStyle = P.plaster;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 36; i++) {
        const cx = r() * w;
        const cy = r() * h;
        const rad = 30 + r() * 64;
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
        const col = r() < 0.5 ? '255,255,255' : '212,202,188';
        grad.addColorStop(0, 'rgba(' + col + ',0.08)');
        grad.addColorStop(1, 'rgba(' + col + ',0)');
        ctx.fillStyle = grad;
        ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
      }
    }
    ctx.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  release(tex);
  return tex;
}

/** @type {SketchPainter[]} */
const SKETCH_PAINTERS = [
  (ctx, w, h) => {
    ctx.fillStyle = '#e7dfd0';
    ctx.fillRect(w * 0.12, h * 0.12, w * 0.76, h * 0.76);
    ctx.fillStyle = P.terracotta;
    ctx.beginPath();
    ctx.moveTo(w * 0.28, h * 0.84);
    ctx.lineTo(w * 0.28, h * 0.48);
    ctx.arc(w * 0.5, h * 0.48, w * 0.22, Math.PI, 0);
    ctx.lineTo(w * 0.72, h * 0.84);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = P.black;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(w * 0.12, h * 0.12, w * 0.76, h * 0.76);
  },
  (ctx, w, h) => {
    ctx.fillStyle = P.sageDeep;
    ctx.fillRect(w * 0.08, h * 0.08, w * 0.52, h * 0.56);
    ctx.fillStyle = P.mustard;
    ctx.beginPath();
    ctx.arc(w * 0.68, h * 0.62, w * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = P.walnut;
    ctx.fillRect(w * 0.14, h * 0.72, w * 0.46, h * 0.16);
  },
  (ctx, w, h) => {
    ctx.strokeStyle = '#332f2b';
    ctx.lineWidth = 3;
    ctx.strokeRect(w * 0.14, h * 0.14, w * 0.72, h * 0.72);
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.14);
    ctx.lineTo(w * 0.5, h * 0.62);
    ctx.moveTo(w * 0.14, h * 0.52);
    ctx.lineTo(w * 0.36, h * 0.52);
    ctx.stroke();
    ctx.strokeStyle = P.cobalt;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.62, w * 0.2, 0, Math.PI * 0.5);
    ctx.stroke();
  },
  (ctx, w, h) => {
    ctx.fillStyle = P.oak;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = P.walnutDark;
    for (let x = 8; x < w; x += 16) ctx.fillRect(x, 0, 3, h);
    ctx.fillStyle = 'rgba(255, 246, 224, 0.55)';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.15);
    ctx.lineTo(w, h * 0.48);
    ctx.lineTo(w, h * 0.82);
    ctx.lineTo(0, h * 0.46);
    ctx.closePath();
    ctx.fill();
  },
  (ctx, w, h) => {
    ctx.fillStyle = '#f4ede0';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = P.rust;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.62, w * 0.22, h * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(w * 0.42, h * 0.24, w * 0.16, h * 0.2);
    ctx.fillStyle = P.black;
    ctx.fillRect(w * 0.18, h * 0.86, w * 0.64, 3);
  },
];

/**
 * Draws a crisp procedural architectural study card for pinned inspiration slots.
 * @param {number} index
 * @param {string | undefined} tint
 * @param {number} seed
 * @returns {THREE.CanvasTexture}
 */
function makePinCardTexture(index, tint, seed) {
  const [w, h] = fit(224, 224);
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (ctx !== null) {
    const r = rng(seed * 37 + index * 101);
    ctx.fillStyle = tint ?? P.cream;
    ctx.fillRect(0, 0, w, h);
    const paint = SKETCH_PAINTERS[index % SKETCH_PAINTERS.length];
    if (paint !== undefined) paint(ctx, w, h);
    ctx.strokeStyle = 'rgba(36, 33, 30, 0.35)';
    ctx.lineWidth = 1.5;
    const m = Math.round(6 + r() * 2);
    ctx.strokeRect(m, m, w - m * 2, h - m * 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  release(tex);
  return tex;
}

/**
 * Draws a crisp studio heading label strip.
 * @param {string} title
 * @returns {THREE.CanvasTexture}
 */
function makeHeaderTexture(title) {
  const [w, h] = fit(256, 64);
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (ctx !== null) {
    ctx.fillStyle = P.white;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = P.black;
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = P.black;
    ctx.font = `bold ${Math.max(12, Math.round(h * 0.34))}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title.slice(0, 18).toUpperCase(), w / 2, h / 2 + 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  release(tex);
  return tex;
}

/**
 * Places up to 5 non-overlapping pinned inspiration cards with masking-tape corners.
 * @param {PartKit} k
 * @param {{ x0: number, y0: number, spanW: number, spanH: number, pins: PinItem[], seed: number }} cfg
 */
function buildPinCards(k, { x0, y0, spanW, spanH, pins, seed }) {
  const r = rng(seed * 89 + 5);
  const slots = [
    { fx: 0.25, fy: 0.74, fw: 0.44, fh: 0.42 },
    { fx: 0.74, fy: 0.74, fw: 0.42, fh: 0.42 },
    { fx: 0.18, fy: 0.25, fw: 0.28, fh: 0.4 },
    { fx: 0.5, fy: 0.25, fw: 0.28, fh: 0.4 },
    { fx: 0.82, fy: 0.25, fw: 0.28, fh: 0.4 },
  ];
  const count = pins.length > 0 ? Math.min(slots.length, pins.length) : slots.length;

  for (let i = 0; i < count; i++) {
    const slot = slots[i];
    if (!slot) continue;
    const pin = pins[i];
    const cw = slot.fw * spanW;
    const ch = slot.fh * spanH;
    const cardPivot = k.pivot(`pin${i}`, [x0 + slot.fx * spanW, y0 + slot.fy * spanH, 0]);
    cardPivot.rotation.z = (r() - 0.5) * 0.04;

    // Paper card (z = 0.025..0.029) -> artwork (z = 0.034) -> tape corners (z = 0.039..0.042).
    k.box(cw, ch, 0.004, {
      color: P.white,
      shade: 0.78,
      pos: [0, 0, 0.027],
      parent: cardPivot,
      part: `card${i}`,
    });
    const tex =
      pin !== undefined && typeof pin.img === 'string' && pin.img !== ''
        ? artTexture(pin.img)
        : makePinCardTexture(i, pin?.color, seed);
    k.decal(new THREE.PlaneGeometry(cw - 0.014, ch - 0.014), tex, {
      pos: [0, 0, 0.034],
      parent: cardPivot,
      shade: 0.8,
      part: `pinArt${i}`,
    });
    for (const sx of [-1, 1]) {
      k.box(0.032, 0.01, 0.003, {
        color: P.linen,
        shade: 0.76,
        pos: [sx * (cw / 2 - 0.012), ch / 2 - 0.008, 0.0405],
        rot: [0, 0, sx * -0.68],
        parent: cardPivot,
        part: `tape${i}_${sx > 0 ? 'R' : 'L'}`,
      });
    }
  }
}

/**
 * Places the studio header plaque and tactile raised material swatch tiles along the right column.
 * @param {PartKit} k
 * @param {{ x0: number, y0: number, spanW: number, spanH: number, swatches: ShowcaseSwatch[], title: string }} cfg
 */
function buildSwatchColumn(k, { x0, y0, spanW, spanH, swatches, title }) {
  const list = swatches.length > 0 ? swatches.slice(0, 6) : DEFAULT_SWATCHES;
  const cx = x0 + spanW / 2;
  const headH = Math.min(0.085, spanH * 0.11);
  const headY = y0 + spanH - headH / 2 - 0.015;
  k.box(spanW * 0.9, headH, 0.004, {
    color: P.white,
    shade: 0.75,
    pos: [cx, headY, 0.027],
    part: 'headerCard',
  });
  k.decal(new THREE.PlaneGeometry(spanW * 0.86, headH - 0.008), makeHeaderTexture(title), {
    pos: [cx, headY, 0.034],
    part: 'headerLabel',
  });

  const stepY = (spanH - headH - 0.055) / Math.max(1, list.length);
  const tileW = spanW * 0.84;
  const tileH = Math.min(0.11, stepY * 0.72);
  for (let i = 0; i < list.length; i++) {
    const sw = list[i];
    if (!sw) continue;
    const sy = y0 + 0.025 + (list.length - 1 - i + 0.5) * stepY;
    const fin = sw.finish ?? 'matte';
    const gloss = fin === 'metal' ? 0.8 : fin === 'gloss' ? 0.65 : fin === 'stone' ? 0.28 : 0.06;
    k.rounded(tileW, tileH, 0.014, 0.003, {
      color: sw.color,
      gloss,
      metal: fin === 'metal' ? 0.85 : 0,
      grain: fin === 'wood',
      shade: 0.92,
      pos: [cx, sy, 0.033],
      part: `swatch${i}`,
    });
    k.cyl(0.006, 0.006, 0.004, 12, {
      mat: 'brass',
      pos: [cx, sy + tileH * 0.28, 0.047],
      rot: [Math.PI / 2, 0, 0],
      part: `swatchPin${i}`,
    });
  }
}

/**
 * Builds the wall-mounted architectural moodboard with pinned studies and tactile swatches.
 * @param {PartKit} k @param {RoomObject} o @param {RoomData} _R
 */
function build(k, o, _R) {
  const w = o.w ?? 1.4;
  const h = o.h ?? 1.0;
  const seed = o.seed ?? 1;
  const border = 0.036;
  const backKind = o.backing === 'linen' || o.backing === 'plaster' ? o.backing : 'cork';

  // Layer 1: Hollow outer frame (`z = 0.000..0.034`); Layer 1b: Finished timber back (`z = 0.002..0.008`);
  // Layer 2: Pinboard surface (`z = 0.012..0.020`).
  k.mesh(makeHollowFrame(w, h, border, 0.034), { mat: frameMatKey(o.frame), part: 'frame' });
  const innerW = w - border * 2 - 0.002;
  const innerH = h - border * 2 - 0.002;
  k.box(innerW, innerH, 0.006, {
    mat: 'oak',
    pos: [0, h / 2, 0.005],
    part: 'rearBoard',
  });
  k.decal(
    new THREE.BoxGeometry(innerW - 0.002, innerH - 0.002, 0.008),
    makeBackingTexture(backKind, seed),
    {
      pos: [0, h / 2, 0.016],
      shade: 0.72,
      gloss: 0.02,
      part: 'backing',
    },
  );

  const pad = 0.03;
  const x0 = -innerW / 2 + pad;
  const y0 = border + pad;
  const contentW = innerW - pad * 2;
  const spanH = innerH - pad * 2;
  const spanW = contentW * 0.68;
  const pins = Array.isArray(o.pins) ? o.pins : [];
  const swatches = Array.isArray(o.swatches) ? o.swatches : [];
  const title = typeof o.label === 'string' && o.label !== '' ? o.label : 'MATERIAL STUDY';

  buildPinCards(k, { x0, y0, spanW, spanH, pins, seed });
  buildSwatchColumn(k, {
    x0: x0 + spanW + 0.024,
    y0,
    spanW: contentW - spanW - 0.024,
    spanH,
    swatches,
    title,
  });
}

registerPart(['moodboard'], build, { freestanding: meta.freestanding });

export { build, meta };
