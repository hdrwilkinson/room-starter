// Architect's drafting desk: A-frame trestles flush on y = 0, tilted board, pinned architectural
// drawing sheet (+0.005 m above board), pencil ledge, T-square, and side blueprint basket.

import { P, THREE, fit, makeCanvas, registerPart, release, rng } from 'room/api.js';

/** @typedef {Parameters<Parameters<typeof registerPart>[1]>[0]} PartKit */

const meta = { freestanding: true, mount: 'floor' };

/**
 * Paints the architectural floorplan & elevation drawing onto a 2D canvas.
 * @param {CanvasRenderingContext2D} ctx @param {number} w @param {number} h @param {() => number} r
 */
function paintSheet(ctx, w, h, r) {
  const pad = Math.round(w * 0.045);
  ctx.fillStyle = P.cream;
  ctx.fillRect(0, 0, w, h);

  // Subtle drafting grid.
  ctx.strokeStyle = 'rgba(138, 122, 98, 0.18)';
  ctx.lineWidth = 1;
  const step = Math.max(14, Math.round(w / 22));
  ctx.beginPath();
  for (let x = step; x < w; x += step) {
    ctx.moveTo(x, 12);
    ctx.lineTo(x, h - 12);
  }
  for (let y = step; y < h; y += step) {
    ctx.moveTo(12, y);
    ctx.lineTo(w - 12, y);
  }
  ctx.stroke();

  // Outer sheet border & title block.
  ctx.strokeStyle = '#2c2926';
  ctx.lineWidth = 2;
  ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
  const tbW = Math.round(w * 0.24);
  const tbH = Math.round(h * 0.16);
  const tbX = w - pad - tbW;
  const tbY = h - pad - tbH;
  ctx.fillStyle = '#f7f1e3';
  ctx.fillRect(tbX, tbY, tbW, tbH);
  ctx.strokeRect(tbX, tbY, tbW, tbH);

  // Floorplan walls, interior partition & door swing arc.
  const px = Math.round(w * 0.1);
  const py = Math.round(h * 0.14);
  const pw = Math.round(w * 0.46);
  const ph = Math.round(h * 0.56);
  ctx.fillStyle = 'rgba(196, 178, 152, 0.25)';
  ctx.fillRect(px, py, pw, ph);
  ctx.strokeStyle = '#221f1c';
  ctx.lineWidth = 4;
  ctx.strokeRect(px, py, pw, ph);
  const sx = px + Math.round(pw * (0.52 + r() * 0.08));
  ctx.beginPath();
  ctx.moveTo(sx, py);
  ctx.lineTo(sx, py + ph * 0.58);
  ctx.moveTo(sx, py + ph * 0.82);
  ctx.lineTo(sx, py + ph);
  ctx.stroke();
  ctx.strokeStyle = P.cobalt;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(sx, py + ph * 0.58, ph * 0.24, 0, Math.PI * 0.5);
  ctx.stroke();

  // Furniture footprints & elevation arch sketch.
  ctx.strokeStyle = '#47423c';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(px + pw * 0.1, py + ph * 0.18, pw * 0.3, ph * 0.34);
  ctx.beginPath();
  ctx.arc(sx + pw * 0.22, py + ph * 0.32, Math.min(pw, ph) * 0.13, 0, Math.PI * 2);
  ctx.stroke();

  const ex = Math.round(w * 0.62);
  const ey = Math.round(h * 0.16);
  const ew = Math.round(w * 0.28);
  const eh = Math.round(h * 0.42);
  ctx.strokeStyle = '#2b2724';
  ctx.lineWidth = 2;
  ctx.strokeRect(ex, ey, ew, eh);
  const aw = ew * 0.42;
  const ax = ex + (ew - aw) / 2;
  const sy = ey + eh * 0.44;
  ctx.fillStyle = 'rgba(184, 145, 63, 0.22)';
  ctx.beginPath();
  ctx.moveTo(ax, ey + eh);
  ctx.lineTo(ax, sy);
  ctx.arc(ax + aw / 2, sy, aw / 2, Math.PI, 0);
  ctx.lineTo(ax + aw, ey + eh);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Dimension bar & white-label title text.
  ctx.strokeStyle = P.terracotta;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(px, py + ph + 16);
  ctx.lineTo(px + pw, py + ph + 16);
  ctx.stroke();
  ctx.fillStyle = '#2c2926';
  ctx.font = `bold ${Math.max(8, Math.round(h * 0.032))}px monospace`;
  ctx.fillText('PLAN 01', tbX + 8, tbY + tbH * 0.38);
  ctx.font = `${Math.max(7, Math.round(h * 0.026))}px monospace`;
  ctx.fillText('SCALE 1:50', tbX + 8, tbY + tbH * 0.78);
}

