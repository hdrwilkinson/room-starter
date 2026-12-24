// Lazy 3D mini-game lifecycle host (`engine/game-host.js`) for `hot: 'game'` room objects.
// Suspends room orbit while active, mounts `#room-game-hud`, binds Escape exit, and guarantees
// deterministic cleanup on exit or `disposeRoom()`.

import { loadGame } from './registry.js';

/**
 * @typedef {{
 *   game: import('./registry.js').GameModule,
 *   hud: HTMLDivElement,
 *   cleanup: (() => void) | null,
 *   onKeyDown: (ev: KeyboardEvent) => void,
 *   onExit?: () => void,
 * }} ActiveGameSession
 */

/** @type {ActiveGameSession | null} */
let active = null;

/**
 * @param {unknown} v
 * @returns {v is BallisticGameSpec}
 */
function isBallisticSpec(v) {
  return (
    typeof v === 'object' &&
    v !== null &&
    !Array.isArray(v) &&
    Reflect.get(v, 'schema') === 'ballistic-game@1'
  );
}

/** @returns {boolean} */
export function isGameActive() {
  return active !== null;
}

/**
 * Exits any active 3D game cleanly, running its cleanup & `exit()` hooks and removing `#room-game-hud`.
 */
export function exitActiveGame() {
  if (active === null) return;
  const cur = active;
  active = null;
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', cur.onKeyDown);
  }
  try {
    cur.cleanup?.();
  } catch {
    // Isolate game teardown errors.
  }
  try {
    cur.game.exit?.();
  } catch {
    // Isolate game teardown errors.
  }
  cur.hud.replaceChildren();
  cur.hud.remove();
  cur.onExit?.();
}

/** @param {number} dt */
export function tickActiveGame(dt) {
  active?.game.tick?.(dt);
}

/**
 * Enters a `hot: 'game'` object lazily, supporting both declarative `ballistic-game@1` specs
 * and registered `GameModule` (`registerGame`) modules.
 * @param {import('./checks.js').BuiltEntry} entry
 * @param {RoomData} room
 * @param {RoomHooks} hooks
 * @param {{ onExit?: () => void }} [opts]
 * @returns {Promise<boolean>}
 */
export async function enterGame(entry, room, hooks, opts = {}) {
  exitActiveGame();

  /** @type {import('./registry.js').GameModule | null} */
  let mod = null;
  const rawGame = entry.o.game;

  if (typeof rawGame === 'object') {
    /** @type {unknown} */
    const snap = Reflect.get(rawGame, 'blueprint') ?? Reflect.get(rawGame, 'snapshot') ?? rawGame;
    if (isBallisticSpec(snap)) {
      const { compileBallisticGame } = await import('./ballistic-game.js');
      mod = compileBallisticGame(snap);
    }
  } else if (typeof rawGame === 'string' && rawGame !== '') {
    mod = await loadGame(rawGame, room);
  }

  if (mod === null) return false;

  const hud = document.createElement('div');
  hud.id = 'room-game-hud';
  hud.className = 'room-game-hud';
  document.body.append(hud);

  const onKeyDown = (/** @type {KeyboardEvent} */ ev) => {
    if (ev.key === 'Escape') {
      exitActiveGame();
      return;
    }
    active?.game.key?.({ type: 'keydown', key: ev.key });
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onKeyDown);
  }

  const cleanup = mod.enter({
    entry,
    room,
    hooks,
    hud,
    exit: () => exitActiveGame(),
  });

  active = {
    game: mod,
    hud,
    cleanup: typeof cleanup === 'function' ? cleanup : null,
    onKeyDown,
    ...(opts.onExit !== undefined ? { onExit: opts.onExit } : {}),
  };
  return true;
}
