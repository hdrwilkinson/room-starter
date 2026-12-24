// Freestanding 360-degree lounge armchair in four architectural silhouettes:
// 'midcentury' (Danish timber frame with tufted cushions), 'lounge' (moulded bent-plywood
// shells with pale birch ply edges & tufted superellipsoid cushions), 'boucle' (barrel tub),
// and 'sling' (leather & wood).

import {
  FABRIC,
  P,
  THREE,
  WOOD,
  pillowGeo,
  registerPart,
  scoopShell,
  tuftTexture,
} from 'room/api.js';

/** @typedef {Parameters<typeof registerPart>[1]} PartBuilder */
/** @typedef {Parameters<PartBuilder>[0]} PartKit */
/** @typedef {{ color: string, gloss: number, shade: number, warm?: number }} FabricLook */

const meta = { freestanding: true };

/**
 * Resolves a FABRIC token or hex color override.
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
 * Sheared tapered leg resting strictly flat at y = 0 and rising to (dx, h, dz).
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
 * Mid-century Danish timber-frame lounge armchair with slatted finished back and sculpted arms.
 * @param {PartKit} k
 * @param {FabricLook} fab
 * @param {string} woodMat
 */
function buildMidcentury(k, fab, woodMat) {
  const seatW = 0.58;
  const armSpan = 0.34;
  const legFrontH = 0.56;
  const legRearH = 0.36;

  // Front legs rising continuously to support the sculpted armrests, plus angled rear legs.
  for (const side of [-1, 1]) {
    const tag = side < 0 ? 'L' : 'R';
    const xOut = side * armSpan;
    // Front leg: y = 0 at z = 0.32 -> y = 0.56 at z = 0.25.
    k.mesh(splayedLegGeo(0.014, 0.022, legFrontH, -side * 0.015, -0.07), {
      mat: woodMat,
      pos: [xOut, 0, 0.32],
      part: `legF${tag}`,
    });
    // Rear leg: y = 0 at z = -0.34 -> y = 0.36 at z = -0.22.
    k.mesh(splayedLegGeo(0.014, 0.022, legRearH, -side * 0.015, 0.12), {
      mat: woodMat,
      pos: [xOut, 0, -0.34],
      part: `legR${tag}`,
    });
    // Angled rear backrest stile continuing up from seat junction to y = 0.74.
    const stilePts = [
      new THREE.Vector3(xOut - side * 0.015, 0.33, -0.22),
      new THREE.Vector3(xOut - side * 0.015, 0.54, -0.29),
      new THREE.Vector3(xOut - side * 0.015, 0.74, -0.36),
    ];
    k.tube(stilePts, 0.02, 0.016, 10, { mat: woodMat, part: `stile${tag}` });

    // Sculpted side seat rail (gently pitched backward for lounge ergonomics).
    const railPts = [
      new THREE.Vector3(xOut - side * 0.015, 0.34, 0.26),
      new THREE.Vector3(xOut - side * 0.015, 0.29, -0.21),
    ];
    k.tube(railPts, 0.02, 0.02, 10, { mat: woodMat, part: `rail${tag}` });

    // Sculpted cantilevered timber arm paddle joining front leg top to rear stile.
    k.rounded(0.062, 0.028, 0.62, 0.011, {
      mat: woodMat,
      pos: [xOut - side * 0.012, 0.565, -0.02],
      rot: [0.05, 0, 0],
      part: `arm${tag}`,
    });
  }

  // Front & rear seat cross stretchers + timber slat deck.
  k.rounded(seatW + 0.06, 0.036, 0.044, 0.008, {
    mat: woodMat,
    pos: [0, 0.335, 0.25],
    part: 'frontRail',
  });
  k.rounded(seatW + 0.06, 0.036, 0.044, 0.008, {
    mat: woodMat,
    pos: [0, 0.29, -0.2],
    part: 'rearRail',
  });
  for (let i = 0; i < 3; i++) {
    const sz = -0.11 + i * 0.13;
    const sy = 0.302 + i * 0.012;
    k.rounded(seatW + 0.03, 0.018, 0.065, 0.005, {
      mat: woodMat,
      pos: [0, sy, sz],
      part: `slat${i}`,
    });
  }

  // Architectural slatted back frame (crisp 180-degree view from behind).
  k.rounded(seatW + 0.07, 0.042, 0.026, 0.009, {
    mat: woodMat,
    pos: [0, 0.72, -0.352],
    rot: [-0.32, 0, 0],
    part: 'crestRail',
  });
  for (let i = -2; i <= 2; i++) {
    k.rounded(0.032, 0.42, 0.018, 0.005, {
      mat: woodMat,
      pos: [i * 0.11, 0.52, -0.285],
      rot: [-0.32, 0, 0],
      part: `backSpindle${i + 2}`,
    });
  }

  // Plump tufted upholstered lounge seat & angled backrest cushions.
  const crease = '#1f1b18';
  const seatTex = tuftTexture({ base: fab.color, crease, cols: 2, rows: 1, buttons: true });
  const backTex = tuftTexture({ base: fab.color, crease, cols: 2, rows: 1, buttons: true });
  k.decal(pillowGeo(seatW, 0.135, 0.54, { thin: 'y', crown: 0.18 }), seatTex, {
    color: '#ffffff',
    gloss: fab.gloss,
    shade: fab.shade,
    ...(fab.warm !== undefined ? { warm: fab.warm } : {}),
    pos: [0, 0.398, 0.03],
    rot: [-0.08, 0, 0],
    part: 'seatCushion',
    noSettle: true,
  });
  k.decal(pillowGeo(seatW - 0.016, 0.4, 0.125, { thin: 'z', crown: 0.18 }), backTex, {
    color: '#ffffff',
    gloss: fab.gloss,
    shade: fab.shade,
    ...(fab.warm !== undefined ? { warm: fab.warm } : {}),
    pos: [0, 0.6, -0.195],
    rot: [-0.32, 0, 0],
    part: 'backCushion',
    noSettle: true,
  });
}

