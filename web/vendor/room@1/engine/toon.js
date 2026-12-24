// Cel-shaded materials: flat authored colour, hard-edged light bands, up to 8 lamp pools,
// multi-view procedural sky + optional local sky image, and surface ID in alpha for ink.js.

import * as THREE from 'three';

THREE.ColorManagement.enabled = false;

export const MAX_LAMPS = 8;

/** @type {Record<'skyline' | 'city' | 'garden' | 'coastal' | 'hills' | 'image', number>} */
export const SKY_VIEWS = {
  skyline: 0,
  city: 1,
  garden: 2,
  coastal: 3,
  hills: 4,
  image: 5,
};

/** @type {Record<'casement' | 'crittall' | 'arched' | 'full-height', number>} */
export const WINDOW_BARS = {
  casement: 0,
  crittall: 1,
  arched: 2,
  'full-height': 3,
};

export const LIGHT = {
  uAmbient: { value: new THREE.Color(0.8, 0.8, 0.82) },
  uSunDir: { value: new THREE.Vector3(0.25, -0.85, 1).normalize() },
  uSunColor: { value: new THREE.Color(0.25, 0.22, 0.18) },
  uLampCount: { value: 0 },
  uLampPos: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector3()) },
  uLampDir: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector3(0, -1, 0)) },
  uLampColor: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Color()) },
  uLampRange: { value: Array.from({ length: MAX_LAMPS }, () => 3) },
  uLampK: { value: Array.from({ length: MAX_LAMPS }, () => 0) },
  uWinO: { value: new THREE.Vector3() },
  uWinX: { value: new THREE.Vector3(1, 0, 0) },
  uWinY: { value: new THREE.Vector3(0, 1, 0) },
  uWinN: { value: new THREE.Vector3(0, 0, 1) },
  uWinS: { value: new THREE.Vector2(0, 0) },
  uWinBars: { value: 0 },
  uSunPatch: { value: 0 },
  uDay: { value: 1 },
  uNight: { value: 0 },
  uMoonCol: { value: new THREE.Color(0.72, 0.86, 1.18) },
  uMoonPatch: { value: 0 },
};

export const LOOK = {
  uMode: { value: 0 },
  uThresh: { value: 0.1 },
  uThresh2: { value: -0.35 },
  uMidK: { value: 0 },
  uSoft: { value: 0 },
  uShadeMul: { value: new THREE.Color(0.62, 0.6, 0.78) },
  uShadeSat: { value: 1.15 },
  uDeep: { value: 0.72 },
  uHiK: { value: 0 },
  uHiSize: { value: 0.5 },
  uHiCol: { value: new THREE.Color('#fffbe8') },
  uRimK: { value: 0 },
  uRimW: { value: 0.25 },
  uRimSide: { value: 1 },
  uRimCol: { value: new THREE.Color('#fff1c9') },
  uDotK: { value: 0 },
  uDotScale: { value: 5 },
  uDotDark: { value: 0.72 },
  uAoK: { value: 0 },
  uVeinK: { value: 0.35 },
  uEdgeK: { value: 0 },
  uBackK: { value: 0.3 },
  uTransK: { value: 0 },
  uTransCol: { value: new THREE.Color('#c9e86a') },
  uGrade: { value: new THREE.Color(1, 1, 1) },
  uGradeSat: { value: 1 },
  uKeyTint: { value: new THREE.Color(1, 1, 1) },
  uPatch: { value: 0 },
  uPatchCol: { value: new THREE.Color(1.22, 1.08, 0.86) },
  uShadeWarm: { value: new THREE.Color(0.8, 0.58, 0.62) },
  uWarmK: { value: 0 },
  uEnvPaint: { value: 0 },
  uEnvSoft: { value: 0 },
  uMetalK: { value: 0 },
  uMetalStreak: { value: 0 },
  uMetalHz: { value: 0.02 },
  uMetalSky: { value: new THREE.Color('#f3f1ea') },
  uMetalMid: { value: new THREE.Color('#a9adb3') },
  uMetalDark: { value: new THREE.Color('#3b3d44') },
  uMetalFloor: { value: new THREE.Color('#9a6b48') },
  uReflK: { value: 0 },
  uReflCol: { value: new THREE.Color('#fffaf0') },
};

