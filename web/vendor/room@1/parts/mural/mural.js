// Framed wall artwork extending from z = 0 to +0.04 with stepped off-white mount (+6 mm)
// and artwork plane (+6 mm further) using `artTexture` or procedural cel painting.

import {
  FRAME,
  GREEN,
  P,
  THREE,
  artTexture,
  fit,
  makeCanvas,
  registerPart,
  release,
  rng,
} from 'room/api.js';

/**
 * @typedef {Parameters<typeof registerPart>[1]} PartBuilder
 * @typedef {Parameters<PartBuilder>[0]} PartKit
 * @typedef {'walnut' | 'oak' | 'brass' | 'black' | 'white'} FrameStyle
 * @typedef {'geometric' | 'botanical' | 'landscape' | 'bauhaus'} ArtStyle
 */

const meta = {
  kinds: ['mural'],
  mount: 'wall',
  freestanding: false,
};

/**
 * @param {string | undefined} raw
 * @returns {FrameStyle}
 */
function resolveFrame(raw) {
  if (raw === 'oak' || raw === 'brass' || raw === 'black' || raw === 'white') return raw;
  return 'walnut';
}

/**
 * @param {string | undefined} raw
 * @returns {ArtStyle}
 */
function resolveArtStyle(raw) {
  if (raw === 'botanical' || raw === 'landscape' || raw === 'bauhaus') return raw;
  return 'geometric';
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} w
 * @param {number} h
 * @param {() => number} r
 */
function paintGeometric(ctx, w, h, r) {
  ctx.fillStyle = '#f2eadb';
  ctx.fillRect(0, 0, w, h);

  // Warm terracotta arch.
  ctx.fillStyle = P.terracotta;
  ctx.beginPath();
  ctx.arc(w * 0.42, h * 0.56, w * 0.34, Math.PI, 0, false);
  ctx.lineTo(w * 0.76, h * 0.9);
  ctx.lineTo(w * 0.08, h * 0.9);
  ctx.closePath();
  ctx.fill();

  // Deep cobalt sun disc.
  ctx.fillStyle = P.cobalt;
  ctx.beginPath();
  ctx.arc(w * (0.64 + (r() - 0.5) * 0.08), h * 0.3, w * 0.16, 0, Math.PI * 2);
  ctx.fill();

  // Ochre counter-shape & crisp ink outline strokes.
  ctx.fillStyle = P.mustard;
  ctx.fillRect(w * 0.52, h * 0.62, w * 0.36, h * 0.28);

  ctx.strokeStyle = P.ebony;
  ctx.lineWidth = Math.max(3, w * 0.012);
  ctx.beginPath();
  ctx.moveTo(w * 0.14, h * 0.24);
  ctx.quadraticCurveTo(w * 0.48, h * 0.48, w * 0.84, h * 0.52);
  ctx.stroke();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} w
 * @param {number} h
 * @param {() => number} r
 */
function paintBotanical(ctx, w, h, r) {
  ctx.fillStyle = '#efe7d8';
  ctx.fillRect(0, 0, w, h);

  // Abstract stoneware vase.
  ctx.fillStyle = P.terracotta;
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.76, w * 0.2, h * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(w * 0.43, h * 0.54, w * 0.14, h * 0.12);

  // Stylized olive stems and cel leaves.
  ctx.strokeStyle = P.greenDark;
  ctx.lineWidth = Math.max(3, w * 0.012);
  const branches = [
    [0.5, 0.56, 0.28, 0.18],
    [0.5, 0.56, 0.52, 0.14],
    [0.5, 0.56, 0.74, 0.22],
  ];
  for (const b of branches) {
    const x0 = (b[0] ?? 0.5) * w;
    const y0 = (b[1] ?? 0.5) * h;
    const x1 = (b[2] ?? 0.5) * w;
    const y1 = (b[3] ?? 0.2) * h;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) / 2, y0 - h * 0.18, x1, y1);
    ctx.stroke();
    for (let i = 1; i <= 5; i++) {
      const t = i / 6;
      const lx = x0 + (x1 - x0) * t;
      const ly = y0 + (y1 - y0) * t;
      const side = i % 2 === 0 ? 1 : -1;
      ctx.fillStyle = r() < 0.5 ? GREEN.mid : P.sageDeep;
      ctx.beginPath();
      ctx.ellipse(lx + side * w * 0.05, ly, w * 0.055, h * 0.022, side * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} w
 * @param {number} h
 * @param {() => number} r
 */
function paintLandscape(ctx, w, h, r) {
  const grad = ctx.createLinearGradient(0, 0, 0, h * 0.6);
  grad.addColorStop(0, '#c8dce6');
  grad.addColorStop(1, '#f4e4c4');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Warm sun.
  ctx.fillStyle = P.orange;
  ctx.beginPath();
  ctx.arc(w * (0.68 + (r() - 0.5) * 0.1), h * 0.28, w * 0.12, 0, Math.PI * 2);
  ctx.fill();

  // Layered rolling hills.
  const hills = [
    { y: 0.54, amp: 0.08, ph: 0.4, col: '#7d9898' },
    { y: 0.66, amp: 0.07, ph: 2.1, col: P.sageDeep },
    { y: 0.78, amp: 0.05, ph: 4.0, col: P.green },
  ];
  for (const hill of hills) {
    ctx.fillStyle = hill.col;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) {
      const y = h * (hill.y + Math.sin((x / w) * Math.PI * 2 + hill.ph) * hill.amp);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  }
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} w
 * @param {number} h
 * @param {() => number} r
 */
function paintBauhaus(ctx, w, h, r) {
  ctx.fillStyle = '#f3ece0';
  ctx.fillRect(0, 0, w, h);
  const cols = [P.tomato, P.cobalt, P.mustard, P.ebony];
  const cellW = w / 3;
  const cellH = h / 4;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 3; col++) {
      const c = cols[(row * 3 + col + Math.floor(r() * 4)) % cols.length] ?? P.cobalt;
      const x = col * cellW;
      const y = row * cellH;
      const kind = (row + col) % 3;
      ctx.fillStyle = c;
      if (kind === 0) {
        ctx.beginPath();
        ctx.moveTo(x, y + cellH);
        ctx.arc(x, y + cellH, Math.min(cellW, cellH), -Math.PI / 2, 0, false);
        ctx.closePath();
        ctx.fill();
      } else if (kind === 1) {
        ctx.beginPath();
        ctx.arc(x + cellW / 2, y + cellH / 2, Math.min(cellW, cellH) * 0.36, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(x + cellW * 0.14, y + cellH * 0.14, cellW * 0.72, cellH * 0.72);
      }
    }
  }
}

