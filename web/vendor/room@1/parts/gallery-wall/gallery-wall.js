// Curated gallery wall frame cluster (z >= 0 into +z) in grid, salon, or row layouts.
// Every frame layer (backing -> artwork -> hollow recessed mat -> outer frame) is stepped >= 0.006 m.

import { FRAME, P, THREE, artTexture, fit, makeCanvas, registerPart, release } from 'room/api.js';

/** @typedef {Parameters<Parameters<typeof registerPart>[1]>[0]} PartKit */
/** @typedef {{ img?: string, title?: string, aspect?: number, frame?: string, color?: string }} GalleryItem */
/** @typedef {{ cx: number, cy: number, fw: number, fh: number, item: GalleryItem, idx: number }} PlacedFrame */
/** @typedef {(ctx: CanvasRenderingContext2D, w: number, h: number, tint: string | undefined) => void} ArtPainter */

const meta = { freestanding: false, mount: 'wall' };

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
 * Builds a hollow extruded rectangular frame or recessed mat centred at `(0, 0)` along XY,
 * spanning `z = z0 .. z0 + depth`.
 * @param {number} outerW
 * @param {number} outerH
 * @param {number} innerW
 * @param {number} innerH
 * @param {number} z0
 * @param {number} depth
 * @param {number} bevel
 * @returns {THREE.BufferGeometry}
 */
function makeRectRing(outerW, outerH, innerW, innerH, z0, depth, bevel) {
  const outer = new THREE.Shape();
  outer.moveTo(-outerW / 2, -outerH / 2);
  outer.lineTo(outerW / 2, -outerH / 2);
  outer.lineTo(outerW / 2, outerH / 2);
  outer.lineTo(-outerW / 2, outerH / 2);
  outer.closePath();

  const hole = new THREE.Path();
  hole.moveTo(-innerW / 2, -innerH / 2);
  hole.lineTo(-innerW / 2, innerH / 2);
  hole.lineTo(innerW / 2, innerH / 2);
  hole.lineTo(innerW / 2, -innerH / 2);
  hole.closePath();
  outer.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: Math.max(0.002, depth - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
  });
  geo.translate(0, 0, z0 + bevel);
  return geo;
}

