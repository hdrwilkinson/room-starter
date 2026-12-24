// Room engine entrypoint: cel-shaded 3D rooms (seated cube-map + walkable direct pass),
// multi-room door transitions with strict unload-before-load disposal, view-first progressive
// loading, memory/quality tiering, and live sky/weather lighting.

import * as timeline from './timeline.js';
import * as THREE from 'three';
import {
  artTexture,
  getArtErrors,
  onArtPaint,
  pendingArtLoads,
  sharpenTexture,
  softenTexture,
} from './art-loader.js';
import { bakeStart, report as bakeReport, setBakedFits, setRoom, warnStale } from './bake.js';
import { budget, memoryFailed, memoryOn, stepDown } from './budget.js';
import { bakeSignature, buildObject, buildShell } from './build.js';
import { onMinute } from './clock.js';
import { disposeRoom } from './dispose.js';
import { INK, INK_GLSL, INK_PRE, setLineWidth } from './ink.js';
import { halfExtents, LENS_GLSL, LENSES, screenToView, screenYaw, viewToScreen } from './lens.js';
import { applyLook } from './looks.js';
import { makePlan, viewFirst } from './order.js';
import {
  closePanel,
  hideDoorTransition,
  openPanel,
  renderRoomNav,
  showBootFallback,
  showDoorTransition,
  unmountPanelApp,
  updateDoorProgress,
} from './panel.js';
import { loadPartsForRoom } from './registry.js';
import { loadManifest, loadRoom, siteAssetUrl } from './rooms.js';
import { formatRoute, parseRoute } from './route.mjs';
import { wallFrame } from './shell-math.js';
import { locationConfig, ownedTitle, storeKey } from './site.js';
import { alphaAt, freeCopiesOf } from './texmem.js';
import { LIGHT, MAX_LAMPS, SKY, SKY_VIEWS, WINDOW_BARS } from './toon.js';

timeline.stage('main');

/**
 * @typedef {'normal' | 'wide' | 'fisheye'} LensKey
 *
 * @typedef {import('./checks.js').BuiltEntry & {
 *   parts: Record<string, THREE.Object3D>,
 *   lights: import('./build.js').LampSpec[],
 *   tris: number,
 *   materials: THREE.ShaderMaterial[],
 *   tag?: HTMLButtonElement,
 * }} MountedEntry
 *
 * @typedef {{
 *   id: string,
 *   R: RoomData,
 *   disposed: boolean,
 *   scene: THREE.Scene,
 *   renderer: THREE.WebGLRenderer,
 *   directRT: THREE.WebGLRenderTarget | null,
 *   tagsRoot: HTMLElement | null,
 *   onUnmount: (() => void) | null,
 *   walkDispose: (() => void) | null,
 *   shell: { group: THREE.Group, meshes: THREE.Mesh[] },
 *   entries: (MountedEntry | undefined)[],
 *   byId: Map<string, MountedEntry>,
 *   meshEntry: WeakMap<THREE.Object3D, MountedEntry>,
 *   pickables: THREE.Mesh[],
 *   bakeSession: import('./bake.js').BakeSession,
 *   walkCtrl: import('./walk.js').WalkController | null,
 *   walkMod: typeof import('./walk.js') | null,
 *   walkMap: import('./walkmap.js').WalkMap | null,
 *   walkMapMod: typeof import('./walkmap.js') | null,
 *   waypointTags: { wp: WalkWaypoint, el: HTMLButtonElement }[],
 *   stage: 'first' | 'rest' | 'complete',
 *   finishing: boolean,
 *   pendingRest: number[],
 *   plan: ReturnType<typeof makePlan>,
 *   restPartsReady: Promise<void> | null,
 *   completePromise: Promise<void>,
 *   resolveComplete: () => void,
 *   doorAnimations: { leaf: THREE.Object3D, targetY: number }[],
 *   surfaceCtrl?: import('./surface.js').SurfaceHostController | null,
 * }} RoomSession
 */

const Q = new URLSearchParams(window.location.search);
const D2R = Math.PI / 180;
const BASE_PITCH = -3;
const PITCH_LIMITS = /** @type {const} */ ([-42, 46]);
const FRICTION = 3.2;
const MAGNET = 9;
const HOLD_SPEED = 80;
const KEY_LOST = storeKey('lost');
const DEFAULT_TIER = { dpr: 2, cube: 1536, neck: true, anim: 12 };

const TIME_MODES = new Set(['auto', 'day', 'dusk', 'night']);
const WEATHER_MODES = new Set(['auto', 'clear', 'cloudy', 'rain', 'snow']);

/**
 * @param {unknown} v
 * @returns {v is Record<string, unknown>}
 */
function isRecord(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * @param {unknown} v
 * @returns {v is import('./texmem.js').AlphaTarget}
 */
function isAlphaTarget(v) {
  if (!isRecord(v)) return false;
  if (isRecord(v['mask'])) {
    const m = v['mask'];
    return (
      typeof m['w'] === 'number' && typeof m['h'] === 'number' && m['data'] instanceof Uint8Array
    );
  }
  return (
    typeof v['w'] === 'number' &&
    typeof v['h'] === 'number' &&
    (v['data'] instanceof Uint8Array || v['data'] instanceof Uint8ClampedArray)
  );
}

/**
 * @param {string | null | undefined} v
 * @returns {LensKey | null}
 */
function parseLensKey(v) {
  return v === 'normal' || v === 'wide' || v === 'fisheye' ? v : null;
}

/** @param {number} v @param {number} a @param {number} b */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** @param {number} angle @param {number} ref */
const nearest = (angle, ref) => angle + 360 * Math.round((ref - angle) / 360);

/** @param {string} key */
function qNum(key) {
  const raw = Q.get(key);
  if (raw === null || raw.trim() === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

/** @returns {Promise<void>} */
function nextFrame() {
  return new Promise(resolve => {
    window.requestAnimationFrame(() => resolve());
  });
}

function noop() {}

/** @param {RoomSession} session */
function isDisposed(session) {
  return session.disposed;
}

/** @returns {{ promise: Promise<void>, resolve: () => void }} */
function makeDeferred() {
  /** @type {() => void} */
  let resolve = noop;
  /** @type {Promise<void>} */
  const promise = new Promise(r => {
    resolve = () => r();
  });
  return { promise, resolve };
}

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const sheetMQ = window.matchMedia(
  '(max-width: 720px), (orientation: portrait) and (max-width: 900px)',
);
const coarse = window.matchMedia('(pointer: coarse)').matches;

const stageEl = document.getElementById('stage') ?? document.body;
const canvasEl = document.getElementById('view');
const tagsEl = document.getElementById('tags');
const hintEl = document.getElementById('hint');
const labelsBtn = document.getElementById('labelsBtn');

/** @type {BootHandle} */
const boot = { ready: false, entered: false, complete: false, failed: false };
window['__boot'] = boot;

/** @param {string} type @param {Record<string, unknown>} [detail] */
function bootSay(type, detail = {}) {
  window.dispatchEvent(new CustomEvent(`room:${type}`, { detail }));
}

/**
 * @param {'webgl' | 'memory' | 'error'} reason
 * @param {unknown} err
 */
function bootFail(reason, err) {
  if (boot.failed === true) return;
  boot.failed = true;
  boot.reason = reason;
  timeline.failed(reason);
  const message = err instanceof Error ? err.message : typeof err === 'string' ? err : reason;
  bootSay('failed', { reason, message });
  showBootFallback(reason, message);
}

window.addEventListener('room:entered', () => {
  boot.entered = true;
});

/** @type {{ focus: MountedEntry | null, hover: MountedEntry | null, labels: 'none' | 'all', timeMode: string, weatherMode: string, lensKey: LensKey, look: string, lines: number, lineWidth: number, neck: boolean, straight: boolean }} */
const ui = {
  focus: null,
  hover: null,
  labels: 'none',
  timeMode: TIME_MODES.has(Q.get('time') ?? '') ? (Q.get('time') ?? 'auto') : 'auto',
  weatherMode: WEATHER_MODES.has(Q.get('weather') ?? '') ? (Q.get('weather') ?? 'auto') : 'auto',
  lensKey: parseLensKey(Q.get('lens')) ?? (sheetMQ.matches ? 'normal' : 'wide'),
  look: Q.get('look') ?? 'golden',
  lines: Q.has('lines')
    ? Q.get('lines') === 'off'
      ? 0
      : clamp(Number(Q.get('lines')) || 0, 0, 1)
    : 0.85,
  lineWidth: Q.has('lw') ? clamp(Number(Q.get('lw')) || 0.65, 0.5, 1.5) : 0.65,
  neck: true,
  straight: false,
};

const lens = { ...LENSES[ui.lensKey] };
const fovArg = qNum('fov');
if (fovArg !== undefined) lens.fov = fovArg;

/** @type {[number, number]} */
let half = [1, 1];
let vw = window.innerWidth || 1280;
let vh = window.innerHeight || 720;

timeline.setContext({
  w: vw,
  h: vh,
  dpr: Math.round((window.devicePixelRatio || 1) * 100) / 100,
  mem: budget.name,
  lens: ui.lensKey,
});

// Abort cleanly before WebGL context creation if the previous visit crashed at lite budget.
if (memoryFailed) {
  bootFail('memory', 'The previous visit ran out of memory at the lowest budget.');
  throw new Error('Out of memory at lowest budget');
}

/** @returns {THREE.WebGLRenderer} */
function createRenderer() {
  if (!(canvasEl instanceof HTMLCanvasElement)) {
    bootFail('error', 'Missing #view canvas element');
    throw new Error('Missing #view canvas element');
  }
  try {
    return new THREE.WebGLRenderer({
      canvas: canvasEl,
      antialias: false,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    bootFail('webgl', err);
    throw err;
  }
}

const renderer = createRenderer();
timeline.stage('gl');
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

const TIERS = [
  DEFAULT_TIER,
  { dpr: 1.5, cube: 1024, neck: true, anim: 12 },
  { dpr: 1.5, cube: 1024, neck: false, anim: 4 },
  { dpr: 0.7, cube: 768, neck: false, anim: 0 },
];

/** @returns {number} */
function guessTier() {
  const gl = renderer.getContext();
  let name = String(gl.getParameter(gl.RENDERER));
  if (/^webkit webgl$/i.test(name)) {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) name = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
  }
  return /swiftshader|llvmpipe|software|basic render/i.test(name) ? 3 : 0;
}

const quality = {
  tier: Q.has('q')
    ? clamp(Number(Q.get('q')) | 0, 0, TIERS.length - 1)
    : Math.max(guessTier(), budget.tier ?? 0),
  forced: Q.has('q'),
  /** @type {number[]} */
  frames: [],
};

const currentTier = () => TIERS[quality.tier] ?? DEFAULT_TIER;

// WebGL context-loss handler: reload preserving current hash; step down budget on 2nd loss.
let ctxLost = false;
let reloadScheduled = false;

function reloadAfterLoss() {
  if (reloadScheduled) return;
  reloadScheduled = true;
  let count = 0;
  try {
    count = Number(window.sessionStorage.getItem(KEY_LOST) ?? '0') || 0;
  } catch {
    count = 0;
  }
  if (count >= 2) stepDown('lost');
  window.location.reload();
}

if (canvasEl instanceof HTMLCanvasElement) {
  if (memoryOn) {
    canvasEl.addEventListener('webglcontextlost', e => {
      e.preventDefault();
      ctxLost = true;
      try {
        const prev = Number(window.sessionStorage.getItem(KEY_LOST) ?? '0') || 0;
        window.sessionStorage.setItem(KEY_LOST, String(prev + 1));
      } catch {
        // Storage blocked.
      }
      window.setTimeout(reloadAfterLoss, 3000);
    });
    canvasEl.addEventListener('webglcontextrestored', reloadAfterLoss);
  } else {
    canvasEl.addEventListener('webglcontextlost', e => e.preventDefault());
    canvasEl.addEventListener('webglcontextrestored', () => invalidateAll());
  }
}

// ── Seated cube-map pipeline + Walkable single-pass ink pipeline ─────────────

const cubeRTStub = new THREE.WebGLCubeRenderTarget(64);
const cubeCam = new THREE.CubeCamera(0.03, 32, cubeRTStub);
cubeRTStub.dispose();
cubeCam.coordinateSystem = renderer.coordinateSystem;
cubeCam.updateCoordinateSystem();

/** @type {THREE.WebGLCubeRenderTarget | null} */
let cubeRT = null;
let faceSize = 0;
const valid = [false, false, false, false, false, false];
const invalidateAll = () => {
  valid.fill(false);
};
onArtPaint(() => {
  invalidateAll();
  viewDirty = true;
});

const finalMat = new THREE.ShaderMaterial({
  uniforms: {
    tCube: { value: null },
    uRot: { value: new THREE.Matrix3() },
    ...INK,
    uMode: { value: 0 },
    uHalf: { value: new THREE.Vector2(1, 1) },
    uD: { value: 0 },
  },
  vertexShader:
    'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform samplerCube tCube;
    uniform mat3 uRot;
    varying vec2 vUv;
    ${LENS_GLSL}
    vec4 look(vec2 s) { return textureCube(tCube, uRot * viewRay(s)); }
    ${INK_PRE}
    ${INK_GLSL}
    void main() { gl_FragColor = inked(vUv * 2.0 - 1.0); }
  `,
  depthTest: false,
  depthWrite: false,
});

const directFinalMat = new THREE.ShaderMaterial({
  uniforms: {
    tDirect: { value: null },
    ...INK,
  },
  vertexShader:
    'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDirect;
    varying vec2 vUv;
    vec4 look(vec2 s) { return texture2D(tDirect, clamp(s * 0.5 + 0.5, 0.0005, 0.9995)); }
    ${INK_PRE}
    ${INK_GLSL}
    void main() { gl_FragColor = inked(vUv * 2.0 - 1.0); }
  `,
  depthTest: false,
  depthWrite: false,
});

const finalScene = new THREE.Scene();
const finalQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), finalMat);
finalQuad.frustumCulled = false;
finalScene.add(finalQuad);

const directFinalScene = new THREE.Scene();
const directQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), directFinalMat);
directQuad.frustumCulled = false;
directFinalScene.add(directQuad);

const orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const walkCam = new THREE.PerspectiveCamera(62, 16 / 9, 0.05, 45);

/**
 * Shares one depth renderbuffer across all six faces of a CubeRenderTarget (saves ~20 MB on mobile).
 * @param {THREE.WebGLCubeRenderTarget} rt
 */
function shareCubeDepth(rt) {
  if (!memoryOn) return;
  try {
    renderer.initRenderTarget(rt);
    /** @type {unknown} */
    const rawProps = renderer.properties.get(rt);
    if (!isRecord(rawProps)) return;
    const gl = renderer.getContext();
    const rbs = rawProps['__webglDepthbuffer'];
    const fbs = rawProps['__webglFramebuffer'];
    if (!Array.isArray(rbs) || rbs.length !== 6 || !Array.isArray(fbs) || fbs.length !== 6) return;
    /** @type {WebGLRenderbuffer[]} */
    const depthBufs = [];
    /** @type {WebGLFramebuffer[]} */
    const frameBufs = [];
    for (let i = 0; i < 6; i++) {
      /** @type {unknown} */
      const rb = rbs[i];
      /** @type {unknown} */
      const fb = fbs[i];
      if (!(rb instanceof WebGLRenderbuffer) || !(fb instanceof WebGLFramebuffer)) return;
      depthBufs.push(rb);
      frameBufs.push(fb);
    }
    const rb0 = depthBufs[0];
    if (rb0 === undefined) return;
    const att = rt.stencilBuffer ? gl.DEPTH_STENCIL_ATTACHMENT : gl.DEPTH_ATTACHMENT;
    for (let i = 1; i < 6; i++) {
      const fb = frameBufs[i];
      const rbi = depthBufs[i];
      if (fb === undefined || rbi === undefined) break;
      renderer.state.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, att, gl.RENDERBUFFER, rb0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, att, gl.RENDERBUFFER, rbi);
        break;
      }
      gl.deleteRenderbuffer(rbi);
      rbs[i] = rb0;
    }
  } catch (err) {
    console.warn('[cube] keeping six depth buffers:', err);
  } finally {
    renderer.state.bindFramebuffer(renderer.getContext().FRAMEBUFFER, null);
  }
}

/** Disposes the 6-face cube render target when entering a direct-rendered walkable room. */
function disposeCube() {
  if (cubeRT === null) return;
  cubeRT.dispose();
  cubeRT = null;
  faceSize = 0;
  if (finalMat.uniforms['tCube']) finalMat.uniforms['tCube'].value = null;
}

/** @param {number} size */
function ensureCube(size) {
  if (size === faceSize && cubeRT !== null) return;
  cubeRT?.dispose();
  cubeRT = new THREE.WebGLCubeRenderTarget(size, {
    generateMipmaps: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
  });
  shareCubeDepth(cubeRT);
  cubeCam.renderTarget = cubeRT;
  if (finalMat.uniforms['tCube']) finalMat.uniforms['tCube'].value = cubeRT.texture;
  faceSize = size;
  invalidateAll();
}

/** @param {RoomSession} session */
function ensureDirectRT(session) {
  const dpr = renderer.getPixelRatio();
  const w = Math.max(1, Math.round(vw * dpr));
  const h = Math.max(1, Math.round(vh * dpr));
  if (session.directRT !== null && session.directRT.width === w && session.directRT.height === h) {
    return session.directRT;
  }
  session.directRT?.dispose();
  session.directRT = new THREE.WebGLRenderTarget(w, h, {
    generateMipmaps: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
  });
  if (directFinalMat.uniforms['tDirect']) {
    directFinalMat.uniforms['tDirect'].value = session.directRT.texture;
  }
  return session.directRT;
}

// ── Camera & View Math ───────────────────────────────────────────────────────

const C0 = new THREE.Vector3(0, 1.15, 0);
const cam = {
  yaw: 0,
  vYaw: 0,
  tYaw: 0,
  mode: /** @type {'rest' | 'spring' | 'coast' | 'hold' | 'drag'} */ ('rest'),
  w: 9,
  pitch: BASE_PITCH,
  vPitch: 0,
  tPitch: BASE_PITCH,
  zoom: new THREE.Vector3(),
  vZoom: new THREE.Vector3(),
  tZoom: new THREE.Vector3(),
  neck: 1,
  vNeck: 0,
  tNeck: 1,
};
const sway = { x: 0, y: 0, tx: 0, ty: 0 };
const eye = new THREE.Vector3();
const lastEye = new THREE.Vector3(Infinity, 0, 0);
const rot4 = new THREE.Matrix4();
const rot3 = new THREE.Matrix3();
const rot3T = new THREE.Matrix3();
const euler = new THREE.Euler();
const tmp = new THREE.Vector3();
let holdDir = 0;
let viewDirty = true;
let lastViewKey = '';

/** @param {number} p */
const clampPitch = p => clamp(p, PITCH_LIMITS[0], PITCH_LIMITS[1]);

/**
 * Critically damped implicit spring.
 * @param {number} x
 * @param {number} v
 * @param {number} t
 * @param {number} w
 * @param {number} dt
 * @returns {[number, number]}
 */
function spring(x, v, t, w, dt) {
  const f = 1 + 2 * dt * w;
  const hoo = dt * w * w;
  const det = 1 / (f + dt * hoo);
  return [(f * x + dt * v + dt * hoo * t) * det, (v + hoo * (t - x)) * det];
}

/** @param {number} yaw @param {number} [w] */
function turnTo(yaw, w = 9) {
  cam.tYaw = nearest(yaw, cam.yaw);
  cam.mode = 'spring';
  cam.w = w;
  viewDirty = true;
}

/** @param {number} v */
function releaseSpin(v) {
  const isWalk = activeSession?.R.mode === 'walk';
  if (!isWalk) {
    const rest = cam.yaw + v / FRICTION;
    const m = Math.round(rest / 45) * 45;
    if (Math.abs(rest - m) < MAGNET) {
      cam.tYaw = m;
      cam.vYaw = v;
      cam.mode = 'spring';
      cam.w = 7;
      return;
    }
  }
  cam.vYaw = v;
  cam.mode = Math.abs(v) > 2 ? 'coast' : 'rest';
  cam.tYaw = cam.yaw;
}

