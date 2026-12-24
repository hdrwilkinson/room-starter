// Load stopwatch and work counters (LOAD_BUDGET + perf.mjs timeline).
// Zero imports so main.js can import it first and mark the `js` stage immediately.

const search = typeof globalThis.location !== 'undefined' ? globalThis.location.search : '';
const Q = new URLSearchParams(search);
export const on = Q.get('timeline') !== 'off';
const measures = on && Q.has('timeline');
const now = () => performance.now();

/** @type {Record<string, number>} */
const T = {};
/** @type {Record<string, number>} */
const counts = {};
/** @type {Record<string, unknown>[]} */
const objects = [];
/** @type {Record<string, unknown>[]} */
const paints = [];
/** @type {[number, number][]} */
const frames = [];
/** @type {[number, number][]} */
const longTasks = [];
/** @type {Record<string, { programs: number, textures: number }>} */
const gpu = {};
/** @type {Record<string, unknown>} */
const ctx = {};
let end = 'loading';
let hidden = false;
let slice = 0;
/** @type {Map<string, [number, number]> | null} */
let view = null;
/** @type {Record<string, unknown> | null} */
let bake = null;
const vf = {
  glitches: { n: 0, ms: 0 },
  empty: 0,
  emptyMs: 0,
  refits: /** @type {number | null} */ (null),
};

/**
 * @param {string} name
 * @param {number} t
 * @param {number} ms
 */
function span(name, t, ms) {
  if (measures) {
    try {
      performance.measure(name, { start: t, end: t + ms });
    } catch {
      // Ignore invalid timestamps.
    }
  }
}

/** @param {string} name */
export function stage(name) {
  if (!on) return;
  try {
    if (T[name] !== undefined || (name === 'turn1' && T['entered'] === undefined)) return;
    T[name] = now();
    performance.mark(`room:${name}`);
    if (name === 'ready' && end === 'loading') end = 'ready';
    if (name === 'entered' && !end.startsWith('failed')) end = 'entered';
  } catch {
    // Recording must never break a load.
  }
}

/** @param {string} reason */
export function failed(reason) {
  if (!on) return;
  if (!end.startsWith('failed')) end = `failed:${reason}`;
  stage('failed');
}

/**
 * @param {string} name
 * @param {number} [n]
 */
export function count(name, n = 1) {
  if (!on || T['ready'] !== undefined) return;
  counts[name] = (counts[name] ?? 0) + n;
}

/** @param {Record<string, unknown>} rec */
export function objectDone(rec) {
  if (!on) return;
  objects.push(rec);
  count('objects');
  const tris = typeof rec['tris'] === 'number' ? rec['tris'] : 0;
  count('tris', tris);
  const id = typeof rec['id'] === 'string' ? rec['id'] : 'obj';
  const t = typeof rec['t'] === 'number' ? rec['t'] : 0;
  const ms = typeof rec['ms'] === 'number' ? rec['ms'] : 0;
  span(`room:obj:${id}`, t, ms);
}

/** @param {Record<string, unknown>} rec */
export function paintDone(rec) {
  if (!on) return;
  paints.push(rec);
  count('paints');
  const w = typeof rec['w'] === 'number' ? rec['w'] : 0;
  const h = typeof rec['h'] === 'number' ? rec['h'] : 0;
  count('px', Math.round(w * h));
  const owner = typeof rec['owner'] === 'string' ? rec['owner'] : 'paint';
  const t = typeof rec['t'] === 'number' ? rec['t'] : 0;
  const ms = typeof rec['ms'] === 'number' ? rec['ms'] : 0;
  span(`room:paint:${owner}`, t, ms);
}

/** @param {number} ms */
export function frame(ms) {
  if (!on || T['entered'] !== undefined) return;
  if (frames.length === 0) stage('frame1');
  frames.push([now() - ms, ms]);
}

/**
 * @param {string} at
 * @param {number} programs
 * @param {number} textures
 */
export function setGpu(at, programs, textures) {
  if (!on) return;
  gpu[at] = { programs, textures };
}

/** @param {number} ms */
export function buildSlice(ms) {
  if (!on) return;
  slice = Math.max(slice, ms);
}

/** @param {[string, number, number][]} list */
export function setView(list) {
  if (!on) return;
  view = new Map(list.map(([id, onFlag, face]) => [id, [onFlag, face]]));
  for (const r of objects) {
    const id = typeof r['id'] === 'string' ? r['id'] : '';
    const v = view.get(id) ?? [0, 0];
    r['on'] = v[0];
    r['face'] = v[1];
  }
}

/** @param {Record<string, unknown>} c */
export function setContext(c) {
  if (!on) return;
  Object.assign(ctx, c);
}

/** @param {{ on: boolean, algo: string, replayed: number, of: number, live: { id: string }[] }} b */
export function setBake(b) {
  if (!on) return;
  bake = {
    on: b.on ? 1 : 0,
    algo: b.algo,
    n: b.replayed,
    of: b.of,
    live: b.live.length,
    ids: b.live.slice(0, 5).map(l => l.id),
  };
}

