// Curated sculptural library & tabletop ornaments shared across bookcase, desk, and coffee-table:
// plaster philosopher bust, antique painted globe on brass meridian, brass hourglass,
// turned candlestick, magnifying glass, leaning dusk frame, glazed urn/vase, and reading glasses.

import * as THREE from 'three';
import { decalTexture } from './decals.js';
import { smoothProfile } from './geom.js';
import { BOOKS, GLAZE, P } from './style.js';

/**
 * @typedef {import('./build.js').PartKit} PartKit
 * @typedef {'bust' | 'globe' | 'hourglass' | 'candle' | 'vase' | 'urn' | 'frame' | 'magnifier' | 'glasses'} BookDecorKind
 */

const D2R = Math.PI / 180;

/**
 * Shared equirectangular antique world-map texture (teal seas, parchment land, gilt equator).
 * @returns {THREE.CanvasTexture}
 */
export function globeTexture() {
  return decalTexture(
    'decor:globe',
    512,
    256,
    (g, W, H) => {
      /** @param {number} lon */
      const X = lon => ((lon + 180) / 360) * W;
      /** @param {number} lat */
      const Y = lat => ((90 - lat) / 180) * H;
      const G = BOOKS.globe;
      g.fillStyle = G.sea;
      g.fillRect(0, 0, W, H);

      /** @type {[number, number][][]} */
      const LAND = [
        [
          [-168, 66],
          [-140, 70],
          [-95, 72],
          [-80, 63],
          [-60, 55],
          [-66, 45],
          [-81, 25],
          [-97, 18],
          [-87, 15],
          [-80, 8],
          [-105, 20],
          [-117, 32],
          [-125, 48],
          [-135, 58],
          [-155, 58],
        ],
        [
          [-80, 8],
          [-60, 10],
          [-50, 0],
          [-35, -7],
          [-40, -22],
          [-58, -38],
          [-68, -55],
          [-75, -45],
          [-71, -18],
          [-81, -5],
        ],
        [
          [-10, 36],
          [-9, 43],
          [-2, 48],
          [5, 52],
          [10, 58],
          [5, 62],
          [20, 70],
          [40, 68],
          [70, 73],
          [100, 77],
          [140, 72],
          [170, 68],
          [180, 66],
          [160, 60],
          [140, 52],
          [130, 40],
          [122, 30],
          [110, 20],
          [105, 10],
          [100, 2],
          [97, 16],
          [90, 22],
          [80, 10],
          [72, 20],
          [60, 25],
          [50, 28],
          [58, 22],
          [52, 15],
          [43, 12],
          [35, 30],
          [28, 37],
          [20, 40],
          [10, 44],
          [3, 43],
        ],
        [
          [-17, 21],
          [-10, 30],
          [-5, 36],
          [10, 37],
          [30, 32],
          [33, 28],
          [43, 12],
          [51, 12],
          [40, -2],
          [40, -15],
          [32, -28],
          [20, -35],
          [12, -18],
          [9, 0],
          [-8, 5],
          [-17, 14],
        ],
        [
          [114, -22],
          [130, -12],
          [143, -11],
          [153, -27],
          [146, -39],
          [135, -35],
          [115, -34],
        ],
        [
          [-55, 60],
          [-20, 70],
          [-20, 82],
          [-60, 82],
          [-72, 77],
        ],
        [
          [-180, -72],
          [180, -72],
          [180, -90],
          [-180, -90],
        ],
      ];

      g.fillStyle = G.land;
      g.strokeStyle = G.coast;
      g.lineWidth = 2;
      g.lineJoin = 'round';
      for (const poly of LAND) {
        g.beginPath();
        poly.forEach(([lo, la], i) => {
          if (i === 0) g.moveTo(X(lo), Y(la));
          else g.lineTo(X(lo), Y(la));
        });
        g.closePath();
        g.fill();
        g.stroke();
      }
      g.strokeStyle = G.grid;
      g.lineWidth = 1;
      g.globalAlpha = 0.55;
      for (let lo = -180; lo <= 180; lo += 30) {
        g.beginPath();
        g.moveTo(X(lo), 0);
        g.lineTo(X(lo), H);
        g.stroke();
      }
      for (let la = -60; la <= 60; la += 30) {
        g.beginPath();
        g.moveTo(0, Y(la));
        g.lineTo(W, Y(la));
        g.stroke();
      }
      g.globalAlpha = 1;
      g.strokeStyle = BOOKS.giltDeep;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, Y(0));
      g.lineTo(W, Y(0));
      g.stroke();
    },
    { shared: true },
  );
}