/** @type {ArtPainter[]} */
const ART_PAINTERS = [
  (ctx, w, h, tint) => {
    ctx.fillStyle = tint ?? P.cream;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = P.mustard;
    ctx.beginPath();
    ctx.arc(w * 0.64, h * 0.28, Math.min(w, h) * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = P.terracotta;
    ctx.beginPath();
    ctx.moveTo(w * 0.18, h * 0.88);
    ctx.lineTo(w * 0.18, h * 0.48);
    ctx.arc(w * 0.48, h * 0.48, w * 0.3, Math.PI, 0);
    ctx.lineTo(w * 0.78, h * 0.88);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = P.black;
    ctx.fillRect(w * 0.12, h * 0.88, w * 0.76, 3);
  },
  (ctx, w, h, tint) => {
    ctx.fillStyle = tint ?? '#f2eadc';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = P.cobalt;
    ctx.beginPath();
    ctx.arc(w * 0.36, h * 0.42, Math.min(w, h) * 0.26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = P.rust;
    ctx.fillRect(w * 0.54, h * 0.2, w * 0.3, h * 0.58);
    ctx.fillStyle = P.black;
    ctx.fillRect(w * 0.16, h * 0.68, w * 0.64, h * 0.06);
  },
  (ctx, w, h, tint) => {
    ctx.fillStyle = tint ?? '#e7eef0';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = P.terracotta;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.32, Math.min(w, h) * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = P.sage;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.64);
    ctx.quadraticCurveTo(w * 0.32, h * 0.44, w, h * 0.6);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = P.racing;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.78);
    ctx.quadraticCurveTo(w * 0.68, h * 0.62, w, h * 0.8);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
  },
  (ctx, w, h, tint) => {
    ctx.fillStyle = tint ?? P.linen;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = P.greenDark;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.9);
    ctx.quadraticCurveTo(w * 0.44, h * 0.52, w * 0.54, h * 0.14);
    ctx.stroke();
    ctx.fillStyle = P.sageDeep;
    for (let i = 0; i < 4; i++) {
      const y = h * (0.3 + i * 0.14);
      const dir = i % 2 === 0 ? 1 : -1;
      ctx.beginPath();
      ctx.ellipse(w * 0.5 + dir * w * 0.14, y, w * 0.15, h * 0.06, dir * -0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  (ctx, w, h, tint) => {
    ctx.fillStyle = tint ?? P.plaster;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = P.oak;
    for (let s = 0; s < 4; s++) {
      ctx.fillRect(w * (0.16 + s * 0.14), h * (0.72 - s * 0.14), w * 0.36, h * 0.14);
    }
    ctx.fillStyle = P.walnutDark;
    for (let s = 0; s < 4; s++) {
      ctx.fillRect(w * (0.16 + s * 0.14), h * (0.72 - s * 0.14), w * 0.08, h * 0.14);
    }
  },
  (ctx, w, h, tint) => {
    ctx.fillStyle = tint ?? '#f4ecdc';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = P.walnut;
    ctx.fillRect(0, h * 0.78, w, h * 0.22);
    ctx.fillStyle = P.rust;
    ctx.beginPath();
    ctx.ellipse(w * 0.38, h * 0.58, w * 0.16, h * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = P.cream;
    ctx.beginPath();
    ctx.ellipse(w * 0.64, h * 0.64, w * 0.12, h * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
  },
];

/**
 * Draws crisp cel-shaded modernist gallery art (6 distinct compositions).
 * @param {number} idx
 * @param {string | undefined} tint
 * @param {number} aspect
 * @returns {THREE.CanvasTexture}
 */
function makeArtworkTexture(idx, tint, aspect) {
  const baseW = aspect >= 1 ? 256 : 208;
  const baseH = aspect >= 1 ? Math.round(256 / aspect) : Math.round(208 / aspect);
  const [w, h] = fit(baseW, Math.max(128, Math.min(320, baseH)));
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const painter = ART_PAINTERS[idx % ART_PAINTERS.length];
  if (ctx !== null && painter !== undefined) painter(ctx, w, h, tint);
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  release(tex);
  return tex;
}

/**
 * Computes evenly spaced horizontal row layout.
 * @param {number} w
 * @param {number} h
 * @param {GalleryItem[]} rawItems
 * @returns {PlacedFrame[]}
 */
function layoutRow(w, h, rawItems) {
  const count = rawItems.length > 0 ? Math.min(6, rawItems.length) : 4;
  const gap = 0.065;
  const slotW = (w - gap * (count - 1)) / count;
  const maxH = h * 0.84;
  /** @type {PlacedFrame[]} */
  const out = [];
  for (let i = 0; i < count; i++) {
    const item = rawItems[i] ?? {};
    const aspect = item.aspect ?? 0.78;
    let fw = slotW;
    let fh = fw / aspect;
    if (fh > maxH) {
      fh = maxH;
      fw = Math.min(slotW, fh * aspect);
    }
    out.push({ cx: -w / 2 + slotW / 2 + i * (slotW + gap), cy: h / 2, fw, fh, item, idx: i });
  }
  return out;
}

/**
 * Computes architectural multi-row grid layout.
 * @param {number} w
 * @param {number} h
 * @param {GalleryItem[]} rawItems
 * @returns {PlacedFrame[]}
 */
function layoutGrid(w, h, rawItems) {
  const count = rawItems.length > 0 ? Math.min(8, rawItems.length) : 6;
  const cols = count <= 2 ? count : count <= 4 ? 2 : count <= 6 ? 3 : 4;
  const rows = Math.ceil(count / cols);
  const gap = 0.06;
  const fw = (w - gap * (cols - 1)) / cols;
  const fh = (h - gap * (rows - 1)) / rows;
  /** @type {PlacedFrame[]} */
  const out = [];
  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cx = -w / 2 + fw / 2 + col * (fw + gap);
    const cy = h - fh / 2 - row * (fh + gap);
    out.push({ cx, cy, fw, fh, item: rawItems[i] ?? {}, idx: i });
  }
  return out;
}

/**
 * Computes balanced editorial 5-frame salon layout.
 * @param {number} w
 * @param {number} h
 * @param {GalleryItem[]} rawItems
 * @returns {PlacedFrame[]}
 */
function layoutSalon(w, h, rawItems) {
  const slots = [
    { fx: 0.175, fy: 0.52, fw: 0.32, fh: 0.86 },
    { fx: 0.515, fy: 0.74, fw: 0.28, fh: 0.44 },
    { fx: 0.515, fy: 0.26, fw: 0.28, fh: 0.42 },
    { fx: 0.845, fy: 0.68, fw: 0.28, fh: 0.56 },
    { fx: 0.845, fy: 0.21, fw: 0.28, fh: 0.3 },
  ];
  const count = rawItems.length > 0 ? Math.min(slots.length, rawItems.length) : slots.length;
  /** @type {PlacedFrame[]} */
  const out = [];
  for (let i = 0; i < count; i++) {
    const s = slots[i];
    if (!s) continue;
    out.push({
      cx: -w / 2 + s.fx * w,
      cy: s.fy * h,
      fw: s.fw * w,
      fh: s.fh * h,
      item: rawItems[i] ?? {},
      idx: i,
    });
  }
  return out;
}

/**
 * Builds one gallery frame with 6 mm separation between backing, art, recessed mat, and outer frame.
 * @param {PartKit} k
 * @param {PlacedFrame} placed
 * @param {string} defaultFrame
 */
function buildFrame(k, placed, defaultFrame) {
  const { cx, cy, fw, fh, item, idx } = placed;
  const border = Math.max(0.018, Math.min(0.028, Math.min(fw, fh) * 0.06));
  const innerW = Math.max(0.08, fw - border * 2);
  const innerH = Math.max(0.08, fh - border * 2);
  const matPad = Math.max(0.022, Math.min(innerW, innerH) * 0.13);
  const winW = Math.max(0.04, innerW - matPad * 2);
  const winH = Math.max(0.04, innerH - matPad * 2);
  const frameMat = frameMatKey(item.frame ?? defaultFrame);

  // Layer 1: Hollow outer frame (`z = 0.000 .. 0.038`).
  k.mesh(makeRectRing(fw, fh, innerW, innerH, 0, 0.038, 0.002), {
    mat: frameMat,
    pos: [cx, cy, 0],
    part: `frame${idx}`,
  });

  // Layer 2: Solid rear backing board (`z = 0.006 .. 0.012`).
  k.box(innerW - 0.002, innerH - 0.002, 0.006, {
    color: FRAME.backing,
    shade: 0.65,
    pos: [cx, cy, 0.009],
    part: `back${idx}`,
  });

  // Layer 3: Artwork plane (`z = 0.018`, +6 mm ahead of backing, -6 mm behind recessed mat).
  const tex =
    typeof item.img === 'string' && item.img !== ''
      ? artTexture(item.img)
      : makeArtworkTexture(idx, item.color, winW / Math.max(0.01, winH));
  k.decal(new THREE.PlaneGeometry(winW + 0.006, winH + 0.006), tex, {
    pos: [cx, cy, 0.018],
    shade: 0.78,
    gloss: 0.05,
    part: `art${idx}`,
  });

  // Layer 4: Hollow recessed off-white museum mat (`z = 0.024 .. 0.030`).
  k.mesh(makeRectRing(innerW - 0.002, innerH - 0.002, winW, winH, 0.024, 0.006, 0), {
    color: FRAME.mount,
    shade: 0.72,
    gloss: 0.02,
    pos: [cx, cy, 0],
    part: `mat${idx}`,
  });
}

/**
 * Builds the curated wall-mounted gallery frame cluster.
 * @param {PartKit} k
 * @param {RoomObject} o
 * @param {RoomData} _R
 */
function build(k, o, _R) {
  const w = o.w ?? 2.2;
  const h = o.h ?? 1.25;
  const layout = o.layout === 'grid' || o.layout === 'row' ? o.layout : 'salon';
  const defaultFrame = typeof o.frame === 'string' ? o.frame : 'oak';
  const items = Array.isArray(o.items) ? o.items : [];

  const placed =
    layout === 'row'
      ? layoutRow(w, h, items)
      : layout === 'grid'
        ? layoutGrid(w, h, items)
        : layoutSalon(w, h, items);
  for (const frame of placed) buildFrame(k, frame, defaultFrame);
}

registerPart(['galleryWall'], build, { freestanding: meta.freestanding });

export { build, meta };