function updateLens() {
  half = halfExtents(lens, vw / Math.max(1, vh));
  const dpr = renderer.getPixelRatio();
  if (finalMat.uniforms['uMode']) finalMat.uniforms['uMode'].value = lens.mode;
  if (finalMat.uniforms['uHalf']?.value instanceof THREE.Vector2) {
    finalMat.uniforms['uHalf'].value.set(half[0], half[1]);
  }
  if (finalMat.uniforms['uD']) finalMat.uniforms['uD'].value = lens.d;

  walkCam.aspect = vw / Math.max(1, vh);
  walkCam.fov = sheetMQ.matches ? 66 : 58;
  walkCam.updateProjectionMatrix();

  setLineWidth(vw, vh, dpr);
  if (activeSession !== null) {
    if (activeSession.R.mode === 'walk') {
      // Walkable rooms render directly via `directRT`; release any 6-face cubeRT VRAM immediately.
      disposeCube();
      ensureDirectRT(activeSession);
    } else {
      const longPx = Math.max(vw, vh) * dpr;
      const halfLong = vw >= vh ? half[0] : half[1];
      const t = currentTier();
      const requestedCube = qNum('cube');
      const cubeSize =
        requestedCube !== undefined
          ? clamp(Math.round(requestedCube), 256, 3072)
          : clamp(
              Math.ceil(longPx / Math.max(0.1, halfLong) / 128) * 128,
              512,
              Math.min(coarse ? 1024 : 1536, t.cube),
            );
      ensureCube(cubeSize);
    }
  }
  viewDirty = true;
}

function resize() {
  vw = window.innerWidth || 1280;
  vh = window.innerHeight || 720;
  const t = currentTier();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, t.dpr));
  renderer.setSize(vw, vh, false);
  updateLens();
}

window.addEventListener('resize', resize);

/** @param {THREE.Vector3} d */
function majorFace(d) {
  const ax = Math.abs(d.x);
  const ay = Math.abs(d.y);
  const az = Math.abs(d.z);
  if (ax >= ay && ax >= az) return d.x > 0 ? 0 : 1;
  if (ay >= az) return d.y > 0 ? 2 : 3;
  return d.z > 0 ? 4 : 5;
}

function visibleFaces() {
  /** @type {Set<number>} */
  const set = new Set();
  const N = 12;
  for (let i = 0; i <= N; i++) {
    for (let j = 0; j <= N; j++) {
      const v = screenToView(lens, half, -1.03 + (2.06 * i) / N, -1.03 + (2.06 * j) / N);
      set.add(majorFace(tmp.set(v[0], v[1], v[2]).applyMatrix3(rot3)));
    }
  }
  return set;
}

/** @param {THREE.Box3} b */
function invalidateBox(b) {
  for (let i = 0; i < 9; i++) {
    if (i === 8) b.getCenter(tmp);
    else tmp.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z);
    valid[majorFace(tmp.sub(eye))] = false;
  }
}

/** @param {number} dt */
function stepCamera(dt) {
  const targetD = ui.straight && lens.mode === 2 ? 0 : LENSES[ui.lensKey].d;
  if (lens.d !== targetD) {
    lens.d =
      reduceMotion || Math.abs(lens.d - targetD) < 0.002
        ? targetD
        : lens.d + (targetD - lens.d) * (1 - Math.exp(-7 * dt));
    half = halfExtents(lens, vw / Math.max(1, vh));
    if (finalMat.uniforms['uHalf']?.value instanceof THREE.Vector2) {
      finalMat.uniforms['uHalf'].value.set(half[0], half[1]);
    }
    if (finalMat.uniforms['uD']) finalMat.uniforms['uD'].value = lens.d;
    viewDirty = true;
  }

  if (reduceMotion) {
    if (cam.mode !== 'drag') {
      cam.yaw = cam.tYaw;
      cam.vYaw = 0;
      cam.mode = 'rest';
      cam.pitch = cam.tPitch;
    }
    cam.zoom.copy(cam.tZoom);
    cam.neck = cam.tNeck;
    return;
  }

  if (cam.mode === 'spring') {
    [cam.yaw, cam.vYaw] = spring(cam.yaw, cam.vYaw, cam.tYaw, cam.w, dt);
    if (Math.abs(cam.yaw - cam.tYaw) < 0.01 && Math.abs(cam.vYaw) < 0.05) {
      cam.yaw = cam.tYaw;
      cam.vYaw = 0;
      cam.mode = 'rest';
    }
  } else if (cam.mode === 'coast') {
    cam.yaw += cam.vYaw * dt;
    cam.vYaw *= Math.exp(-FRICTION * dt);
    cam.tYaw = cam.yaw;
    if (Math.abs(cam.vYaw) < 2) {
      cam.vYaw = 0;
      cam.mode = 'rest';
    }
  } else if (cam.mode === 'hold') {
    cam.vYaw += (holdDir * HOLD_SPEED - cam.vYaw) * (1 - Math.exp(-10 * dt));
    cam.yaw += cam.vYaw * dt;
    cam.tYaw = cam.yaw;
  }

  if (cam.mode !== 'drag') {
    [cam.pitch, cam.vPitch] = spring(cam.pitch, cam.vPitch, cam.tPitch, 8, dt);
  }
  [cam.zoom.x, cam.vZoom.x] = spring(cam.zoom.x, cam.vZoom.x, cam.tZoom.x, 7, dt);
  [cam.zoom.y, cam.vZoom.y] = spring(cam.zoom.y, cam.vZoom.y, cam.tZoom.y, 7, dt);
  [cam.zoom.z, cam.vZoom.z] = spring(cam.zoom.z, cam.vZoom.z, cam.tZoom.z, 7, dt);
  [cam.neck, cam.vNeck] = spring(cam.neck, cam.vNeck, cam.tNeck, 6, dt);

  const s = 1 - Math.exp(-4 * dt);
  sway.x += (sway.tx - sway.x) * s;
  sway.y += (sway.ty - sway.y) * s;
}

function updateRotation() {
  euler.set((cam.pitch + sway.y) * D2R, -(cam.yaw + sway.x) * D2R, 0, 'YXZ');
  rot4.makeRotationFromEuler(euler);
  rot3.setFromMatrix4(rot4);
  rot3T.copy(rot3).transpose();
  if (finalMat.uniforms['uRot']?.value instanceof THREE.Matrix3) {
    finalMat.uniforms['uRot'].value.copy(rot3);
  }
  walkCam.quaternion.setFromEuler(euler);
}

/** @param {RoomSession | null} session */
function updateEye(session) {
  if (session === null) return;
  const a = cam.yaw * D2R;
  const neckMag = (session.R.neck ?? 0.35) * cam.neck * (ui.neck && currentTier().neck ? 1 : 0);
  const offX = -Math.sin(a) * neckMag + cam.zoom.x;
  const offZ = Math.cos(a) * neckMag + cam.zoom.z;

  if (session.walkCtrl !== null && session.walkMod !== null) {
    const base = session.walkCtrl.pos;
    const [ex, ez] = session.walkMod.clampParallax(session.walkCtrl, base.x, base.z, offX, offZ);
    eye.set(ex, base.y + cam.zoom.y, ez);
  } else {
    eye.set(C0.x + offX, C0.y + cam.zoom.y, C0.z + offZ);
  }
  walkCam.position.copy(eye);
}

// ── Sky, Sun & Lamps ─────────────────────────────────────────────────────────

/**
 * Configures up to `MAX_LAMPS = 8` warm lamp pools from mounted room objects.
 * @param {RoomSession} session
 */
function syncLamps(session) {
  /** @type {{ pos: THREE.Vector3, dir: THREE.Vector3, color: THREE.Color, range: number, k: number }[]} */
  const collected = [];
  for (const e of session.entries) {
    if (!e || collected.length >= MAX_LAMPS) continue;
    for (const spec of e.lights) {
      if (collected.length >= MAX_LAMPS) break;
      const worldPos = new THREE.Vector3(spec.pos[0], spec.pos[1], spec.pos[2]).applyMatrix4(
        e.group.matrixWorld,
      );
      const worldDir = new THREE.Vector3(
        spec.dir?.[0] ?? 0,
        spec.dir?.[1] ?? -1,
        spec.dir?.[2] ?? 0,
      )
        .transformDirection(e.group.matrixWorld)
        .normalize();
      collected.push({
        pos: worldPos,
        dir: worldDir,
        color: new THREE.Color(spec.color ?? '#ffba66'),
        range: spec.range ?? 3.2,
        k: spec.intensity ?? 1,
      });
    }
  }

  LIGHT.uLampCount.value = collected.length;
  for (let i = 0; i < MAX_LAMPS; i++) {
    const l = collected[i];
    const p = LIGHT.uLampPos.value[i];
    const d = LIGHT.uLampDir.value[i];
    const c = LIGHT.uLampColor.value[i];
    if (l && p && d && c) {
      p.copy(l.pos);
      d.copy(l.dir);
      c.copy(l.color);
      LIGHT.uLampRange.value[i] = l.range;
      LIGHT.uLampK.value[i] = l.k;
    } else {
      LIGHT.uLampK.value[i] = 0;
    }
  }
}

/**
 * Configures primary sun window uniforms (`LIGHT.uWin*`, `uWinBars`, `SKY.uView`, `SKY.tSkyImg`).
 * Picks the object with `sun: true` or falls back to the first `window` in `R.objects`.
 * @param {RoomSession} session
 */
