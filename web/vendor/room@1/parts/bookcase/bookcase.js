// Freestanding 360-degree architectural bookcase in 'library' (fluted pilasters with brass capitals,
// raised-panel cupboards with lathed brass knobs & escutcheons, bullnose waist ledge + brass bead,
// gilt-lettered frieze, 2-step crown moulding, brass shelf card holders) or 'modern' style.
// Dressed with 1-canvas packed spine-atlas books, leaning volumes, magazine files, and ornaments.

import {
  BOOK_DECOR_META,
  BOOKS,
  GLAZE,
  P,
  THREE,
  WOOD,
  buildBookAtlasMeshes,
  friezeTexture,
  placeBookDecor,
  placeMagazineFiles,
  placeShelfCard,
  planBookRun,
  registerPart,
  rng,
  smoothProfile,
} from 'room/api.js';

/**
 * @typedef {Parameters<typeof registerPart>[1]} PartBuilder
 * @typedef {Parameters<PartBuilder>[0]} PartKit
 * @typedef {ReturnType<typeof planBookRun>['books'][number]} PlannedBook
 */

const meta = {
  kinds: ['bookcase'],
  mount: 'floor',
  freestanding: true,
};

const GENRE_CYCLE = [
  'classics',
  'literary',
  'art',
  'history',
  'philosophy',
  'science',
  'crime',
  'economics',
];
const CARD_LABELS = [
  'CLASSICS',
  'ARCHITECTURE',
  'MONOGRAPHS',
  'HISTORY',
  'PHILOSOPHY',
  'DESIGN',
  'ESSAYS',
  'ARCHIVE',
  'STUDIES',
];
/** @type {('bust' | 'globe' | 'hourglass' | 'candle' | 'vase' | 'frame')[]} */
const DECOR_CYCLE = ['globe', 'bust', 'hourglass', 'candle', 'vase', 'frame'];
const VASE_GLAZES = [GLAZE.forest, GLAZE.terracotta, GLAZE.cobalt, GLAZE.mustard, GLAZE.sage];

/** @param {string | undefined} raw */
function resolveWood(raw) {
  return raw !== undefined && raw in WOOD ? raw : 'walnut';
}

/** @param {string} wood */
function boardMatFor(wood) {
  return wood === 'walnut' ? 'walnutBoard' : wood;
}

/**
 * Darker timber shade matching the selected wood (for plinths & upper crown moulding).
 * @param {string} wood
 */
function darkWoodHex(wood) {
  if (wood === 'oak') return '#9c7246';
  if (wood === 'ash') return '#b7a688';
  if (wood === 'teak') return '#8d5528';
  if (wood === 'ebony') return '#1c1a19';
  return P.walnutDark;
}

/**
 * Builds lower raised-panel cupboards with recessed plinth, lathed brass knobs, and escutcheons.
 * @param {PartKit} k
 * @param {{ bays: number, colW: number, t: number, bodyW: number, baseY: number, zBack: number, zFront: number, wood: string, boardMat: string }} cfg
 */