/**
 * Moulded bent-plywood lounge armchair: cupped walnut shells showing pale birch ply edges,
 * tufted superellipsoid cushions, concave walnut arm cheeks, scrolled arm pads, and 5-star base.
 * @param {PartKit} k
 * @param {FabricLook} fab
 * @param {string} woodMat
 */
function buildPlyLounge(k, fab, woodMat) {
  const shellMat = woodMat === 'walnut' ? 'walnutShell' : woodMat;
  const D2R = Math.PI / 180;
  const W = 0.56;
  const armX = W / 2 + 0.088;

  // 5-star cast black-aluminium swivel base resting strictly flat at y = 0.
  for (let i = 0; i < 5; i++) {
    const a = (i * 72 + 90) * D2R;
    const x = Math.cos(a) * 0.35;
    const z = Math.sin(a) * 0.35 + 0.02;
    k.tube([new THREE.Vector3(0, 0.145, 0.02), new THREE.Vector3(x, 0.024, z)], 0.019, 0.012, 8, {
      mat: 'blackAlu',
      part: `spoke${i}`,
      noSettle: true,
    });
    k.cyl(0.014, 0.016, 0.016, 10, {
      mat: 'blackAlu',
      pos: [x, 0.008, z],
      part: `glide${i}`,
      noSettle: true,
    });
  }
  k.cyl(0.034, 0.04, 0.14, 14, {
    mat: 'blackAlu',
    pos: [0, 0.21, 0],
    part: 'column',
    noSettle: true,
  });
  k.rounded(0.19, 0.028, 0.21, 0.008, {
    mat: 'blackAlu',
    pos: [0, 0.295, 0],
    part: 'swivel',
    noSettle: true,
  });

  const crease = '#161312';
  const cushionTex = tuftTexture({ base: fab.color, crease, cols: 2, rows: 1, buttons: true });

  /**
   * @param {number} w
   * @param {number} h
   * @param {Parameters<typeof scoopShell>[3]} opt
   * @param {THREE.Matrix4} m
   * @param {string} part
   */
  const addShell = (w, h, opt, m, part) => {
    const s = scoopShell(w, h, 0.02, opt);
    s.face.applyMatrix4(m);
    s.rim.applyMatrix4(m);
    k.mesh(s.face, { mat: shellMat, part, noSettle: true });
    k.mesh(s.rim, { mat: 'plyEdge', part, noSettle: true });
  };

  /**
   * @param {number} w
   * @param {number} h
   * @param {number} d
   * @param {Parameters<typeof pillowGeo>[3]} opt
   * @param {THREE.Matrix4} m
   * @param {string} part
   * @param {THREE.CanvasTexture} tex
   */
  const addPillow = (w, h, d, opt, m, part, tex) => {
    const g = pillowGeo(w, h, d, opt);
    g.applyMatrix4(m);
    k.decal(g, tex, {
      color: '#ffffff',
      gloss: Math.max(0.18, fab.gloss),
      shade: fab.shade,
      part,
      noSettle: true,
    });
  };

  // Seat shell & tufted cushion (gently pitched back).
  const seatM = new THREE.Matrix4().compose(
    new THREE.Vector3(0, 0.355, 0.06),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(-14 * D2R, 0, 0)),
    new THREE.Vector3(1, 1, 1),
  );
  const seatShellLocal = new THREE.Matrix4().compose(
    new THREE.Vector3(0, -0.068, 0.295),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)),
    new THREE.Vector3(1, 1, 1),
  );
  addShell(
    W + 0.12,
    0.58,
    { cup: 0.02, bow: 0.012, wall: 0.075, from: 0.8, wall0: 0.5 },
    seatM.clone().multiply(seatShellLocal),
    'seatShell',
  );
  addPillow(W + 0.07, 0.128, 0.55, { thin: 'y', crown: 0.2 }, seatM, 'seatPillow', cushionTex);

  // Lower back shell & pillow + headrest shell & pillow.
  const backM = new THREE.Matrix4().compose(
    new THREE.Vector3(0, 0.45, -0.22),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(-24 * D2R, 0, 0)),
    new THREE.Vector3(1, 1, 1),
  );
  addShell(
    W + 0.18,
    0.34,
    { cup: 0.022, bow: 0.01, wall: 0.06, from: 0.8 },
    backM.clone().multiply(new THREE.Matrix4().makeTranslation(0, -0.17, -0.036)),
    'backShell',
  );
  addPillow(
    W + 0.13,
    0.31,
    0.105,
    { thin: 'z', crown: 0.2 },
    backM.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.028)),
    'backPillow',
    cushionTex,
  );

  const headM = new THREE.Matrix4().compose(
    new THREE.Vector3(0, 0.72, -0.35),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(-20 * D2R, 0, 0)),
    new THREE.Vector3(1, 1, 1),
  );
  addShell(
    W + 0.12,
    0.26,
    { cup: 0.02, bow: 0.01, wall: 0.055, from: 0.8 },
    headM.clone().multiply(new THREE.Matrix4().makeTranslation(0, -0.13, -0.036)),
    'headShell',
  );
  addPillow(
    W + 0.07,
    0.24,
    0.1,
    { thin: 'z', crown: 0.2 },
    headM.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.028)),
    'headPillow',
    cushionTex,
  );

  // Twin rear aluminium spines bridging lower back & headrest + walnut cheeks + rolled arm pads.
  for (const s of [-1, 1]) {
    const tag = s < 0 ? 'L' : 'R';
    k.tube(
      [
        new THREE.Vector3(s * 0.145, 0.42, -0.295),
        new THREE.Vector3(s * 0.145, 0.59, -0.375),
        new THREE.Vector3(s * 0.145, 0.74, -0.425),
      ],
      0.011,
      0.011,
      8,
      { mat: 'blackAlu', part: `spine${tag}`, noSettle: true },
    );

    const armM = new THREE.Matrix4().compose(
      new THREE.Vector3(s * armX, 0.52, -0.04),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(3 * D2R, 0, 0)),
      new THREE.Vector3(1, 1, 1),
    );
    const gArm = pillowGeo(0.11, 0.066, 0.42, {
      thin: 'y',
      e1: 0.35,
      e2: 0.28,
      crown: 0.08,
      curl: 0.055,
    });
    gArm.applyMatrix4(armM);
    k.mesh(gArm, {
      color: fab.color,
      gloss: Math.max(0.22, fab.gloss),
      shade: fab.shade,
      part: `armPad${tag}`,
      noSettle: true,
    });

    // Concave walnut plywood cheek + pale ply front sweep.
    const front = new THREE.CubicBezierCurve(
      new THREE.Vector2(0.12, 0.33),
      new THREE.Vector2(0.035, 0.35),
      new THREE.Vector2(-0.01, 0.41),
      new THREE.Vector2(-0.03, 0.51),
    );
    const sh = new THREE.Shape();
    sh.moveTo(-0.24, 0.29);
    sh.lineTo(front.v0.x, front.v0.y);
    sh.bezierCurveTo(front.v1.x, front.v1.y, front.v2.x, front.v2.y, front.v3.x, front.v3.y);
    sh.lineTo(-0.24, 0.51);
    sh.closePath();
    const gCheek = new THREE.ExtrudeGeometry(sh, {
      depth: 0.02,
      bevelEnabled: false,
      curveSegments: 14,
    });
    gCheek.rotateY(-Math.PI / 2);
    const cx = s * (armX - 0.02);
    gCheek.translate(cx + 0.01, 0, 0);
    k.mesh(gCheek, { mat: shellMat, part: `cheek${tag}`, noSettle: true });
    k.tube(
      front.getPoints(14).map(p => new THREE.Vector3(cx, p.y, p.x)),
      0.011,
      0.011,
      6,
      { mat: 'plyEdge', part: `cheek${tag}`, noSettle: true },
    );
    k.rounded(0.034, 0.038, 0.068, 0.008, {
      mat: 'blackAlu',
      pos: [s * armX, 0.48, -0.27],
      part: `armBracket${tag}`,
      noSettle: true,
    });
  }
}

