// Full-length freestanding floor mirror: arch or rectangular silhouette, finished rear backing,
// subtle angled rear easel stand flush on y = 0, and diagonal cel reflection sheen.

import { THREE, decalTexture, registerPart } from 'room/api.js';

/** @typedef {Parameters<Parameters<typeof registerPart>[1]>[0]} PartKit */

const meta = { freestanding: true, mount: 'floor' };

/**
 * Resolves the frame material token key.
 * @param {string | undefined} raw
 * @returns {'brass' | 'walnut' | 'blackSteel' | 'oak'}
 */
function frameMatKey(raw) {
  if (raw === 'walnut') return 'walnut';
  if (raw === 'black') return 'blackSteel';
  if (raw === 'oak') return 'oak';
  return 'brass';
}

/**
 * Creates a cool silvered mirror canvas texture with crisp diagonal cel reflection ribbons.
 * @returns {THREE.CanvasTexture}
 */
function makeMirrorTexture() {
  return decalTexture('floor-mirror:glass', 256, 512, (ctx, w, h) => {
    // Cool vertical cel glass wash.
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#e2edf0');
    grad.addColorStop(0.55, '#cfe0e5');
    grad.addColorStop(1, '#bccfd6');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle upper horizon tint band.
    ctx.fillStyle = 'rgba(255, 252, 245, 0.22)';
    ctx.fillRect(0, 0, w, h * 0.34);

    // Diagonal cel specular reflection ribbons.
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.rotate(-0.56);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.fillRect(-w * 0.9, -h * 0.24, w * 1.8, h * 0.085);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
    ctx.fillRect(-w * 0.9, -h * 0.13, w * 1.8, h * 0.022);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.fillRect(-w * 0.9, h * 0.12, w * 1.8, h * 0.055);

    ctx.fillStyle = 'rgba(130, 155, 168, 0.16)';
    ctx.fillRect(-w * 0.9, h * 0.21, w * 1.8, h * 0.045);
    ctx.restore();

    // Fine inner bevel edge sheen.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = Math.max(2, Math.round(w * 0.018));
    ctx.strokeRect(4, 4, w - 8, h - 8);
  });
}

/**
 * Appends an arch or rounded-rectangle contour to a 2D shape or path from `y0` to `y1`.
 * @param {THREE.Shape | THREE.Path} path
 * @param {number} hw
 * @param {number} y0
 * @param {number} y1
 * @param {boolean} isArch
 * @param {boolean} ccw
 */
function traceContour(path, hw, y0, y1, isArch, ccw) {
  if (isArch) {
    const springY = Math.max(y0 + 0.02, y1 - hw);
    if (ccw) {
      path.moveTo(-hw, y0);
      path.lineTo(hw, y0);
      path.lineTo(hw, springY);
      path.absarc(0, springY, hw, 0, Math.PI, false);
      path.lineTo(-hw, y0);
    } else {
      path.moveTo(-hw, y0);
      path.lineTo(-hw, springY);
      path.absarc(0, springY, hw, Math.PI, 0, true);
      path.lineTo(hw, y0);
      path.lineTo(-hw, y0);
    }
    return;
  }

  const r = Math.min(0.012, hw * 0.2);
  if (ccw) {
    path.moveTo(-hw + r, y0);
    path.lineTo(hw - r, y0);
    path.quadraticCurveTo(hw, y0, hw, y0 + r);
    path.lineTo(hw, y1 - r);
    path.quadraticCurveTo(hw, y1, hw - r, y1);
    path.lineTo(-hw + r, y1);
    path.quadraticCurveTo(-hw, y1, -hw, y1 - r);
    path.lineTo(-hw, y0 + r);
    path.quadraticCurveTo(-hw, y0, -hw + r, y0);
  } else {
    path.moveTo(-hw + r, y0);
    path.quadraticCurveTo(-hw, y0, -hw, y0 + r);
    path.lineTo(-hw, y1 - r);
    path.quadraticCurveTo(-hw, y1, -hw + r, y1);
    path.lineTo(hw - r, y1);
    path.quadraticCurveTo(hw, y1, hw, y1 - r);
    path.lineTo(hw, y0 + r);
    path.quadraticCurveTo(hw, y0, hw - r, y0);
    path.lineTo(-hw + r, y0);
  }
}

