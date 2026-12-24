// Style tokens: shared palette colours, material properties, interior-design fabrics/stones/woods, and seeded rng.
// Parts pick from these tokens instead of inventing inline hex colours.

/** @typedef {{ color?: string, gloss?: number, shade?: number, metal?: number, warm?: number, grain?: boolean, stone?: string }} MaterialToken */
/** @typedef {{ color: string, band: string, gloss: number, shade: number, warm?: number }} FabricToken */

export const P = {
  walnut: '#8a5232',
  walnutDark: '#5a3420',
  teak: '#b8763e',
  oak: '#c89d6c',
  ash: '#dfd0b4',
  ebony: '#2c2826',
  brass: '#b8913f',
  chrome: '#c9cccf',
  steel: '#7d8287',
  black: '#2b2724',
  white: '#f4f1ea',
  cream: '#efe7d6',
  linen: '#e9dfcc',
  shade: '#f6e7c8',
  glass: '#d6e1de',
  kraft: '#b48a5a',
  green: '#34483a',
  greenDark: '#26352b',
  racing: '#2f4a3a',
  racingLight: '#3b5a48',
  sage: '#9cc4a3',
  sageDeep: '#6f8b5b',
  leaf: '#4e8038',
  leafDark: '#2e5a2c',
  greenMug: '#3f7a4e',
  terracotta: '#c0703f',
  cognac: '#b5622d',
  tomato: '#d63f2a',
  orange: '#e0672a',
  rust: '#b4513c',
  mustard: '#d6a23a',
  cobalt: '#2456a6',
  plaster: '#f2ece1',
};

export const SPINES = [
  '#c0442e',
  '#e0672a',
  '#e9ddc4',
  '#2b3a55',
  '#3f6b5a',
  '#d6a23a',
  '#24211e',
  '#8a5232',
  '#2456a6',
  '#9c3b2a',
  '#6f8b5b',
  '#f1e5d2',
  '#b4513c',
  '#3a4a6b',
  '#d9c39a',
  '#5d6a35',
];

/** @type {Record<string, MaterialToken>} */
export const WOOD = {
  walnut: { color: '#7c4729', gloss: 0.25, shade: 1, grain: true },
  walnutBoard: { color: '#8a5232', gloss: 0.1, shade: 1, grain: true },
  oak: { color: '#c89d6c', gloss: 0.14, shade: 0.9, warm: 0.5, grain: true },
  ash: { color: '#dfd0b4', gloss: 0.12, shade: 0.78, warm: 0.7, grain: true },
  teak: { color: '#b8763e', gloss: 0.22, shade: 1, warm: 0.4, grain: true },
  ebony: { color: '#2c2826', gloss: 0.22, shade: 1, grain: true },
};

/** @type {Record<string, MaterialToken>} */
export const STONE = {
  travertine: { color: '#e6dcc8', gloss: 0.22, shade: 0.85, warm: 0.75, stone: 'travertine' },
  carrara: { color: '#f1f0ec', gloss: 0.55, shade: 0.75, stone: 'carrara' },
  terrazzo: { color: '#ece6da', gloss: 0.35, shade: 0.8, warm: 0.5, stone: 'terrazzo' },
  slate: { color: '#474c52', gloss: 0.28, shade: 1, stone: 'slate' },
  oakButcher: { color: '#c59763', gloss: 0.18, shade: 0.92, warm: 0.6, grain: true },
  concrete: { color: '#c8c4bc', gloss: 0.08, shade: 0.82, stone: 'concrete' },
};