/**
 * Curved sculptural boucle barrel / tub lounge chair with enveloping 360-degree rounded shell.
 * @param {PartKit} k
 * @param {FabricLook} fab
 * @param {string} woodMat
 */
function buildBoucleTub(k, fab, woodMat) {
  const legH = 0.085;
  const plinthY = legH + 0.085;
  const baseR = 0.35;

  // 4 stubby tapered feet tucked cleanly beneath the barrel base (flush at y = 0).
  const footAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
  footAngles.forEach((a, i) => {
    const fx = Math.cos(a) * 0.235;
    const fz = Math.sin(a) * 0.235;
    k.mesh(splayedLegGeo(0.022, 0.032, legH + 0.01, -Math.cos(a) * 0.02, -Math.sin(a) * 0.02), {
      mat: woodMat,
      pos: [fx, 0, fz],
      part: `foot${i}`,
    });
  });

  // Upholstered circular lower drum base.
  k.cyl(baseR, baseR - 0.015, 0.17, 28, {
    ...fab,
    pos: [0, plinthY, 0],
    part: 'tubBase',
  });

  // Deep plush circular seat cushion resting cleanly on top of the drum.
  k.cyl(baseR - 0.035, baseR - 0.028, 0.12, 28, {
    ...fab,
    pos: [0, legH + 0.23, 0.03],
    part: 'seatDrum',
  });
  k.cushion(0.5, 0.095, 0.48, {
    ...fab,
    pos: [0, legH + 0.295, 0.035],
    part: 'seatCrown',
  });

  // Sculpted horseshoe enveloping backrest & integrated arms (13 smooth overlapping lobes around -Z).
  const segs = 13;
  const shellR = 0.31;
  const arcStart = Math.PI * 0.14;
  const arcEnd = Math.PI * 0.86;
  for (let i = 0; i < segs; i++) {
    const t = i / (segs - 1);
    const a = arcStart + t * (arcEnd - arcStart);
    const archFactor = Math.sin(t * Math.PI);
    const colH = 0.34 + archFactor * 0.19;
    const px = Math.cos(a) * shellR;
    const pz = -Math.sin(a) * shellR;
    const baseY = legH + 0.16;

    // Rounded vertical lobe column forming continuous sculpted curve inside AND 180-degree outside.
    k.cyl(0.072, 0.074, colH, 14, {
      ...fab,
      pos: [px, baseY + colH / 2, pz],
      part: 'tubShell',
    });
    // Soft spherical dome cap crowning the top edge of the horseshoe tub.
    k.mesh(new THREE.SphereGeometry(0.072, 12, 8), {
      ...fab,
      pos: [px, baseY + colH, pz],
      part: 'tubShell',
    });
  }

  // Plush curved lumbar bolster cushion tucked neatly inside the tub curve.
  const bolsterGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.34, 16);
  bolsterGeo.rotateZ(Math.PI / 2);
  k.mesh(bolsterGeo, {
    color: P.linen,
    gloss: 0,
    shade: 0.8,
    warm: 0.6,
    pos: [0, legH + 0.39, -0.155],
    part: 'lumbar',
  });
}

