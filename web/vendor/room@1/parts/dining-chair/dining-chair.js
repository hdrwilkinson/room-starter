// Freestanding 360-degree dining chair in three architectural silhouettes:
// 'wishbone' (steam-bent horseshoe rail + Y-splat + woven cord), 'bentwood' (cafe arch hoop),
// and 'upholstered' (curved wraparound backrest + plush seat), all resting flush at y = 0.

import {
  curvedPanel,
  decalTexture,
  extrude,
  FABRIC,
  P,
  registerPart,
  roundRect,
  THREE,
  WOOD,
} from 'room/api.js';

/** @typedef {Parameters<typeof registerPart>[1]} PartBuilder */
/** @typedef {Parameters<PartBuilder>[0]} PartKit */
/** @typedef {{ color: string, gloss: number, shade: number, warm?: number }} FabricLook */

const meta = { freestanding: true };

/**
 * Resolves a FABRIC token or hex override.
 * @param {string | undefined} key
 * @param {string | undefined} hex
 * @param {string} fallbackKey
 * @returns {FabricLook}
 */
function resolveFabric(key, hex, fallbackKey) {
  const fb = FABRIC[fallbackKey] ?? {
    color: P.cream,
    band: P.brass,
    gloss: 0,
    shade: 0.75,
    warm: 0.6,
  };
  const tok = key !== undefined && key !== '' ? (FABRIC[key] ?? fb) : fb;
  const color = hex !== undefined && hex !== '' ? hex : tok.color;
  return {
    color,
    gloss: tok.gloss,
    shade: tok.shade,
    ...(tok.warm !== undefined ? { warm: tok.warm } : {}),
  };
}

/**
 * Sheared tapered timber leg with horizontal bottom (y = 0) and top (y = h) caps.
 * @param {number} rBot
 * @param {number} rTop
 * @param {number} h
 * @param {number} dx
 * @param {number} dz
 */
function splayedLegGeo(rBot, rTop, h, dx, dz) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, 12);
  g.translate(0, h / 2, 0);
  const pos = g.attributes['position'];
  if (pos instanceof THREE.BufferAttribute) {
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getY(i) / h;
      pos.setX(i, pos.getX(i) + dx * t);
      pos.setZ(i, pos.getZ(i) + dz * t);
    }
    g.computeVertexNormals();
  }
  return g;
}

/**
 * Procedural Danish envelope-weave paper-cord seat texture (256x256, budgeted via texmem).
 */
function cordTexture() {
  return decalTexture('diningChair:paperCord', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#dfd0b4';
    ctx.fillRect(0, 0, w, h);
    const step = w / 28;
    const midX = w / 2;
    const midY = h / 2;
    ctx.lineWidth = Math.max(1, step * 0.42);
    // Horizontal strands in top/bottom triangles, vertical strands in left/right triangles.
    for (let i = 0; i < 28; i++) {
      const p = (i + 0.5) * step;
      ctx.strokeStyle = i % 2 === 0 ? '#cdb892' : '#ebd9b8';
      ctx.beginPath();
      const dx = Math.abs(p - midY);
      ctx.moveTo(midX - dx, p);
      ctx.lineTo(midX + dx, p);
      ctx.stroke();

      ctx.strokeStyle = i % 2 === 0 ? '#c7b088' : '#e6d3b0';
      ctx.beginPath();
      const dy = Math.abs(p - midX);
      ctx.moveTo(p, midY - dy);
      ctx.lineTo(p, midY + dy);
      ctx.stroke();
    }
    // Diagonal envelope seams.
    ctx.strokeStyle = '#9e845c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, h);
    ctx.moveTo(w, 0);
    ctx.lineTo(0, h);
    ctx.stroke();
  });
}

/**
 * Evaluates a point along the continuous steam-bent wishbone horseshoe crest & arm rail (`t ∈ [0, 1]`).
 * Shared identically by the crest rail, front leg tops, rear curved posts, and Y-splat forks so
 * every structural joint meets with 0 mm tolerance.
 * @param {number} t
 * @param {number} hw
 * @param {number} hd
 * @returns {THREE.Vector3}
 */