function syncPrimaryWindow(session) {
  const winObj =
    session.R.objects.find(o => o.kind === 'window' && o.sun === true) ??
    session.R.objects.find(o => o.kind === 'window');

  if (!winObj || winObj.wall === undefined) {
    LIGHT.uWinS.value.set(0, 0);
    LIGHT.uSunPatch.value = 0;
    LIGHT.uMoonPatch.value = 0;
    return;
  }

  const f = wallFrame(session.R, winObj.wall);
  const w = winObj.w ?? 1.25;
  const h = winObj.h ?? 1.45;
  const along = winObj.along ?? f.len / 2;
  const sill = winObj.y ?? 0.9;
  const center = f.origin
    .clone()
    .addScaledVector(f.x, along)
    .add(new THREE.Vector3(0, sill + h / 2, 0));

  LIGHT.uWinO.value.copy(center);
  LIGHT.uWinX.value.copy(f.x);
  LIGHT.uWinY.value.set(0, 1, 0);
  LIGHT.uWinN.value.copy(f.z);
  LIGHT.uWinS.value.set(w / 2, h / 2);
  SKY.uWinC.value.copy(center);

  const style = winObj.style;
  LIGHT.uWinBars.value =
    style === 'crittall'
      ? WINDOW_BARS.crittall
      : style === 'arched'
        ? WINDOW_BARS.arched
        : style === 'full-height'
          ? WINDOW_BARS['full-height']
          : WINDOW_BARS.casement;

  const view = winObj.view ?? 'city';
  SKY.uView.value = SKY_VIEWS[view];
  if (view === 'image' && typeof winObj.skyImg === 'string' && winObj.skyImg !== '') {
    SKY.tSkyImg.value = artTexture(siteAssetUrl(winObj.skyImg), { small: budget.name !== 'full' });
  } else {
    SKY.tSkyImg.value = null;
  }
}

/** @type {{ hour: number, weather: string }} */
let currentSky = { hour: 12, weather: 'clear' };
/** @type {Set<(s: { hour: number, weather: string }) => void>} */
const skyListeners = new Set();

/**
 * Builds the live `RoomHooks` object passed to `panelApp` and `surfaceApp` instances.
 * @param {RoomSession} session
 * @returns {RoomHooks}
 */
function makeRoomHooks(session) {
  return {
    toScreen(x, y, z) {
      const pt = toScreen(new THREE.Vector3(x, y, z));
      return pt !== null ? { x: pt[0], y: pt[1], visible: true } : { x: 0, y: 0, visible: false };
    },
    go(yaw, pitch) {
      turnTo(yaw);
      if (typeof pitch === 'number' && Number.isFinite(pitch)) {
        cam.tPitch = clampPitch(pitch);
      }
      viewDirty = true;
    },
    home() {
      closeFocus(true);
      turnTo(session.R.startYaw);
      cam.tPitch = session.R.startPitch ?? BASE_PITCH;
      viewDirty = true;
    },
    redrawEntry(objectId) {
      const entry = session.byId.get(objectId);
      if (entry !== undefined) invalidateBox(entry.box);
      else invalidateAll();
      viewDirty = true;
    },
    sky() {
      return { ...currentSky };
    },
    onSky(fn) {
      skyListeners.add(fn);
      return () => {
        skyListeners.delete(fn);
      };
    },
  };
}

/**
 * Applies lighting and sky palette for `day`, `dusk`, `night`, or clock-based `auto`.
 * @param {string} mode
 * @param {string} weather
 */
function applyEnvironment(mode, weather) {
  let effective = mode;
  const nowHour = new Date().getHours();
  if (effective === 'auto') {
    effective =
      nowHour >= 7 && nowHour < 17 ? 'day' : nowHour >= 17 && nowHour < 20 ? 'dusk' : 'night';
  }
  currentSky = {
    hour: effective === 'day' ? 12 : effective === 'dusk' ? 18 : 22,
    weather,
  };
  const cloudy = weather === 'cloudy' || weather === 'rain' || weather === 'snow';
  if (effective === 'day') {
    LIGHT.uDay.value = 1;
    LIGHT.uNight.value = 0;
    LIGHT.uAmbient.value.setRGB(cloudy ? 0.72 : 0.84, cloudy ? 0.74 : 0.83, cloudy ? 0.79 : 0.82);
    LIGHT.uSunColor.value.setRGB(cloudy ? 0.14 : 0.32, cloudy ? 0.14 : 0.28, cloudy ? 0.15 : 0.21);
    LIGHT.uSunPatch.value = cloudy ? 0.15 : 1;
    LIGHT.uMoonPatch.value = 0;
    SKY.uTop.value.set(cloudy ? '#7d92a8' : '#58a3e2');
    SKY.uBot.value.set(cloudy ? '#c7d2dc' : '#d2e9fa');
    SKY.uSunK.value = cloudy ? 0.15 : 1;
    SKY.uMoonK.value = 0;
    SKY.uStars.value = 0;
    SKY.uLights.value = 0;
    SKY.uCityCol.value.set('#5a6b80');
  } else if (effective === 'dusk') {
    LIGHT.uDay.value = 0.55;
    LIGHT.uNight.value = 0.35;
    LIGHT.uAmbient.value.setRGB(0.68, 0.56, 0.54);
    LIGHT.uSunColor.value.setRGB(0.38, 0.22, 0.13);
    LIGHT.uSunPatch.value = cloudy ? 0.1 : 0.85;
    LIGHT.uMoonPatch.value = 0;
    SKY.uTop.value.set('#2c3c6b');
    SKY.uBot.value.set('#e58c5d');
    SKY.uSunK.value = 0.85;
    SKY.uMoonK.value = 0.2;
    SKY.uStars.value = 0.35;
    SKY.uLights.value = 0.6;
    SKY.uCityCol.value.set('#2b2c44');
  } else {
    LIGHT.uDay.value = 0;
    LIGHT.uNight.value = 1;
    LIGHT.uAmbient.value.setRGB(0.34, 0.37, 0.48);
    LIGHT.uSunColor.value.setRGB(0.08, 0.1, 0.16);
    LIGHT.uSunPatch.value = 0;
    LIGHT.uMoonPatch.value = cloudy ? 0 : 0.65;
    SKY.uTop.value.set('#0c1224');
    SKY.uBot.value.set('#233252');
    SKY.uSunK.value = 0;
    SKY.uMoonK.value = cloudy ? 0.15 : 0.9;
    SKY.uStars.value = cloudy ? 0 : 0.85;
    SKY.uLights.value = 1;
    SKY.uCityCol.value.set('#14192b');
  }

  SKY.uCloud.value = weather === 'clear' ? 0.18 : cloudy ? 0.8 : 0.35;
  SKY.uRain.value = weather === 'rain' ? 1 : 0;
  SKY.uSnow.value = weather === 'snow' ? 1 : 0;
  for (const fn of skyListeners) {
    try {
      fn({ ...currentSky });
    } catch {
      // Isolate app sky listener errors.
    }
  }
  invalidateAll();
  viewDirty = true;
}

