// Memory budget picker, texture capping, and per-tab crash-marker step-down / recovery.
// Picked once before textures are created so phones stay inside iOS Safari's ~450 MB ceiling.

import { storeKey } from './site.js';

/**
 * @typedef {'full' | 'phone' | 'lite'} BudgetName
 * @typedef {{ name: BudgetName | 'off', tex: number, sharp: number, tier?: number, why: string }} BudgetState
 */

export const MEMORY_ON = true;

/** @type {Record<BudgetName, { tex: number, sharp: number, tier?: number }>} */
export const BUDGETS = {
  full: { tex: 4096, sharp: 2048 },
  phone: { tex: 1024, sharp: 2048 },
  lite: { tex: 512, sharp: 1024, tier: 3 },
};

/** @type {readonly BudgetName[]} */
const ORDER = ['full', 'phone', 'lite'];

const search = typeof globalThis.location !== 'undefined' ? globalThis.location.search : '';
const MEM = new URLSearchParams(search).get('mem');
export const memoryOn =
  MEM !== null && /^(auto|full|phone|lite)$/.test(MEM) ? true : MEM === 'off' ? false : MEMORY_ON;

/** @param {string} key */
function get(key) {
  try {
    return globalThis.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * @param {string} key
 * @param {string} value
 */
function set(key, value) {
  try {
    globalThis.localStorage.setItem(key, value);
  } catch {
    // Storage blocked in private browsing.
  }
}

/** @param {string} key */
function del(key) {
  try {
    globalThis.localStorage.removeItem(key);
  } catch {
    // Storage blocked.
  }
}

/**
 * @param {string | null} name
 * @returns {name is BudgetName}
 */
function isBudgetName(name) {
  return name === 'full' || name === 'phone' || name === 'lite';
}

/**
 * @param {BudgetName} name
 * @returns {BudgetName | null}
 */
const below = name => ORDER[ORDER.indexOf(name) + 1] ?? null;

/**
 * @param {BudgetName} name
 * @returns {BudgetName | null}
 */
const above = name => ORDER[ORDER.indexOf(name) - 1] ?? null;

/**
 * True when `a` is a smaller budget than `b`.
 * @param {BudgetName} a
 * @param {BudgetName} b
 */
const lower = (a, b) => ORDER.indexOf(a) > ORDER.indexOf(b);

/** @returns {BudgetName} */
function deviceName() {
  if (typeof globalThis.matchMedia !== 'function' || typeof globalThis.screen === 'undefined') {
    return 'full';
  }
  const coarse = globalThis.matchMedia('(pointer: coarse)').matches;
  const small = Math.max(globalThis.screen.width, globalThis.screen.height) <= 1024;
  return coarse || small ? 'phone' : 'full';
}

const KEY_TAB = storeKey('tab');
const KEY_BUDGET = storeKey('budget');
const KEY_CLEAN = storeKey('clean');
const KEY_WHY = storeKey('why');
const KEY_OPEN_PREFIX = `${storeKey('open')}:`;
const KEY_LEGACY_OPEN = storeKey('open');

const STALE_MS = 20_000;
const BEAT_MS = 5000;
const CLEAN_RUNS = 3;

/** @returns {string | null} */
function tabId() {
  try {
    if (typeof globalThis.sessionStorage === 'undefined') return null;
    let id = globalThis.sessionStorage.getItem(KEY_TAB);
    if (id === null || id === '') {
      id = globalThis.crypto.randomUUID();
      globalThis.sessionStorage.setItem(KEY_TAB, id);
    }
    return id;
  } catch {
    return null;
  }
}

const TAB = memoryOn ? tabId() : null;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** @returns {BudgetName[]} */
function deadTabs() {
  /** @type {BudgetName[]} */
  const dead = [];
  try {
    if (typeof globalThis.localStorage === 'undefined') return dead;
    /** @type {string[]} */
    const keys = [];
    for (let i = 0; i < globalThis.localStorage.length; i++) {
      const k = globalThis.localStorage.key(i);
      if (k !== null) keys.push(k);
    }
    for (const k of keys) {
      if (k === KEY_LEGACY_OPEN) {
        del(k);
        continue;
      }
      if (!k.startsWith(KEY_OPEN_PREFIX)) continue;
      /** @type {unknown} */
      let parsed = null;
      try {
        const raw = globalThis.localStorage.getItem(k);
        parsed = raw !== null ? JSON.parse(raw) : null;
      } catch {
        parsed = null;
      }
      if (!isRecord(parsed)) {
        del(k);
        continue;
      }
      const t = typeof parsed['t'] === 'number' ? parsed['t'] : 0;
      const b =
        typeof parsed['b'] === 'string' && isBudgetName(parsed['b']) ? parsed['b'] : deviceName();
      const ownKey = TAB !== null ? `${KEY_OPEN_PREFIX}${TAB}` : '';
      if (k === ownKey || !(Date.now() - t <= STALE_MS)) {
        dead.push(b);
        del(k);
      }
    }
  } catch {
    // Storage unavailable.
  }
  return dead;
}

/** @returns {{ state: BudgetState, crashed: boolean }} */
function pick() {
  if (!memoryOn)
    return { state: { name: 'off', tex: Infinity, sharp: 2048, why: 'flag' }, crashed: false };
  if (isBudgetName(MEM))
    return { state: { name: MEM, ...BUDGETS[MEM], why: 'forced' }, crashed: false };
  /** @type {BudgetName} */
  let name;
  let why = 'device';
  let crashed = false;
  const dead = TAB !== null ? deadTabs() : [];
  if (dead.length > 0) {
    const lowest = dead.reduce((a, b) => (lower(b, a) ? b : a));
    const next = below(lowest);
    set(KEY_CLEAN, '0');
    if (next !== null) {
      name = next;
      why = 'crash';
      set(KEY_BUDGET, name);
    } else {
      name = 'lite';
      why = 'crash';
      crashed = true;
    }
  } else {
    const stored = get(KEY_BUDGET);
    const device = deviceName();
    const cleanCount = Number(get(KEY_CLEAN) ?? '0');
    if (isBudgetName(stored) && lower(stored, device) && cleanCount >= CLEAN_RUNS) {
      const up = above(stored);
      name = up ?? device;
      why = 'recovered';
      if (name === device) del(KEY_BUDGET);
      else set(KEY_BUDGET, name);
      del(KEY_CLEAN);
      del(KEY_WHY);
    } else if (isBudgetName(stored)) {
      name = stored;
      const storedWhy = get(KEY_WHY);
      why = storedWhy !== null && storedWhy !== '' ? storedWhy : 'stored';
      del(KEY_WHY);
    } else {
      name = device;
      why = 'device';
    }
  }
  return { state: { name, ...BUDGETS[name], why }, crashed };
}

const picked = pick();
export const budget = picked.state;
export const memoryFailed = picked.crashed;

/** @param {number} px */
export const capPx = px => Math.min(px, budget.tex);

/** @param {number} px */
export const sharpPx = px => Math.min(px, budget.sharp);

/**
 * Fits a w×h canvas within `cap`, returning `[W, H, scale]`.
 * @param {number} w
 * @param {number} h
 * @param {(px: number) => number} [cap]
 * @returns {[number, number, number]}
 */
export function fit(w, h, cap = capPx) {
  const longSide = Math.max(w, h);
  if (longSide <= 0) return [1, 1, 1];
  const k = cap(longSide) / longSide;
  return k >= 1 ? [w, h, 1] : [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)), k];
}