function addCupboards(k, { bays, colW, t, bodyW, baseY, zBack, zFront, wood, boardMat }) {
  const plinthH = 0.072;
  const darkCol = darkWoodHex(wood);
  const knobProf = smoothProfile(
    [
      [0.0045, 0],
      [0.0045, 0.007],
      [0.01, 0.012],
      [0.011, 0.017],
      [0.007, 0.021],
      [0, 0.022],
    ],
    2,
  );
  const doorY0 = plinthH + 0.004;
  const doorY1 = baseY - 0.038;
  const dh = Math.max(0.18, doorY1 - doorY0);
  const innerD = Math.max(0.16, zFront - zBack - 0.024);

  for (let c = 0; c < bays; c++) {
    const inner = colW - t - 0.004;
    const x = -bodyW / 2 + t / 2 + (c + 0.5) * colW;
    const dw = (inner - 0.008) / 2;

    // Recessed plinth toe-kick resting strictly on y = 0.
    k.box(inner, plinthH, innerD - 0.022, {
      color: darkCol,
      grain: true,
      gloss: 0.14,
      pos: [x, plinthH / 2, zBack + (innerD - 0.022) / 2 + 0.004],
      part: `plinth${c}`,
      noSettle: true,
    });

    for (const s of [-1, 1]) {
      const cx = x + s * (dw / 2 + 0.0018);
      const dTag = `door_${c}_${s < 0 ? 'L' : 'R'}`;
      k.rounded(dw, dh, 0.018, 0.002, {
        mat: wood,
        pos: [cx, doorY0 + dh / 2, zFront - 0.011],
        part: dTag,
        noSettle: true,
      });
      // Bevelled lighter-wood raised panel stepped proud on the door front.
      if (dw > 0.11 && dh > 0.16) {
        k.rounded(dw - 0.064, dh - 0.076, 0.01, 0.004, {
          mat: boardMat,
          pos: [cx, doorY0 + dh / 2, zFront + 0.0005],
          part: `${dTag}_rf`,
          noSettle: true,
        });
      }
      // Lathed brass knob facing +Z.
      k.lathe(knobProf, 14, {
        mat: 'brass',
        pos: [cx - s * (dw / 2 - 0.026), doorY0 + dh * 0.56, zFront + 0.001],
        rot: [Math.PI / 2, 0, 0],
        part: `${dTag}_kn`,
        noSettle: true,
      });
    }

    // Brass keyhole escutcheon on right door.
    const ex = x + 0.028;
    const ey = doorY0 + dh * 0.56 - 0.044;
    k.rounded(0.011, 0.022, 0.002, 0.0008, {
      mat: 'brass',
      pos: [ex, ey, zFront + 0.0018],
      part: `esc${c}`,
      noSettle: true,
    });
    k.box(0.0028, 0.0085, 0.001, {
      color: '#1d1a17',
      pos: [ex, ey - 0.0015, zFront + 0.0034],
      part: `key${c}`,
      noSettle: true,
    });
  }
}

/**
 * Adds fluted 3-reed pilasters with plinth blocks and 2-step brass capitals on every upright front.
 * @param {PartKit} k
 * @param {{ bays: number, upright: (c: number) => number, baseY: number, friezeBotY: number, zFront: number, wood: string }} cfg
 */
function addFlutedPilasters(k, { bays, upright, baseY, friezeBotY, zFront, wood }) {
  const L = Math.max(0.2, friezeBotY - baseY - 0.082);
  for (let c = 0; c <= bays; c++) {
    const x = upright(c);
    const pTag = `pil${c}`;
    // Plinth block at waist (1 mm above waist ledge, 1 mm proud of upright front).
    k.rounded(0.052, 0.045, 0.013, 0.002, {
      mat: wood,
      pos: [x, baseY + 0.0235, zFront + 0.0075],
      part: pTag,
      noSettle: true,
    });
    // Fluted shaft backing + 3 reeds.
    k.box(0.046, L, 0.008, {
      mat: wood,
      pos: [x, baseY + 0.047 + L / 2, zFront + 0.005],
      part: pTag,
      noSettle: true,
    });
    for (const dx of [-0.0135, 0, 0.0135]) {
      k.cyl(0.0042, 0.0042, L - 0.002, 8, {
        mat: wood,
        pos: [x + dx, baseY + 0.047 + L / 2, zFront + 0.009],
        part: pTag,
        noSettle: true,
      });
    }
    // Stepped 2-tier brass capital (clear of frieze underside by 1 mm).
    k.box(0.052, 0.012, 0.014, {
      mat: 'brass',
      pos: [x, friezeBotY - 0.026, zFront + 0.008],
      part: `${pTag}_cap1`,
      noSettle: true,
    });
    k.box(0.06, 0.018, 0.018, {
      mat: 'brass',
      pos: [x, friezeBotY - 0.01, zFront + 0.01],
      part: `${pTag}_cap2`,
      noSettle: true,
    });
  }
}

/**
 * Adds the finished 360-degree panelled rear timber back and interior green/custom shelf backing.
 * @param {PartKit} k
 * @param {{ bodyW: number, rearH: number, baseY: number, friezeBotY: number, d: number, bays: number, colW: number, wood: string, boardMat: string, backColor: string }} cfg
 */