/** @type {Record<string, MaterialToken>} */
export const MAT = {
  wall: { gloss: 0, shade: 0.35 },
  chrome: { color: '#c6cace', gloss: 0.9, shade: 1, metal: 1 },
  steel: { color: '#a4a9ae', gloss: 0.45, shade: 1, metal: 0.6 },
  darkSteel: { color: '#5d6166', gloss: 0.4, shade: 1, metal: 0.55 },
  blackSteel: { color: '#2b2927', gloss: 0.25, shade: 1, metal: 0.2 },
  rubber: { color: '#242221', gloss: 0.05, shade: 1 },
  plastic: { color: '#1f1e1f', gloss: 0.35, shade: 1 },
  glass: { color: '#d9e6e3', gloss: 0.95, shade: 0.55, metal: 0.25 },
  mirror: { color: '#dce6e8', gloss: 1, shade: 0.35, metal: 0.92 },
  walnut: WOOD['walnut'] ?? { color: '#7c4729', gloss: 0.25, shade: 1, grain: true },
  walnutBoard: WOOD['walnutBoard'] ?? { color: '#8a5232', gloss: 0.1, shade: 1, grain: true },
  oak: WOOD['oak'] ?? { color: '#c89d6c', gloss: 0.14, shade: 0.9, grain: true },
  ash: WOOD['ash'] ?? { color: '#dfd0b4', gloss: 0.12, shade: 0.78, grain: true },
  ebony: WOOD['ebony'] ?? { color: '#2c2826', gloss: 0.22, shade: 1, grain: true },
  travertine: STONE['travertine'] ?? { color: '#e6dcc8', gloss: 0.22, shade: 0.85 },
  carrara: STONE['carrara'] ?? { color: '#f1f0ec', gloss: 0.55, shade: 0.75 },
  terrazzo: STONE['terrazzo'] ?? { color: '#ece6da', gloss: 0.35, shade: 0.8 },
  concrete: STONE['concrete'] ?? { color: '#c8c4bc', gloss: 0.08, shade: 0.82 },
  plaster: { color: '#f2ece1', gloss: 0.04, shade: 0.7, warm: 0.7 },
  porcelain: { color: '#f3efe6', gloss: 0.7, shade: 1, warm: 0.6 },
  kraft: { color: '#b48a5a', gloss: 0.05, shade: 1 },
  paper: { color: '#f2ede3', gloss: 0.05, shade: 1, warm: 1 },
  cork: { color: '#b98c5b', gloss: 0.02, shade: 0.9, warm: 0.8 },
  ceramic: { color: '#ede8de', gloss: 0.55, shade: 1 },
  ceramicBlack: { color: '#26231f', gloss: 0.35, shade: 1 },
  terracotta: { color: '#c0703f', gloss: 0, shade: 1 },
  terracottaDark: { color: '#a35a30', gloss: 0, shade: 1 },
  soil: { color: '#3e2c21', gloss: 0, shade: 1 },
  bark: { color: '#6b5440', gloss: 0, shade: 1 },
  rope: { color: '#e6d7b8', gloss: 0, shade: 1 },
  seagrass: { color: '#c8a46a', gloss: 0.05, shade: 0.75, warm: 1 },
  brass: { color: '#d9a93a', gloss: 0.8, shade: 1, metal: 0.85 },
  copper: { color: '#c0794a', gloss: 0.8, shade: 1, metal: 0.85 },
  lacquer: { color: '#d63f2a', gloss: 0.75, shade: 1 },
  leather: { color: '#2c2725', gloss: 0.3, shade: 1 },
  camelLeather: { color: '#b8733c', gloss: 0.28, shade: 1, warm: 0.6 },
  walnutShell: { color: '#8e5230', gloss: 0.3, shade: 1, grain: true },
  plyEdge: { color: '#efd6a6', gloss: 0.1, shade: 0.55, warm: 1 },
  blackAlu: { color: '#2a2827', gloss: 0.45, shade: 1, metal: 0.3 },
  aluminium: { color: '#b4b8bd', gloss: 0.5, shade: 1, metal: 0.45 },
  screenGlass: { color: '#16171a', gloss: 0.9, shade: 1 },
  padLeather: { color: '#c47a45', gloss: 0.25, shade: 1, warm: 0.4 },
  keycap: { color: '#f3f2ee', gloss: 0.35, shade: 0.8, warm: 0.5 },
  enamelSage: { color: '#8fae8c', gloss: 0.6, shade: 1 },
  enamelCream: { color: '#f1e8d4', gloss: 0.5, shade: 1, warm: 1 },
  slate: { color: '#3b3d41', gloss: 0.3, shade: 1 },
};

