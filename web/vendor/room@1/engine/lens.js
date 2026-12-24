// Lenses: how a view direction lands on the screen, and back again (shared between JS picking and GLSL).
//   0 normal   rectilinear: straight lines stay straight
//   1 fisheye  stereographic: shapes stay true
//   2 wide     Pannini: verticals stay straight, horizontals curve

/** @typedef {{ mode: 0 | 1 | 2, fov: number, d: number, min: number, max: number }} LensSpec */

const D2R = Math.PI / 180;

/** @type {Record<'normal' | 'wide' | 'fisheye', LensSpec>} */
export const LENSES = {
  normal: { mode: 0, fov: 78, d: 0, min: 50, max: 110 },
  wide: { mode: 2, fov: 108, d: 0.7, min: 70, max: 150 },
  fisheye: { mode: 1, fov: 128, d: 0, min: 80, max: 170 },
};

/**
 * Half screen width and height in lens coordinates (`fov` spans the longer side).
 * @param {LensSpec} lens
 * @param {number} aspect
 * @returns {[number, number]}
 */
export function halfExtents(lens, aspect) {
  const a = (lens.fov / 2) * D2R;
  if (aspect >= 1) {
    const x =
      lens.mode === 0
        ? Math.tan(a)
        : lens.mode === 1
          ? 2 * Math.tan(a / 2)
          : ((lens.d + 1) / (lens.d + Math.cos(a))) * Math.sin(a);
    return [x, x / aspect];
  }
  const y = lens.mode === 1 ? 2 * Math.tan(a / 2) : Math.tan(a);
  return [y * aspect, y];
}

/**
 * Screen point (-1..1) -> unit view direction.
 * @param {LensSpec} lens
 * @param {[number, number]} half
 * @param {number} sx
 * @param {number} sy
 * @returns {[number, number, number]}
 */
export function screenToView(lens, half, sx, sy) {
  const px = sx * half[0];
  const py = sy * half[1];
  if (lens.mode === 1) {
    const s = (px * px + py * py) / 4;
    return [px / (1 + s), py / (1 + s), -(1 - s) / (1 + s)];
  }
  if (lens.mode === 2) {
    const d = lens.d;
    const k = (px * px) / ((d + 1) * (d + 1));
    const disc = k * k * d * d - (k + 1) * (k * d * d - 1);
    const clon = (-k * d + Math.sqrt(Math.max(disc, 0))) / (k + 1);
    const S = (d + 1) / (d + clon);
    const lon = Math.atan2(px, S * clon);
    const lat = Math.atan2(py, S);
    return [Math.cos(lat) * Math.sin(lon), Math.sin(lat), -Math.cos(lat) * Math.cos(lon)];
  }
  const n = Math.hypot(px, py, 1);
  return [px / n, py / n, -1 / n];
}

/**
 * View direction -> screen point (-1..1), or null when behind the lens.
 * @param {LensSpec} lens
 * @param {[number, number]} half
 * @param {[number, number, number]} dir
 * @returns {[number, number] | null}
 */
export function viewToScreen(lens, half, [x, y, z]) {
  const n = Math.hypot(x, y, z);
  if (n <= 1e-9) return null;
  const f = -z / n;
  if (lens.mode === 0) {
    if (f <= 0.02) return null;
    return [x / n / f / half[0], y / n / f / half[1]];
  }
  if (lens.mode === 1) {
    if (f <= -0.8) return null;
    return [(2 * x) / n / (1 + f) / half[0], (2 * y) / n / (1 + f) / half[1]];
  }
  const lon = Math.atan2(x, -z);
  const lat = Math.atan2(y, Math.hypot(x, z));
  const c = Math.cos(lon);
  if (lens.d + c <= 0.08) return null;
  const S = (lens.d + 1) / (lens.d + c);
  return [(S * Math.sin(lon)) / half[0], (S * Math.tan(lat)) / half[1]];
}

/**
 * Angle (degrees) left/right of centre at a screen point on the horizon line.
 * @param {LensSpec} lens
 * @param {[number, number]} half
 * @param {number} sx
 * @returns {number}
 */
export function screenYaw(lens, half, sx) {
  const [x, , z] = screenToView(lens, half, sx, 0);
  return Math.atan2(x, -z) / D2R;
}

export const LENS_GLSL = /* glsl */ `
  uniform int uMode;
  uniform vec2 uHalf;
  uniform float uD;
  vec3 viewRay(vec2 s) {
    vec2 p = s * uHalf;
    if (uMode == 1) {
      float q = dot(p, p) * 0.25;
      return vec3(p, -(1.0 - q)) / (1.0 + q);
    }
    if (uMode == 2) {
      float d = uD, k = p.x * p.x / ((d + 1.0) * (d + 1.0));
      float disc = k * k * d * d - (k + 1.0) * (k * d * d - 1.0);
      float clon = (-k * d + sqrt(max(disc, 0.0))) / (k + 1.0);
      float S = (d + 1.0) / (d + clon);
      float lon = atan(p.x, S * clon), lat = atan(p.y, S);
      return vec3(cos(lat) * sin(lon), sin(lat), -cos(lat) * cos(lon));
    }
    return normalize(vec3(p, -1.0));
  }
`;