function addBackPanels(
  k,
  { bodyW, rearH, baseY, friezeBotY, d, bays, colW, wood, boardMat, backColor },
) {
  const outerBackT = 0.011;
  const innerBackT = 0.007;
  // Solid finished exterior back panel inset 4 mm from outer gables so zero ±x coplanar faces.
  k.box(bodyW - 0.008, rearH - 0.002, outerBackT, {
    mat: wood,
    pos: [0, (rearH - 0.002) / 2, -d / 2 + outerBackT / 2],
    part: 'backOuter',
    noSettle: true,
  });
  // Framed recessed cabinetmaker stiles on the outer 180-degree back face (stepped 2 mm proud).
  for (let c = 0; c < bays; c++) {
    const cx = -bodyW / 2 + 0.014 + (c + 0.5) * colW;
    k.rounded(colW - 0.09, rearH - 0.24, 0.004, 0.001, {
      mat: boardMat,
      pos: [cx, rearH / 2, -d / 2 - 0.0025],
      part: `backField${c}`,
      noSettle: true,
    });
  }
  // Interior deep library-green (or custom) back board behind open shelves (strictly clear of outer back & uprights).
  k.box(bodyW - 0.022, friezeBotY - baseY - 0.004, innerBackT, {
    color: backColor,
    gloss: 0.06,
    shade: 0.9,
    pos: [0, (baseY + friezeBotY) / 2, -d / 2 + outerBackT + innerBackT / 2 + 0.004],
    part: 'backInner',
    noSettle: true,
  });
}

/**
 * Plans and builds packed-atlas books, magazine files, brass cards, and ornaments across all bays.
 * @param {PartKit} k
 * @param {{
 *   bays: number,
 *   rows: number,
 *   rowYs: number[],
 *   bayH: number,
 *   colW: number,
 *   t: number,
 *   bodyW: number,
 *   zBack: number,
 *   zFront: number,
 *   lipH: number,
 *   isLibrary: boolean,
 *   cards: string[],
 *   r: () => number,
 * }} cfg
 */