/** Optional live weather fetch from Open-Meteo when `location` provides coordinates and `weatherMode === 'auto'`. */
async function fetchLiveWeather() {
  if (ui.weatherMode !== 'auto') return;
  const loc = locationConfig();
  if (loc.lat === 0 && loc.lon === 0) return;
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(String(loc.lat))}&longitude=${encodeURIComponent(String(loc.lon))}&current=weather_code`;
    const res = await fetch(url);
    if (!res.ok) return;
    /** @type {unknown} */
    const data = await res.json();
    if (!isRecord(data)) return;
    const cur = data['current'];
    if (!isRecord(cur)) return;
    const code = Number(cur['weather_code']);
    if (!Number.isFinite(code)) return;
    const weather =
      code >= 71 && code <= 77 ? 'snow' : code >= 51 ? 'rain' : code >= 2 ? 'cloudy' : 'clear';
    applyEnvironment(ui.timeMode, weather);
  } catch {
    // Offline or blocked: stay on procedural clear sky cleanly.
  }
}

// ── Active Session State & Lifecycle ─────────────────────────────────────────

/** @type {RoomManifest | null} */
let activeManifest = null;
/** @type {RoomSession | null} */
let activeSession = null;
let transitionSeq = 0;
let disposalCount = 0;
/** @type {import('./dispose.js').DisposeReport[]} */
const disposalLog = [];
const firstReady = makeDeferred();

const raycaster = new THREE.Raycaster();
raycaster.far = 24;
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

/**
 * World ray from screen CSS coordinates `(cx, cy)` matching the active mode (seated lens or direct walk).
 * @param {number} cx
 * @param {number} cy
 */
function rayAt(cx, cy) {
  const sx = (cx / Math.max(1, vw)) * 2 - 1;
  const sy = 1 - (cy / Math.max(1, vh)) * 2;
  if (activeSession?.R.mode === 'walk') {
    raycaster.setFromCamera(new THREE.Vector2(sx, sy), walkCam);
    return raycaster.ray.clone();
  }
  const v = screenToView(lens, half, sx, sy);
  return new THREE.Ray(
    eye.clone(),
    new THREE.Vector3(v[0], v[1], v[2]).applyMatrix3(rot3).normalize(),
  );
}

/**
 * Projects a world point to screen CSS `[x, y]` or `null` when behind the camera.
 * @param {THREE.Vector3} p
 * @returns {[number, number] | null}
 */
function toScreen(p) {
  if (activeSession?.R.mode === 'walk') {
    tmp.copy(p).project(walkCam);
    if (tmp.z < -1 || tmp.z > 1) return null;
    return [((tmp.x + 1) / 2) * vw, ((1 - tmp.y) / 2) * vh];
  }
  tmp.copy(p).sub(eye).applyMatrix3(rot3T);
  const s = viewToScreen(lens, half, [tmp.x, tmp.y, tmp.z]);
  return s !== null ? [((s[0] + 1) / 2) * vw, ((1 - s[1]) / 2) * vh] : null;
}

/**
 * Picks the nearest interactive `MountedEntry` under CSS `(cx, cy)`.
 * @param {number} cx
 * @param {number} cy
 * @returns {MountedEntry | null}
 */
function pick(cx, cy) {
  const session = activeSession;
  if (session === null) return null;
  raycaster.ray.copy(rayAt(cx, cy));
  const hits = raycaster.intersectObjects(session.pickables, false);
  for (const h of hits) {
    if (!h.object.visible) continue;
    /** @type {unknown} */
    const rawAlpha = h.object.userData['alpha'];
    if (isAlphaTarget(rawAlpha) && h.uv) {
      const a = alphaAt(rawAlpha, h.uv.x, h.uv.y);
      if (a === null || a < 128) continue;
    }
    const entry = session.meshEntry.get(h.object);
    if (entry !== undefined && entry.o.hot !== undefined && entry.o.hot !== false) return entry;
  }
  return null;
}

/** @param {MountedEntry} entry @param {boolean} on */
function setHighlight(entry, on) {
  for (const m of entry.materials) {
    if (m.uniforms['uHighlight']) m.uniforms['uHighlight'].value = on ? 1 : 0;
  }
  invalidateBox(entry.box);
  viewDirty = true;
}

/** @param {MountedEntry} entry */
function sharpenEntry(entry) {
  for (const m of entry.materials) {
    /** @type {unknown} */
    const tex = m.uniforms['tMap']?.value;
    if (tex instanceof THREE.Texture) void sharpenTexture(tex);
  }
}

/** @param {MountedEntry} entry */
function softenEntry(entry) {
  if (budget.name === 'full') return;
  for (const m of entry.materials) {
    /** @type {unknown} */
    const tex = m.uniforms['tMap']?.value;
    if (tex instanceof THREE.Texture) void softenTexture(tex);
  }
}

/** @param {MountedEntry | null} entry */
function setHover(entry) {
  if (ui.hover === entry) return;
  const prev = ui.hover;
  ui.hover = entry;
  if (prev !== null) {
    prev.tag?.classList.remove('hover');
    if (prev !== ui.focus) setHighlight(prev, false);
  }
  if (entry !== null) {
    entry.tag?.classList.add('hover');
    setHighlight(entry, entry !== ui.focus);
    sharpenEntry(entry);
  }
  stageEl.classList.toggle('pointing', entry !== null);
  viewDirty = true;
}

/**
 * Registers a built object into `session`, wires pickables, tags, and GPU memory cleanup.
 * @param {RoomSession} session
 * @param {number} idx
 * @param {Awaited<ReturnType<typeof buildObject>>} built
 */
function attachEntry(session, idx, built) {
  /** @type {Set<THREE.ShaderMaterial>} */
  const matSet = new Set();
  /** @type {MountedEntry} */
  const entry = { ...built, materials: [] };

  for (const mesh of built.meshes) {
    if (mesh.material instanceof THREE.ShaderMaterial) matSet.add(mesh.material);
    session.meshEntry.set(mesh, entry);
    if (built.o.hot !== undefined && built.o.hot !== false) {
      session.pickables.push(mesh);
    }
  }
  entry.materials.push(...matSet);

  session.entries[idx] = entry;
  session.byId.set(built.o.id, entry);
  session.scene.add(built.group);
  freeCopiesOf({
    meshes: built.meshes,
    ...(built.pieces !== undefined ? { pieces: built.pieces } : {}),
  });

  if (tagsEl !== null && built.o.hot !== undefined && built.o.hot !== false) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tag key';
    btn.textContent =
      built.o.label ?? built.o.panel?.title ?? built.o.showcase?.title ?? built.o.id;
    btn.addEventListener('click', ev => {
      ev.stopPropagation();
      void activate(entry);
    });
    tagsEl.append(btn);
    entry.tag = btn;
  }

  invalidateBox(built.box);
  viewDirty = true;
}

/**
 * Rebuilds the 2D floorplan walkability map for a walkable room and attaches it to `WalkController`.
 * @param {RoomSession} session
 */
async function syncWalkMap(session) {
  if (session.R.mode !== 'walk') return;
  if (session.walkMapMod === null || session.walkMod === null) {
    const [wm, wc] = await Promise.all([import('./walkmap.js'), import('./walk.js')]);
    if (session.disposed) return;
    session.walkMapMod = wm;
    session.walkMod = wc;
  }
  const mapMod = session.walkMapMod;
  const walkMod = session.walkMod;
  const map = mapMod.buildWalkMap({ entries: session.entries }, session.R);
  session.walkMap = map;

  const spawnPos = session.R.startPos ?? [0, 0];
  const eyeY = session.R.eye ?? 1.62;
  if (session.walkCtrl === null) {
    session.walkCtrl = walkMod.createWalkController(spawnPos, eyeY);
    const ctrl = session.walkCtrl;
    session.walkDispose = () => walkMod.disposeWalkController(ctrl);
  }
  walkMod.attachWalkMap(session.walkCtrl, map, session.scene);
}

/**
 * Renders floating waypoint chips in walkable rooms (`R.waypoints`).
 * @param {RoomSession} session
 */
function buildWaypointTags(session) {
  if (tagsEl === null || session.R.mode !== 'walk') return;
  for (const wp of session.R.waypoints ?? []) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tag waypoint';
    btn.textContent = wp.label;
    btn.addEventListener('click', ev => {
      ev.stopPropagation();
      if (session.walkCtrl && session.walkMod) {
        session.walkMod.walkTo(session.walkCtrl, wp.at[0], wp.at[1], reduceMotion);
        if (wp.yaw !== undefined) turnTo(wp.yaw, 7);
        viewDirty = true;
      }
    });
    tagsEl.append(btn);
    session.waypointTags.push({ wp, el: btn });
  }
}

/** Positions floating object tags & waypoint chips on screen each view update. */
function updateTags() {
  const session = activeSession;
  if (session === null || tagsEl === null) return;
  const center = new THREE.Vector3();

  for (const entry of session.entries) {
    if (!entry?.tag) continue;
    entry.box.getCenter(center);
    center.y = Math.min(entry.box.max.y, center.y + 0.12);
    const pt = toScreen(center);
    if (pt === null || pt[0] < -20 || pt[0] > vw + 20 || pt[1] < -20 || pt[1] > vh + 20) {
      entry.tag.classList.add('off');
      continue;
    }
    entry.tag.classList.remove('off');
    entry.tag.style.transform = `translate(${Math.round(pt[0])}px, ${Math.round(pt[1])}px) translate(-50%, -50%)`;
  }

  for (const item of session.waypointTags) {
    const wpPos = new THREE.Vector3(item.wp.at[0], 0.14, item.wp.at[1]);
    const pt = toScreen(wpPos);
    if (pt === null || pt[0] < 16 || pt[0] > vw - 16 || pt[1] < 16 || pt[1] > vh - 16) {
      item.el.classList.add('off');
      continue;
    }
    item.el.classList.remove('off');
    item.el.style.transform = `translate(${Math.round(pt[0])}px, ${Math.round(pt[1])}px) translate(-50%, -50%)`;
  }
}

/**
 * Smoothly frames an opened object while clamping any camera zoom offset inside room walls / walkMap.
 * @param {MountedEntry} entry
 */
function frameOn(entry) {
  const session = activeSession;
  if (session === null) return;
  const center = entry.box.getCenter(new THREE.Vector3());
  const dx = center.x - eye.x;
  const dz = center.z - eye.z;
  const targetYaw = Math.atan2(dx, -dz) / D2R;
  const dist = Math.hypot(dx, dz);
  const dy = center.y - eye.y;
  const targetPitch = clampPitch(Math.atan2(dy, Math.max(0.25, dist)) / D2R);

  turnTo(targetYaw, 8);
  cam.tPitch = targetPitch;
  ui.straight = entry.o.front === true;

  const pull = Math.min(0.45, Math.max(0, dist - 1.15));
  if (dist > 0.4 && pull > 0.05) {
    const nx = (dx / dist) * pull;
    const nz = (dz / dist) * pull;
    const hw = session.R.size.w / 2 - 0.35;
    const hd = session.R.size.d / 2 - 0.35;
    const tx = clamp(eye.x + nx, -hw, hw) - eye.x;
    const tz = clamp(eye.z + nz, -hd, hd) - eye.z;
    cam.tZoom.set(tx, 0, tz);
  } else {
    cam.tZoom.set(0, 0, 0);
  }
  cam.tNeck = 0.25;
  viewDirty = true;
}

/** Closes the focused object panel and eases the camera back. */
function closeFocus(updateUrl = true) {
  const prev = ui.focus;
  if (prev === null) return;
  ui.focus = null;
  prev.tag?.classList.remove('active');
  setHighlight(prev, false);
  softenEntry(prev);
  ui.straight = false;
  cam.tZoom.set(0, 0, 0);
  cam.tNeck = 1;
  cam.tPitch = activeSession?.R.startPitch ?? BASE_PITCH;
  closePanel();
  if (updateUrl && activeSession !== null) {
    const hash = formatRoute(activeSession.id, '', activeManifest);
    try {
      window.history.replaceState(
        null,
        '',
        hash === '' ? window.location.pathname + window.location.search : hash,
      );
    } catch {
      // Opaque-origin sandboxed preview iframe: ignore history updates.
    }
  }
  viewDirty = true;
}

/** @type {typeof import('./game-host.js') | null} */
let gameHostMod = null;

/**
 * Activates an interactive object: either transitions through a door, enters a 3D mini-game,
 * or opens its detail panel.
 * @param {MountedEntry | string} entryOrId
 * @param {boolean} [updateUrl]
 */
async function activate(entryOrId, updateUrl = true) {
  const session = activeSession;
  if (session === null) return;
  const entry = typeof entryOrId === 'string' ? (session.byId.get(entryOrId) ?? null) : entryOrId;
  if (entry === null) return;

  if (entry.o.hot === 'door' && typeof entry.o.to === 'string' && entry.o.to !== '') {
    await goToRoom(entry.o.to, {
      doorEntry: entry,
      pushHistory: true,
      ...(entry.o.entryYaw !== undefined ? { entryYaw: entry.o.entryYaw } : {}),
      ...(entry.o.entryPos !== undefined ? { entryPos: entry.o.entryPos } : {}),
    });
    return;
  }

  if (entry.o.hot === 'game') {
    if (ui.focus !== null) closeFocus(false);
    frameOn(entry);
    const mod = gameHostMod ?? (await import('./game-host.js'));
    gameHostMod = mod;
    if (isDisposed(session)) return;
    await mod.enterGame(entry, session.R, makeRoomHooks(session), {
      onExit: () => {
        viewDirty = true;
      },
    });
    viewDirty = true;
    return;
  }

  if (ui.focus !== null && ui.focus !== entry) closeFocus(false);
  ui.focus = entry;
  entry.tag?.classList.add('active');
  setHighlight(entry, false);
  sharpenEntry(entry);
  frameOn(entry);

  if (updateUrl) {
    const hash = formatRoute(session.id, entry.o.id, activeManifest);
    try {
      if (window.location.hash !== hash) window.history.pushState(null, '', hash);
    } catch {
      // Opaque-origin sandboxed preview iframe: ignore history updates.
    }
  }

  await openPanel({
    entry,
    room: session.R,
    label: entry.o.label ?? entry.o.id,
    where: session.R.title ?? session.R.site?.roomName ?? '',
    hooks: makeRoomHooks(session),
    onClose: () => closeFocus(true),
  });
}

/**
 * Mounts a single room into a fresh `RoomSession`.
 * @param {RoomData} roomData
 * @param {{
 *   slug: string,
 *   bakedFits: import('./bake.js').BakedFile | null,
 *   entryYaw?: number,
 *   entryPos?: [number, number],
 *   routeObject?: string,
 *   progress?: (frac: number) => void,
 * }} opts
 * @returns {Promise<RoomSession>}
 */
async function mountRoom(roomData, opts) {
  window.ROOM = roomData;
  setBakedFits(opts.bakedFits);

  const lookName = Q.get('look') ?? roomData.look ?? 'golden';
  ui.look = lookName;
  applyLook(lookName);

  const roomLensKey =
    parseLensKey(Q.get('lens')) ?? roomData.lens ?? (sheetMQ.matches ? 'normal' : 'wide');
  ui.lensKey = roomLensKey;
  Object.assign(lens, LENSES[roomLensKey]);
  if (fovArg !== undefined) lens.fov = fovArg;

  const startPos = opts.entryPos ?? roomData.startPos ?? [0, 0];
  const eyeY = roomData.eye ?? (roomData.mode === 'walk' ? 1.62 : 1.15);
  C0.set(startPos[0], eyeY, startPos[1]);

  const startYaw = qNum('yaw') ?? opts.entryYaw ?? roomData.startYaw;
  const startPitch = qNum('pitch') ?? roomData.startPitch ?? BASE_PITCH;
  cam.yaw = cam.tYaw = startYaw;
  cam.vYaw = 0;
  cam.pitch = cam.tPitch = clampPitch(startPitch);
  cam.vPitch = 0;
  cam.zoom.set(0, 0, 0);
  cam.tZoom.set(0, 0, 0);
  cam.vZoom.set(0, 0, 0);
  cam.neck = cam.tNeck = 1;
  cam.mode = 'rest';

  const plan = makePlan(roomData, {
    yaw: startYaw,
    lens,
    aspect: vw / Math.max(1, vh),
    pitch: startPitch,
    routeObject: opts.routeObject ?? '',
  });

  /** @type {number[]} */
  const firstIdxs = [];
  /** @type {number[]} */
  const restIdxs = [];
  for (let i = 0; i < roomData.objects.length; i++) {
    if (!viewFirst || plan.first.has(i)) firstIdxs.push(i);
    else restIdxs.push(i);
  }

  // Load ONLY the part modules visible in the opening view before first frame; defer off-screen part kinds.
  const firstKinds = firstIdxs.map(i => roomData.objects[i]?.kind ?? '').filter(k => k !== '');
  await loadPartsForRoom(roomData, firstKinds);
  opts.progress?.(0.3);

  const scene = new THREE.Scene();
  const shell = buildShell(roomData);
  scene.add(shell.group);

  const bakeSession = bakeStart(bakeSignature(roomData));
  const deferred = makeDeferred();

  /** @type {(MountedEntry | undefined)[]} */
  const entries = Array.from({ length: roomData.objects.length });

  /** @type {RoomSession} */
  const session = {
    id: opts.slug,
    R: roomData,
    disposed: false,
    scene,
    renderer,
    directRT: null,
    tagsRoot: tagsEl,
    onUnmount: () => {
      ui.focus = null;
      ui.hover = null;
      gameHostMod?.exitActiveGame();
      unmountPanelApp();
      closePanel();
    },
    walkDispose: null,
    shell,
    entries,
    byId: new Map(),
    meshEntry: new WeakMap(),
    pickables: [],
    bakeSession,
    walkCtrl: null,
    walkMod: null,
    walkMap: null,
    walkMapMod: null,
    waypointTags: [],
    stage: 'first',
    finishing: false,
    pendingRest: [],
    plan,
    restPartsReady: null,
    completePromise: deferred.promise,
    resolveComplete: deferred.resolve,
    doorAnimations: [],
  };

  if (roomData.mode === 'walk') {
    disposeCube();
    ensureDirectRT(session);
  }

  let builtCount = 0;
  const totalFirst = Math.max(1, firstIdxs.length);
  let sliceStart = performance.now();
  for (const idx of firstIdxs) {
    const obj = roomData.objects[idx];
    if (!obj) continue;
    const built = await buildObject(roomData, obj, (idx % 7) + 1, bakeSession);
    if (session.disposed) return session;
    attachEntry(session, idx, built);
    builtCount++;
    opts.progress?.(0.3 + (builtCount / totalFirst) * 0.55);
    if (performance.now() - sliceStart > 40) {
      await new Promise(r => window.setTimeout(r, 0));
      if (isDisposed(session)) return session;
      sliceStart = performance.now();
    }
  }

  // Wait for opening-view art textures before first frame so visible canvases don't pop in.
  await pendingArtLoads();
  if (isDisposed(session)) return session;

  session.pendingRest = restIdxs;
  if (restIdxs.length > 0) {
    const restKinds = restIdxs.map(i => roomData.objects[i]?.kind ?? '').filter(k => k !== '');
    session.restPartsReady = loadPartsForRoom(roomData, restKinds);
  }
  syncLamps(session);
  syncPrimaryWindow(session);
  await syncWalkMap(session);
  buildWaypointTags(session);

  setRoom({ shell: session.shell, entries: session.entries });
  activeSession = session;
  lastEye.set(Infinity, 0, 0);
  invalidateAll();
  updateLens();
  applyEnvironment(ui.timeMode, ui.weatherMode);

  document.title = ownedTitle(roomData.title ?? roomData.site?.roomName ?? '');
  renderRoomNav(activeManifest, opts.slug, slug => {
    void goToRoom(slug, { pushHistory: true });
  });

  if (hintEl !== null) {
    hintEl.textContent =
      roomData.mode === 'walk'
        ? 'Drag to look · Tap floor or use WASD to walk'
        : 'Drag to look around · Click objects to explore';
    hintEl.classList.remove('gone');
  }

  if (restIdxs.length === 0) {
    await finishRoomBuild(session);
  } else {
    session.stage = 'rest';
  }
  opts.progress?.(1);
  return session;
}

/** @param {RoomSession} session */
async function finishRoomBuild(session) {
  if (isDisposed(session) || session.stage === 'complete' || session.finishing) return;
  session.finishing = true;
  syncLamps(session);
  await syncWalkMap(session);
  await pendingArtLoads();
  if (isDisposed(session)) return;
  if (session.R.objects.some(o => typeof o.surfaceApp === 'string' && o.surfaceApp !== '')) {
    const { mountRoomSurfaces } = await import('./surface.js');
    if (isDisposed(session)) return;
    const mountedEntries = session.entries.filter(
      /** @returns {e is MountedEntry} */ e => e !== undefined,
    );
    const ctrl = await mountRoomSurfaces(mountedEntries, makeRoomHooks(session), session.R);
    if (isDisposed(session)) {
      ctrl.dispose();
      return;
    }
    session.surfaceCtrl = ctrl;
    const prevUnmount = session.onUnmount;
    session.onUnmount = () => {
      ctrl.dispose();
      session.surfaceCtrl = null;
      prevUnmount?.();
    };
  }
  invalidateAll();
  viewDirty = true;
  if (firstFramePainted) {
    // Allow `tick()` to re-render newly decoded async textures into the active cube map / canvas
    // before declaring `stage === "complete"`.
    await nextFrame();
    await nextFrame();
    if (isDisposed(session)) return;
  }
  session.stage = 'complete';
  warnStale(session.bakeSession);
  timeline.setBake(bakeReport(session.bakeSession, session.R.objects.length));
  session.resolveComplete();
  boot.complete = true;
  bootSay('complete', { room: session.id });
}

/**
 * Transitions from the active room to `slug` via a door or nav button, strictly unloading
 * Room A (`disposeRoom`) before allocating Room B.
 * @param {string} slug
 * @param {{
 *   doorEntry?: MountedEntry | null,
 *   pushHistory?: boolean,
 *   entryYaw?: number,
 *   entryPos?: [number, number],
 *   routeObject?: string,
 * }} [opts]
 */
async function goToRoom(slug, opts = {}) {
  const manifest = activeManifest;
  if (manifest === null) return;
  const hasRouteObj = opts.routeObject !== undefined && opts.routeObject !== '';
  if (activeSession !== null && activeSession.id === slug && !hasRouteObj) return;

  const seq = ++transitionSeq;
  const targetMeta = manifest.rooms.find(r => r.id === slug) ?? manifest.rooms[0];
  if (!targetMeta) return;

  closeFocus(false);

  if (opts.doorEntry && !reduceMotion) {
    frameOn(opts.doorEntry);
    const leaf = opts.doorEntry.parts['leaf'];
    if (leaf && activeSession !== null) {
      activeSession.doorAnimations.push({ leaf, targetY: -0.95 });
    }
    await new Promise(resolve => window.setTimeout(resolve, 260));
    if (seq !== transitionSeq) return;
  }

  const label = opts.doorEntry?.o.unlockText ?? `Unlocking ${targetMeta.title}…`;
  showDoorTransition(label);

  // Strict unload-before-load: release Room A's WebGL buffers & textures before fetching Room B.
  if (activeSession !== null) {
    const report = disposeRoom(activeSession);
    disposalCount++;
    disposalLog.push(report);
    activeSession = null;
  }
  await nextFrame();
  await nextFrame();
  if (seq !== transitionSeq) return;

  try {
    updateDoorProgress(0.2);
    const loaded = await loadRoom(targetMeta.id, manifest);
    if (seq !== transitionSeq) return;
    await mountRoom(loaded.room, {
      slug: loaded.entry.id,
      bakedFits: loaded.bakedFits,
      ...(opts.entryYaw !== undefined ? { entryYaw: opts.entryYaw } : {}),
      ...(opts.entryPos !== undefined ? { entryPos: opts.entryPos } : {}),
      ...(hasRouteObj ? { routeObject: opts.routeObject } : {}),
      progress: updateDoorProgress,
    });
    if (seq !== transitionSeq) return;

    if (opts.pushHistory === true) {
      const hash = formatRoute(loaded.entry.id, opts.routeObject ?? '', manifest);
      const nextUrl = hash === '' ? window.location.pathname + window.location.search : hash;
      if (window.location.hash !== hash) window.history.pushState(null, '', nextUrl);
    }

    await nextFrame();
    if (seq !== transitionSeq) return;
    hideDoorTransition();

    if (hasRouteObj && opts.routeObject !== undefined) {
      await activate(opts.routeObject, false);
    }
  } catch (err) {
    hideDoorTransition();
    bootFail('error', err);
  }
}

// ── Main Frame Loop ──────────────────────────────────────────────────────────

let restBusy = false;
let lastNow = performance.now();
let lastSkyAnim = 0;
let firstFramePainted = false;
/** @type {{ x: number, y: number } | null} */
let pendingHover = null;
const stats = { frames: 0, faces: 0, fps: 0, t0: performance.now() };

/**
 * @param {unknown} v
 * @returns {v is () => boolean}
 */
function isBoolThunk(v) {
  return typeof v === 'function';
}

/** @returns {boolean} */
function inputPending() {
  /** @type {unknown} */
  const nav = navigator;
  if (!isRecord(nav)) return false;
  const sched = nav['scheduling'];
  if (!isRecord(sched)) return false;
  const fn = sched['isInputPending'];
  if (!isBoolThunk(fn)) return false;
  try {
    return fn.call(sched);
  } catch {
    return false;
  }
}

/** @param {number} ms */
function judgeFrame(ms) {
  if (quality.forced || boot.ready !== true || quality.tier >= TIERS.length - 1) return;
  if (activeSession?.stage === 'rest') return;
  quality.frames.push(ms);
  if (quality.frames.length < 10) return;
  const sorted = quality.frames.toSorted((a, b) => a - b);
  const middle = sorted[5] ?? 0;
  quality.frames.length = 0;
  if (middle > 45) {
    quality.tier++;
    resize();
    invalidateAll();
    bootSay('tier', { tier: quality.tier });
  }
}

/** @param {RoomSession} session */
function pumpRestQueue(session) {
  if (restBusy || session.disposed || session.stage !== 'rest') return;
  if (session.pendingRest.length === 0) {
    void finishRoomBuild(session);
    return;
  }
  if (cam.mode !== 'rest' || inputPending()) return;

  // Pick the pending object closest to the current camera target yaw so fast turns populate first.
  let bestPos = 0;
  let bestDist = Infinity;
  for (let i = 0; i < session.pendingRest.length; i++) {
    const candidate = session.pendingRest[i];
    if (candidate === undefined) continue;
    const dist = session.plan.priority(candidate, cam.tYaw);
    if (dist < bestDist) {
      bestDist = dist;
      bestPos = i;
    }
  }
  const idx = session.pendingRest.splice(bestPos, 1)[0];
  if (idx === undefined) return;
  const obj = session.R.objects[idx];
  if (!obj) return;

  restBusy = true;
  const waitParts = session.restPartsReady ?? Promise.resolve();
  void waitParts
    .then(() => {
      if (session.disposed) return null;
      return buildObject(session.R, obj, (idx % 7) + 1, session.bakeSession);
    })
    .then(built => {
      if (built === null || session.disposed) return;
      attachEntry(session, idx, built);
      if (built.lights.length > 0) syncLamps(session);
      if (session.pendingRest.length === 0) void finishRoomBuild(session);
    })
    .finally(() => {
      restBusy = false;
    });
}

/** @param {number} now */
function tick(now) {
  if (ctxLost) {
    window.requestAnimationFrame(tick);
    return;
  }
  const frameMs = now - lastNow;
  const dt = clamp(frameMs / 1000, 0, 0.05);
  lastNow = now;

  const session = activeSession;
  if (session !== null && !session.disposed) {
    if (pendingHover !== null && drag === null) {
      const h = pendingHover;
      pendingHover = null;
      setHover(pick(h.x, h.y));
    }

    if (gameHostMod?.isGameActive() === true) {
      gameHostMod.tickActiveGame(dt);
      viewDirty = true;
    }

    stepCamera(dt);

    let walked = false;
    if (session.walkCtrl !== null && session.walkMod !== null) {
      walked = session.walkMod.stepWalk(session.walkCtrl, dt, cam.yaw);
      if (walked) viewDirty = true;
    }

    for (const anim of session.doorAnimations) {
      const diff = anim.targetY - anim.leaf.rotation.y;
      if (Math.abs(diff) > 0.004) {
        anim.leaf.rotation.y += diff * Math.min(1, dt * 10);
        invalidateAll();
        viewDirty = true;
      }
    }

    const animHz = currentTier().anim;
    if (animHz > 0 && now - lastSkyAnim >= 1000 / animHz) {
      lastSkyAnim = now;
      SKY.uTime.value = now / 1000;
    }
    updateRotation();
    updateEye(session);

    if (eye.distanceToSquared(lastEye) > 1e-10) {
      lastEye.copy(eye);
      cubeCam.position.copy(eye);
      cubeCam.updateMatrixWorld(true);
      SKY.uEye.value.copy(eye);
      invalidateAll();
      viewDirty = true;
    }

    pumpRestQueue(session);

    const key = `${cam.yaw + sway.x}|${cam.pitch + sway.y}|${eye.x}|${eye.y}|${eye.z}`;
    const needDraw = viewDirty || key !== lastViewKey || walked;

    INK.uLines.value = ui.lines;
    INK.uWidth.value = ui.lineWidth;

    if (session.R.mode === 'walk') {
      if (needDraw || !firstFramePainted) {
        const t0 = performance.now();
        const rt = ensureDirectRT(session);
        renderer.setRenderTarget(rt);
        renderer.render(session.scene, walkCam);
        renderer.setRenderTarget(null);
        renderer.render(directFinalScene, orthoCam);
        const drawMs = performance.now() - t0;
        if (boot.entered !== true) timeline.frame(drawMs);
        judgeFrame(frameMs);
        updateTags();
        session.surfaceCtrl?.update();
        lastViewKey = key;
        viewDirty = false;
      }
    } else {
      const hasInvalid = valid.includes(false);
      const todo = hasInvalid ? [...visibleFaces()].filter(f => valid[f] !== true) : [];
      const t0 = performance.now();
      if (todo.length > 0 && cubeRT !== null) {
        for (const f of todo) {
          const faceCam = cubeCam.children[f];
          if (faceCam instanceof THREE.Camera) {
            renderer.setRenderTarget(cubeRT, f);
            renderer.render(session.scene, faceCam);
            valid[f] = true;
          }
        }
        renderer.setRenderTarget(null);
        stats.faces += todo.length;
      } else if (
        !currentTier().neck &&
        boot.entered === true &&
        cam.mode === 'rest' &&
        valid.includes(false) &&
        cubeRT !== null
      ) {
        const nextIdx = valid.indexOf(false);
        const faceCam = cubeCam.children[nextIdx];
        if (faceCam instanceof THREE.Camera) {
          renderer.setRenderTarget(cubeRT, nextIdx);
          renderer.render(session.scene, faceCam);
          valid[nextIdx] = true;
          renderer.setRenderTarget(null);
          stats.faces++;
        }
      }

      if (todo.length > 0 || needDraw || !firstFramePainted) {
        renderer.render(finalScene, orthoCam);
        const drawMs = performance.now() - t0;
        if (boot.entered !== true) timeline.frame(drawMs);
        judgeFrame(frameMs);
        updateTags();
        session.surfaceCtrl?.update();
        lastViewKey = key;
        viewDirty = false;
      }
    }

    if (!firstFramePainted) {
      firstFramePainted = true;
      boot.ready = true;
      boot.entered = true;
      timeline.stage('ready');
      timeline.stage('entered');
      timeline.setGpu(
        'frame1',
        Array.isArray(renderer.info.programs) ? renderer.info.programs.length : 0,
        renderer.info.memory.textures,
      );
      bootSay('ready', { room: session.id });
      firstReady.resolve();
    }
  }

  stats.frames++;
  if (now - stats.t0 > 1000) {
    stats.fps = Math.round((stats.frames * 1000) / Math.max(1, now - stats.t0));
    stats.frames = 0;
    stats.faces = 0;
    stats.t0 = now;
  }

  window.requestAnimationFrame(tick);
}

// ── Pointer, Wheel & Keyboard Input ──────────────────────────────────────────

/** @type {{ x: number, y: number, yaw: number, pitch: number, moved: boolean, lastX: number, lastT: number, v: number } | null} */
let drag = null;

function hideHint() {
  hintEl?.classList.add('gone');
}

function degPerPx() {
  if (activeSession?.R.mode === 'walk') return 75 / Math.max(320, vw);
  return screenYaw(lens, half, 2 / Math.max(1, vw));
}

stageEl.addEventListener('pointerdown', e => {
  if (e.button !== 0 || gameHostMod?.isGameActive() === true) return;
  const target = e.target;
  if (target instanceof Element && target.closest('.panel, .hud-top, .tag, .door-transition')) {
    return;
  }
  drag = {
    x: e.clientX,
    y: e.clientY,
    yaw: cam.yaw,
    pitch: cam.pitch,
    moved: false,
    lastX: e.clientX,
    lastT: performance.now(),
    v: 0,
  };
  stageEl.setPointerCapture(e.pointerId);
});

stageEl.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse' && !reduceMotion && ui.focus === null) {
    sway.tx = (e.clientX / Math.max(1, vw) - 0.5) * 2.0;
    sway.ty = -(e.clientY / Math.max(1, vh) - 0.5) * 1.2;
  }
  if (drag === null) {
    if (e.pointerType === 'mouse') pendingHover = { x: e.clientX, y: e.clientY };
    return;
  }
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  if (!drag.moved) {
    if (Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    pendingHover = null;
    stageEl.classList.add('dragging');
    hideHint();
    setHover(null);
    if (ui.focus !== null) closeFocus(true);
    drag.yaw = cam.yaw + dx * degPerPx();
    drag.pitch = cam.pitch - dy * degPerPx();
  }
  const dpp = degPerPx();
  cam.mode = 'drag';
  cam.yaw = cam.tYaw = drag.yaw - dx * dpp;
  cam.pitch = cam.tPitch = clampPitch(drag.pitch + dy * dpp);
  const now = performance.now();
  const dtm = Math.max(1, now - drag.lastT);
  drag.v = 0.6 * ((-(e.clientX - drag.lastX) * dpp) / dtm) * 1000 + 0.4 * drag.v;
  drag.lastX = e.clientX;
  drag.lastT = now;
  viewDirty = true;
});

/** @param {PointerEvent} e */
function endDrag(e) {
  if (drag === null) return;
  const d = drag;
  drag = null;
  stageEl.classList.remove('dragging');
  if (d.moved) {
    const recent = performance.now() - d.lastT < 80;
    releaseSpin(recent ? clamp(d.v, -400, 400) : 0);
    return;
  }
  if (e.type !== 'pointerup') return;
  const hit = pick(e.clientX, e.clientY);
  if (hit !== null) {
    void activate(hit);
    return;
  }
  if (ui.focus !== null) {
    closeFocus(true);
    return;
  }
  const session = activeSession;
  if (session !== null && session.walkCtrl !== null && session.walkMod !== null) {
    const ray = rayAt(e.clientX, e.clientY);
    const floorHit = new THREE.Vector3();
    if (ray.intersectPlane(floorPlane, floorHit) !== null) {
      hideHint();
      session.walkMod.walkTo(session.walkCtrl, floorHit.x, floorHit.z, reduceMotion);
      viewDirty = true;
    }
  }
}

stageEl.addEventListener('pointerup', endDrag);
stageEl.addEventListener('pointercancel', endDrag);
stageEl.addEventListener('pointerleave', () => {
  pendingHover = null;
  if (drag === null) setHover(null);
});

stageEl.addEventListener(
  'wheel',
  e => {
    if (gameHostMod?.isGameActive() === true) return;
    e.preventDefault();
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (ui.focus !== null) closeFocus(true);
    hideHint();
    cam.tYaw =
      (cam.mode === 'spring' ? cam.tYaw : cam.yaw) + delta * (e.deltaMode === 1 ? 16 : 1) * 0.12;
    cam.mode = 'spring';
    cam.w = 12;
    viewDirty = true;
  },
  { passive: false },
);

function toggleLabels() {
  ui.labels = ui.labels === 'none' ? 'all' : 'none';
  document.body.classList.toggle('labels', ui.labels === 'all');
  labelsBtn?.setAttribute('aria-pressed', ui.labels === 'all' ? 'true' : 'false');
}

labelsBtn?.addEventListener('click', toggleLabels);

window.addEventListener('keydown', e => {
  if (gameHostMod?.isGameActive() === true) return;
  const target = e.target;
  const inUi =
    target instanceof Element && target.closest('.panel, input, textarea, select') !== null;
  if (e.key === 'Escape') {
    if (ui.focus !== null) {
      closeFocus(true);
      e.preventDefault();
    }
    return;
  }
  if (inUi) return;

  const session = activeSession;
  if (
    session?.walkCtrl &&
    (e.code === 'KeyW' || e.code === 'KeyA' || e.code === 'KeyS' || e.code === 'KeyD')
  ) {
    hideHint();
    session.walkCtrl.keys.add(e.code);
    e.preventDefault();
    return;
  }

  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    const dir = e.key === 'ArrowRight' ? 1 : -1;
    if (ui.focus !== null) closeFocus(true);
    hideHint();
    if (e.repeat) {
      cam.mode = 'hold';
      holdDir = dir;
    } else {
      const base = cam.mode === 'spring' ? cam.tYaw : cam.yaw;
      turnTo(Math.round(base / 45) * 45 + dir * 45);
    }
    e.preventDefault();
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    cam.tPitch = clampPitch(cam.tPitch + (e.key === 'ArrowUp' ? 8 : -8));
    viewDirty = true;
    e.preventDefault();
  } else if (e.key === 'l' || e.key === 'L') {
    toggleLabels();
    e.preventDefault();
  }
});

window.addEventListener('keyup', e => {
  const session = activeSession;
  if (session?.walkCtrl) session.walkCtrl.keys.delete(e.code);
  if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && cam.mode === 'hold') {
    releaseSpin(cam.vYaw);
  }
});

window.addEventListener('hashchange', () => {
  if (activeManifest === null) return;
  const parsed = parseRoute(window.location.hash, activeManifest);
  if (parsed === null) return;
  if (activeSession === null || parsed.room !== activeSession.id) {
    void goToRoom(parsed.room, {
      pushHistory: false,
      ...(parsed.object !== '' ? { routeObject: parsed.object } : {}),
    });
  } else if (parsed.object !== '') {
    void activate(parsed.object, false);
  } else {
    closeFocus(false);
  }
});

// ── Public Tooling & Verification Hook (`window.__room`) ─────────────────────

window['__room'] = {
  ready: () => firstReady.promise,
  whenComplete: () => (activeSession ? activeSession.completePromise : firstReady.promise),
  check: async () => {
    if (activeSession === null) {
      return { fails: 0, warns: 0, results: [], byId: {}, walkMap: null };
    }
    const { checkRoom } = await import('./checks.js');
    return checkRoom(
      { entries: activeSession.entries, shell: activeSession.shell },
      activeSession.R,
    );
  },
  turnTo: (
    /** @type {number} */ yaw,
    /** @type {number | undefined} */ pitch,
    /** @type {boolean} */ instant = false,
  ) => {
    if (instant) {
      cam.yaw = cam.tYaw = yaw;
      cam.vYaw = 0;
      cam.mode = 'rest';
      if (pitch !== undefined) {
        cam.pitch = cam.tPitch = clampPitch(pitch);
        cam.vPitch = 0;
      }
      viewDirty = true;
    } else {
      turnTo(yaw);
      if (pitch !== undefined) cam.tPitch = clampPitch(pitch);
    }
  },
  walkTo: (
    /** @type {number} */ x,
    /** @type {number} */ z,
    /** @type {boolean} */ instant = false,
  ) => {
    if (activeSession?.walkCtrl && activeSession.walkMod) {
      const dest = activeSession.walkMod.walkTo(activeSession.walkCtrl, x, z, instant);
      viewDirty = true;
      return dest;
    }
    return null;
  },
  goToRoom: (/** @type {string} */ slug) => goToRoom(slug, { pushHistory: true }),
  activate: (/** @type {string} */ id) => activate(id, true),
  closePanel: () => closeFocus(true),
  setLook: (/** @type {string} */ name) => {
    ui.look = name;
    applyLook(name);
    invalidateAll();
    viewDirty = true;
  },
  setTime: (/** @type {string} */ mode) => {
    ui.timeMode = mode;
    applyEnvironment(ui.timeMode, ui.weatherMode);
  },
  setWeather: (/** @type {string} */ mode) => {
    ui.weatherMode = mode;
    applyEnvironment(ui.timeMode, ui.weatherMode);
  },
  get room() {
    return activeSession
      ? {
          shell: activeSession.shell,
          entries: activeSession.entries,
          byId: Object.fromEntries(activeSession.byId),
        }
      : null;
  },
  get R() {
    return activeSession?.R ?? null;
  },
  get manifest() {
    return activeManifest;
  },
  get budget() {
    return budget;
  },
  get quality() {
    return quality;
  },
  get stage() {
    return activeSession?.stage ?? 'first';
  },
  get bake() {
    return activeSession
      ? bakeReport(activeSession.bakeSession, activeSession.R.objects.length)
      : null;
  },
  get walkMap() {
    return activeSession?.walkMap ?? null;
  },
  get eye() {
    return [eye.x, eye.y, eye.z];
  },
  get stats() {
    return stats;
  },
  get disposals() {
    return { count: disposalCount, log: disposalLog };
  },
  get artErrors() {
    return getArtErrors();
  },
  get rendererInfo() {
    return {
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      programs: Array.isArray(renderer.info.programs) ? renderer.info.programs.length : 0,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    };
  },
};

// ── Boot Sequence ────────────────────────────────────────────────────────────

async function bootEngine() {
  try {
    resize();
    const manifest = await loadManifest();
    if (manifest === null || manifest.rooms.length === 0) {
      bootFail('error', 'No room manifest or ROOM data found.');
      return;
    }
    activeManifest = manifest;

    const pageSlug = document.documentElement.getAttribute('data-room') ?? '';
    const fallbackSlug = pageSlug !== '' ? pageSlug : manifest.entry;
    const parsed = parseRoute(window.location.hash, manifest, fallbackSlug);
    const startSlug = parsed !== null && parsed.room !== '' ? parsed.room : fallbackSlug;
    const routeObj = parsed !== null && parsed.object !== '' ? parsed.object : undefined;

    bootSay('progress', { done: 15, total: 100 });
    const loaded = await loadRoom(startSlug, manifest);
    await mountRoom(loaded.room, {
      slug: loaded.entry.id,
      bakedFits: loaded.bakedFits,
      ...(routeObj !== undefined ? { routeObject: routeObj } : {}),
      progress: frac => bootSay('progress', { done: Math.round(frac * 100), total: 100 }),
    });

    if (routeObj !== undefined) {
      await activate(routeObj, false);
    }

    onMinute(
      () => {
        if (ui.timeMode === 'auto') applyEnvironment('auto', ui.weatherMode);
      },
      () => ui.timeMode,
    );
    void fetchLiveWeather();
    window.requestAnimationFrame(tick);
  } catch (err) {
    bootFail('error', err);
  }
}

void bootEngine();