/** @param {number} ms */
export function glitch(ms) {
  if (!on) return;
  vf.glitches.n++;
  vf.glitches.ms += ms;
}

/** @param {number} ms */
export function emptyTurn(ms) {
  if (!on) return;
  vf.empty++;
  vf.emptyMs = Math.max(vf.emptyMs, ms);
}

/** @param {number} n */
export function setRefits(n) {
  if (!on) return;
  vf.refits = n;
}

let lastF = 0;
let skip = false;

/** @param {number} t */
function watch(t) {
  const readyAt = T['ready'];
  if (
    T['entered'] !== undefined ||
    T['failed'] !== undefined ||
    (readyAt !== undefined && t - readyAt > 30_000)
  ) {
    return;
  }
  if (lastF > 0 && !skip && t - lastF > 50) longTasks.push([lastF, t - lastF]);
  lastF = t;
  skip = false;
  requestAnimationFrame(watch);
}

if (on && typeof globalThis.document !== 'undefined') {
  stage('js');
  if (globalThis.document.hidden) hidden = true;
  globalThis.addEventListener('visibilitychange', () => {
    if (globalThis.document.hidden) {
      skip = true;
      if (T['ready'] === undefined) hidden = true;
    }
  });
  globalThis.addEventListener('room:entered', () => stage('entered'));
  requestAnimationFrame(watch);
}

/** @param {number} x */
const r = x => Math.round(x);
/** @param {number} x */
const r1 = x => Math.round(x * 10) / 10;

/**
 * @param {Record<string, unknown>[]} list
 * @param {string} key
 */
function sumField(list, key) {
  let total = 0;
  for (const item of list) {
    const v = item[key];
    if (typeof v === 'number') total += v;
  }
  return total;
}

/**
 * @param {[number, number][]} list
 * @param {0 | 1} idx
 */
function sumPair(list, idx) {
  let total = 0;
  for (const item of list) total += item[idx];
  return total;
}

/** @param {unknown} v */
const strOf = v => (typeof v === 'string' ? v : '');

/** @param {string} id */
const onOf = id => {
  const v = view?.get(id);
  return v !== undefined && v[0] > 0 ? 1 : 0;
};

/**
 * @param {Record<string, unknown>[]} list
 * @param {string} k
 */
function topBy(list, k) {
  return list
    .toSorted(
      (a, b) => (typeof b[k] === 'number' ? b[k] : 0) - (typeof a[k] === 'number' ? a[k] : 0),
    )
    .slice(0, 5);
}

/** @returns {Record<string, number>} */
function stages() {
  /** @type {Record<string, number>} */
  const out = {};
  const nav = performance.getEntriesByType('navigation')[0];
  if (nav && 'responseEnd' in nav && typeof nav.responseEnd === 'number' && nav.responseEnd > 0) {
    out['html'] = r(nav.responseEnd);
  }
  const door = performance.getEntriesByName('room:door')[0];
  if (door && T['door'] === undefined) T['door'] = door.startTime;
  for (const [k, v] of Object.entries(T).toSorted((a, b) => a[1] - b[1])) out[k] = r(v);
  return out;
}

/** @returns {{ kb: number, req: number }} */
function net() {
  if (typeof globalThis.location === 'undefined') return { kb: 0, req: 0 };
  const by = T['ready'] ?? now();
  const origin = `${globalThis.location.origin}/`;
  let bytes = 0;
  let req = 0;
  for (const e of performance.getEntriesByType('resource')) {
    if (
      e.name.startsWith(origin) &&
      'responseEnd' in e &&
      typeof e.responseEnd === 'number' &&
      e.responseEnd <= by
    ) {
      req++;
      if ('transferSize' in e && typeof e.transferSize === 'number') bytes += e.transferSize;
    }
  }
  for (const e of performance.getEntriesByType('navigation')) {
    req++;
    if ('transferSize' in e && typeof e.transferSize === 'number') bytes += e.transferSize;
  }
  return { kb: r(bytes / 1024), req };
}