/**
 * Shared cel-style dusk landscape print texture for small leaning shelf frames.
 * @returns {THREE.CanvasTexture}
 */
export function miniPhotoTexture() {
  return decalTexture(
    'decor:duskPhoto',
    192,
    240,
    (g, W, H) => {
      /** @type {[string, number][]} */
      const bands = [
        ['#f3c46a', 0],
        ['#ef9a55', 0.3],
        ['#d86a4a', 0.5],
      ];
      for (const [col, y] of bands) {
        g.fillStyle = col;
        g.fillRect(0, y * H, W, H);
      }
      g.fillStyle = '#fbe3a0';
      g.beginPath();
      g.arc(W * 0.62, H * 0.5, W * 0.13, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#5a3a4a';
      g.beginPath();
      g.moveTo(0, H * 0.62);
      g.quadraticCurveTo(W * 0.3, H * 0.44, W * 0.55, H * 0.6);
      g.quadraticCurveTo(W * 0.8, H * 0.5, W, H * 0.58);
      g.lineTo(W, H);
      g.lineTo(0, H);
      g.fill();
      g.fillStyle = '#3a2a3a';
      g.fillRect(0, H * 0.72, W, H);
      g.fillStyle = '#7a8fa6';
      g.fillRect(0, H * 0.76, W, H * 0.12);
    },
    { shared: true },
  );
}

/**
 * Builds a scaled ellipsoid geometry positioned at `[x, y, z]`.
 * @param {number} rx
 * @param {number} ry
 * @param {number} rz
 * @param {[number, number, number]} pos
 */
function blobGeo(rx, ry, rz, pos) {
  const g = new THREE.SphereGeometry(1, 14, 10);
  g.scale(rx, ry, rz);
  g.translate(pos[0], pos[1], pos[2]);
  return g;
}

/** @param {PartKit} k @param {number} x @param {number} y @param {number} z @param {number} s @param {string} part */
function buildBust(k, x, y, z, s, part) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -18 * D2R, 0)),
    new THREE.Vector3(s, s, s),
  );
  const plaster = {
    color: BOOKS.plaster,
    gloss: 0.14,
    shade: 0.9,
    warm: 0.5,
    part,
    noSettle: true,
  };
  const plinth = new THREE.BoxGeometry(0.068, 0.034, 0.058);
  plinth.translate(0, 0.017, 0);
  plinth.applyMatrix4(m);
  k.mesh(plinth, { color: P.black, gloss: 0.18, shade: 1, part: `${part}_pl`, noSettle: true });

  const socle = new THREE.CylinderGeometry(0.013, 0.022, 0.02, 14);
  socle.translate(0, 0.044, 0);
  socle.applyMatrix4(m);
  k.mesh(socle, plaster);

  /** @type {THREE.BufferGeometry[]} */
  const shapes = [
    blobGeo(0.042, 0.03, 0.024, [0, 0.066, 0]),
    blobGeo(0.021, 0.026, 0.022, [0, 0.126, 0.003]),
    blobGeo(0.017, 0.016, 0.013, [0, 0.106, 0.012]),
    blobGeo(0.023, 0.018, 0.022, [0, 0.136, -0.002]),
    blobGeo(0.004, 0.007, 0.005, [0, 0.124, 0.024]),
  ];
  const neck = new THREE.CylinderGeometry(0.011, 0.013, 0.026, 12);
  neck.translate(0, 0.094, 0.002);
  shapes.push(neck);
  for (const g of shapes) {
    g.applyMatrix4(m);
    k.mesh(g, plaster);
  }
}

