// Public Part API (`room/api.js`): the ONLY module a part in `parts/` imports.
// Versioned contract isolating parts from engine internals.

import * as THREE from 'three';

export { THREE };
export { arrangeRow, hangRow, scoreRow, stackCircles } from './arrange.js';
export { artTexture, sharpenTexture, softenTexture, smallVariantUrl } from './art-loader.js';
export {
  BOOK_DECOR_META,
  globeTexture,
  miniPhotoTexture,
  placeBookDecor,
  placeReadingGlasses,
} from './book-decor.js';
export {
  BOOK_GENRES,
  buildBookAtlasMeshes,
  drawSpine,
  friezeTexture,
  placeClosedBook,
  placeMagazineFiles,
  placeShelfCard,
  planBookRun,
  shelfCardTexture,
  solveLean,
} from './books.js';
export { budget, capPx, fit, sharpPx } from './budget.js';
export { onDispose } from './build-state.js';
export {
  decalTexture,
  deskPadTexture,
  keyboardTexture,
  mugGlazeTexture,
  stoneTexture,
  tuftTexture,
  woodTexture,
} from './decals.js';
export {
  bezier,
  curvedPanel,
  curvedStrip,
  cushionBox,
  disc,
  extrude,
  filletPath,
  flute,
  grainUVs,
  lathe,
  pillowGeo,
  roundedBox,
  roundRect,
  scoopShell,
  smoothProfile,
  taperBox,
  tubeGeometry,
} from './geom.js';
export { buildPlant, distributeAzimuths } from './plants.js';
export { registerGame, registerPanelApp, registerPart, registerSurfaceApp } from './registry.js';
export { siteAssetUrl } from './rooms.js';
export { safeCollectionFile, safeHref, sanitizeText } from './sanitize.js';
export { lowerTrimDepth, TRIMS_FOR, wallFrame, wallSpan } from './shell-math.js';
export { storeKey } from './site.js';
export {
  BOOKS,
  ENAMEL,
  FABRIC,
  FLORA,
  FRAME,
  GLAZE,
  GREEN,
  MAT,
  METAL,
  P,
  PATTERN,
  PELMET,
  SPINES,
  STONE,
  WOOD,
  rng,
  woodGrain,
} from './style.js';
export { drawLater, makeCanvas, paintSized, regrow, release, used } from './texmem.js';
export {
  MAX_LAMPS,
  SKY,
  SKY_VIEWS,
  WINDOW_BARS,
  emissiveMaterial,
  shadowMaterial,
  skyMaterial,
  toonMaterial,
} from './toon.js';

/**
 * Lazy-imports the cel-shaded binary `.glb` loader only when a room actually places a `glb` part.
 * @param {string} url
 * @param {{ w?: number, h?: number, d?: number, stretch?: boolean, groupId?: number, startPart?: number }} [opts]
 */
export async function loadGlb(url, opts = {}) {
  const mod = await import('./glb-loader.js');
  return await mod.loadGlb(url, opts);
}