function wishboneCrestPoint(t, hw, hd) {
  const a = -0.62 + t * (Math.PI + 1.24);
  const rx = hw + 0.008;
  const rz = hd + 0.044;
  const x = Math.cos(a) * rx;
  const z = -Math.sin(a) * rz + 0.018;
  const arch = Math.sin(t * Math.PI);
  const y = 0.675 + arch * 0.088;
  return new THREE.Vector3(x, y, z);
}

/**
 * Classic Danish wishbone dining chair: steam-bent horseshoe crest rail, Y-splat, woven cord seat.
 * @param {PartKit} k
 * @param {string} woodMat
 */
function buildWishbone(k, woodMat) {
  const seatY = 0.44;
  const hw = 0.235;
  const hd = 0.21;

  // Evaluate exact crest rail anchor points for front legs, rear curved stiles, and Y-splat forks.
  const tipR = wishboneCrestPoint(0.03, hw, hd);
  const tipL = wishboneCrestPoint(0.97, hw, hd);
  const rearJoinR = wishboneCrestPoint(0.27, hw, hd);
  const rearJoinL = wishboneCrestPoint(0.73, hw, hd);
  const forkJoinR = wishboneCrestPoint(0.42, hw, hd);
  const forkJoinL = wishboneCrestPoint(0.58, hw, hd);

  for (const side of [-1, 1]) {
    const tag = side < 0 ? 'L' : 'R';
    const fTip = side < 0 ? tipL : tipR;
    const rJoin = side < 0 ? rearJoinL : rearJoinR;

    // Front splayed leg rising from floor directly into the forward armrest rail joint.
    const fFootX = side * (hw + 0.014);
    const fFootZ = hd + 0.024;
    k.mesh(splayedLegGeo(0.011, 0.016, fTip.y, fTip.x - fFootX, fTip.z - fFootZ), {
      mat: woodMat,
      pos: [fFootX, 0, fFootZ],
      part: `legF${tag}`,
    });

    // Rear splayed leg up to seat rail, then sweeping smoothly inward to meet the horseshoe crest!
    const rFootX = side * (hw - 0.005);
    const rFootZ = -hd - 0.042;
    const rSeatX = side * (hw - 0.02);
    const rSeatZ = -hd;
    k.mesh(splayedLegGeo(0.011, 0.016, seatY + 0.012, rSeatX - rFootX, rSeatZ - rFootZ), {
      mat: woodMat,
      pos: [rFootX, 0, rFootZ],
      part: `legR${tag}`,
    });
    const backPost = [
      new THREE.Vector3(rSeatX, seatY, rSeatZ),
      new THREE.Vector3(
        (rSeatX + rJoin.x) * 0.52,
        (seatY + rJoin.y) * 0.5,
        (rSeatZ + rJoin.z) * 0.52,
      ),
      rJoin.clone(),
    ];
    k.tube(backPost, 0.015, 0.014, 10, { mat: woodMat, part: `postR${tag}` });

    // Low side stretcher bar meeting the exact front & rear leg centerlines at y = 0.19.
    const tF = 0.19 / fTip.y;
    const tR = 0.19 / (seatY + 0.012);
    const stretchPts = [
      new THREE.Vector3(fFootX + (fTip.x - fFootX) * tF, 0.19, fFootZ + (fTip.z - fFootZ) * tF),
      new THREE.Vector3(rFootX + (rSeatX - rFootX) * tR, 0.19, rFootZ + (rSeatZ - rFootZ) * tR),
    ];
    k.tube(stretchPts, 0.011, 0.011, 8, { mat: woodMat, part: `stretch${tag}` });
  }

  // Round timber seat rails framing the woven cord seat and bridging front/rear legs cleanly.
  const fSeatT = seatY / tipR.y;
  const fSeatX = hw + 0.014 + (tipR.x - (hw + 0.014)) * fSeatT;
  const fSeatZ = hd + 0.024 + (tipR.z - (hd + 0.024)) * fSeatT;

  const railFront = new THREE.CylinderGeometry(0.015, 0.015, fSeatX * 2, 12);
  railFront.rotateZ(Math.PI / 2);
  k.mesh(railFront, { mat: woodMat, pos: [0, seatY, fSeatZ], part: 'seatRailF' });

  const railBack = new THREE.CylinderGeometry(0.015, 0.015, (hw - 0.02) * 2, 12);
  railBack.rotateZ(Math.PI / 2);
  k.mesh(railBack, { mat: woodMat, pos: [0, seatY, -hd], part: 'seatRailB' });

  for (const side of [-1, 1]) {
    const railSide = [
      new THREE.Vector3(side * fSeatX, seatY, fSeatZ),
      new THREE.Vector3(side * (hw - 0.02), seatY, -hd),
    ];
    k.tube(railSide, 0.015, 0.015, 10, { mat: woodMat, part: side < 0 ? 'railSL' : 'railSR' });
  }

  // Woven Danish paper-cord seat pad framed cleanly inside the rails.
  const seatGeo = extrude(
    roundRect(fSeatX * 2 - 0.03, fSeatZ + hd - 0.022, 0.024, 4),
    0.022,
    0.004,
  );
  seatGeo.rotateX(-Math.PI / 2);
  k.decal(seatGeo, cordTexture(), {
    gloss: 0.04,
    shade: 0.8,
    warm: 0.8,
    pos: [0, seatY + 0.002, (fSeatZ - hd) / 2],
    part: 'cordSeat',
  });

  // Continuous steam-bent horseshoe crest & arm rail spanning cleanly from legFR around to legFL.
  /** @type {THREE.Vector3[]} */
  const crestPts = [];
  const segs = 28;
  for (let i = 0; i <= segs; i++) {
    const t = 0.03 + (i / segs) * 0.94;
    crestPts.push(wishboneCrestPoint(t, hw, hd));
  }
  k.tube(crestPts, 0.016, 0.016, 12, { mat: woodMat, part: 'crestArch' });
  const firstPt = crestPts[0];
  const lastPt = crestPts.at(-1);
  if (firstPt !== undefined && lastPt !== undefined) {
    k.mesh(new THREE.SphereGeometry(0.016, 10, 8), {
      mat: woodMat,
      pos: [firstPt.x, firstPt.y, firstPt.z],
      part: 'crestArch',
    });
    k.mesh(new THREE.SphereGeometry(0.016, 10, 8), {
      mat: woodMat,
      pos: [lastPt.x, lastPt.y, lastPt.z],
      part: 'crestArch',
    });
  }

  // Signature Y-shaped wishbone back splat joining the rear seat rail directly into the top crest arch.
  const yHub = new THREE.Vector3(0, 0.605, -hd - 0.024);
  const stemPts = [
    new THREE.Vector3(0, seatY + 0.004, -hd),
    new THREE.Vector3(0, 0.54, -hd - 0.018),
    yHub.clone(),
  ];
  k.tube(stemPts, 0.014, 0.012, 10, { mat: woodMat, part: 'wishboneSplat' });
  for (const forkEnd of [forkJoinL, forkJoinR]) {
    const forkPts = [
      yHub.clone(),
      yHub
        .clone()
        .lerp(forkEnd, 0.52)
        .add(new THREE.Vector3(0, 0.004, -0.005)),
      forkEnd.clone(),
    ];
    k.tube(forkPts, 0.011, 0.01, 10, { mat: woodMat, part: 'wishboneSplat' });
  }
}

