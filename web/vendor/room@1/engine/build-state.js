// Shared build-context state separating texmem.js from build.js (prevents import cycles).

let curId = 'room';
let building = false;
let deferred = false;
/** @type {(() => void)[]} */
let deferredQueue = [];
/** @type {(() => void)[]} */
let disposers = [];

/** @returns {string} */
export function currentId() {
  return curId;
}

/** @returns {boolean} */
export function isBuilding() {
  return building;
}

/** @returns {boolean} */
export function isDeferred() {
  return deferred;
}

/**
 * Runs `fn` with active build context (`id`, `building`, `deferred`).
 * @template T
 * @param {{ id: string, deferred?: boolean }} ctx
 * @param {() => T} fn
 * @returns {T}
 */
export function withBuildContext(ctx, fn) {
  const prevId = curId;
  const prevBuild = building;
  const prevDef = deferred;
  const restore = () => {
    curId = prevId;
    building = prevBuild;
    deferred = prevDef;
  };
  curId = ctx.id;
  building = true;
  deferred = ctx.deferred === true;
  try {
    const res = fn();
    if (res instanceof Promise) {
      void res.finally(restore);
      return res;
    }
    restore();
    return res;
  } catch (err) {
    restore();
    throw err;
  }
}

/**
 * Runs `fn` immediately unless building a hidden/deferred variant (then queues it).
 * @param {() => void} fn
 */
export function later(fn) {
  if (deferred) deferredQueue.push(fn);
  else fn();
}

/** Runs and clears all queued deferred texture draws. */
export function flushDeferred() {
  const q = deferredQueue;
  deferredQueue = [];
  for (const fn of q) fn();
}

/**
 * Registers a cleanup callback run by `disposeRoom()`.
 * @param {() => void} fn
 */
export function onDispose(fn) {
  disposers.push(fn);
}

/** Runs and clears all room-scoped dispose callbacks. */
export function runDisposers() {
  const list = disposers;
  disposers = [];
  for (const fn of list) {
    try {
      fn();
    } catch {
      // Never block teardown of subsequent resources.
    }
  }
  deferredQueue = [];
}