/** @param {number} seed */
function makeDrawingTexture(seed) {
  const [w, h] = fit(512, 384);
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (ctx !== null) paintSheet(ctx, w, h, rng(seed * 73 + 19));
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  release(tex);
  return tex;
}

/**
 * Adds an angled A-frame strut in the YZ plane between `(x, y0, z0)` and `(x, y1, z1)`.
 * @param {PartKit} k @param {number} x @param {[number, number, number, number]} ends
 * @param {[number, number]} sec @param {string} mat @param {string} part
 */
function addStrut(k, x, [y0, z0, y1, z1], [w, d], mat, part) {
  const dy = y1 - y0;
  const dz = z1 - z0;
  const len = Math.max(0.02, Math.hypot(dy, dz) - 0.004);
  const pos = /** @type {[number, number, number]} */ ([x, (y0 + y1) / 2, (z0 + z1) / 2]);
  const rot = /** @type {[number, number, number]} */ ([Math.atan2(dz, dy), 0, 0]);
  k.box(w, len, d, { mat, pos, rot, part });
}

/**
 * Builds left and right A-frame trestle legs resting flush on `y = 0` plus cross-stretchers.
 * @param {PartKit} k @param {number} legX @param {number} saddleY @param {number} sledLen
 * @param {number} saddleLen @param {string} mat
 */
function buildTrestleFrame(k, legX, saddleY, sledLen, saddleLen, mat) {
  const sledH = 0.036;
  const sledW = 0.046;
  const yBot = sledH - 0.002;
  const yTop = saddleY - sledH / 2 + 0.002;
  const zB = sledLen * 0.39;
  const zT = saddleLen * 0.36;

  for (const sx of [-1, 1]) {
    const x = sx * legX;
    const t = sx < 0 ? 'L' : 'R';
    k.rounded(sledW, sledH, sledLen, 0.004, { mat, pos: [x, sledH / 2, 0], part: `sled${t}` });
    k.rounded(sledW, sledH, saddleLen, 0.004, { mat, pos: [x, saddleY, 0], part: `saddle${t}` });

    // Front & rear angled struts inset 5 mm in X (zero coplanar side faces with sled/saddle).
    addStrut(k, x, [yBot, zB, yTop, zT], [0.036, 0.036], mat, `strutF${t}`);
    addStrut(k, x, [yBot, -zB, yTop, -zT], [0.036, 0.036], mat, `strutB${t}`);

    const midY = yBot + (yTop - yBot) * 0.38;
    const midZ = zB * 0.62 + zT * 0.38;
    k.box(0.026, 0.032, Math.max(0.08, midZ * 2 - 0.042), {
      mat,
      pos: [x, midY, 0],
      part: `r${t}`,
    });

    // Brass tilt pivot bracket, axle pin & rear tilt stay.
    k.box(0.018, 0.056, 0.038, { mat: 'brass', pos: [x, saddleY + 0.04, 0], part: `hinge${t}` });
    const pinPos = /** @type {[number, number, number]} */ ([x, saddleY + 0.056, 0]);
    k.cyl(0.009, 0.009, 0.034, 12, {
      mat: 'brass',
      pos: pinPos,
      rot: [0, 0, Math.PI / 2],
      part: `p${t}`,
    });
    const stayEnds = /** @type {[number, number, number, number]} */ ([
      saddleY + 0.018,
      -saddleLen * 0.3,
      saddleY + 0.11,
      -saddleLen * 0.44,
    ]);
    addStrut(k, x, stayEnds, [0.012, 0.016], 'brass', `stay${t}`);
  }

  const span = Math.max(0.2, legX * 2 - sledW);
  const stretcherY = sledH + (saddleY - sledH) * 0.38;
  k.rounded(span, 0.044, 0.028, 0.004, { mat, pos: [0, stretcherY, -0.04], part: 'stretcher' });
  k.box(span, 0.028, 0.026, { mat, pos: [0, saddleY, -saddleLen * 0.28], part: 'upperRail' });
}

/**
 * Builds the tilted drafting board, pencil ledge, pinned drawing sheet, T-square, and drafting tools.
 * @param {PartKit} k @param {number} w @param {number} d @param {number} pivotY
 * @param {number} tiltRad @param {string} wood @param {number} seed
 */