/**
 * Steam-bent Thonet-inspired cafe dining chair with twin arched back hoops, ring stretcher
 * anchored into all 4 legs, and woven cord seat inlay.
 * @param {PartKit} k
 * @param {string} woodMat
 */
function buildBentwood(k, woodMat) {
  const seatY = 0.45;
  const seatR = 0.215;
  const legH = seatY - 0.006;

  // Four slender tapered splayed legs resting strictly flush at y = 0 with brushed brass ferrules.
  /** @type {[number, number, number, number, string][]} */
  const legs = [
    [-0.185, 0.19, 0.03, -0.035, 'legFL'],
    [0.185, 0.19, -0.03, -0.035, 'legFR'],
    [-0.175, -0.21, 0.025, 0.045, 'legBL'],
    [0.175, -0.21, -0.025, 0.045, 'legBR'],
  ];
  for (const [fx, fz, dx, dz, part] of legs) {
    k.mesh(splayedLegGeo(0.011, 0.015, legH, dx, dz), {
      mat: woodMat,
      pos: [fx, 0, fz],
      part,
    });
    k.cyl(0.0125, 0.0115, 0.028, 12, {
      mat: 'brass',
      pos: [fx + dx * (0.014 / legH), 0.014, fz + dz * (0.014 / legH)],
      part: `ferrule_${part}`,
    });
  }

  // Steam-bent under-seat oval ring stretcher passing cleanly through all 4 legs at y = 0.28.
  const ringY = 0.28;
  const rt = ringY / legH;
  const legPts = legs.map(
    ([fx, fz, dx, dz]) => new THREE.Vector3(fx + dx * rt, ringY, fz + dz * rt),
  );
  // Closed loop: FL -> FR -> BR -> BL -> FL via CatmullRomCurve3 so ring touches every leg!
  const ringCurve = new THREE.CatmullRomCurve3(
    [legPts[0], legPts[1], legPts[3], legPts[2]].filter(p => p !== undefined),
    true,
  );
  const ringPts = ringCurve.getPoints(28);
  k.tube(ringPts, 0.0105, 0.0105, 8, { mat: woodMat, part: 'ringStretcher' });

  // Contoured circular timber saddle seat rim + recessed woven cord medallion inlay.
  k.cyl(seatR, seatR - 0.008, 0.028, 28, {
    mat: woodMat,
    pos: [0, seatY, 0],
    part: 'seat',
  });
  const inlayGeo = new THREE.CylinderGeometry(seatR - 0.03, seatR - 0.03, 0.004, 24);
  k.decal(inlayGeo, cordTexture(), {
    gloss: 0.04,
    shade: 0.8,
    warm: 0.8,
    pos: [0, seatY + 0.014, 0],
    part: 'seatInlay',
  });

  // Tall outer & inner steam-bent arch hoops rising cleanly from rear seat rim to y = 0.80.
  /** @type {THREE.Vector3[]} */
  const outerArch = [];
  /** @type {THREE.Vector3[]} */
  const innerArch = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const a = t * Math.PI;
    const xOut = Math.cos(a) * 0.18;
    const yOut = seatY + Math.sin(a) * 0.35;
    const zOut = -0.145 - Math.sin(a) * 0.092;
    outerArch.push(new THREE.Vector3(xOut, yOut, zOut));

    const xIn = Math.cos(a) * 0.112;
    const yIn = seatY + Math.sin(a) * 0.285;
    const zIn = -0.152 - Math.sin(a) * 0.072;
    innerArch.push(new THREE.Vector3(xIn, yIn, zIn));
  }
  k.tube(outerArch, 0.014, 0.014, 10, { mat: woodMat, part: 'outerHoop' });
  k.tube(innerArch, 0.011, 0.011, 10, { mat: woodMat, part: 'innerHoop' });

  // Curved horizontal lumbar bar joining cleanly onto the outer hoop at both ends (`y = 0.67`).
  /** @type {THREE.Vector3[]} */
  const lumbarPts = [];
  const sinA = (0.67 - seatY) / 0.35;
  const aLum = Math.asin(Math.min(0.99, sinA));
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const a = aLum + t * (Math.PI - 2 * aLum);
    lumbarPts.push(
      new THREE.Vector3(
        Math.cos(a) * 0.18,
        0.67,
        -0.145 - Math.sin(aLum) * 0.092 - Math.sin(t * Math.PI) * 0.025,
      ),
    );
  }
  k.tube(lumbarPts, 0.016, 0.016, 10, { mat: woodMat, part: 'lumbarBar' });
}