export const SKY = {
  uEye: { value: new THREE.Vector3() },
  uTop: { value: new THREE.Color('#5fa8e6') },
  uBot: { value: new THREE.Color('#cfe7f8') },
  uCloud: { value: 0.3 },
  uCloudCol: { value: new THREE.Color('#ffffff') },
  uRain: { value: 0 },
  uSnow: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.2, 0.5, -1).normalize() },
  uSunK: { value: 1 },
  uMoonDir: { value: new THREE.Vector3(-0.25, 0.45, -1).normalize() },
  uMoonK: { value: 0 },
  uMoonPhase: { value: 0.5 },
  uWind: { value: 0.2 },
  uStars: { value: 0 },
  uLights: { value: 0 },
  uCityCol: { value: new THREE.Color('#3d4a5e') },
  uTime: { value: 0 },
  uWinC: { value: new THREE.Vector3() },
  uView: { value: 1 },
  tSkyImg: { value: /** @type {THREE.Texture | null} */ (null) },
};

const VERT = /* glsl */ `
  attribute float aId;
  attribute vec4 aMat;
  uniform vec2 uUvRepeat;
  uniform vec2 uUvOffset;
  varying vec3 vNormal;
  varying vec3 vWorld;
  varying vec3 vColor;
  varying float vId;
  varying vec2 vUv;
  varying vec4 vMat;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    #ifdef USE_COLOR
      vColor = color;
    #else
      vColor = vec3(1.0);
    #endif
    vId = aId;
    vUv = uv * uUvRepeat + uUvOffset;
    vMat = aMat;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const COMMON = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vWorld;
  varying vec3 vColor;
  varying float vId;
  varying vec2 vUv;
  varying vec4 vMat;
  uniform float uHighlight;
  uniform float uLift;
  #if defined(HAS_MAP) || defined(LEAF)
    uniform sampler2D tMap;
  #endif
  vec3 highlight(vec3 c) { return mix(c, vec3(1.0, 0.72, 0.28), uHighlight * 0.3); }
  float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
`;

