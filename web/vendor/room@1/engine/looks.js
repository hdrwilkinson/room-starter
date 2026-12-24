// Looks: named rendering presets switching toon.js and ink.js uniforms instantaneously.

import * as THREE from 'three';
import { INK } from './ink.js';
import { LOOK } from './toon.js';

/** @typedef {number | string | [number, number, number]} UniformVal */
/** @typedef {{ label: string, note: string, shade?: Record<string, UniformVal>, ink?: Record<string, UniformVal> }} LookPreset */

/** @type {{ shade: Record<string, UniformVal>, ink: Record<string, UniformVal> }} */
const BASE = {
  shade: {
    uMode: 1,
    uThresh: 0.05,
    uThresh2: -0.35,
    uMidK: 0,
    uSoft: 0,
    uShadeMul: [0.64, 0.62, 0.8],
    uShadeSat: 1.15,
    uDeep: 0.72,
    uHiK: 0,
    uHiSize: 0.5,
    uHiCol: '#fffbe8',
    uRimK: 0,
    uRimW: 0.25,
    uRimSide: 1,
    uRimCol: '#fff1c9',
    uDotK: 0,
    uDotScale: 5,
    uDotDark: 0.72,
    uAoK: 0,
    uVeinK: 0.35,
    uEdgeK: 0,
    uBackK: 0.3,
    uTransK: 0,
    uTransCol: '#c9e86a',
    uGrade: [1, 1, 1],
    uGradeSat: 1,
    uKeyTint: [1, 1, 1],
    uPatch: 0,
    uPatchCol: [1.22, 1.08, 0.86],
    uShadeWarm: [0.8, 0.58, 0.62],
    uWarmK: 0,
    uEnvPaint: 0,
    uEnvSoft: 0,
    uMetalK: 1,
    uMetalStreak: 1,
    uMetalHz: -0.18,
    uMetalSky: '#f6f4ee',
    uMetalMid: '#a9adb3',
    uMetalDark: '#26272d',
    uMetalFloor: '#5c5e65',
    uReflK: 0.85,
    uReflCol: '#fffaf0',
  },
  ink: {
    uLines: 1,
    uInk: '#1d1612',
    uInkTint: 0,
    uInnerTint: 0,
    uInner: 1,
    uOuter: 1,
    uEnvLines: 1,
    uLineK: 0.94,
    uBloom: 0,
    uGrain: 0,
  },
};