function dressLibraryShelves(k, cfg) {
  const { bays, rows, rowYs, bayH, colW, t, bodyW, zBack, zFront, lipH, isLibrary, cards, r } = cfg;
  const innerW = colW - t - 0.012;
  const maxD = Math.max(0.14, zFront - zBack - 0.032);
  const bookFront = zFront - 0.014;
  /** @type {PlannedBook[]} */
  const allBooks = [];
  /** @type {{ decor: 'bust' | 'globe' | 'hourglass' | 'candle' | 'vase' | 'frame' | 'magnifier', x: number, y: number, z: number, glaze?: string, scale?: number }[]} */
  const allDecors = [];

  let decorSlot = 0;

  for (let ri = 0; ri < rows; ri++) {
    const sy = rowYs[ri] ?? 0.5;
    for (let c = 0; c < bays; c++) {
      const bayX = -bodyW / 2 + t / 2 + (c + 0.5) * colW;
      let x0 = bayX - innerW / 2;
      let x1 = bayX + innerW / 2;
      const cellIdx = ri * bays + c;
      const genre = GENRE_CYCLE[cellIdx % GENRE_CYCLE.length] ?? 'literary';

      // Brass section card on shelf lips (rows above the waist ledge).
      if (isLibrary && ri > 0) {
        const label = cards[cellIdx % cards.length] ?? 'ARCHIVE';
        placeShelfCard(k, {
          text: label,
          x: bayX,
          y: sy - lipH * 0.5,
          zFront,
          part: `card_${ri}_${c}`,
        });
      }

      // Put archival magazine box files on the bottom-right bay of tall multi-bay bookcases.
      if (isLibrary && ri === 0 && c === bays - 1 && bays >= 2 && innerW >= 0.34) {
        placeMagazineFiles(k, {
          x0,
          x1,
          shelfY: sy + 0.001,
          bayH,
          zFront: bookFront,
          r,
          prefix: `mf_${ri}_${c}_`,
        });
        continue;
      }

      // Reserve an end spot on alternating bays for a distinct sculptural ornament (globe, bust, hourglass...).
      const putDecor = (ri + c) % 2 === 0 && innerW >= 0.34;
      let openR = true;
      if (putDecor) {
        const decKind = DECOR_CYCLE[decorSlot % DECOR_CYCLE.length] ?? 'vase';
        decorSlot++;
        const metaD = BOOK_DECOR_META[decKind] ?? { w: 0.12, d: 0.1, scale: 1 };
        const fitScale = Math.min(metaD.scale, Math.max(0.75, (bayH - 0.03) / 0.22));
        const dw = Math.min(innerW * 0.36, metaD.w * (fitScale / metaD.scale) + 0.02);
        const onLeft = (ri + c) % 4 === 0;
        const cx = onLeft ? x0 + dw / 2 : x1 - dw / 2;
        const glaze = VASE_GLAZES[cellIdx % VASE_GLAZES.length];
        allDecors.push({
          decor: decKind,
          x: cx,
          y: sy + 0.001,
          z: Math.max(zBack + 0.075, bookFront - (metaD.d * fitScale) / 2 - 0.015),
          scale: fitScale,
          ...(glaze !== undefined ? { glaze } : {}),
        });
        if (onLeft) x0 += dw;
        else {
          x1 -= dw;
          openR = false;
        }
      }

      const planned = planBookRun({
        genre,
        r,
        x0,
        x1,
        shelfY: sy + 0.001,
        bayH,
        zFront: bookFront,
        maxD,
        openR,
      });
      allBooks.push(...planned.books);
      for (const dItem of planned.decors) {
        if (dItem.decor === 'magnifier') {
          allDecors.push({
            decor: 'magnifier',
            x: dItem.x,
            y: dItem.y,
            z: bookFront - 0.08,
          });
        }
      }
    }
  }

  // Pack EVERY book spine in the entire bookcase onto ONE single CanvasTexture!
  buildBookAtlasMeshes(k, allBooks, { maxTexPx: 1536, prefix: 'bk' });

  allDecors.forEach((dItem, i) => {
    placeBookDecor(k, {
      kind: dItem.decor,
      x: dItem.x,
      y: dItem.y,
      z: dItem.z,
      part: `dec_${i}`,
      ...(dItem.glaze !== undefined ? { glaze: dItem.glaze } : {}),
      ...(dItem.scale !== undefined ? { scale: dItem.scale } : {}),
    });
  });
}

/**
 * Resolves white-label gilt frieze headers for `bays` columns.
 * @param {unknown} raw
 * @param {number} bays
 * @returns {[string, number, number][]}
 */
function resolveHeaders(raw, bays) {
  if (Array.isArray(raw) && raw.length > 0) {
    /** @type {[string, number, number][]} */
    const parsed = [];
    for (const item of raw) {
      if (Array.isArray(item) && typeof item[0] === 'string') {
        parsed.push([item[0], Number(item[1] ?? 0), Number(item[2] ?? bays - 1)]);
      } else if (typeof item === 'string') {
        parsed.push([item, 0, bays - 1]);
      }
    }
    if (parsed.length > 0) return parsed;
  }
  if (bays >= 3) {
    return [
      ['REFERENCE', 0, 0],
      ['MONOGRAPHS', 1, 2],
    ];
  }
  if (bays === 2) {
    return [
      ['STUDIES', 0, 0],
      ['ARCHIVE', 1, 1],
    ];
  }
  return [['LIBRARY', 0, 0]];
}

