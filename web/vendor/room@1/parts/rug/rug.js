// Low-profile 6 mm woven floor rug (`kilim`, `jute`, `boucle`, `striped`, `checker`)
// with procedural canvas weaves or custom `o.img` via `artTexture`, plus optional fringes.

import {
  FABRIC,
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
 * @typedef {'kilim' | 'jute' | 'boucle' | 'striped' | 'checker'} RugStyle
 */

const meta = {
  kinds: ['rug'],
  mount: 'floor',
  freestanding: true,
};

/**
 * @param {string | undefined} raw
 * @returns {RugStyle}
 */
function resolveStyle(raw) {
  if (raw === 'jute' || raw === 'boucle' || raw === 'striped' || raw === 'checker') return raw;
  return 'kilim';
}

/**
 * Draws subtle woven weft thread ribs across the canvas.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} w
 * @param {number} h
 * @param {() => number} r
 * @param {number} step
 */
function drawWeftGrain(ctx, w, h, r, step) {
  for (let y = 0; y < h; y += step) {
    ctx.fillStyle = r() < 0.5 ? '#ffffff' : '#2a221c';
    ctx.globalAlpha = 0.05 + r() * 0.05;
    ctx.fillRect(0, y, w, Math.max(1, step * 0.45));
  }
  ctx.globalAlpha = 1;
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} w
 * @param {number} h
 * @param {string} primary
 * @param {string} accent
 * @param {() => number} r
 */
function paintKilim(ctx, w, h, primary, accent, r) {
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, w, h);

  // End border stripes.
  const bandW = w * 0.09;
  for (const x0 of [0, w - bandW]) {
    ctx.fillStyle = P.greenDark;
    ctx.fillRect(x0, 0, bandW, h);
    ctx.fillStyle = accent;
    ctx.fillRect(x0 + bandW * 0.25, 0, bandW * 0.16, h);
    ctx.fillStyle = P.mustard;
    ctx.fillRect(x0 + bandW * 0.55, 0, bandW * 0.14, h);
  }

  // Inner cream frame border.
  const padX = w * 0.13;
  const padY = h * 0.11;
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(4, h * 0.022);
  ctx.strokeRect(padX, padY, w - padX * 2, h - padY * 2);

  // Three stepped diamond medallions across the center field.
  const centers = [0.3, 0.5, 0.7];
  for (const fx of centers) {
    const cx = w * fx;
    const cy = h * 0.5;
    const rx = w * 0.085;
    const ry = h * 0.24;
    const layers = [
      { k: 1, col: P.greenDark },
      { k: 0.72, col: accent },
      { k: 0.44, col: P.mustard },
      { k: 0.2, col: primary },
    ];
    for (const l of layers) {
      ctx.fillStyle = l.col;
      ctx.beginPath();
      ctx.moveTo(cx, cy - ry * l.k);
      ctx.lineTo(cx + rx * l.k, cy);
      ctx.lineTo(cx, cy + ry * l.k);
      ctx.lineTo(cx - rx * l.k, cy);
      ctx.closePath();
      ctx.fill();
    }
  }
  drawWeftGrain(ctx, w, h, r, 4);
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} w
 * @param {number} h
 * @param {string} primary
 * @param {() => number} r
 */
function paintJute(ctx, w, h, primary, r) {
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, w, h);
  const braidH = Math.max(6, Math.round(h / 34));
  for (let row = 0; row < h / braidH; row++) {
    const y = row * braidH;
    ctx.fillStyle = row % 2 === 0 ? '#d8ba84' : '#b28b52';
    ctx.globalAlpha = 0.34;
    ctx.fillRect(0, y, w, braidH * 0.65);
    ctx.globalAlpha = 0.28;
    for (let x = (row % 2) * 14; x < w; x += 28) {
      ctx.fillStyle = r() < 0.5 ? '#8e6a3a' : '#e6cea0';
      ctx.fillRect(x, y + 1, 14, braidH - 2);
    }
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = P.walnutDark;
  ctx.lineWidth = Math.max(8, Math.round(h * 0.045));
  ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth);
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} w
 * @param {number} h
 * @param {string} primary
 * @param {string} accent
 * @param {() => number} r
 */
function paintBoucle(ctx, w, h, primary, accent, r) {
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = r() < 0.5 ? '#ffffff' : '#bfb4a0';
    ctx.globalAlpha = 0.12 + r() * 0.14;
    const rad = 2 + r() * 5;
    ctx.beginPath();
    ctx.arc(r() * w, r() * h, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(6, Math.round(h * 0.032));
  const m = Math.round(h * 0.08);
  ctx.strokeRect(m, m, w - m * 2, h - m * 2);
  ctx.globalAlpha = 1;
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} w
 * @param {number} h
 * @param {string} primary
 * @param {string} accent
 * @param {() => number} r
 */
function paintStriped(ctx, w, h, primary, accent, r) {
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, w, h);
  const stripes = 11;
  const sw = w / stripes;
  for (let i = 0; i < stripes; i++) {
    if (i % 2 === 1) {
      ctx.fillStyle = primary;
      ctx.fillRect(i * sw, 0, sw, h);
    } else if (i > 0 && i < stripes - 1) {
      ctx.fillStyle = P.walnutDark;
      ctx.globalAlpha = 0.25;
      ctx.fillRect(i * sw + sw * 0.44, 0, sw * 0.12, h);
      ctx.globalAlpha = 1;
    }
  }
  drawWeftGrain(ctx, w, h, r, 4);
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} w
 * @param {number} h
 * @param {string} primary
 * @param {string} accent
 * @param {() => number} r
 */