/** @type {Record<string, LookPreset>} */
export const LOOKS = {
  legacy: {
    label: 'Original',
    note: 'Colour × light, one line weight.',
    shade: { uMode: 0 },
  },
  clean: {
    label: 'Clean cel',
    note: 'Two flat tones, confident ink everywhere, subtle gloss highlights.',
    shade: {
      uThresh: 0.05,
      uShadeMul: [0.66, 0.65, 0.8],
      uShadeSat: 1.15,
      uHiK: 0.7,
      uHiSize: 0.6,
      uTransK: 0.35,
      uPatch: 0.5,
    },
    ink: { uInner: 0.9, uOuter: 1.6, uInkTint: 0.15, uInnerTint: 0.4, uEnvLines: 1, uLineK: 0.94 },
  },
  keyframe: {
    label: 'Key frame',
    note: 'Three hued tones under a warm key, window sun patches, softly painted walls, tinted ink.',
    shade: {
      uThresh: 0.12,
      uMidK: 1,
      uThresh2: -0.3,
      uDeep: 0.66,
      uShadeMul: [0.42, 0.62, 0.72],
      uShadeWarm: [0.82, 0.58, 0.66],
      uWarmK: 1,
      uShadeSat: 1.3,
      uKeyTint: [1.06, 1.0, 0.9],
      uHiK: 1,
      uHiSize: 0.5,
      uRimK: 0.8,
      uRimW: 0.22,
      uRimSide: -1,
      uRimCol: '#ffe0a8',
      uTransK: 0.9,
      uAoK: 0.12,
      uPatch: 1,
      uPatchCol: [1.28, 1.1, 0.84],
      uEnvPaint: 0.6,
      uEnvSoft: 0.06,
    },
    ink: {
      uEnvLines: 0,
      uOuter: 1.4,
      uInner: 0.55,
      uInkTint: 0.55,
      uInnerTint: 1,
      uLineK: 0.95,
      uBloom: 0.12,
      uGrain: 0.008,
    },
  },
  golden: {
    label: 'Golden hour',
    note: 'Warm late-afternoon sun slabs against cool shadows.',
    shade: {
      uThresh: 0.2,
      uSoft: 0.01,
      uMidK: 1,
      uThresh2: -0.35,
      uDeep: 0.8,
      uShadeMul: [0.6, 0.64, 0.88],
      uShadeWarm: [0.78, 0.62, 0.72],
      uWarmK: 0.6,
      uShadeSat: 1.15,
      uKeyTint: [1.1, 0.98, 0.82],
      uHiK: 0.7,
      uHiCol: '#fff0c2',
      uRimK: 0.6,
      uRimW: 0.25,
      uRimSide: 1,
      uRimCol: '#ffc46b',
      uTransK: 1,
      uTransCol: '#e8f070',
      uPatch: 1.6,
      uPatchCol: [1.45, 1.1, 0.7],
      uMetalSky: '#fff2d6',
      uMetalMid: '#a9a9b5',
      uMetalDark: '#26252f',
      uMetalFloor: '#605f68',
      uReflCol: '#fff3d6',
    },
    ink: {
      uEnvLines: 0.2,
      uOuter: 1.5,
      uInner: 0.6,
      uInkTint: 0.5,
      uInnerTint: 1,
      uLineK: 0.9,
      uBloom: 0.14,
      uGrain: 0.008,
    },
  },
  painted: {
    label: 'Painted background',
    note: 'Softly painted room walls without lines; crisp inked cel furniture.',
    shade: {
      uThresh: 0.05,
      uMidK: 0,
      uShadeMul: [0.66, 0.68, 0.86],
      uShadeSat: 1.1,
      uWarmK: 0.5,
      uHiK: 0.6,
      uHiSize: 0.6,
      uRimK: 0.35,
      uRimSide: 1,
      uRimCol: '#ffe2a8',
      uAoK: 0.2,
      uTransK: 0.6,
      uPatch: 0.6,
      uEnvPaint: 1,
      uEnvSoft: 0.3,
    },
    ink: {
      uEnvLines: 0,
      uInkTint: 0.5,
      uInnerTint: 1,
      uInner: 0.6,
      uOuter: 1.5,
      uLineK: 0.95,
      uBloom: 0.3,
      uGrain: 0,
    },
  },
  graphic: {
    label: 'Graphic contrast',
    note: 'Bold shadow shapes, crisp white sun, heavy outlines.',
    shade: {
      uThresh: 0.25,
      uMidK: 1,
      uThresh2: -0.1,
      uDeep: 0.5,
      uShadeMul: [0.34, 0.36, 0.52],
      uShadeSat: 1.2,
      uHiK: 1,
      uHiSize: 0.45,
      uRimK: 0.9,
      uRimW: 0.2,
      uRimSide: -1,
      uRimCol: '#5ce1ff',
      uTransK: 0.6,
      uTransCol: '#d8ff5a',
      uPatch: 1.2,
      uPatchCol: [1.4, 1.36, 1.25],
      uMetalSky: '#ffffff',
      uMetalMid: '#9fa4ad',
      uMetalDark: '#15131a',
      uMetalFloor: '#7a5a48',
      uMetalHz: -0.12,
    },
    ink: {
      uInk: '#100c14',
      uEnvLines: 0.5,
      uOuter: 2.3,
      uInner: 0.7,
      uInkTint: 0.1,
      uInnerTint: 0.5,
      uLineK: 1,
      uBloom: 0.2,
      uGrain: 0.02,
    },
  },
};

export const SHORTLIST = ['clean', 'keyframe', 'golden', 'painted', 'graphic'];

/**
 * @param {{ value: unknown } | undefined} u
 * @param {UniformVal} v
 */
function setUniform(u, v) {
  if (u === undefined) return;
  if (u.value instanceof THREE.Color) {
    if (Array.isArray(v)) u.value.setRGB(v[0], v[1], v[2]);
    else if (typeof v === 'string') u.value.set(v);
  } else {
    u.value = v;
  }
}

/**
 * Applies a named look preset to shared LOOK and INK uniforms.
 * @param {string} name
 * @returns {LookPreset}
 */
export function applyLook(name) {
  const look = LOOKS[name] ?? LOOKS['keyframe'] ?? { label: 'Default', note: '' };
  const shade = { ...BASE.shade, ...look.shade };
  const ink = { ...BASE.ink, ...look.ink };
  const lookMap = /** @type {Record<string, { value: unknown }>} */ (LOOK);
  const inkMap = /** @type {Record<string, { value: unknown }>} */ (INK);
  for (const [k, v] of Object.entries(shade)) setUniform(lookMap[k], v);
  for (const [k, v] of Object.entries(ink)) setUniform(inkMap[k], v);
  return look;
}

/**
 * @param {string} name
 * @returns {{ shade: Record<string, UniformVal>, ink: Record<string, UniformVal> }}
 */
export function resolvedLook(name) {
  const look = LOOKS[name] ?? LOOKS['keyframe'] ?? { label: 'Default', note: '' };
  return {
    shade: { ...BASE.shade, ...look.shade },
    ink: { ...BASE.ink, ...look.ink },
  };
}