const TOON_FRAG = /* glsl */ `
  ${COMMON}
  uniform vec3 uAmbient;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform int uLampCount;
  uniform vec3 uLampPos[${MAX_LAMPS}];
  uniform vec3 uLampDir[${MAX_LAMPS}];
  uniform vec3 uLampColor[${MAX_LAMPS}];
  uniform float uLampRange[${MAX_LAMPS}];
  uniform float uLampK[${MAX_LAMPS}];
  uniform vec3 uEmit;
  uniform float uMode, uThresh, uThresh2, uMidK, uSoft, uShadeSat, uDeep;
  uniform vec3 uShadeMul;
  uniform float uHiK, uHiSize, uRimK, uRimW, uRimSide, uDotK, uDotScale, uDotDark, uAoK;
  uniform vec3 uHiCol, uRimCol;
  uniform float uVeinK, uEdgeK, uBackK, uTransK, uGradeSat;
  uniform vec3 uTransCol, uGrade, uKeyTint, uPatchCol, uShadeWarm;
  uniform float uWarmK, uEnvPaint, uEnvSoft;
  uniform float uSunPatch, uDay, uNight, uMoonPatch;
  uniform vec3 uMoonCol;
  uniform vec3 uWinO, uWinX, uWinY, uWinN;
  uniform vec2 uWinS;
  uniform int uWinBars;
  uniform float uMetalK, uMetalHz, uReflK, uMetalStreak;
  uniform vec3 uMetalSky, uMetalMid, uMetalDark, uMetalFloor, uReflCol;

  float windowMask(float u, float v) {
    float hw = uWinS.x * 0.5 - 0.06, f = 0.06;
    float inside = step(abs(u), hw) * step(f, v) * step(v, uWinS.y - f);
    if (uWinBars == 2) {
      float archY = uWinS.y - hw;
      if (v > archY) {
        vec2 ar = vec2(u, v - archY);
        inside *= step(length(ar), hw);
      }
      float bars = step(abs(u), 0.018) + step(abs(v - archY), 0.018);
      return inside * (1.0 - clamp(bars, 0.0, 1.0));
    }
    if (uWinBars == 1) {
      float gx = abs(fract((u + hw) / max(hw * 2.0 / 3.0, 0.01)) - 0.5) * (hw * 2.0 / 3.0);
      float gy = abs(fract((v - f) / max((uWinS.y - 2.0 * f) / 4.0, 0.01)) - 0.5) * ((uWinS.y - 2.0 * f) / 4.0);
      float bars = step(gx, 0.016) + step(gy, 0.016);
      return inside * (1.0 - clamp(bars, 0.0, 1.0));
    }
    if (uWinBars == 3) {
      float bars = step(abs(u), 0.018);
      return inside * (1.0 - clamp(bars, 0.0, 1.0));
    }
    float bars = step(abs(abs(u) - uWinS.x / 6.0), 0.02) + step(abs(v - uWinS.y * 0.72), 0.02);
    return inside * (1.0 - clamp(bars, 0.0, 1.0));
  }

  float windowAt(vec3 p, vec3 d) {
    float dn = dot(d, uWinN);
    if (dn > -0.05 || uWinS.x <= 0.0) return 0.0;
    float t = dot(uWinO - p, uWinN) / dn;
    if (t <= 0.0) return 0.0;
    vec3 q = p + d * t;
    float u = dot(q - uWinO, uWinX), v = dot(q - uWinO, uWinY);
    return windowMask(u, v);
  }
  #ifdef LEAF
    uniform vec3 uPat;
  #endif

  float band(float v, float t) {
    float w = max(fwidth(v), 1e-4) + uSoft;
    return smoothstep(t - w, t + w, v);
  }

  float tone(float k) {
    vec2 p = mat2(0.7071, -0.7071, 0.7071, 0.7071) * gl_FragCoord.xy / uDotScale;
    float d = length(fract(p) - 0.5);
    float r = 0.62 * sqrt(clamp(k, 0.0, 1.0));
    float w = fwidth(d) + 1e-4;
    return 1.0 - smoothstep(r - w, r + w, d);
  }

  void main() {
    vec3 albedo = vColor;
    #ifdef LEAF
      vec4 tx = texture2D(tMap, vUv);
      if (tx.a < 0.5) discard;
      albedo = mix(albedo, uPat, tx.g);
      albedo *= 1.0 - tx.r * uVeinK;
      albedo *= mix(1.0 - uEdgeK, 1.0, tx.b);
      if (!gl_FrontFacing) albedo = mix(albedo, vec3(luma(albedo)) * 1.1 + 0.05, uBackK);
    #elif defined(HAS_MAP)
      vec4 tx = texture2D(tMap, vUv);
      if (tx.a < 0.5) discard;
      albedo *= tx.rgb;
    #endif
    vec3 n = normalize(vNormal);
    if (!gl_FrontFacing) n = -n;
    float gloss = vMat.x, shadeK = vMat.y, metal = vMat.z;
    vec3 V = normalize(cameraPosition - vWorld);
    vec3 Rv = reflect(-V, n);
    vec3 glint = vec3(0.0);

    float lampDay = mix(1.0, 0.28, uDay);
    vec3 lamps = vec3(0.0);
    for (int i = 0; i < ${MAX_LAMPS}; i++) {
      if (i >= uLampCount) break;
      if (uLampK[i] <= 0.001) continue;
      vec3 L = uLampPos[i] - vWorld;
      float dist = max(length(L), 1e-4);
      L /= dist;
      float reach = clamp(1.0 - dist / uLampRange[i], 0.0, 1.0);
      float cone = mix(0.28, 1.0, smoothstep(0.15, 0.7, dot(-L, uLampDir[i])));
      float v = reach * cone * (0.42 + 0.58 * max(dot(n, L), 0.0));
      float lk = uLampK[i] * lampDay;
      lamps += uLampColor[i] * lk * (band(v, 0.16) * 0.35 + band(v, 0.48) * 0.45);
      glint += uLampColor[i] * lk * reach * band(dot(Rv, L), 0.988) * max(gloss, metal) * 0.35;
    }
    lamps = lamps / (vec3(1.0) + lamps * 1.15) * 0.56;
    glint = min(glint, vec3(0.28));

    float ndl = dot(n, -uSunDir);
    vec3 col;
    if (uMode < 0.5) {
      col = albedo * (uAmbient + uSunColor * band(ndl, 0.1) + lamps);
    } else {
      float sat = max(albedo.r, max(albedo.g, albedo.b)) - min(albedo.r, min(albedo.g, albedo.b));
      float hueK = clamp(0.12 + sat * 3.0, 0.0, 1.0);
      bool env = shadeK < 0.7;
      float warmth = max(clamp((albedo.r - albedo.b) * 2.2 - 0.25, 0.0, 1.0) * uWarmK, vMat.w * max(uWarmK, 0.6));
      vec3 mul = mix(uShadeMul, uShadeWarm, warmth);
      vec3 shade = albedo * mix(vec3(luma(mul)), mul, hueK);
      shade = mix(vec3(luma(shade)), shade, mix(1.0, uShadeSat, hueK));
      shade = mix(albedo * 0.92, shade, shadeK);
      float soft = env ? uSoft + uEnvSoft : uSoft * 0.25;
      float w = max(fwidth(ndl), 1e-4) + soft;
      float lit = smoothstep(uThresh - w, uThresh + w, ndl);
      float deep = smoothstep(uThresh2 - w, uThresh2 + w, ndl);
      vec3 keyTint = mix(uKeyTint, uMoonCol, uNight);
      vec3 keyCol = albedo * mix(vec3(1.0), keyTint, hueK * 0.6 + 0.4);
      vec3 t = mix(shade * mix(1.0, uDeep, uMidK), shade, deep * uMidK + (1.0 - uMidK));
      t = mix(t, keyCol, lit);
      t = mix(t, t * uDotDark, uDotK * tone(1.0 - lit) * (1.0 - lit) * shadeK);
      if (metal > 0.0 && uMetalK > 0.0) {
        float ry = Rv.y;
        vec3 envc = mix(uMetalFloor, uMetalDark, band(ry, uMetalHz - 0.14));
        envc = mix(envc, uMetalMid, band(ry, uMetalHz));
        envc = mix(envc, uMetalSky, band(ry, uMetalHz + 0.4));
        vec3 mc = albedo * envc * 1.22 * mix(0.84, 1.0, lit) * mix(vec3(1.0), uKeyTint, 0.5);
        vec2 rh = normalize(Rv.xz + 1e-5), vh = normalize(V.xz + 1e-5);
        vec2 sh = vec2(vh.x * 0.866 - vh.y * 0.5, vh.x * 0.5 + vh.y * 0.866);
        float streak = band(dot(rh, sh), 0.988) * band(ry, uMetalHz + 0.05);
        mc = mix(mc, min(uMetalSky * 1.15, vec3(1.0)), streak * uMetalStreak);
        t = mix(t, mc, metal * uMetalK);
      }
      float patchK = uSunPatch + uMoonPatch;
      if (patchK > 0.0 && ndl > 0.0) {
        float dn = dot(uSunDir, uWinN);
        if (dn > 0.05 && uWinS.x > 0.0) {
          vec3 q = vWorld - uSunDir * (dot(vWorld - uWinO, uWinN) / dn);
          float u = dot(q - uWinO, uWinX), v = dot(q - uWinO, uWinY);
          float sunHit = windowMask(u, v) * step(0.001, dot(vWorld - uWinO, uWinN));
          vec3 patchCol = mix(uPatchCol, uMoonCol * 1.9, uMoonPatch / patchK);
          t = mix(t, albedo * patchCol, sunHit * min(patchK, 1.0));
        }
      }
      float spec = band(dot(n, normalize(-uSunDir + V)), 1.0 - 0.06 * uHiSize * (0.4 + gloss));
      #ifdef LEAF
        spec *= step(abs(vUv.x - 0.62), 0.07) * step(0.2, vUv.y) * step(vUv.y, 0.85);
        spec = max(spec, band(dot(n, normalize(-uSunDir + V)), 0.985) * step(abs(vUv.x - 0.62), 0.07));
      #endif
      vec3 hi = mix(min(albedo * 1.8 + 0.08, vec3(1.0)), uHiCol, 0.45);
      t = mix(t, hi, spec * gloss * uHiK * lit);
      float shine = max(gloss * 0.8, metal);
      if (uReflK > 0.0 && uDay > 0.0 && shine > 0.25) {
        float winR = windowAt(vWorld, Rv);
        t = mix(t, mix(uReflCol, albedo + 0.6, 0.15 * (1.0 - metal)), winR * uReflK * uDay * shine);
      }
      #ifdef LEAF
        float through = band(-ndl, 0.08) * uTransK * smoothstep(0.05, 0.55, dot(uSunDir, V)) * smoothstep(0.15, 0.4, abs(dot(n, V)));
        vec3 glowC = mix(albedo * 1.5, uTransCol, 0.35) * (1.0 - tx.r * 0.7) * mix(1.2, 0.85, tx.b);
        t = mix(t, glowC, through);
        float fr = 1.0 - abs(dot(n, V));
        float rim = band(fr, 1.0 - uRimW) * band(uRimSide * ndl, -0.15);
        t = mix(t, mix(uRimCol, uMoonCol * 0.9, uNight), rim * uRimK);
      #endif
      t *= mix(1.0 - uAoK, 1.0, smoothstep(0.0, 0.7, vWorld.y));
      if (env && uEnvPaint > 0.0) {
        float g = mix(0.8, 1.04, smoothstep(0.0, 1.5, vWorld.y)) * (1.0 - 0.14 * smoothstep(2.1, 2.6, vWorld.y));
        t = mix(t, t * g * mix(vec3(0.96, 0.98, 1.04), vec3(1.04, 1.0, 0.95), smoothstep(0.6, 2.2, vWorld.y)), uEnvPaint);
      }
      col = t * (uAmbient + uSunColor) / 1.15 + albedo * lamps + glint;
      vec3 graded = mix(vec3(luma(col)), col, uGradeSat) * uGrade;
      float csat = max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b));
      col = mix(graded, mix(col, graded, 0.45), clamp(csat * 1.6, 0.0, 1.0));
    }
    col = mix(col, albedo * mix(vec3(1.0), vec3(1.0, 0.86, 0.7), uNight), uLift);
    // Soft cel highlight rolloff above 0.86 so sunlit pale walls & boucle fabrics retain form without clipping white.
    vec3 hiOver = max(col - vec3(0.86), vec3(0.0));
    col = min(col, vec3(0.86)) + (hiOver / (vec3(0.14) + hiOver)) * 0.11;
    gl_FragColor = vec4(highlight(col + uEmit), vId);
  }
`;

