// Shared browser-pure Room schema enums & lightweight validator (zero `node:*` imports).
// Imported by both the browser Sims Room Studio (`/studio/`) and Node CLI tools (`tools/schema.mjs`).

/** @type {readonly string[]} */
export const VALID_MODES = ['seated', 'walk'];
/** @type {readonly string[]} */
export const VALID_LOOKS = ['legacy', 'clean', 'keyframe', 'golden', 'painted', 'graphic'];
/** @type {readonly string[]} */
export const VALID_LENSES = ['normal', 'wide', 'fisheye'];
/** @type {readonly string[]} */
export const VALID_TRIMS = ['deco-reeded', 'wainscot', 'baseboard-only', 'none'];
/** @type {readonly string[]} */
export const VALID_CORNICES = ['stepped', 'simple', 'none'];
/** @type {readonly string[]} */
export const VALID_FLOORS = [
  'oak-boards',
  'herringbone',
  'terrazzo',
  'concrete',
  'checker-tile',
  'tatami',
];
/** @type {readonly string[]} */
export const VALID_FINISHES = ['paint', 'fluted-wood', 'finger-tile', 'plaster'];
/** @type {readonly string[]} */
export const VALID_SKY_VIEWS = ['skyline', 'city', 'garden', 'coastal', 'hills', 'image'];
/** @type {readonly string[]} */
export const VALID_HOSTING = ['vercel', 'cloudflare'];

/**
 * @typedef {{ path: string, level: 'fail' | 'warn', msg: string, fix: string }} BrowserSchemaIssue
 */

/**
 * @param {unknown} v
 * @returns {v is Record<string, unknown>}
 */