/**
 * Scandinavian upholstered dining chair with smooth curved wraparound shell and plush seat cushion.
 * @param {PartKit} k
 * @param {string} woodMat
 * @param {FabricLook} fab
 */
function buildUpholstered(k, woodMat, fab) {
  const seatY = 0.42;

  // Tapered splayed solid wood legs + cross under-frame resting flush at y = 0.
  /** @type {[number, number, number, number, string][]} */
  const legs = [
    [-0.21, 0.2, 0.035, -0.03, 'legFL'],
    [0.21, 0.2, -0.035, -0.03, 'legFR'],
    [-0.205, -0.22, 0.035, 0.045, 'legBL'],
    [0.205, -0.22, -0.035, 0.045, 'legBR'],
  ];
  for (const [fx, fz, dx, dz, part] of legs) {
    k.mesh(splayedLegGeo(0.012, 0.019, seatY - 0.012, dx, dz), {
      mat: woodMat,
      pos: [fx, 0, fz],
      part,
    });
  }
  // Under-seat timber apron rails.
  k.rounded(0.38, 0.032, 0.36, 0.006, {
    mat: woodMat,
    pos: [0, seatY - 0.022, -0.005],
    part: 'underFrame',
  });

  // Plump upholstered seat cushion.
  k.cushion(0.46, 0.075, 0.43, {
    ...fab,
    pos: [0, seatY + 0.032, 0.01],
    part: 'seatCushion',
  });

  // Smooth continuous wraparound curved backrest shell (`curvedPanel` — crisp front & 180-deg back).
  const shellW = 0.46;
  const shellH = 0.22;
  const shellT = 0.056;
  const shellR = 0.27;
  const shellY = 0.565;
  const shellZ = -0.225;
  const panel = curvedPanel(shellW, shellH, shellT, shellR, 22);
  // curvedPanel curves from z = 0 at center forward toward +z at wings; place back center at shellZ.
  k.mesh(panel.face, {
    ...fab,
    pos: [0, shellY, shellZ],
    part: 'backShell',
    noSettle: true,
  });
  k.mesh(panel.rim, {
    ...fab,
    pos: [0, shellY, shellZ],
    part: 'backShell',
    noSettle: true,
  });

  // Sculpted rear timber spine supports rising cleanly from underFrame right into the curved back shell!
  const spineX = 0.145;
  const thS = Math.asin(Math.min(0.99, spineX / shellR));
  const shellAtX_Z = shellZ + (shellR - shellR * Math.cos(thS));
  for (const side of [-1, 1]) {
    const spine = [
      new THREE.Vector3(side * spineX, seatY - 0.018, -0.175),
      new THREE.Vector3(side * spineX, 0.52, shellAtX_Z - 0.012),
      new THREE.Vector3(side * spineX, shellY + shellH * 0.55, shellAtX_Z + 0.005),
    ];
    k.tube(spine, 0.016, 0.013, 10, { mat: woodMat, part: side < 0 ? 'backPostL' : 'backPostR' });
  }
}

/** @type {PartBuilder} */
function build(k, o, _R) {
  const style =
    o.style === 'bentwood' || o.style === 'upholstered' || o.style === 'wishbone'
      ? o.style
      : 'wishbone';
  const defaultWood = style === 'wishbone' ? 'oak' : 'walnut';
  const woodMat = o.wood !== undefined && WOOD[o.wood] !== undefined ? o.wood : defaultWood;
  const fab = resolveFabric(o.fabric, o.color, 'boucle');

  if (style === 'bentwood') {
    buildBentwood(k, woodMat);
  } else if (style === 'upholstered') {
    buildUpholstered(k, woodMat, fab);
  } else {
    buildWishbone(k, woodMat);
  }

  k.shadow(0.48, 0.48, [0, 0.002, 0]);
}

registerPart(['diningChair'], build, meta);

export { build, meta };