/** @type {Record<string, MaterialToken>} */
export const METAL = {
  brass: MAT['brass'] ?? { color: '#d9a93a', gloss: 0.8, shade: 1, metal: 0.85 },
  chrome: MAT['chrome'] ?? { color: '#c6cace', gloss: 0.9, shade: 1, metal: 1 },
  steel: MAT['steel'] ?? { color: '#a4a9ae', gloss: 0.45, shade: 1, metal: 0.6 },
  darkSteel: MAT['darkSteel'] ?? { color: '#5d6166', gloss: 0.4, shade: 1, metal: 0.55 },
  blackSteel: MAT['blackSteel'] ?? { color: '#2b2927', gloss: 0.25, shade: 1, metal: 0.2 },
  copper: MAT['copper'] ?? { color: '#c0794a', gloss: 0.8, shade: 1, metal: 0.85 },
  blackAlu: MAT['blackAlu'] ?? { color: '#2a2827', gloss: 0.45, shade: 1, metal: 0.3 },
  aluminium: MAT['aluminium'] ?? { color: '#b4b8bd', gloss: 0.5, shade: 1, metal: 0.45 },
};

export const ENAMEL = {
  forest: '#2e4f3a',
  sage: '#86a07f',
  cream: '#e9dfc8',
  black: '#2e2a27',
  white: '#efece6',
  mustard: '#c99a3a',
};

export const GLAZE = {
  cream: '#efe6d3',
  white: '#f6f3ec',
  oxblood: '#6e2a2a',
  rust: '#b4513c',
  terracotta: '#c4622d',
  mustard: '#d6a23a',
  sage: '#a9bf9a',
  forest: '#3b5a48',
  cobalt: '#2456a6',
  pink: '#e9a3a3',
  charcoal: '#2d2a28',
  clay: '#c99a74',
  butter: '#efd88a',
};

export const GREEN = {
  deep: '#24502c',
  dark: '#2e5a2c',
  mid: '#4e8038',
  fresh: '#6a9a3c',
  young: '#9dbb55',
  snake: '#4f7d3f',
  fern: '#5e8f3e',
  stem: '#5d7a3a',
  stemDark: '#3f5a2a',
};

export const PATTERN = {
  variegation: '#e8dc9a',
  margin: '#e2d56c',
  vein: '#a9c27a',
  none: '#000000',
};

/** @type {Record<string, FabricToken>} */
export const FABRIC = {
  linen: { color: '#e8ddc6', band: '#b8913f', gloss: 0, shade: 0.7, warm: 0.6 },
  oatmeal: { color: '#d8c7a6', band: '#8a5232', gloss: 0, shade: 0.75, warm: 0.5 },
  boucle: { color: '#ede6d8', band: '#c89d6c', gloss: 0, shade: 0.75, warm: 0.7 },
  sageVelvet: { color: '#6f8b5b', band: '#b8913f', gloss: 0.14, shade: 1 },
  charcoalWool: { color: '#383635', band: '#8a5232', gloss: 0.04, shade: 1 },
  blushLinen: { color: '#dfb8ae', band: '#c89d6c', gloss: 0, shade: 0.85, warm: 0.6 },
  camelLeather: { color: '#b8733c', band: '#5a3420', gloss: 0.28, shade: 1, warm: 0.6 },
  rust: { color: '#a9472f', band: '#d6a23a', gloss: 0.15, shade: 1 },
  mustard: { color: '#cf9a32', band: '#6e3a22', gloss: 0.15, shade: 1 },
  cobalt: { color: '#284f96', band: '#d6a23a', gloss: 0.15, shade: 1 },
  oxblood: { color: '#6e2430', band: '#c79b45', gloss: 0.15, shade: 1 },
  olive: { color: '#6b6c33', band: '#c4622d', gloss: 0.15, shade: 1 },
  teal: { color: '#1f5f5b', band: '#d6a23a', gloss: 0.15, shade: 1 },
  terracotta: { color: '#c4622d', band: '#2f4a3a', gloss: 0.12, shade: 1 },
};

export const FLORA = {
  red: '#dc2430',
  spadix: '#f4d77e',
  orange: '#f4701d',
  yellow: '#f7c22e',
  hotPink: '#ea3f7c',
  magenta: '#c7338a',
  lip: '#f6d33f',
  white: '#f8f1f5',
  bract: '#ef2f62',
  bractTip: '#f7b23a',
  pink: '#e8648c',
  pinkDeep: '#c93a66',
  pinkPale: '#f3a3bb',
  spathe: '#f6f3e8',
  spadixPale: '#eee0a2',
};