/** @param {PartKit} k @param {number} x @param {number} y @param {number} z @param {number} s @param {string} part */
function buildGlobe(k, x, y, z, s, part) {
  const R = 0.058 * s;
  const baseH = 0.046 * s;
  const cy = (0.062 + 0.058 + 0.008) * s;
  const rr = R + 0.006 * s;

  const footProf = smoothProfile(
    [
      [0.046 * s, 0],
      [0.045 * s, 0.008 * s],
      [0.032 * s, 0.016 * s],
      [0.014 * s, 0.03 * s],
      [0.011 * s, baseH],
    ],
    2,
  );
  k.lathe([[0, 0], ...footProf, [0, baseH]], 18, {
    mat: 'walnut',
    pos: [x, y, z],
    part: `${part}_ft`,
    noSettle: true,
  });

  const stemH = Math.max(0.01, cy - rr - baseH + 0.004 * s);
  k.cyl(0.004 * s, 0.004 * s, stemH, 10, {
    mat: 'brass',
    pos: [x, y + baseH + stemH / 2, z],
    part: `${part}_st`,
    noSettle: true,
  });

  const e = new THREE.Euler(0, 35 * D2R, -23.5 * D2R, 'ZYX');
  /** @type {THREE.Vector3[]} */
  const ring = [];
  for (let i = 0; i <= 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    ring.push(
      new THREE.Vector3(Math.sin(a) * rr, Math.cos(a) * rr, 0)
        .applyEuler(e)
        .add(new THREE.Vector3(x, y + cy, z)),
    );
  }
  k.tube(ring, 0.0025 * s, 0.0025 * s, 6, { mat: 'brass', part: `${part}_mr`, noSettle: true });

  const sphere = new THREE.SphereGeometry(R, 24, 16);
  sphere.rotateZ(23.5 * D2R);
  sphere.rotateY(20 * D2R);
  sphere.translate(x, y + cy, z);
  k.decal(sphere, globeTexture(), { gloss: 0.32, shade: 0.9, part: `${part}_sp`, noSettle: true });
}

/** @param {PartKit} k @param {number} x @param {number} y @param {number} z @param {number} s @param {string} part */
function buildHourglass(k, x, y, z, s, part) {
  const Hh = 0.15 * s;
  for (const yy of [0.005 * s, Hh - 0.005 * s]) {
    k.cyl(0.033 * s, 0.033 * s, 0.01 * s, 16, {
      mat: 'walnut',
      pos: [x, y + yy, z],
      part: `${part}_cap`,
      noSettle: true,
    });
  }
  for (let i = 0; i < 3; i++) {
    const a = (i * 120 + 30) * D2R;
    k.cyl(0.0026 * s, 0.0026 * s, Hh - 0.018 * s, 8, {
      mat: 'brass',
      pos: [x + Math.cos(a) * 0.026 * s, y + Hh / 2, z + Math.sin(a) * 0.026 * s],
      part: `${part}_p${i}`,
      noSettle: true,
    });
  }
  const glassProf = smoothProfile(
    [
      [0.004 * s, 0],
      [0.021 * s, 0.016 * s],
      [0.023 * s, 0.04 * s],
      [0.004 * s, 0.065 * s],
      [0.023 * s, 0.09 * s],
      [0.021 * s, 0.114 * s],
      [0.004 * s, 0.13 * s],
    ],
    2,
  );
  k.lathe(glassProf, 16, {
    mat: 'glass',
    pos: [x, y + 0.01 * s, z],
    part: `${part}_gl`,
    noSettle: true,
  });
  k.lathe(
    [
      [0, 0],
      [0.019 * s, 0.014 * s],
      [0.015 * s, 0.03 * s],
      [0, 0.038 * s],
    ],
    14,
    {
      color: '#d9b36a',
      gloss: 0.08,
      pos: [x, y + 0.012 * s, z],
      part: `${part}_sb`,
      noSettle: true,
    },
  );
}

