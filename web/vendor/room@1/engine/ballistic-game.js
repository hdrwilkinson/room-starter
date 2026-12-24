// Lazy declarative zero-eval `ballistic-game@1` mini-game runtime (Darts 501, Paper Toss, etc.).
// Deterministic seeded `rng` physics integration with zero `eval`, zero `Function`, and zero `innerHTML`.

import { sanitizeText } from './sanitize.js';
import { rng } from './style.js';

const SLUG_RE = /^[a-z][a-z0-9-]{1,39}$/;
const ALLOWED_SCORING = new Set(['countdown', 'streak', 'target-sum']);
const ALLOWED_SHAPES = new Set(['ring', 'circle', 'rect']);

/**
 * @typedef {{ path: string, msg: string, fix: string }} GameValidationIssue
 * @typedef {{
 *   hitX: number,
 *   hitY: number,
 *   zoneId: string | null,
 *   label: string,
 *   points: number,
 *   multiplier: number,
 *   totalPoints: number,
 * }} ThrowOutcome
 */

/**
 * @param {unknown} v
 * @returns {v is Record<string, unknown>}
 */
function isRecord(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * @param {unknown} v
 * @param {number} min
 * @param {number} max
 */
function inRange(v, min, max) {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

/**
 * Validates a `ballistic-game@1` spec before compiling or mounting.
 * @param {unknown} raw
 * @returns {{ ok: boolean, issues: GameValidationIssue[] }}
 */
export function validateBallisticGame(raw) {
  /** @type {GameValidationIssue[]} */
  const issues = [];
  if (!isRecord(raw)) {
    return {
      ok: false,
      issues: [{ path: '$', msg: 'Game spec must be an object', fix: 'Supply ballistic-game@1' }],
    };
  }
  if (raw['schema'] !== 'ballistic-game@1') {
    issues.push({ path: '$.schema', msg: 'Expected "ballistic-game@1"', fix: 'Set schema' });
  }
  if (typeof raw['slug'] !== 'string' || !SLUG_RE.test(raw['slug'])) {
    issues.push({ path: '$.slug', msg: 'Invalid game slug', fix: 'Use lowercase kebab-case' });
  }
  if (typeof raw['title'] !== 'string' || raw['title'].trim() === '' || raw['title'].length > 80) {
    issues.push({ path: '$.title', msg: 'Title must be 1..80 chars', fix: 'Provide title' });
  }
  if (typeof raw['scoringMode'] !== 'string' || !ALLOWED_SCORING.has(raw['scoringMode'])) {
    issues.push({
      path: '$.scoringMode',
      msg: 'Invalid scoringMode',
      fix: 'Use countdown, streak, or target-sum',
    });
  }
  if (raw['maxThrows'] !== undefined && !inRange(raw['maxThrows'], 1, 120)) {
    issues.push({
      path: '$.maxThrows',
      msg: 'maxThrows must be in 1..120',
      fix: 'Set maxThrows <= 120',
    });
  }
  if (raw['startScore'] !== undefined && !inRange(raw['startScore'], 1, 10_000)) {
    issues.push({
      path: '$.startScore',
      msg: 'startScore must be in 1..10000',
      fix: 'Use finite positive startScore',
    });
  }

  const phys = raw['physics'];
  if (!isRecord(phys)) {
    issues.push({
      path: '$.physics',
      msg: 'physics is required',
      fix: 'Provide gravity/drag/speeds',
    });
  } else {
    if (!inRange(phys['gravity'], 0.5, 30)) {
      issues.push({
        path: '$.physics.gravity',
        msg: 'gravity must be in 0.5..30',
        fix: 'Set gravity',
      });
    }
    if (!inRange(phys['drag'], 0, 2)) {
      issues.push({ path: '$.physics.drag', msg: 'drag must be in 0..2', fix: 'Set drag' });
    }
    if (phys['windMax'] !== undefined && !inRange(phys['windMax'], 0, 5)) {
      issues.push({
        path: '$.physics.windMax',
        msg: 'windMax must be in 0..5',
        fix: 'Clamp windMax',
      });
    }
    if (!inRange(phys['speedMin'], 1, 20) || !inRange(phys['speedMax'], 2, 40)) {
      issues.push({
        path: '$.physics',
        msg: 'speedMin/speedMax out of bounds',
        fix: 'Check speeds',
      });
    } else if (Number(phys['speedMax']) < Number(phys['speedMin'])) {
      issues.push({
        path: '$.physics.speedMax',
        msg: 'speedMax < speedMin',
        fix: 'Increase speedMax',
      });
    }
  }

  const target = raw['target'];
  if (!isRecord(target)) {
    issues.push({
      path: '$.target',
      msg: 'target is required',
      fix: 'Supply target geometry & zones',
    });
  } else {
    if (!inRange(target['width'], 0.1, 4) || !inRange(target['height'], 0.1, 4)) {
      issues.push({ path: '$.target', msg: 'target width/height must be 0.1..4', fix: 'Fix size' });
    }
    if (!inRange(target['distance'], 0.5, 10)) {
      issues.push({
        path: '$.target.distance',
        msg: 'distance must be 0.5..10',
        fix: 'Fix distance',
      });
    }
    const zones = target['zones'];
    if (!Array.isArray(zones) || zones.length === 0 || zones.length > 64) {
      issues.push({
        path: '$.target.zones',
        msg: 'zones must contain 1..64 entries',
        fix: 'Add zones',
      });
    } else {
      for (let i = 0; i < zones.length; i++) {
        /** @type {unknown} */
        const z = zones[i];
        if (!isRecord(z) || typeof z['shape'] !== 'string' || !ALLOWED_SHAPES.has(z['shape'])) {
          issues.push({
            path: `$.target.zones[${i}].shape`,
            msg: 'Invalid zone shape',
            fix: 'Use ring, circle, or rect',
          });
        } else if (!inRange(z['points'], 0, 500)) {
          issues.push({
            path: `$.target.zones[${i}].points`,
            msg: 'points must be 0..500',
            fix: 'Clamp points',
          });
        }
      }
    }
  }
  return { ok: issues.length === 0, issues };
}

/**
 * Pure deterministic throw simulation using seeded `rng` from `engine/style.js`.
 * @param {BallisticGameSpec} spec
 * @param {{ aimX: number, aimY: number, power: number }} input
 * @param {number} throwIndex
 * @returns {ThrowOutcome}
 */
export function simulateThrow(spec, input, throwIndex) {
  const rand = rng((spec.seed ?? 1337) + throwIndex * 9973);
  const power = Math.max(0, Math.min(1, Number.isFinite(input.power) ? input.power : 0.7));
  const speed = spec.physics.speedMin + power * (spec.physics.speedMax - spec.physics.speedMin);
  const flightT = spec.target.distance / Math.max(1, speed);
  const wind = (spec.physics.windMax ?? 0) * (rand() * 2 - 1);
  const jitterX = (rand() - 0.5) * 0.004;
  const jitterY = (rand() - 0.5) * 0.004;
  const dragScale = Math.max(0.5, 1 - spec.physics.drag * flightT * 0.25);

  const hitX = input.aimX * dragScale + 0.5 * wind * flightT * flightT + jitterX;
  const drop = 0.5 * spec.physics.gravity * flightT * flightT;
  const compensatedY = input.aimY + drop * 0.15;
  const hitY = compensatedY - drop * 0.15 + jitterY;

  const r = Math.hypot(hitX, hitY);
  for (const z of spec.target.zones) {
    let matched = false;
    if (z.shape === 'circle') {
      matched = r <= (z.rMax ?? 0.05);
    } else if (z.shape === 'ring') {
      const rMin = z.rMin ?? 0;
      const rMax = z.rMax ?? 0.2;
      matched = r >= rMin && r <= rMax;
    } else {
      const zx = z.x ?? 0;
      const zy = z.y ?? 0;
      const hw = (z.w ?? 0.1) / 2;
      const hh = (z.h ?? 0.1) / 2;
      matched = Math.abs(hitX - zx) <= hw && Math.abs(hitY - zy) <= hh;
    }
    if (matched) {
      const mult = z.multiplier ?? 1;
      return {
        hitX,
        hitY,
        zoneId: z.id,
        label: z.label,
        points: z.points,
        multiplier: mult,
        totalPoints: z.points * mult,
      };
    }
  }
  return {
    hitX,
    hitY,
    zoneId: null,
    label: 'Miss',
    points: 0,
    multiplier: 1,
    totalPoints: 0,
  };
}

/**
 * Compiles a validated `ballistic-game@1` spec into a lazy `GameModule` with zero eval/innerHTML.
 * @param {BallisticGameSpec} spec
 * @returns {import('./registry.js').GameModule & { throwAt: (aim: { aimX: number, aimY: number, power: number }) => { outcome: ThrowOutcome, score: number, throwsLeft: number } }}
 */
export function compileBallisticGame(spec) {
  const checked = validateBallisticGame(spec);
  if (!checked.ok) {
    throw new Error(`Invalid ballistic-game@1: ${checked.issues[0]?.msg ?? 'schema error'}`);
  }

  let score = spec.scoringMode === 'countdown' ? (spec.startScore ?? 501) : 0;
  let throwsUsed = 0;
  const maxThrows = spec.maxThrows ?? 30;
  /** @type {HTMLElement | null} */
  let scoreEl = null;
  /** @type {HTMLElement | null} */
  let statusEl = null;

  const updateHud = (/** @type {string} */ msg) => {
    if (scoreEl !== null) scoreEl.textContent = String(score);
    if (statusEl !== null) statusEl.textContent = msg;
  };

  /** @param {{ aimX: number, aimY: number, power: number }} aim */
  const throwAt = aim => {
    const outcome = simulateThrow(spec, aim, throwsUsed);
    throwsUsed++;
    if (spec.scoringMode === 'countdown') {
      const next = score - outcome.totalPoints;
      if (next >= 0) score = next;
    } else if (spec.scoringMode === 'streak') {
      score = outcome.totalPoints > 0 ? score + 1 : 0;
    } else {
      score += outcome.totalPoints;
    }
    const left = Math.max(0, maxThrows - throwsUsed);
    updateHud(`${outcome.label} (+${outcome.totalPoints}) · ${left} throws left`);
    return { outcome, score, throwsLeft: left };
  };

  return {
    throwAt,
    enter({ hud, exit }) {
      score = spec.scoringMode === 'countdown' ? (spec.startScore ?? 501) : 0;
      throwsUsed = 0;
      hud.replaceChildren();
      const title = document.createElement('strong');
      title.className = 'game-hud-title';
      title.textContent = sanitizeText(spec.title, 80);
      scoreEl = document.createElement('span');
      scoreEl.className = 'game-hud-score';
      scoreEl.textContent = String(score);
      statusEl = document.createElement('span');
      statusEl.className = 'game-hud-status';
      statusEl.textContent = `Ready · ${maxThrows} throws`;
      const throwBtn = document.createElement('button');
      throwBtn.type = 'button';
      throwBtn.className = 'game-hud-throw';
      throwBtn.textContent = 'Throw';
      throwBtn.addEventListener('click', () => {
        throwAt({ aimX: 0, aimY: 0.1, power: 0.78 });
      });
      const exitBtn = document.createElement('button');
      exitBtn.type = 'button';
      exitBtn.className = 'game-hud-exit';
      exitBtn.textContent = 'Exit (Esc)';
      exitBtn.addEventListener('click', exit);
      hud.append(title, scoreEl, statusEl, throwBtn, exitBtn);
      return () => {
        scoreEl = null;
        statusEl = null;
        hud.replaceChildren();
      };
    },
    key(ev) {
      if (ev.key === ' ') {
        throwAt({ aimX: 0, aimY: 0.1, power: 0.78 });
      }
    },
    exit() {
      scoreEl = null;
      statusEl = null;
    },
  };
}