/**
 * Renders procedural cel abstract artwork and releases the 2D canvas after GPU upload.
 * @param {ArtStyle} style
 * @param {number} aspect
 * @param {number} seed
 * @returns {THREE.CanvasTexture}
 */
function proceduralArt(style, aspect, seed) {
  const baseW = aspect >= 1 ? 512 : Math.round(512 * aspect);
  const baseH = aspect >= 1 ? Math.round(512 / aspect) : 512;
  const [cw, ch] = fit(Math.max(192, baseW), Math.max(192, baseH));
  const canvas = makeCanvas(cw, ch);
  const ctx = canvas.getContext('2d');
  if (ctx !== null) {
    const r = rng(seed * 89 + 7);
    if (style === 'botanical') paintBotanical(ctx, cw, ch, r);
    else if (style === 'landscape') paintLandscape(ctx, cw, ch, r);
    else if (style === 'bauhaus') paintBauhaus(ctx, cw, ch, r);
    else paintGeometric(ctx, cw, ch, r);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  release(tex);
  return tex;
}

/** @type {PartBuilder} */
function build(k, o) {
  const frameStyle = resolveFrame(o.frame);
  const artStyle = resolveArtStyle(o.style);
  const w = o.w ?? 0.9;
  const h = o.h ?? 1.15;
  const seed = o.seed ?? 17;
  const frameD = 0.04;
  const frameW = frameStyle === 'brass' ? 0.024 : 0.034;

  const frameSpec =
    frameStyle === 'walnut'
      ? { mat: 'walnut' }
      : frameStyle === 'oak'
        ? { mat: 'oak' }
        : frameStyle === 'brass'
          ? { mat: 'brass' }
          : frameStyle === 'black'
            ? { color: FRAME.black, gloss: 0.18, shade: 0.95 }
            : { color: P.white, gloss: 0.14, shade: 0.85 };

  const innerW = Math.max(0.18, w - frameW * 2);
  const innerH = Math.max(0.18, h - frameW * 2);

  // 4 non-overlapping frame members extending strictly from z = 0 to z = +0.040.
  k.box(frameW, h, frameD, {
    ...frameSpec,
    pos: [-w / 2 + frameW / 2, h / 2, frameD / 2],
    part: 'frameL',
  });
  k.box(frameW, h, frameD, {
    ...frameSpec,
    pos: [w / 2 - frameW / 2, h / 2, frameD / 2],
    part: 'frameR',
  });
  k.box(innerW, frameW, frameD, {
    ...frameSpec,
    pos: [0, h - frameW / 2, frameD / 2],
    part: 'frameT',
  });
  k.box(innerW, frameW, frameD, { ...frameSpec, pos: [0, frameW / 2, frameD / 2], part: 'frameB' });

  // Solid backing board inset at z = 0.002..0.012.
  k.box(innerW, innerH, 0.01, {
    color: P.kraft,
    gloss: 0.02,
    shade: 0.7,
    pos: [0, h / 2, 0.007],
    part: 'back',
  });

  // Off-white mount board stepped +0.006 m forward (z = 0.012..0.018).
  k.box(innerW, innerH, 0.006, {
    color: FRAME.mount,
    gloss: 0.04,
    shade: 0.65,
    warm: 0.6,
    pos: [0, h / 2, 0.015],
    part: 'mount',
  });

  // Artwork plane stepped +0.006 m further forward (z = 0.024, zero z-fighting!).
  const rawPad = o['mountWidth'];
  const maxPad = Math.min(innerW, innerH) * 0.25;
  const matPad =
    typeof rawPad === 'number' ? Math.max(0, Math.min(maxPad, rawPad)) : Math.min(0.065, maxPad);
  const artW = Math.max(0.1, innerW - matPad * 2);
  const artH = Math.max(0.1, innerH - matPad * 2);

  const tex =
    typeof o.img === 'string' && o.img !== ''
      ? artTexture(o.img)
      : proceduralArt(artStyle, artW / artH, seed);

  k.decal(new THREE.PlaneGeometry(artW, artH), tex, {
    pos: [0, h / 2, 0.024],
    tag: 'flat',
    shade: 0.58,
    gloss: 0.06,
    part: 'art',
  });
}

registerPart(meta.kinds, build, { freestanding: meta.freestanding, mount: meta.mount });

export { build, meta };