function buildDraftingBoard(k, w, d, pivotY, tiltRad, wood, seed) {
  const parent = k.pivot('board', [0, pivotY, 0]);
  parent.rotation.x = tiltRad;
  const boardH = 0.028;
  const boardTop = boardH / 2;

  k.rounded(w, boardH, d, 0.005, { mat: wood, pos: [0, 0, 0], parent, part: 'board' });

  // Wooden pencil ledge recessed 6 mm from front board edge.
  const ledgeH = 0.022;
  const ledgeD = 0.018;
  const ledgePos = /** @type {[number, number, number]} */ ([
    0,
    boardTop + ledgeH / 2,
    d / 2 - ledgeD / 2 - 0.006,
  ]);
  k.rounded(w - 0.024, ledgeH, ledgeD, 0.003, { mat: wood, pos: ledgePos, parent, part: 'ledge' });

  // Pinned architectural drawing sheet offset +0.005 m above drafting board.
  const sheetW = Math.min(w * 0.62, w - 0.24);
  const sheetD = Math.min(d * 0.68, d - 0.16);
  const sheetX = 0.05;
  const sheetZ = -0.02;
  const sheetY = boardTop + 0.005;
  const sheetGeo = new THREE.PlaneGeometry(sheetW, sheetD);
  sheetGeo.rotateX(-Math.PI / 2);
  k.decal(sheetGeo, makeDrawingTexture(seed), {
    pos: [sheetX, sheetY, sheetZ],
    parent,
    shade: 0.72,
    gloss: 0.04,
    part: 'sheet',
  });

  // Masking-tape corners stepped +0.005 m above drawing sheet.
  /** @type {[number, number, number][]} */
  const corners = [
    [-1, -1, Math.PI / 4],
    [1, -1, -Math.PI / 4],
    [-1, 1, -Math.PI / 4],
    [1, 1, Math.PI / 4],
  ];
  for (let i = 0; i < corners.length; i++) {
    const corner = corners[i];
    if (!corner) continue;
    const [cx, cz, rotY] = corner;
    const pos = /** @type {[number, number, number]} */ ([
      sheetX + cx * (sheetW / 2 - 0.014),
      sheetY + 0.005,
      sheetZ + cz * (sheetD / 2 - 0.014),
    ]);
    k.box(0.046, 0.002, 0.014, {
      color: P.linen,
      shade: 0.78,
      pos,
      rot: [0, rotY, 0],
      parent,
      part: `t${i}`,
    });
  }

  // Hardwood & maple T-square resting cleanly above sheet.
  const tsqZ = -0.04;
  const bladeLen = Math.min(0.64, w * 0.48);
  const bx = -w / 2 + bladeLen / 2 - 0.006;
  k.rounded(0.022, 0.04, 0.24, 0.003, {
    mat: 'walnut',
    pos: [-w / 2 - 0.012, 0.004, tsqZ],
    parent,
    part: 'tsqH',
  });
  k.box(bladeLen, 0.004, 0.044, {
    mat: 'ash',
    pos: [bx, sheetY + 0.008, tsqZ],
    parent,
    part: 'tsqB',
  });
  k.box(bladeLen - 0.02, 0.002, 0.008, {
    mat: 'brass',
    pos: [bx, sheetY + 0.012, tsqZ + 0.016],
    parent,
    part: 'tsqE',
  });

  // Brass architectural scale ruler and two drafting pencils behind the pencil ledge.
  const toolZ = d / 2 - ledgeD - 0.024;
  k.box(0.28, 0.008, 0.016, {
    mat: 'brass',
    pos: [0.16, boardTop + 0.004, toolZ],
    parent,
    part: 'ruler',
  });
  k.cyl(0.004, 0.004, 0.17, 8, {
    color: P.mustard,
    pos: [-0.22, boardTop + 0.005, toolZ - 0.004],
    rot: [0, 0.04, Math.PI / 2],
    parent,
    part: 'pencilA',
  });
  k.cyl(0.004, 0.004, 0.15, 8, {
    color: P.terracotta,
    pos: [-0.02, boardTop + 0.005, toolZ + 0.003],
    rot: [0, -0.03, Math.PI / 2],
    parent,
    part: 'pencilB',
  });
}

/**
 * Builds the side wire basket and rolled blueprint tubes hung solidly off the right trestle.
 * @param {PartKit} k @param {number} legX @param {number} x @param {number} z @param {number} railY @param {number} seed
 */