/** @type {PartBuilder} */
function build(k, o) {
  const wood = resolveWood(o.wood);
  const boardMat = boardMatFor(wood);
  const w = o.w ?? 1.05;
  const h = o.h ?? 1.92;
  const d = o.d ?? 0.36;
  const isLibrary = o.style !== 'modern';
  const seed = o.seed ?? 23;
  const r = rng(seed * 53 + 17);

  const rawBays = o['bays'];
  const bays =
    typeof rawBays === 'number'
      ? Math.max(1, Math.min(4, Math.round(rawBays)))
      : w >= 1.42
        ? 3
        : w >= 0.92
          ? 2
          : 1;

  const hasCupboards = isLibrary && o['cupboards'] !== false && h >= 1.55;
  const t = 0.028;
  // Inset carcass width slightly so the 2-step crown moulding fits cleanly inside `w`.
  const bodyW = isLibrary ? Math.max(0.55, w - 0.05) : w;
  const colW = (bodyW - t) / bays;
  const upright = (/** @type {number} */ c) => -bodyW / 2 + t / 2 + c * colW;
  const bayX = (/** @type {number} */ c) => upright(c) + colW / 2;

  const zBack = -d / 2 + 0.022;
  const zFront = isLibrary ? d / 2 - 0.026 : d / 2;
  const crownH = isLibrary ? 0.04 : 0.028;
  const friezeH = isLibrary ? 0.088 : 0;
  const friezeBotY = h - crownH - friezeH;
  const baseY = hasCupboards ? Math.min(0.6, h * 0.3) : 0.082;
  const rawBack = o['backColor'];
  const backColor = typeof rawBack === 'string' && rawBack !== '' ? rawBack : BOOKS.back;

  // Back panels (360° framed cabinet back + deep green interior back).
  const rearH = isLibrary ? friezeBotY + friezeH : h - crownH;
  addBackPanels(k, { bodyW, rearH, baseY, friezeBotY, d, bays, colW, wood, boardMat, backColor });

  // Full-height uprights stopping cleanly at `friezeBotY` (zero coplanar overlap with frieze/crown).
  const uprightH = friezeBotY - 0.001;
  const uprightRearZ = -d / 2 + 0.013;
  const uprightD = zFront - uprightRearZ;
  const uprightZ = uprightRearZ + uprightD / 2;
  for (let c = 0; c <= bays; c++) {
    k.box(t, uprightH, uprightD, {
      mat: wood,
      pos: [upright(c), uprightH / 2, uprightZ],
      part: `up${c}`,
      noSettle: true,
    });
    if (isLibrary) {
      k.box(t + 0.005, 0.032, 0.016, {
        mat: 'brass',
        pos: [upright(c), 0.016, zFront - 0.004],
        part: `shoe${c}`,
        noSettle: true,
      });
    }
  }

  const darkCol = darkWoodHex(wood);
  // Lower panelled cupboards OR recessed plinth.
  if (hasCupboards) {
    addCupboards(k, { bays, colW, t, bodyW, baseY, zBack, zFront, wood, boardMat });
    // Proud bullnose waist ledge + brass bead underneath.
    const ledgeRear = -d / 2 + 0.015;
    const ledgeD = zFront + 0.022 - ledgeRear;
    k.rounded(bodyW + 0.018, 0.034, ledgeD, 0.006, {
      mat: wood,
      pos: [0, baseY - 0.017, ledgeRear + ledgeD / 2],
      part: 'waistLedge',
      noSettle: true,
    });
    k.cyl(0.0032, 0.0032, bodyW + 0.01, 10, {
      mat: 'brass',
      pos: [0, baseY - 0.037, zFront + 0.018],
      rot: [0, 0, Math.PI / 2],
      part: 'waistBead',
      noSettle: true,
    });
  } else {
    const plinthH = Math.max(0.04, baseY - 0.024);
    k.box(bodyW - 0.036, plinthH, uprightD - 0.026, {
      color: darkCol,
      grain: true,
      pos: [0, plinthH / 2, uprightZ],
      part: 'plinth',
      noSettle: true,
    });
    k.box(bodyW - t * 2 - 0.004, 0.022, uprightD - 0.014, {
      mat: boardMat,
      pos: [0, baseY - 0.011, uprightZ],
      part: 'bottomDeck',
      noSettle: true,
    });
  }

  // Shelves and lips (shelf stops cleanly behind lip rear face so zero coplanar side faces).
  const rawShelves = o['shelves'];
  const shelfRows =
    typeof rawShelves === 'number'
      ? Math.max(2, Math.min(5, Math.round(rawShelves) - (hasCupboards ? 1 : 0)))
      : Math.max(2, Math.min(4, Math.round((friezeBotY - baseY) / 0.31)));
  const bayH = (friezeBotY - baseY) / shelfRows;
  const lipH = isLibrary ? 0.034 : 0.022;
  const lipT = 0.018;
  const shelfFrontZ = isLibrary ? zFront - lipT - 0.002 : zFront - 0.002;
  const shelfD = Math.max(0.14, shelfFrontZ - (zBack + 0.002));
  const shelfZ = zBack + 0.002 + shelfD / 2;
  /** @type {number[]} */
  const rowYs = [baseY];

  for (let ri = 1; ri < shelfRows; ri++) {
    const sy = baseY + ri * bayH;
    rowYs.push(sy);
    for (let c = 0; c < bays; c++) {
      k.box(colW - t - 0.003, 0.02, shelfD, {
        mat: boardMat,
        pos: [bayX(c), sy - 0.01, shelfZ],
        part: `sh_${ri}_${c}`,
        noSettle: true,
      });
      if (isLibrary) {
        k.box(colW - t - 0.004, lipH, lipT, {
          mat: wood,
          pos: [bayX(c), sy - lipH / 2, zFront - lipT / 2],
          part: `lip_${ri}_${c}`,
          noSettle: true,
        });
      }
    }
  }

  // Architectural pilasters, gilt-lettered frieze, and 2-step crown moulding.
  if (isLibrary) {
    addFlutedPilasters(k, { bays, upright, baseY, friezeBotY, zFront, wood });
    const fz = zFront + 0.014;
    const fRear = -d / 2 + 0.014;
    const fD = fz - fRear;
    k.box(bodyW + 0.006, friezeH - 0.002, fD, {
      mat: wood,
      pos: [0, friezeBotY + friezeH / 2, fRear + fD / 2],
      part: 'friezeBox',
      noSettle: true,
    });
    const headers = resolveHeaders(o['headers'], bays);
    const fPlane = new THREE.PlaneGeometry(bodyW - 0.012, friezeH - 0.014);
    k.decal(fPlane, friezeTexture(headers, bodyW, friezeH, bays, t), {
      shade: 0.72,
      gloss: 0.06,
      pos: [0, friezeBotY + friezeH / 2, fz + 0.001],
      part: 'friezeDecal',
      noSettle: true,
    });

    // Two-step crown moulding with brass bead underneath (each step staggered in Z so zero flush backs).
    const c1Rear = -d / 2 + 0.004;
    const c1D = fz + 0.014 - c1Rear;
    const c2Rear = -d / 2 - 0.004;
    const c2D = fz + 0.026 - c2Rear;
    k.rounded(bodyW + 0.028, 0.019, c1D, 0.003, {
      mat: wood,
      pos: [0, friezeBotY + friezeH + 0.0105, c1Rear + c1D / 2],
      part: 'crown1',
      noSettle: true,
    });
    k.rounded(bodyW + 0.05, 0.019, c2D, 0.004, {
      color: darkCol,
      grain: true,
      gloss: 0.16,
      pos: [0, h - 0.0095, c2Rear + c2D / 2],
      part: 'crown2',
      noSettle: true,
    });
    k.cyl(0.0032, 0.0032, bodyW + 0.022, 10, {
      mat: 'brass',
      pos: [0, friezeBotY + friezeH + 0.001, fz + 0.012],
      rot: [0, 0, Math.PI / 2],
      part: 'crownBead',
      noSettle: true,
    });
  } else {
    k.rounded(w, crownH - 0.001, d, 0.004, {
      mat: wood,
      pos: [0, h - crownH / 2 + 0.0005, 0],
      part: 'top',
      noSettle: true,
    });
  }

  const rawCards = o['cards'];
  const cards =
    Array.isArray(rawCards) && rawCards.every(x => typeof x === 'string') ? rawCards : CARD_LABELS;

  dressLibraryShelves(k, {
    bays,
    rows: shelfRows,
    rowYs,
    bayH: bayH - lipH,
    colW,
    t,
    bodyW,
    zBack,
    zFront,
    lipH,
    isLibrary,
    cards,
    r,
  });

  k.shadow(w * 0.96, d * 0.96, [0, 0.002, 0]);
}

registerPart(meta.kinds, build, { freestanding: meta.freestanding, mount: meta.mount });

export { build, meta };