const EMISSIVE_FRAG = /* glsl */ `
  ${COMMON}
  uniform vec3 uColor;
  void main() {
    vec3 c = vColor * uColor;
    #ifdef HAS_MAP
      vec4 tx = texture2D(tMap, vUv);
      if (tx.a < 0.5) discard;
      c *= tx.rgb;
    #endif
    gl_FragColor = vec4(highlight(c), vId);
  }
`;

const SHADOW_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap;
  uniform float uStrength;
  void main() {
    float a = texture2D(tMap, vUv).a;
    gl_FragColor = vec4(mix(vec3(1.0), vec3(0.6, 0.58, 0.72), a * uStrength), 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  ${COMMON}
  uniform vec3 uEye, uTop, uBot, uCloudCol, uSunDir, uCityCol, uWinC;
  uniform float uCloud, uRain, uSnow, uSunK, uStars, uLights, uTime, uMoonK, uMoonPhase, uWind;
  uniform vec3 uMoonDir;
  uniform int uView;
  #ifdef HAS_SKY_IMG
    uniform sampler2D tSkyImg;
  #endif

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float h1(float x) { return fract(sin(x * 91.345 + 3.1) * 47453.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
    return v;
  }
  float edge(float d) { return clamp(0.5 - d / max(fwidth(d), 1e-5), 0.0, 1.0); }
  vec3 dusk(vec3 c, float keep) { return mix(c, uCityCol * (1.0 + keep) + c * keep * 0.25, uLights * 0.9); }

  float cumulus(float lon, float el, float t) {
    float base = 0.11 + 0.05 * noise(vec2(lon * 2.2 + t * 0.3, 4.0));
    float hgt = el - base;
    float dn = fbm(vec2(lon * 3.0 + t, el * 6.0)) + 0.18 * smoothstep(0.0, 0.05, hgt) - 0.35 * smoothstep(0.12, 0.34, hgt);
    return hgt < 0.0 ? 0.0 : dn;
  }

  void main() {
    vec3 d = normalize(vWorld - uEye);
    float lon = atan(d.x, -d.z), el = asin(clamp(d.y, -1.0, 1.0));
    vec3 hz = uBot, col = mix(uBot, uTop, smoothstep(-0.05, 0.55, d.y));

    vec3 fw = uWinC.y > 0.0 ? uWinC - uEye : -vNormal;
    fw.y = 0.0; fw = normalize(fw);
    vec3 rt = normalize(cross(fw, vec3(0.0, 1.0, 0.0)));
    float x = atan(dot(d, rt), dot(d, fw)), e = el;
    float sx = atan(dot(uSunDir, rt), dot(uSunDir, fw)), sunSide = sx >= 0.0 ? 1.0 : -1.0;
    float day = 1.0 - uLights;

    float sg = max(dot(d, uSunDir), 0.0);
    col += vec3(1.0, 0.78, 0.5) * (pow(sg, 6.0) * 0.22 + pow(sg, 40.0) * 0.3) * day * (1.0 - uCloud * 0.6);

    vec2 g = vec2(lon, el) * 70.0;
    col += uStars * step(0.985, hash(floor(g))) * step(length(fract(g) - 0.5), 0.22) * step(0.04, el);
    col = mix(col, vec3(1.0, 0.95, 0.72), uSunK * step(0.9992, dot(d, uSunDir)));

    if (uMoonK > 0.0) {
      vec3 mx = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0))), my = cross(mx, uMoonDir);
      vec2 m = vec2(dot(d, mx), dot(d, my)) / 0.034;
      float r = length(m), disc = step(r, 1.0);
      float term = cos(uMoonPhase * 6.2831853) * sqrt(max(1.0 - m.y * m.y, 0.0));
      float lit = disc * (uMoonPhase < 0.5 ? step(term, m.x) : step(m.x, -term));
      col += vec3(0.3, 0.38, 0.6) * uMoonK * 0.3 * smoothstep(4.0, 1.0, r) * (0.3 + 0.35 * (1.0 - cos(uMoonPhase * 6.2831853)));
      col = mix(col, vec3(0.16, 0.2, 0.34), disc * uMoonK * 0.5);
      col = mix(col, vec3(0.98, 0.96, 0.86), lit * uMoonK);
    }

    float t = uTime * (0.002 + 0.02 * uWind);
    float cut = 0.62 - uCloud * 0.3;
    float cir = fbm(vec2(lon * 1.6 + t * 0.5, el * 26.0)) * smoothstep(0.22, 0.4, el);
    col = mix(col, mix(col, uCloudCol, 0.55), step(0.64 - uCloud * 0.1, cir) * 0.8);
    float c0 = cumulus(lon, el, t);
    if (c0 > cut) {
      float above = cumulus(lon + sunSide * 0.02, el + 0.03, t);
      vec3 shade = mix(uCloudCol, uTop, 0.28) * 0.95;
      col = above < cut ? mix(uCloudCol, vec3(1.0, 0.96, 0.88), 0.3 * day) : shade;
    }

    if (uView == 5) {
      #ifdef HAS_SKY_IMG
        vec2 suv = clamp(vec2(0.5 + x * 0.72, 0.45 + e * 0.95), 0.0, 1.0);
        vec3 imgC = texture2D(tSkyImg, suv).rgb;
        col = dusk(imgC, 0.35);
      #endif
    } else if (uView == 2) {
      // Garden view: layered rolling hedge wall, sunlit tree crowns, soft lawn.
      float wallY = -0.02 + 0.01 * sin(x * 3.0);
      vec3 backTree = dusk(mix(vec3(0.28, 0.46, 0.28), hz, 0.32 * day), 0.1);
      float canopyBack = 0.08 + 0.07 * noise(vec2(x * 7.5 + 1.3, 2.0)) + 0.035 * sin(x * 11.0);
      if (e < canopyBack) col = backTree;
      float canopyMid = 0.03 + 0.055 * noise(vec2(x * 12.0 + 4.7, 5.0));
      if (e < canopyMid) {
        vec3 c = (noise(vec2(x * 26.0, e * 28.0)) > 0.55 ? vec3(0.42, 0.61, 0.32) : vec3(0.24, 0.41, 0.24));
        col = dusk(mix(c, hz, 0.1 * day), 0.08);
      }
      if (e < wallY) col = dusk(mix(vec3(0.78, 0.73, 0.63), vec3(0.68, 0.62, 0.53), step(0.5, fract(e * 45.0))), 0.12);
      if (e < wallY - 0.07) col = dusk(vec3(0.36, 0.52, 0.28), 0.06);
    } else if (uView == 3) {
      // Coastal view: distant headland, turquoise sea band, sun/moon water shimmer.
      float landH = 0.015 + 0.045 * smoothstep(-0.35, 0.05, -abs(x - 0.18)) * (0.6 + 0.4 * noise(vec2(x * 10.0, 1.0)));
      if (e < landH && e > -0.01) col = dusk(mix(vec3(0.34, 0.46, 0.52), hz, 0.45 * day), 0.1);
      if (e <= -0.01) {
        float depthK = clamp((-0.01 - e) * 4.5, 0.0, 1.0);
        vec3 sea = mix(mix(vec3(0.32, 0.64, 0.76), uTop, 0.25), vec3(0.14, 0.38, 0.54), depthK);
        float shim = step(0.78, noise(vec2((x - sx) * 24.0, e * 90.0 + uTime * 0.4))) * exp(-abs(x - sx) * 6.0);
        sea = mix(sea, mix(vec3(1.0, 0.94, 0.76), vec3(0.75, 0.85, 1.0), uLights), shim * 0.65);
        col = dusk(sea, 0.18);
      }
    } else if (uView == 4) {
      // Hills view: three misty ridgelines with cypress silhouettes.
      float r1 = 0.11 + 0.045 * sin(x * 2.6 + 0.5) + 0.025 * noise(vec2(x * 5.0, 1.0));
      float r2 = 0.05 + 0.04 * sin(x * 3.8 - 1.1) + 0.02 * noise(vec2(x * 7.0, 3.0));
      float r3 = -0.01 + 0.03 * sin(x * 5.2 + 2.0) + 0.015 * noise(vec2(x * 11.0, 6.0));
      if (e < r1) col = dusk(mix(vec3(0.36, 0.48, 0.56), hz, 0.55 * day), 0.08);
      if (e < r2) col = dusk(mix(vec3(0.3, 0.45, 0.38), hz, 0.32 * day), 0.08);
      if (e < r3) col = dusk(mix(vec3(0.23, 0.38, 0.25), hz, 0.12 * day), 0.06);
    } else {
      // Skyline (0) and generic city (1): stepped towers in haze, mid-rise blocks, foreground trees.
      vec3 farC = mix(uCityCol * 1.2, hz, 0.5 * day + 0.12);
      float farHit = 0.0;
      vec3 farCol = farC;
      for (int i = 0; i < 20; i++) {
        float fi = float(i);
        float cx = -0.22 + 0.46 * (fi + 0.5) / 20.0 + (h1(fi + float(uView) * 5.0) - 0.5) * 0.014;
        float w = 0.01 + h1(fi + 7.0) * 0.016;
        float k = 1.0 - smoothstep(0.0, 0.24, abs(cx - 0.02));
        float h = 0.032 + (0.03 + h1(fi + 13.0) * 0.075) * (0.3 + 0.7 * k);
        float st = h1(fi + 21.0), dx = x - cx, top = h;
        if (st < 0.25 && abs(dx) > w * 0.28) top -= 0.01;
        else if (st < 0.4) top -= (dx / w + 0.5) * 0.014 * sunSide;
        if (st > 0.85 && abs(dx) < 0.0007) top += 0.02;
        if (abs(dx) < w * 0.5 && e < top) {
          farHit = 1.0;
          farCol = farC * (dx * sunSide < -w * 0.12 ? 0.9 : 1.04);
          farCol = mix(farCol, farCol * 1.06, day * step(0.5, fract(e * 260.0)));
          vec2 wc = vec2(dx * 700.0, e * 520.0);
          farCol = mix(farCol, vec3(1.0, 0.84, 0.55), uLights * step(0.86, hash(floor(wc) + fi)) * step(0.4, fract(wc.x)) * step(e, top - 0.004));
        }
      }
      col = mix(col, farCol, farHit);
      if (farHit < 0.5 && e < 0.0) col = farC * 0.95;
      for (int i = 0; i < 14; i++) {
        float fi = float(i);
        float cx = -0.36 + fi * 0.054 + (h1(fi + 31.0) - 0.5) * 0.02;
        float w = 0.032 + h1(fi + 37.0) * 0.03, h = 0.01 + h1(fi + 41.0) * 0.042, dx = x - cx, pc = h1(fi + 43.0);
        vec3 base = pc < 0.3 ? vec3(0.66, 0.36, 0.26) : pc < 0.55 ? vec3(0.86, 0.8, 0.68) : pc < 0.8 ? vec3(0.56, 0.6, 0.66) : vec3(0.52, 0.6, 0.55);
        base = mix(base, hz, 0.28 * day + 0.1);
        if (abs(dx) < w * 0.5 && e < h) {
          vec3 c = base * (dx * sunSide < -w * 0.3 ? 0.78 : 1.0);
          vec2 wc = vec2((dx + w * 0.5) / 0.0055, e / 0.0062);
          float win = step(0.3, fract(wc.x)) * step(fract(wc.x), 0.75) * step(0.3, fract(wc.y)) * step(fract(wc.y), 0.72) * step(e, h - 0.004);
          c = mix(c, mix(base * 0.5, uTop, 0.35), win * day);
          c = dusk(c, 0.15);
          c = mix(c, vec3(1.0, 0.8, 0.48), win * uLights * step(0.62, hash(floor(wc) + fi * 3.0)));
          col = c;
        }
      }
      float sl = 0.075, cell = floor((x + 1.0) / sl), u = fract((x + 1.0) / sl);
      float roof = -0.045 + 0.022 * (1.0 - abs(u * 2.0 - 1.0)) + (h1(cell) - 0.5) * 0.01;
      vec3 iron = mix(mix(vec3(0.66, 0.68, 0.7), vec3(0.7, 0.4, 0.3), step(0.6, h1(cell + 9.0))), hz, 0.1);
      if (e < roof) col = dusk(iron * ((u - 0.5) * sunSide < 0.0 ? 0.82 : 1.0), 0.1);
      if (e < roof - 0.045) col = dusk(vec3(0.26, 0.41, 0.24), 0.05);
    }

    float gl = vUv.x * 0.7 + vUv.y;
    float glint = step(0.92, gl) * step(gl, 1.02) + step(1.07, gl) * step(gl, 1.1);
    col = mix(col, vec3(1.0), glint * (0.09 * day + 0.025));
    if (uRain > 0.5) {
      vec2 r = vUv * vec2(90.0, 7.0);
      r.x += r.y * (0.6 + 2.4 * uWind) / 7.0 * 12.0;
      float colm = floor(r.x);
      r.y += uTime * (2.6 + hash(vec2(colm, 7.0))) + hash(vec2(colm, 1.0)) * 9.0;
      float streak = step(0.82, fract(r.y)) * step(0.62, hash(vec2(colm, floor(r.y)))) * step(abs(fract(r.x) - 0.5), 0.09);
      col = mix(col, mix(col, vec3(0.78, 0.86, 1.0), 0.75), streak);
    }
    if (uSnow > 0.5) {
      vec2 s = vUv * vec2(26.0, 18.0);
      s.y += uTime * 0.25;
      s.x += sin(s.y * 1.7) * 0.3;
      col = mix(col, vec3(1.0), step(length(fract(s) - 0.5), 0.09) * step(0.55, hash(floor(s))));
    }
    gl_FragColor = vec4(col, vId);
  }
