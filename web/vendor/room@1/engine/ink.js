// Ink: the final pass that draws silhouette and interior lines from surface IDs in alpha,
// plus optional subtle bloom and film grain.

import * as THREE from 'three';

export const INK = {
  uLines: { value: 1 },
  uInk: { value: new THREE.Color('#1d1612') },
  uInkTint: { value: 0 },
  uInnerTint: { value: 0 },
  uInner: { value: 1 },
  uOuter: { value: 1 },
  uEnvLines: { value: 1 },
  uLineK: { value: 0.94 },
  uWidth: { value: 1 },
  uBloom: { value: 0 },
  uGrain: { value: 0 },
  uPx: { value: new THREE.Vector2() },
};

export const INK_GLSL = /* glsl */ `
  uniform float uLines, uInkTint, uInnerTint, uInner, uOuter, uEnvLines, uLineK, uWidth, uBloom, uGrain;
  uniform vec3 uInk;
  uniform vec2 uPx;
  float idOf(vec4 c) { return floor(c.a * 255.0 + 0.5); }
  float grpOf(float id) { return floor(id / 32.0); }
  float hash12(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

  vec2 dirAt(int i) {
    if (i == 0) return vec2(1.0, 0.0);
    if (i == 1) return vec2(-1.0, 0.0);
    if (i == 2) return vec2(0.0, 1.0);
    if (i == 3) return vec2(0.0, -1.0);
    if (i == 4) return vec2(0.7071, 0.7071);
    if (i == 5) return vec2(-0.7071, -0.7071);
    if (i == 6) return vec2(0.7071, -0.7071);
    return vec2(-0.7071, 0.7071);
  }

  vec4 inked(vec2 s) {
    vec4 c = look(s);
    float id = idOf(c), g = grpOf(id), inner = 0.0, outer = 0.0, outerW = 0.0;
    vec3 dark = c.rgb;
    if (uLines > 0.0) {
      for (int i = 0; i < 8; i++) {
        vec2 d = dirAt(i);
        vec4 q = look(s + d * uPx * uWidth);
        float qid = idOf(q), qg = grpOf(qid);
        float diff = step(0.5, abs(qid - id)), gd = step(0.5, abs(qg - g));
        float env = (1.0 - step(0.5, g)) * (1.0 - step(0.5, qg));
        inner += diff * (1.0 - gd) * mix(1.0, uEnvLines, env);
        outer += gd;
        if (diff > 0.5 && luma3(q.rgb) < luma3(dark)) dark = q.rgb;
        if (uOuter > 1.01) outerW += step(0.5, abs(grpOf(idOf(look(s + d * uPx * uWidth * uOuter))) - g));
      }
    }
    float ki = clamp(inner * uInner / 2.5, 0.0, 1.0) * uLines, ko = clamp(max(outer, outerW) / 2.5, 0.0, 1.0) * uLines;
    vec3 tinted = dark * vec3(0.34, 0.3, 0.36);
    vec3 innerCol = luma3(c.rgb) < 0.08 ? c.rgb * 1.5 + vec3(0.13, 0.13, 0.15) : mix(uInk, tinted, uInnerTint);
    vec3 col = mix(c.rgb, innerCol, ki * uLineK);
    col = mix(col, mix(uInk, tinted, uInkTint), ko * uLineK);
    if (uBloom > 0.0) {
      vec3 glow = vec3(0.0);
      for (int i = 0; i < 8; i++) {
        vec2 d = dirAt(i);
        vec3 a = look(s + d * uPx * 3.5).rgb, b = look(s + d * uPx * 8.0).rgb;
        glow += a * max(0.0, luma3(a) - 0.94) * 6.0 + b * max(0.0, luma3(b) - 0.94) * 3.0;
      }
      col += glow / 8.0 * uBloom;
    }
    col += (hash12(floor(gl_FragCoord.xy)) - 0.5) * uGrain * (g < 0.5 ? 1.0 : 0.35);
    return vec4(col, 1.0);
  }
`;

export const INK_PRE = /* glsl */ `
  float luma3(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
`;

/**
 * Sets line-width step in screen (-1..1) units for a w × h CSS canvas at `dpr`.
 * @param {number} w
 * @param {number} h
 * @param {number} dpr
 * @param {number} [px]
 */
export function setLineWidth(w, h, dpr, px = 1.15) {
  const linePx = px * dpr;
  INK.uPx.value.set((2 / Math.max(1, w * dpr)) * linePx, (2 / Math.max(1, h * dpr)) * linePx);
}