/**
 * Architectural timber & leather sling lounge chair with brass pin hardware.
 * @param {PartKit} k
 * @param {FabricLook} fab
 * @param {string} woodMat
 */
function buildSling(k, fab, woodMat) {
  const xOut = 0.33;

  for (const side of [-1, 1]) {
    const tag = side < 0 ? 'L' : 'R';
    const ax = side * xOut;

    // Front vertical-splayed timber post (y = 0 to 0.56).
    k.mesh(splayedLegGeo(0.017, 0.022, 0.56, -side * 0.01, -0.04), {
      mat: woodMat,
      pos: [ax, 0, 0.31],
      part: `postF${tag}`,
    });
    // Rear splayed timber post (y = 0 to 0.72).
    k.mesh(splayedLegGeo(0.017, 0.022, 0.72, -side * 0.01, -0.06), {
      mat: woodMat,
      pos: [ax, 0, -0.28],
      part: `postR${tag}`,
    });
    // Sculpted horizontal armrest spanning front and rear posts.
    k.rounded(0.056, 0.03, 0.66, 0.009, {
      mat: woodMat,
      pos: [ax - side * 0.01, 0.57, -0.02],
      part: `arm${tag}`,
    });
    // Low side stretcher bar tying front & rear legs.
    k.rounded(0.024, 0.032, 0.57, 0.006, {
      mat: woodMat,
      pos: [ax - side * 0.004, 0.16, 0.01],
      part: `sideStretch${tag}`,
    });
    // Exposed architectural brass pin cap on the outer arm cheek.
    const pinGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.01, 12);
    pinGeo.rotateZ(Math.PI / 2);
    k.mesh(pinGeo, {
      mat: 'brass',
      pos: [ax + side * 0.024, 0.57, -0.305],
      part: `pin${tag}`,
    });
  }

  // Front & rear round cross-rails suspending the leather sling.
  const railFront = new THREE.CylinderGeometry(0.02, 0.02, 0.64, 14);
  railFront.rotateZ(Math.PI / 2);
  k.mesh(railFront, { mat: woodMat, pos: [0, 0.38, 0.255], part: 'slingFrontBar' });

  const railMid = new THREE.CylinderGeometry(0.018, 0.018, 0.66, 14);
  railMid.rotateZ(Math.PI / 2);
  k.mesh(railMid, { mat: woodMat, pos: [0, 0.27, -0.3], part: 'slingLowBar' });

  const railTop = new THREE.CylinderGeometry(0.02, 0.02, 0.64, 14);
  railTop.rotateZ(Math.PI / 2);
  k.mesh(railTop, { mat: woodMat, pos: [0, 0.71, -0.34], part: 'slingTopBar' });

  // Taut sculpted leather seat sling panel + angled backrest sling panel (clean both sides!).
  k.rounded(0.56, 0.032, 0.52, 0.012, {
    ...fab,
    pos: [0, 0.33, 0.015],
    rot: [0.22, 0, 0],
    part: 'slingSeat',
  });
  k.rounded(0.56, 0.48, 0.03, 0.012, {
    ...fab,
    pos: [0, 0.505, -0.285],
    rot: [-0.24, 0, 0],
    part: 'slingBack',
  });

  // Rear leather tension straps with brass buckles visible from 180-degree back!
  for (const sx of [-0.17, 0.17]) {
    k.rounded(0.044, 0.42, 0.01, 0.003, {
      ...fab,
      shade: Math.min(1, fab.shade),
      pos: [sx, 0.5, -0.307],
      rot: [-0.24, 0, 0],
      part: sx < 0 ? 'strapL' : 'strapR',
    });
    k.rounded(0.056, 0.034, 0.014, 0.004, {
      mat: 'brass',
      pos: [sx, 0.48, -0.312],
      rot: [-0.24, 0, 0],
      part: sx < 0 ? 'buckleL' : 'buckleR',
    });
  }

  // Suspended cylindrical leather headrest bolster.
  const headGeo = new THREE.CylinderGeometry(0.056, 0.056, 0.44, 16);
  headGeo.rotateZ(Math.PI / 2);
  k.mesh(headGeo, {
    ...fab,
    pos: [0, 0.69, -0.27],
    part: 'headrest',
  });
}

/** @type {PartBuilder} */
function build(k, o, _R) {
  const style =
    o.style === 'boucle' || o.style === 'sling' || o.style === 'lounge' || o.style === 'midcentury'
      ? o.style
      : 'midcentury';
  const defaultFabric =
    style === 'boucle'
      ? 'boucle'
      : style === 'sling'
        ? 'camelLeather'
        : style === 'lounge'
          ? 'charcoalWool'
          : 'sageVelvet';
  const defaultWood = style === 'boucle' ? 'oak' : 'walnut';
  const woodMat = o.wood !== undefined && WOOD[o.wood] !== undefined ? o.wood : defaultWood;
  const fab = resolveFabric(o.fabric, o.color, defaultFabric);

  if (style === 'boucle') {
    buildBoucleTub(k, fab, woodMat);
  } else if (style === 'sling') {
    buildSling(k, fab, woodMat);
  } else if (style === 'lounge') {
    buildPlyLounge(k, fab, woodMat);
  } else {
    buildMidcentury(k, fab, woodMat);
  }

  k.shadow(0.74, 0.74, [0, 0.002, 0]);
}

registerPart(['armchair'], build, meta);

export { build, meta };