export function isRecord(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * @param {unknown} v
 * @param {string} [fallback]
 * @returns {string}
 */
export function strOf(v, fallback = '') {
  return typeof v === 'string' ? v : fallback;
}

/**
 * @param {unknown} v
 * @returns {FloorStyle}
 */
export function parseFloorStyle(v) {
  if (
    v === 'oak-boards' ||
    v === 'herringbone' ||
    v === 'terrazzo' ||
    v === 'concrete' ||
    v === 'checker-tile' ||
    v === 'tatami'
  ) {
    return v;
  }
  return 'oak-boards';
}

/**
 * @param {unknown} v
 * @returns {TrimStyle}
 */
export function parseTrimStyle(v) {
  if (v === 'deco-reeded' || v === 'wainscot' || v === 'baseboard-only' || v === 'none') return v;
  return 'wainscot';
}

/**
 * @param {unknown} v
 * @returns {CorniceStyle}
 */
export function parseCorniceStyle(v) {
  if (v === 'stepped' || v === 'simple' || v === 'none') return v;
  return 'stepped';
}

/**
 * @param {unknown} v
 * @returns {WallFinish}
 */
export function parseWallFinishStyle(v) {
  if (v === 'paint' || v === 'fluted-wood' || v === 'finger-tile' || v === 'plaster') return v;
  return 'paint';
}

/**
 * @param {unknown} v
 * @returns {SkyView}
 */
export function parseSkyViewStyle(v) {
  if (
    v === 'skyline' ||
    v === 'city' ||
    v === 'garden' ||
    v === 'coastal' ||
    v === 'hills' ||
    v === 'image'
  ) {
    return v;
  }
  return 'city';
}

/**
 * Validates a `RoomData` object in-browser without Node filesystem access.
 * @param {unknown} room
 * @param {{ knownKinds?: Set<string>, roomSlugs?: Set<string> }} [opts]
 * @returns {BrowserSchemaIssue[]}
 */
export function validateRoomBrowser(room, opts = {}) {
  /** @type {BrowserSchemaIssue[]} */
  const issues = [];
  if (!isRecord(room)) {
    issues.push({
      path: 'room',
      level: 'fail',
      msg: 'Room must be an object',
      fix: 'Provide a valid RoomData JSON object.',
    });
    return issues;
  }
  const size = room['size'];
  if (
    !isRecord(size) ||
    typeof size['w'] !== 'number' ||
    typeof size['d'] !== 'number' ||
    typeof size['h'] !== 'number'
  ) {
    issues.push({
      path: 'size',
      level: 'fail',
      msg: 'size.{w,d,h} numbers are required',
      fix: 'Set room width, depth, and height in metres.',
    });
  } else {
    if (size['w'] < 2.2 || size['w'] > 20) {
      issues.push({
        path: 'size.w',
        level: 'fail',
        msg: `Room width ${size['w']}m out of range (2.2–20m)`,
        fix: 'Adjust width between 2.2m and 20m.',
      });
    }
    if (size['d'] < 2.2 || size['d'] > 20) {
      issues.push({
        path: 'size.d',
        level: 'fail',
        msg: `Room depth ${size['d']}m out of range (2.2–20m)`,
        fix: 'Adjust depth between 2.2m and 20m.',
      });
    }
    if (size['h'] < 2.2 || size['h'] > 6) {
      issues.push({
        path: 'size.h',
        level: 'fail',
        msg: `Room height ${size['h']}m out of range (2.2–6m)`,
        fix: 'Adjust ceiling height between 2.2m and 6m.',
      });
    }
  }

  const mode = room['mode'];
  if (typeof mode === 'string' && !VALID_MODES.includes(mode)) {
    issues.push({
      path: 'mode',
      level: 'fail',
      msg: `Invalid mode "${mode}"`,
      fix: `Use one of: ${VALID_MODES.join(', ')}`,
    });
  }
  const look = room['look'];
  if (typeof look === 'string' && !VALID_LOOKS.includes(look)) {
    issues.push({
      path: 'look',
      level: 'fail',
      msg: `Invalid look "${look}"`,
      fix: `Use one of: ${VALID_LOOKS.join(', ')}`,
    });
  }

  const shell = room['shell'];
  if (isRecord(shell)) {
    if (typeof shell['floor'] === 'string' && !VALID_FLOORS.includes(shell['floor'])) {
      issues.push({
        path: 'shell.floor',
        level: 'fail',
        msg: `Invalid floor "${shell['floor']}"`,
        fix: `Use one of: ${VALID_FLOORS.join(', ')}`,
      });
    }
    if (typeof shell['trim'] === 'string' && !VALID_TRIMS.includes(shell['trim'])) {
      issues.push({
        path: 'shell.trim',
        level: 'fail',
        msg: `Invalid trim "${shell['trim']}"`,
        fix: `Use one of: ${VALID_TRIMS.join(', ')}`,
      });
    }
    if (typeof shell['cornice'] === 'string' && !VALID_CORNICES.includes(shell['cornice'])) {
      issues.push({
        path: 'shell.cornice',
        level: 'fail',
        msg: `Invalid cornice "${shell['cornice']}"`,
        fix: `Use one of: ${VALID_CORNICES.join(', ')}`,
      });
    }
  }

  const walls = room['walls'];
  if (isRecord(walls)) {
    for (const k of ['1', '2', '3', '4']) {
      const w = walls[k];
      if (isRecord(w) && typeof w['finish'] === 'string' && !VALID_FINISHES.includes(w['finish'])) {
        issues.push({
          path: `walls.${k}.finish`,
          level: 'fail',
          msg: `Invalid wall ${k} finish "${w['finish']}"`,
          fix: `Use one of: ${VALID_FINISHES.join(', ')}`,
        });
      }
    }
  }

  /** @type {unknown[]} */
  const objects = Array.isArray(room['objects']) ? room['objects'] : [];
  /** @type {Set<string>} */
  const seenIds = new Set();
  for (let i = 0; i < objects.length; i++) {
    const o = objects[i];
    if (!isRecord(o)) continue;
    const id = typeof o['id'] === 'string' ? o['id'] : '';
    const kind = typeof o['kind'] === 'string' ? o['kind'] : '';
    if (id === '') {
      issues.push({
        path: `objects[${i}].id`,
        level: 'fail',
        msg: 'Object missing id',
        fix: 'Assign a unique slug id.',
      });
    } else if (seenIds.has(id)) {
      issues.push({
        path: `objects[${i}].id`,
        level: 'fail',
        msg: `Duplicate object id "${id}"`,
        fix: 'Give every object a unique id.',
      });
    } else {
      seenIds.add(id);
    }
    if (kind === '') {
      issues.push({
        path: `objects[${i}].kind`,
        level: 'fail',
        msg: `Object "${id}" missing kind`,
        fix: 'Set a valid part kind.',
      });
    } else if (opts.knownKinds !== undefined && !opts.knownKinds.has(kind)) {
      issues.push({
        path: `objects[${i}].kind`,
        level: 'fail',
        msg: `Unknown part kind "${kind}"`,
        fix: 'Choose a valid core part, preset, or declarative recipe kind.',
      });
    }
    if (
      o['hot'] === 'door' &&
      typeof o['to'] === 'string' &&
      opts.roomSlugs !== undefined &&
      !opts.roomSlugs.has(o['to'])
    ) {
      issues.push({
        path: `objects[${i}].to`,
        level: 'fail',
        msg: `Door "${id}" targets missing room "${o['to']}"`,
        fix: `Create room "${o['to']}" or point this door to an existing room.`,
      });
    }
    if (
      kind === 'window' &&
      typeof o['view'] === 'string' &&
      !VALID_SKY_VIEWS.includes(o['view'])
    ) {
      issues.push({
        path: `objects[${i}].view`,
        level: 'warn',
        msg: `Unknown window sky view "${o['view']}"`,
        fix: `Use one of: ${VALID_SKY_VIEWS.join(', ')}`,
      });
    }
  }
  return issues;
}