function buildBlueprintBasket(k, legX, x, z, railY, seed) {
  const r = rng(seed * 41 + 7);
  const bw = 0.14;
  const bd = 0.22;
  const bh = 0.3;
  const y0 = 0.14;
  const hx = bw / 2 - 0.008;
  const hz = bd / 2 - 0.008;

  k.rounded(bw, 0.014, bd, 0.003, { mat: 'walnut', pos: [x, y0 + 0.007, z], part: 'basketBase' });
  // Brass horizontal hanger bracket tying the basket solidly to the right trestle crossbar `rR` at z = 0.
  const spanX = Math.max(0.05, x - bw / 2 - legX + 0.02);
  const mountY = Math.min(y0 + bh - 0.02, Math.max(y0 + 0.03, railY));
  k.box(spanX, 0.014, 0.032, {
    mat: 'brass',
    pos: [legX + spanX / 2 - 0.005, mountY, z],
    part: 'basketMountTop',
  });
  k.box(0.012, Math.max(0.04, mountY - y0 + 0.01), 0.032, {
    mat: 'brass',
    pos: [x - bw / 2 + 0.004, (y0 + mountY) / 2, z],
    part: 'basketMountDrop',
  });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pos = /** @type {[number, number, number]} */ ([x + sx * hx, y0 + bh / 2, z + sz * hz]);
      k.cyl(0.0045, 0.0045, bh, 8, { mat: 'brass', pos, part: `bPost${sx}${sz}` });
    }
  }
  for (const ry of [y0 + bh * 0.52, y0 + bh]) {
    for (const sx of [-1, 1]) {
      k.box(0.008, 0.008, bd - 0.012, {
        mat: 'brass',
        pos: [x + sx * hx, ry, z],
        part: `bS${ry.toFixed(2)}${sx}`,
      });
    }
    for (const sz of [-1, 1]) {
      k.box(bw - 0.024, 0.006, 0.008, {
        mat: 'brass',
        pos: [x, ry, z + sz * hz],
        part: `bE${ry.toFixed(2)}${sz}`,
      });
    }
  }

  const rolls = [
    { dx: -0.026, dz: -0.048, len: 0.46, col: P.cream, tx: -0.06, tz: 0.05 },
    { dx: 0.024, dz: 0.004, len: 0.5, col: '#dce6ee', tx: 0.05, tz: -0.04 },
    { dx: -0.02, dz: 0.056, len: 0.43, col: P.white, tx: 0.08, tz: 0.04 },
  ];
  for (let i = 0; i < rolls.length; i++) {
    const roll = rolls[i];
    if (!roll) continue;
    const rad = 0.022 + r() * 0.003;
    const parent = k.pivot(`roll${i}`, [x + roll.dx, y0 + 0.012, z + roll.dz]);
    parent.rotation.set(roll.tx, 0, roll.tz);
    k.cyl(rad, rad, roll.len, 14, {
      color: roll.col,
      shade: 0.82,
      pos: [0, roll.len / 2, 0],
      parent,
      part: `rb${i}`,
      tag: 'prop',
    });
    k.cyl(rad * 0.56, rad * 0.56, 0.006, 12, {
      color: P.black,
      pos: [0, roll.len + 0.003, 0],
      parent,
      part: `rc${i}`,
      tag: 'prop',
    });
    k.cyl(rad + 0.003, rad + 0.003, 0.016, 14, {
      mat: 'brass',
      pos: [0, roll.len * 0.56, 0],
      parent,
      part: `rg${i}`,
      tag: 'prop',
    });
  }
}

/**
 * Builds the freestanding cel-shaded architect's drafting desk.
 * @param {PartKit} k @param {RoomObject} o @param {RoomData} _R
 */
function build(k, o, _R) {
  const w = o.w ?? 1.35;
  const h = o.h ?? 0.92;
  const d = o.d ?? 0.8;
  const tiltRad = (Math.max(0, Math.min(32, o.tilt ?? 14)) * Math.PI) / 180;
  const wood = o.wood === 'walnut' || o.wood === 'ash' || o.wood === 'teak' ? o.wood : 'oak';
  const legMat = o.legs === 'black' ? 'blackSteel' : wood;
  const seed = o.seed ?? 1;
  const pivotY = Math.max(0.68, h - (d / 2) * Math.sin(tiltRad) - 0.02);
  const legX = w * 0.36;

  const saddleY = pivotY - 0.058;
  const railY = 0.034 + (saddleY - 0.016 - 0.034) * 0.38;
  buildTrestleFrame(k, legX, saddleY, d * 0.78, d * 0.42, legMat);
  buildDraftingBoard(k, w, d, pivotY, tiltRad, wood, seed);
  buildBlueprintBasket(k, legX, legX + 0.098, -0.02, railY, seed);
  k.shadow(w * 0.92, d * 0.86);
}

registerPart(['draftingDesk'], build, { freestanding: meta.freestanding });

export { build, meta };