/**
 * Builds the hollow extruded mirror frame centred along Z (`-depth/2 .. +depth/2`).
 * @param {number} w
 * @param {number} h
 * @param {number} fw
 * @param {number} depth
 * @param {boolean} isArch
 * @returns {THREE.BufferGeometry}
 */
function makeFrameGeo(w, h, fw, depth, isArch) {
  const outer = new THREE.Shape();
  traceContour(outer, w / 2, 0, h, isArch, true);
  const hole = new THREE.Path();
  traceContour(hole, w / 2 - fw, fw, h - fw, isArch, false);
  outer.holes.push(hole);

  const bevel = 0.0025;
  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: Math.max(0.004, depth - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    curveSegments: isArch ? 18 : 6,
  });
  geo.translate(0, 0, -depth / 2 + bevel);
  return geo;
}

/**
 * Builds a solid arch/rect panel for the finished rear backing.
 * @param {number} w
 * @param {number} h
 * @param {number} fw
 * @param {number} thickness
 * @param {boolean} isArch
 * @returns {THREE.BufferGeometry}
 */
function makeBackingGeo(w, h, fw, thickness, isArch) {
  const shape = new THREE.Shape();
  const inset = fw + 0.002;
  traceContour(shape, w / 2 - inset, inset, h - inset, isArch, true);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: isArch ? 18 : 6,
  });
  geo.translate(0, 0, -thickness / 2);
  return geo;
}

/**
 * Builds the front-facing mirror glass pane with normalized `[0..1]` UVs for cel sheen mapping.
 * @param {number} w
 * @param {number} h
 * @param {number} fw
 * @param {boolean} isArch
 * @returns {THREE.BufferGeometry}
 */