/** @param {Record<string, unknown>[]} list */
function waited(list) {
  /** @type {[number, number][]} */
  const spans = [];
  for (const x of list) {
    const w = typeof x['wait'] === 'number' ? x['wait'] : 0;
    const t = typeof x['t'] === 'number' ? x['t'] : 0;
    if (w > 0) spans.push([t - w, t]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  let total = 0;
  let a = -1;
  let b = -1;
  for (const [s, e] of spans) {
    if (s > b) {
      total += b - a;
      a = s;
      b = e;
    } else {
      b = Math.max(b, e);
    }
  }
  return total + b - a;
}

function viewFirstFields() {
  const firstAt = T['first'];
  const rest = objects.filter(o => {
    const set = o['set'];
    const t = typeof o['t'] === 'number' ? o['t'] : 0;
    return set === 'rest' || (set === 'hidden' && firstAt !== undefined && t > firstAt);
  });
  if (rest.length === 0 && vf.refits === null) return {};
  const by = T['entered'] ?? Infinity;
  let longest = 0;
  let builtBy = 0;
  for (const o of rest) {
    const ms = typeof o['ms'] === 'number' ? o['ms'] : 0;
    const t = typeof o['t'] === 'number' ? o['t'] : 0;
    longest = Math.max(longest, ms);
    if (t + ms <= by) builtBy++;
  }
  return {
    rest:
      rest.length > 0
        ? {
            objects: rest.length,
            ms: r(sumField(rest, 'ms')),
            longest: r(longest),
            built_by_entered: Math.round((100 * builtBy) / rest.length) / 100,
          }
        : null,
    glitches: { n: vf.glitches.n, ms: r(vf.glitches.ms) },
    empty_turns: vf.empty,
    empty_wait_ms: r(vf.emptyMs),
    refits: vf.refits ?? 0,
  };
}

/** @returns {Record<string, unknown>} */
export function summary() {
  if (!on) return { v: 1, end: 'off' };
  try {
    const enteredAt = T['entered'];
    const p = paints.filter(
      x => enteredAt === undefined || (typeof x['t'] === 'number' && x['t'] <= enteredAt),
    );
    const lg = longTasks.filter(([t]) => enteredAt === undefined || t <= enteredAt);
    const g = gpu['ready'] ?? gpu['frame1'] ?? { programs: 0, textures: 0 };
    let mpx = 0;
    for (const x of p) {
      const w = typeof x['w'] === 'number' ? x['w'] : 0;
      const h = typeof x['h'] === 'number' ? x['h'] : 0;
      mpx += w * h;
    }
    const maxLong = lg.reduce((m, x) => Math.max(m, x[1]), 0);
    return {
      v: 1,
      end,
      hidden,
      t: stages(),
      build: {
        n: objects.length,
        ms: r(sumField(objects, 'ms')),
        fit: r(sumField(objects, 'fit')),
        settle: r(sumField(objects, 'settle')),
        view: r(
          sumField(
            objects.filter(o => onOf(strOf(o['id'])) === 1),
            'ms',
          ),
        ),
        slice: r(slice),
      },
      paint: {
        n: p.length,
        ms: r(sumField(p, 'ms')),
        wait: r(waited(p)),
        mpx: r1(mpx / 1e6),
      },
      draw: {
        frame1: r(frames[0]?.[1] ?? 0),
        ms: r(sumPair(frames, 1)),
        programs: g.programs,
        textures: g.textures,
      },
      long: { n: lg.length, ms: r(sumPair(lg, 1)), max: r(maxLong) },
      view: {
        yaw: r(typeof ctx['yaw'] === 'number' ? ctx['yaw'] : 0),
        on: view ? [...view.values()].filter(x => x[0] > 0).length : 0,
        of: objects.length,
      },
      top: {
        build: topBy(objects, 'ms').map(o => [
          strOf(o['id']),
          r(typeof o['ms'] === 'number' ? o['ms'] : 0),
          onOf(strOf(o['id'])),
        ]),
        paint: topBy(p, 'ms').map(x => {
          const w = typeof x['w'] === 'number' ? x['w'] : 0;
          const h = typeof x['h'] === 'number' ? x['h'] : 0;
          return [
            strOf(x['owner']),
            r(typeof x['ms'] === 'number' ? x['ms'] : 0),
            r1((w * h) / 1e6),
            onOf(strOf(x['owner'])),
          ];
        }),
      },
      ctx: {
        w: ctx['w'],
        h: ctx['h'],
        dpr: ctx['dpr'],
        mem: ctx['mem'],
        tier: ctx['tier'],
        lens: ctx['lens'],
      },
      net: net(),
      ...(bake !== null ? { bake } : {}),
      ...viewFirstFields(),
    };
  } catch {
    return { v: 1, end };
  }
}

/** @returns {Record<string, unknown>} */
export function full() {
  if (!on) return { v: 1, end: 'off' };
  const roundRec = (/** @type {Record<string, unknown>} */ rec) =>
    Object.fromEntries(Object.entries(rec).map(([k, v]) => [k, typeof v === 'number' ? r1(v) : v]));
  return {
    v: 1,
    end,
    hidden,
    t: stages(),
    counts: { ...counts },
    slice: r1(slice),
    objects: objects.map(roundRec),
    paints: paints.map(roundRec),
    frames: frames.map(([a, b]) => [r1(a), r1(b)]),
    long: longTasks.map(([a, b]) => [r1(a), r1(b)]),
    gpu,
    ctx: { ...ctx },
    net: net(),
    view: view ? [...view].map(([id, [o, f]]) => [id, o, f]) : null,
    bake,
    ...viewFirstFields(),
  };
}

if (typeof window !== 'undefined') {
  window['__timeline'] = { v: 1, summary, full };
}
