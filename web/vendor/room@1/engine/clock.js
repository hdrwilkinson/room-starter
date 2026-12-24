// Room wall clock: 24-hour time in ROOM.location.tz with deterministic ?clock=HH:MM and ?time= overrides.

import { locationConfig } from './site.js';

const search = typeof globalThis.location !== 'undefined' ? globalThis.location.search : '';
const Q = new URLSearchParams(search);
const fixedParam = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(Q.get('clock') ?? '');

export const CLOCK = {
  live: Q.get('clocks') !== 'fixed',
  fixed: fixedParam ? `${(fixedParam[1] ?? '10').padStart(2, '0')}:${fixedParam[2] ?? '40'}` : null,
};

/** @type {Record<string, string>} */
export const FIXED = { day: '11:00', dusk: '20:15', night: '23:30' };

/** @type {Map<string, Intl.DateTimeFormat>} */
const formatters = new Map();

/**
 * @param {Date} now
 * @returns {Record<string, string>}
 */
function zoneParts(now) {
  const tz = locationConfig().tz;
  let fmt = formatters.get(tz);
  if (fmt === undefined) {
    fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hourCycle: 'h23',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    formatters.set(tz, fmt);
  }
  /** @type {Record<string, string>} */
  const out = {};
  for (const part of fmt.formatToParts(now)) out[part.type] = part.value;
  return out;
}

/**
 * @param {Date} [now]
 * @param {string} [mode]
 * @returns {{ hh: string, mm: string, date: string }}
 */
export function roomTime(now = new Date(), mode = 'auto') {
  const p = zoneParts(now);
  const override = CLOCK.fixed ?? FIXED[mode];
  const parts =
    override !== undefined ? override.split(':') : [p['hour'] ?? '10', p['minute'] ?? '40'];
  return {
    hh: parts[0] ?? '10',
    mm: parts[1] ?? '40',
    date: `${p['weekday'] ?? 'Thu'} ${p['day'] ?? '1'} ${p['month'] ?? 'Jan'}`,
  };
}

/**
 * Calls `fn` immediately and on each minute boundary while the tab is visible.
 * @param {(t: { hh: string, mm: string, date: string }) => void} fn
 * @param {() => string} [getMode]
 * @returns {(() => void) & { check: () => void }}
 */
export function onMinute(fn, getMode = () => 'auto') {
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null;
  let last = '';
  const check = () => {
    const t = roomTime(new Date(), getMode());
    const key = `${t.hh}:${t.mm}`;
    if (key === last) return;
    last = key;
    fn(t);
  };
  const arm = () => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(
      () => {
        check();
        arm();
      },
      60_000 - (Date.now() % 60_000) + 50,
    );
  };
  const wake = () => {
    if (globalThis.document.visibilityState === 'visible') {
      check();
      arm();
    }
  };
  if (typeof globalThis.document !== 'undefined') {
    globalThis.document.addEventListener('visibilitychange', wake);
  }
  check();
  arm();
  const stop = Object.assign(
    () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      if (typeof globalThis.document !== 'undefined') {
        globalThis.document.removeEventListener('visibilitychange', wake);
      }
    },
    { check },
  );
  return stop;
}