/** @param {PartKit} k @param {number} x @param {number} y @param {number} z @param {number} s @param {string} part */
function buildCandle(k, x, y, z, s, part) {
  const prof = smoothProfile(
    [
      [0.032 * s, 0],
      [0.031 * s, 0.006 * s],
      [0.014 * s, 0.014 * s],
      [0.008 * s, 0.05 * s],
      [0.013 * s, 0.06 * s],
      [0.007 * s, 0.095 * s],
      [0.016 * s, 0.103 * s],
      [0.016 * s, 0.109 * s],
    ],
    2,
  );
  k.lathe([[0, 0], ...prof, [0, 0.109 * s]], 18, {
    mat: 'brass',
    pos: [x, y, z],
    part: `${part}_st`,
    noSettle: true,
  });
  k.cyl(0.0092 * s, 0.0095 * s, 0.068 * s, 12, {
    color: '#f3ecd9',
    gloss: 0.12,
    shade: 0.85,
    pos: [x, y + 0.142 * s, z],
    part: `${part}_wx`,
    noSettle: true,
  });
  k.cyl(0.0009 * s, 0.0009 * s, 0.008 * s, 6, {
    color: '#1d1a17',
    pos: [x, y + 0.18 * s, z],
    part: `${part}_wk`,
    noSettle: true,
  });
}

/** @param {PartKit} k @param {number} x @param {number} y @param {number} z @param {string} part */
function buildMagnifier(k, x, y, z, part) {
  const yaw = 25 * D2R;
  const cx = x - 0.02;
  /** @type {THREE.Vector3[]} */
  const ring = [];
  for (let i = 0; i <= 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    const lx = Math.cos(a) * 0.028;
    const lz = Math.sin(a) * 0.028;
    ring.push(
      new THREE.Vector3(
        cx + lx * Math.cos(yaw) + lz * Math.sin(yaw),
        y + 0.004,
        z - lx * Math.sin(yaw) + lz * Math.cos(yaw),
      ),
    );
  }
  k.tube(ring, 0.0032, 0.0032, 6, { mat: 'brass', part: `${part}_rg`, noSettle: true });
  k.cyl(0.026, 0.026, 0.002, 16, {
    mat: 'glass',
    pos: [cx, y + 0.004, z],
    part: `${part}_ln`,
    noSettle: true,
  });
  const h0 = new THREE.Vector3(cx + 0.032 * Math.cos(yaw), y + 0.005, z - 0.032 * Math.sin(yaw));
  const h1 = new THREE.Vector3(cx + 0.088 * Math.cos(yaw), y + 0.006, z - 0.088 * Math.sin(yaw));
  k.tube([h0, h1], 0.0055, 0.0072, 8, { mat: 'walnut', part: `${part}_hd`, noSettle: true });
}

/** @param {PartKit} k @param {number} x @param {number} y @param {number} z @param {number} s @param {string} part */
function buildFrame(k, x, y, z, s, part) {
  const fw = 0.11 * s;
  const fh = 0.14 * s;
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z - 0.025),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(-10 * D2R, 0, 0)),
    new THREE.Vector3(1, 1, 1),
  );
  const body = new THREE.BoxGeometry(fw, fh, 0.011);
  body.translate(0, fh / 2, 0);
  body.applyMatrix4(m);
  k.mesh(body, { color: P.black, gloss: 0.2, shade: 1, part: `${part}_fr`, noSettle: true });

  const pic = new THREE.PlaneGeometry(fw - 0.026 * s, fh - 0.026 * s);
  pic.translate(0, fh / 2, 0.0065);
  pic.applyMatrix4(m);
  k.decal(pic, miniPhotoTexture(), { shade: 0.6, gloss: 0.1, part: `${part}_pic`, noSettle: true });
}

/**
 * Places folded tortoiseshell reading glasses resting on `y` (coffee tables, side tables, desks).
 * @param {PartKit} k
 * @param {{ x: number, y: number, z: number, yaw?: number, part: string }} cfg
 */
