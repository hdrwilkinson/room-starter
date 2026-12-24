// View-first loading order: decides which objects build before the door opens and prioritizes
// remaining objects by angular distance from the camera's facing yaw, starting from `startPos`.

import { halfExtents, screenToView } from './lens.js';
import { placement } from './shell-math.js';

export const VIEW_FIRST = true;

const search = typeof globalThis.location !== 'undefined' ? globalThis.location.search : '';
const Q = new URLSearchParams(search);
export const viewFirst =
  Q.get('view') === 'first' ? true : Q.get('view') === 'all' ? false : VIEW_FIRST;

const D2R = Math.PI / 180;
export const MARGIN = 12;

/** @param {number} a */
const wrap = a => ((((a + 180) % 360) + 360) % 360) - 180;

/**
 * @param {number} x
 * @param {number} z
 */
export const yawOf = (x, z) => Math.atan2(x, -z) / D2R;

/**
 * Estimates angular yaw span `{ m, h }` or `{ all: true }` for an object relative to `startPos`.
 * @param {RoomData} R
 * @param {RoomObject} o
 * @returns {{ m: number, h: number, all?: boolean }}
 */
export function span(R, o) {
  const { pos } = placement(R, o);
  const [sx, sz] = R.startPos ?? [0, 0];
  const dx = pos.x - sx;
  const dz = pos.z - sz;
  const r = 0.5 * Math.hypot(o.w ?? 0.8, o.h ?? 0.8, o.d ?? 0.6) * (o.scale ?? 1);
  const dist = Math.hypot(dx, dz);
  if (dist <= r) return { m: R.startYaw, h: 180, all: true };
  return { m: yawOf(dx, dz), h: Math.asin(Math.min(1, r / dist)) / D2R };
}

/**
 * Angular distance in degrees from `yaw` to the nearest edge of span `s`.
 * @param {{ m: number, h: number, all?: boolean }} s
 * @param {number} yaw
 */
export const away = (s, yaw) => (s.all === true ? 0 : Math.max(0, Math.abs(wrap(yaw - s.m)) - s.h));

/**
 * Half the lens's horizontal FOV in degrees at `aspect` and `pitch`.
 * @param {import('./lens.js').LensSpec} lens
 * @param {number} aspect
 * @param {number} [pitch]
 */
export function lensHalfYaw(lens, aspect, pitch = 0) {
  const half = halfExtents(lens, aspect);
  const p = pitch * D2R;
  let most = 0;
  for (const sy of [-1, -0.5, 0, 0.5, 1]) {
    const [x, y, z] = screenToView(lens, half, 1, sy);
    most = Math.max(most, Math.abs(yawOf(x, y * Math.sin(p) + z * Math.cos(p))));
  }
  return most;
}

/**
 * Splits `R.objects` into the opening `first` set (lamps, windows, targeted route, in-view items)
 * and the `rest` queue sorted by distance from `yaw`.
 * @param {RoomData} R
 * @param {{ yaw: number, lens: import('./lens.js').LensSpec, aspect: number, pitch?: number, routeObject?: string }} opts
 */
export function makePlan(R, { yaw, lens, aspect, pitch = 0, routeObject = '' }) {
  const halfYaw = lensHalfYaw(lens, aspect, pitch);
  const reach = halfYaw + MARGIN;
  const spans = R.objects.map(o => span(R, o));
  /** @type {Map<number, string>} */
  const first = new Map();

  R.objects.forEach((o, i) => {
    const s = spans[i] ?? { m: yaw, h: 180, all: true };
    if (!viewFirst) {
      first.set(i, 'all');
      return;
    }
    if (o.lamp !== undefined && o.lamp !== false) first.set(i, 'lamp');
    else if (o.kind === 'window') first.set(i, 'window');
    else if (routeObject !== '' && o.id === routeObject) first.set(i, 'route');
    else if (o.lazy !== true && away(s, yaw) <= reach) first.set(i, 'view');
  });

  return {
    first,
    spans,
    halfYaw,
    /** @param {number} i @param {number} tYaw */
    priority: (i, tYaw) => away(spans[i] ?? { m: tYaw, h: 0 }, tYaw),
  };
}