`;

/** @param {THREE.Texture | null} [map] */
const baseUniforms = (map = null) => ({
  uHighlight: { value: 0 },
  uLift: { value: 0 },
  uUvRepeat: { value: map !== null ? map.repeat.clone() : new THREE.Vector2(1, 1) },
  uUvOffset: { value: map !== null ? map.offset.clone() : new THREE.Vector2(0, 0) },
});

/**
 * @param {{ map?: THREE.Texture | null, glow?: boolean, leaf?: { pattern?: string } | null, side?: THREE.Side | null }} [opts]
 * @returns {THREE.ShaderMaterial}
 */
export function toonMaterial({ map = null, glow = false, leaf = null, side = null } = {}) {
  /** @type {Record<string, string>} */
  const defines = leaf !== null ? { LEAF: '' } : map !== null ? { HAS_MAP: '' } : {};
  /** @type {Record<string, THREE.IUniform>} */
  const uniforms = {
    ...LIGHT,
    ...LOOK,
    ...baseUniforms(map),
    uEmit: { value: new THREE.Color(0, 0, 0) },
    tMap: { value: map },
  };
  if (leaf !== null) uniforms['uPat'] = { value: new THREE.Color(leaf.pattern ?? '#000000') };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    defines,
    vertexShader: VERT,
    fragmentShader: TOON_FRAG,
    vertexColors: true,
    side: side ?? (map !== null ? THREE.DoubleSide : THREE.FrontSide),
  });
  mat.userData['glow'] = glow;
  return mat;
}

/**
 * @param {{ map?: THREE.Texture | null, color?: string }} [opts]
 * @returns {THREE.ShaderMaterial}
 */
export function emissiveMaterial({ map = null, color = '#ffffff' } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...baseUniforms(map),
      uColor: { value: new THREE.Color(color) },
      tMap: { value: map },
    },
    defines: map !== null ? { HAS_MAP: '' } : {},
    vertexShader: VERT,
    fragmentShader: EMISSIVE_FRAG,
    vertexColors: true,
  });
}

/**
 * @param {{ view?: keyof typeof SKY_VIEWS, skyTex?: THREE.Texture | null }} [opts]
 * @returns {THREE.ShaderMaterial}
 */
export function skyMaterial({ view, skyTex = null } = {}) {
  /** @type {Record<string, THREE.IUniform>} */
  const uniforms = { ...SKY, ...baseUniforms(skyTex) };
  if (view !== undefined) uniforms['uView'] = { value: SKY_VIEWS[view] };
  if (skyTex !== null) uniforms['tSkyImg'] = { value: skyTex };
  return new THREE.ShaderMaterial({
    uniforms,
    defines: skyTex !== null ? { HAS_SKY_IMG: '' } : {},
    vertexShader: VERT,
    fragmentShader: SKY_FRAG,
    vertexColors: true,
  });
}

/**
 * Contact shadow material: multiplies floor colour without touching alpha surface IDs.
 * @param {THREE.Texture} map
 * @returns {THREE.ShaderMaterial}
 */
export function shadowMaterial(map) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...baseUniforms(map),
      tMap: { value: map },
      uStrength: { value: 1 },
    },
    vertexShader: VERT,
    fragmentShader: SHADOW_FRAG,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.SrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
}