function paintChecker(ctx, w, h, primary, accent, r) {
  const cols = 8;
  const rows = 6;
  const cw = w / cols;
  const ch = h / rows;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? accent : primary;
      ctx.fillRect(col * cw, row * ch, cw + 0.5, ch + 0.5);
    }
  }
  drawWeftGrain(ctx, w, h, r, 5);
}

/**
 * Generates a procedural rug weave texture via `makeCanvas` + `release`.
 * @param {RugStyle} style
 * @param {string} primary
 * @param {string} accent
 * @param {number} seed
 * @returns {THREE.CanvasTexture}
 */
function weaveTexture(style, primary, accent, seed) {
  const [cw, ch] = fit(512, 384);
  const canvas = makeCanvas(cw, ch);
  const ctx = canvas.getContext('2d');
  if (ctx !== null) {
    const r = rng(seed * 67 + 13);
    if (style === 'kilim') paintKilim(ctx, cw, ch, primary, accent, r);
    else if (style === 'jute') paintJute(ctx, cw, ch, primary, r);
    else if (style === 'boucle') paintBoucle(ctx, cw, ch, primary, accent, r);
    else if (style === 'striped') paintStriped(ctx, cw, ch, primary, accent, r);
    else paintChecker(ctx, cw, ch, primary, accent, r);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  release(tex);
  return tex;
}

/**
 * Builds a single merged BufferGeometry of thin fringe tassels along both ±X ends (`y = 0..0.003`).
 * @param {number} w
 * @param {number} d
 * @param {number} seed
 * @returns {THREE.BufferGeometry}
 */
function fringesGeometry(w, d, seed) {
  const r = rng(seed * 37 + 5);
  const countPerSide = Math.max(8, Math.min(26, Math.round(d * 14)));
  const fringeLen = 0.068;
  const fringeW = 0.012;
  const fringeH = 0.003;
  const totalBoxes = countPerSide * 2;
  const pos = new Float32Array(totalBoxes * 24 * 3);
  const nor = new Float32Array(totalBoxes * 24 * 3);
  const uv = new Float32Array(totalBoxes * 24 * 2);
  const idx = new Uint32Array(totalBoxes * 36);
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const uPos = unit.attributes['position'];
  const uNor = unit.attributes['normal'];
  const uUv = unit.attributes['uv'];
  const uIdx = unit.index;

  let b = 0;
  if (
    uPos instanceof THREE.BufferAttribute &&
    uNor instanceof THREE.BufferAttribute &&
    uUv instanceof THREE.BufferAttribute &&
    uIdx !== null
  ) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < countPerSide; i++) {
        const frac = (i + 0.5) / countPerSide - 0.5;
        const z = frac * (d - 0.06);
        const len = fringeLen * (0.86 + r() * 0.24);
        const cx = side * (w / 2 + 0.002 + len / 2);
        const cy = fringeH / 2;
        const vOff = b * 24;
        for (let v = 0; v < 24; v++) {
          pos[(vOff + v) * 3] = cx + uPos.getX(v) * len;
          pos[(vOff + v) * 3 + 1] = cy + uPos.getY(v) * fringeH;
          pos[(vOff + v) * 3 + 2] = z + uPos.getZ(v) * fringeW;
          nor[(vOff + v) * 3] = uNor.getX(v);
          nor[(vOff + v) * 3 + 1] = uNor.getY(v);
          nor[(vOff + v) * 3 + 2] = uNor.getZ(v);
          uv[(vOff + v) * 2] = uUv.getX(v);
          uv[(vOff + v) * 2 + 1] = uUv.getY(v);
        }
        const iOff = b * 36;
        for (let k = 0; k < 36; k++) idx[iOff + k] = vOff + uIdx.getX(k);
        b++;
      }
    }
  }
  unit.dispose();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}

/**
 * Resolves primary & accent colours for a rug style.
 * @param {RugStyle} style
 * @param {RoomObject} o
 * @returns {{ primary: string, accent: string }}
 */
function resolveColors(style, o) {
  /** @type {Record<RugStyle, string>} */
  const defaults = {
    kilim: P.terracotta,
    jute: '#c8a46a',
    boucle: FABRIC['boucle']?.color ?? P.linen,
    striped: P.racing,
    checker: P.sageDeep,
  };
  const primary = typeof o.color === 'string' && o.color !== '' ? o.color : defaults[style];
  const rawAccent = o['accent'];
  const fallbackAccent = style === 'boucle' ? P.oak : P.cream;
  const accent = typeof rawAccent === 'string' && rawAccent !== '' ? rawAccent : fallbackAccent;
  return { primary, accent };
}

/** @type {PartBuilder} */
function build(k, o) {
  const style = resolveStyle(o.style);
  const w = o.w ?? 2.2;
  const d = o.d ?? 1.5;
  const h = 0.006;
  const seed = o.seed ?? 11;
  const { primary, accent } = resolveColors(style, o);

  const tex =
    typeof o.img === 'string' && o.img !== ''
      ? artTexture(o.img)
      : weaveTexture(style, primary, accent, seed);

  // Single 6 mm slab sitting flush at y = 0..0.006 (zero coplanar layers).
  k.decal(new THREE.BoxGeometry(w, h, d), tex, {
    pos: [0, h / 2, 0],
    shade: 0.7,
    gloss: 0.02,
    warm: 0.5,
    part: 'rug',
  });

  const rawFringes = o['fringes'];
  const defaultFringes = style === 'kilim' || style === 'jute' || style === 'striped';
  if (typeof rawFringes === 'boolean' ? rawFringes : defaultFringes) {
    k.mesh(fringesGeometry(w, d, seed), {
      color: style === 'jute' ? '#d8c295' : P.cream,
      shade: 0.72,
      gloss: 0,
      part: 'fringes',
    });
  }
}

registerPart(meta.kinds, build, { freestanding: meta.freestanding, mount: meta.mount });

export { build, meta };