export function placeReadingGlasses(k, { x, y, z, yaw = -0.24, part }) {
  const col = '#4a2a1c';
  const rr = 0.0018;
  const lw = 0.024;
  const lh = 0.018;
  const ly = 0.012;
  const rotY = new THREE.Euler(0, yaw, 0);
  const orig = new THREE.Vector3(x, y, z);
  /** @param {number} px @param {number} py @param {number} pz */
  const pt = (px, py, pz) => new THREE.Vector3(px, py, pz).applyEuler(rotY).add(orig);

  for (const s of [-1, 1]) {
    const cx = s * 0.031;
    /** @type {THREE.Vector3[]} */
    const ring = [];
    for (let i = 0; i <= 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const sq = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.8;
      ring.push(pt(cx + lw * sq, ly + Math.sin(a) * lh * 0.35, Math.sin(a) * lh));
    }
    k.tube(ring, rr, rr, 6, { color: col, gloss: 0.35, part, noSettle: true });
    k.tube(
      [
        pt(cx + s * lw, ly, -0.003),
        pt(s * 0.056, ly - 0.007, -0.012),
        pt(-s * 0.01, ly - 0.008, -0.016),
      ],
      rr,
      rr,
      6,
      { color: col, gloss: 0.35, part, noSettle: true },
    );
  }
  k.tube(
    [pt(-0.008, ly + 0.003, -0.004), pt(0, ly + 0.006, -0.006), pt(0.008, ly + 0.003, -0.004)],
    rr,
    rr,
    6,
    {
      color: col,
      gloss: 0.35,
      part,
      noSettle: true,
    },
  );
}

/** @type {Record<string, { w: number, d: number, scale: number }>} */
export const BOOK_DECOR_META = {
  bust: { w: 0.13, d: 0.1, scale: 1.25 },
  globe: { w: 0.175, d: 0.155, scale: 1.1 },
  hourglass: { w: 0.1, d: 0.085, scale: 1.2 },
  candle: { w: 0.085, d: 0.08, scale: 1.05 },
  vase: { w: 0.115, d: 0.1, scale: 1.15 },
  urn: { w: 0.16, d: 0.16, scale: 1.05 },
  frame: { w: 0.14, d: 0.06, scale: 1.1 },
  magnifier: { w: 0.1, d: 0.08, scale: 1 },
  glasses: { w: 0.12, d: 0.05, scale: 1 },
};

/**
 * Places a named sculptural library ornament resting cleanly at `(x, y, z)`.
 * @param {PartKit} k
 * @param {{ kind: BookDecorKind, x: number, y: number, z: number, part: string, glaze?: string, scale?: number }} cfg
 */
export function placeBookDecor(k, { kind, x, y, z, part, glaze, scale }) {
  const s = scale ?? BOOK_DECOR_META[kind]?.scale ?? 1;
  if (kind === 'bust') {
    buildBust(k, x, y, z, s, part);
  } else if (kind === 'globe') {
    buildGlobe(k, x, y, z, s, part);
  } else if (kind === 'hourglass') {
    buildHourglass(k, x, y, z, s, part);
  } else if (kind === 'candle') {
    buildCandle(k, x, y, z, s, part);
  } else if (kind === 'magnifier') {
    buildMagnifier(k, x, y, z, part);
  } else if (kind === 'frame') {
    buildFrame(k, x, y, z, s, part);
  } else if (kind === 'glasses') {
    placeReadingGlasses(k, { x, y, z, part });
  } else if (kind === 'urn') {
    const col = glaze ?? GLAZE.mustard;
    const prof = smoothProfile(
      [
        [0.04 * s, 0],
        [0.045 * s, 0.012 * s],
        [0.07 * s, 0.07 * s],
        [0.074 * s, 0.11 * s],
        [0.05 * s, 0.17 * s],
        [0.036 * s, 0.19 * s],
        [0.042 * s, 0.205 * s],
      ],
      2,
    );
    k.lathe([[0, 0], ...prof, [0.032 * s, 0.206 * s], [0.028 * s, 0.17 * s]], 20, {
      color: col,
      gloss: 0.52,
      shade: 0.95,
      pos: [x, y, z],
      part,
      noSettle: true,
    });
  } else {
    const col = glaze ?? GLAZE.forest;
    const prof = smoothProfile(
      [
        [0.03 * s, 0],
        [0.042 * s, 0.03 * s],
        [0.046 * s, 0.065 * s],
        [0.034 * s, 0.11 * s],
        [0.02 * s, 0.14 * s],
        [0.023 * s, 0.158 * s],
      ],
      2,
    );
    k.lathe([[0, 0], ...prof, [0.017 * s, 0.159 * s], [0.015 * s, 0.135 * s]], 18, {
      color: col,
      gloss: 0.55,
      shade: 0.95,
      pos: [x, y, z],
      part,
      noSettle: true,
    });
  }
}