function makeGlassGeo(w, h, fw, isArch) {
  const inset = fw + 0.002;
  const innerW = w - inset * 2;
  const innerH = h - inset * 2;
  const shape = new THREE.Shape();
  traceContour(shape, innerW / 2, inset, h - inset, isArch, true);
  const geo = new THREE.ShapeGeometry(shape, isArch ? 18 : 6);
  const pos = geo.attributes['position'];
  if (pos instanceof THREE.BufferAttribute) {
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = (pos.getX(i) + innerW / 2) / Math.max(0.01, innerW);
      uv[i * 2 + 1] = (pos.getY(i) - inset) / Math.max(0.01, innerH);
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  return geo;
}

/**
 * Builds the angled rear easel stand resting flush on `y = 0`.
 * @param {PartKit} k
 * @param {{ w: number, h: number, d: number, pivotZ: number, lean: number, matKey: string }} cfg
 */
function buildEaselStand(k, { w, h, d, pivotZ, lean, matKey }) {
  const hingeY = h * 0.62;
  const zBackAtHinge = pivotZ - hingeY * Math.sin(lean) - 0.014 * Math.cos(lean);
  const zFoot = Math.min(zBackAtHinge - 0.14, -d * 0.48);
  const legX = w * 0.3;
  const footH = 0.014;

  // Hinge bar mounted cleanly behind the backing panel.
  k.rounded(legX * 2 + 0.04, 0.026, 0.018, 0.003, {
    mat: matKey,
    pos: [0, hingeY, zBackAtHinge - 0.015],
    part: 'easelHinge',
  });

  const dy = hingeY - footH;
  const dz = zBackAtHinge - 0.016 - zFoot;
  const legLen = Math.max(0.1, Math.hypot(dy, dz) - 0.004);
  const legAng = Math.atan2(dz, dy);

  for (const sx of [-1, 1]) {
    const x = sx * legX;
    const tag = sx < 0 ? 'L' : 'R';
    // Flat floor foot pad resting flush at y = 0.
    k.rounded(0.032, footH, 0.044, 0.003, {
      mat: matKey,
      pos: [x, footH / 2, zFoot],
      part: `easelFoot${tag}`,
    });
    // Angled rear easel leg.
    k.box(0.022, legLen, 0.022, {
      mat: matKey,
      pos: [x, (footH + hingeY) / 2, (zFoot + zBackAtHinge - 0.016) / 2],
      rot: [legAng, 0, 0],
      part: `easelLeg${tag}`,
    });
  }

  // Horizontal easel cross-rail (6 mm slimmer in Z than legs to avoid coplanar overlap).
  const midFrac = 0.38;
  const crossY = footH + dy * midFrac;
  const crossZ = zFoot + dz * midFrac;
  k.box(legX * 2 - 0.022, 0.022, 0.014, {
    mat: matKey,
    pos: [0, crossY, crossZ],
    part: 'easelCross',
  });

  // Brass restraint stay rod linking easel cross-rail to mirror rear backing.
  const zBackAtCross = pivotZ - crossY * Math.sin(lean) - 0.014 * Math.cos(lean);
  const stayLen = Math.max(0.04, zBackAtCross - crossZ - 0.014);
  k.cyl(0.0045, 0.0045, stayLen, 10, {
    mat: 'brass',
    pos: [0, crossY, (crossZ + zBackAtCross) / 2],
    rot: [Math.PI / 2, 0, 0],
    part: 'easelStay',
  });
}

/**
 * Builds the freestanding full-length cel-shaded floor mirror.
 * @param {PartKit} k
 * @param {RoomObject} o
 * @param {RoomData} _R
 */
function build(k, o, _R) {
  const w = o.w ?? 0.68;
  const h = o.h ?? 1.78;
  const d = o.d ?? 0.18;
  const isArch = o.shape !== 'rect';
  const matKey = frameMatKey(o.frame);
  const backMat = matKey === 'walnut' ? 'oak' : 'walnut';

  const frameW = 0.036;
  const frameD = 0.032;
  const lean = (4.5 * Math.PI) / 180;
  const pivotZ = d * 0.34;
  // Exact lift compensating for frame bevel (0.0025 m) and tilt so lowest edge sits flush at y = 0.
  const pivotY = (frameD / 2) * Math.sin(lean) + 0.0025 * Math.cos(lean);

  const mirror = k.pivot('mirror', [0, pivotY, pivotZ]);
  mirror.rotation.x = -lean;

  // Hollow extruded outer frame spanning z = -0.016 .. +0.016.
  k.mesh(makeFrameGeo(w, h, frameW, frameD, isArch), {
    mat: matKey,
    parent: mirror,
    part: 'frame',
  });

  // Finished timber rear backing panel spanning z = -0.011 .. -0.003 (stepped 5 mm from frame back).
  k.mesh(makeBackingGeo(w, h, frameW, 0.008, isArch), {
    mat: backMat,
    pos: [0, 0, -0.007],
    parent: mirror,
    part: 'backing',
  });

  // Cool silvered mirror glass pane at z = +0.006 (+0.009 m ahead of backing, recessed inside frame).
  k.decal(makeGlassGeo(w, h, frameW, isArch), makeMirrorTexture(), {
    mat: 'mirror',
    pos: [0, 0, 0.006],
    parent: mirror,
    part: 'glass',
  });

  // Rear angled easel stand resting cleanly on y = 0.
  buildEaselStand(k, { w, h, d, pivotZ, lean, matKey });

  k.shadow(w * 0.9, Math.max(0.24, d * 1.4));
}

registerPart(['floorMirror'], build, { freestanding: meta.freestanding });

export { build, meta };