export const PELMET = {
  green: '#2f4a3a',
  walnut: '#7c4729',
  cream: '#ece3cf',
  black: '#24211e',
  mustard: '#c9922e',
};

export const FRAME = {
  gilt: '#c79b45',
  giltDeep: '#9c7430',
  black: '#24211e',
  walnut: '#7c4729',
  oak: '#c89d6c',
  mount: '#f4efe4',
  mountCore: '#fffdf7',
  backing: '#2f4a3a',
  linenBack: '#e4dac6',
};

export const BOOKS = {
  back: '#2c4234',
  frieze: '#221f1c',
  gilt: '#d4a64a',
  giltDeep: '#8f6a28',
  card: '#f1e8d2',
  cardInk: '#18130f',
  pages: '#eee3c8',
  leather: ['#5e2026', '#2c4434', '#26324a', '#7a4a2a', '#2a2420', '#6b2f1f'],
  cloth: ['#3d5a4a', '#7a2e2a', '#2e3d5c', '#a8763a', '#5a4a3a', '#cdbb94', '#4a5a3a'],
  literary: [
    '#e3d6b8',
    '#c9953a',
    '#9c4a34',
    '#2e4466',
    '#7f9a83',
    '#2a2522',
    '#b8714f',
    '#3f6b5a',
    '#d9c7a0',
  ],
  scifi: ['#1f2630', '#2e4466', '#3a6f73', '#b85a2e', '#4b3a5e', '#9ea3a3', '#b8913a', '#2a2522'],
  crime: ['#2a2522', '#9c3a2a', '#c9a23a', '#e3d6b8', '#5e2026', '#2b3a55', '#2a2522'],
  memoir: ['#e3d6b8', '#d6c6a2', '#2a2522', '#9c3a2a', '#a8865a', '#2b3a55', '#c9953a', '#7f9a83'],
  psychology: [
    '#e3d6b8',
    '#3a6f73',
    '#2f5a5e',
    '#c9953a',
    '#d6c6a2',
    '#9c4a34',
    '#7f9a83',
    '#2a2522',
  ],
  economics: [
    '#2b3a55',
    '#2c4434',
    '#3f6b5a',
    '#e3d6b8',
    '#7a2e2a',
    '#5e6266',
    '#2a2522',
    '#b8913a',
  ],
  philosophy: ['#2a2522', '#2a2522', '#d6c6a2', '#a8763a', '#6b6a3a', '#e3d6b8', '#5e2026'],
  history: ['#7a4a2a', '#6e2a2a', '#2b3a55', '#5a5a3a', '#d6c6a2', '#a8763a', '#2c4434'],
  science: ['#e3d6b8', '#2a2522', '#2e4466', '#b85a2e', '#3a6f73', '#c9953a', '#d6c6a2'],
  art: ['#d6c6a2', '#9c3a2a', '#2e4466', '#c9953a', '#2a2522', '#e3d6b8', '#3f6b5a', '#b85a2e'],
  darkInk: ['#24211e', '#7a2e2a', '#2b3a55'],
  lightInk: ['#efe5cc', '#efe5cc', '#d4a64a'],
  imprint: '#c2602e',
  files: ['#5e2026', '#2c4434', '#26324a', '#7a4a2a'],
  globe: { sea: '#86a9a6', land: '#eadbb0', coast: '#7a5a34', grid: '#56706e' },
  plaster: '#ebe3d0',
};

/**
 * Derives darker and lighter wood-grain shades from a base hex.
 * @param {string} hex
 * @returns {{ base: string, dark: string, light: string }}
 */
export function woodGrain(hex) {
  const c = parseInt(hex.slice(1), 16);
  const ch = [(c >> 16) & 255, (c >> 8) & 255, c & 255];
  /** @param {number} k */
  const to = k =>
    '#' +
    ch
      .map(v =>
        Math.min(255, Math.round(v * k))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');
  return { base: hex, dark: to(0.77), light: to(1.22) };
}

/**
 * Seeded PRNG (mulberry32): identical sequence every load.
 * @param {number} seed
 * @returns {() => number}
 */
export function rng(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