/**
 * Steps the stored budget down one level for the next reload.
 * @param {string} why
 * @returns {boolean}
 */
export function stepDown(why) {
  if (!memoryOn || !isBudgetName(budget.name)) return false;
  const next = below(budget.name);
  if (next === null) return false;
  set(KEY_BUDGET, next);
  set(KEY_WHY, why);
  return true;
}

/** Clears every crash marker and stored budget (called by the memory-note Try again button). */
export function clearCrashState() {
  try {
    if (typeof globalThis.localStorage === 'undefined') return;
    /** @type {string[]} */
    const keys = [];
    for (let i = 0; i < globalThis.localStorage.length; i++) {
      const k = globalThis.localStorage.key(i);
      if (k !== null && k.startsWith(KEY_OPEN_PREFIX)) keys.push(k);
    }
    for (const k of keys) del(k);
    del(KEY_LEGACY_OPEN);
    del(KEY_BUDGET);
    del(KEY_CLEAN);
    del(KEY_WHY);
  } catch {
    // Ignore blocked storage.
  }
}

if (memoryOn && !memoryFailed && TAB !== null && typeof globalThis.document !== 'undefined') {
  const key = `${KEY_OPEN_PREFIX}${TAB}`;
  /** @type {ReturnType<typeof setInterval> | null} */
  let beat = null;
  const mark = () => set(key, JSON.stringify({ b: budget.name, t: Date.now() }));
  const show = () => {
    if (globalThis.document.hidden) return;
    mark();
    if (beat === null) beat = setInterval(mark, BEAT_MS);
  };
  const hide = () => {
    if (beat !== null) {
      clearInterval(beat);
      beat = null;
    }
    del(key);
  };
  show();
  globalThis.addEventListener('pagehide', hide);
  globalThis.addEventListener('pageshow', show);
  globalThis.document.addEventListener('visibilitychange', () => {
    if (globalThis.document.hidden) hide();
    else show();
  });
  globalThis.addEventListener(
    'room:complete',
    () => {
      const stored = get(KEY_BUDGET);
      if (budget.why !== 'forced' && isBudgetName(stored) && lower(stored, deviceName())) {
        const nextCount = Number(get(KEY_CLEAN) ?? '0') + 1;
        set(KEY_CLEAN, String(nextCount));
      }
    },
    { once: true },
  );
}
