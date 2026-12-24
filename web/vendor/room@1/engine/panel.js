// Panel chassis, multi-room navigation bar, door "Unlocking…" transition curtain,
// and accessible fallback overlays. White-labelled, keyboard-friendly, and mobile-first.

import { clearCrashState } from './budget.js';
import { loadPanelApp } from './registry.js';
import { isSafeImagePath, safeHref } from './sanitize.js';
import { storeKey } from './site.js';

/**
 * @typedef {{
 *   grip: HTMLDivElement,
 *   band: HTMLElement,
 *   where: HTMLSpanElement,
 *   title: HTMLHeadingElement,
 *   closeBtn: HTMLButtonElement,
 *   body: HTMLDivElement,
 *   status: HTMLParagraphElement,
 *   onClose: (() => void) | null,
 * }} PanelChassis
 */

const LOUD_LEVELS = ['quiet', 'middle', 'loud'];
const KEY_LOUD = storeKey('loud');
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';
const TEXT_INPUT_SELECTOR =
  'textarea, input:not([type=radio], [type=checkbox], [type=button], [type=submit], [type=reset], [type=range], [type=color], [type=file], [type=image])';
const SHEET_MQ = '(max-width: 720px), (orientation: portrait) and (max-width: 900px)';

/** @type {WeakMap<HTMLElement, PanelChassis>} */
const chassisMap = new WeakMap();

/** @type {{ entry: { o: RoomObject, tag?: HTMLButtonElement } | null, unmount: (() => void) | null, openSeq: number }} */
const state = {
  entry: null,
  unmount: null,
  openSeq: 0,
};

/** @returns {string} */
export function loudness() {
  const search = typeof globalThis.location !== 'undefined' ? globalThis.location.search : '';
  let val = new URLSearchParams(search).get('loud');
  if (val === null || val === '') {
    try {
      val = globalThis.localStorage.getItem(KEY_LOUD);
    } catch {
      val = null;
    }
  }
  return val !== null && LOUD_LEVELS.includes(val) ? val : 'middle';
}

/**
 * Picks a visual skin name for an object.
 * @param {RoomObject | undefined} o
 */
export function skinFor(o) {
  if (!o) return 'default';
  if (typeof o.skin === 'string' && o.skin !== '') return o.skin;
  if (typeof o.panel?.skin === 'string' && o.panel.skin !== '') return o.panel.skin;
  if (o.panelApp === 'showcase' || o.showcase !== undefined) return 'showcase';
  if (o.kind === 'window') return 'window';
  if (o.kind === 'bookcase') return 'reading';
  if (o.kind === 'moodboard' || o.kind === 'galleryWall') return 'gallery';
  if (o.kind === 'plinth') return 'showcase';
  return 'default';
}

/**
 * Checks whether a link URL uses an allowlisted safe scheme (no protocol-relative `//`, `/\`,
 * control characters, embedded credentials, or `javascript:`/`data:`).
 * @param {string} url
 */
function isSafeHref(url) {
  return safeHref(url) !== null;
}

/**
 * Phones: lifts the bottom sheet above the virtual keyboard when typing into a text field.
 * @param {HTMLElement} el
 */
function attachKeyboardLift(el) {
  const vv = window.visualViewport;
  if (!vv) return;
  let held = false;
  let waitTimer = 0;

  const lift = () => {
    if (held) return;
    const active = document.activeElement;
    const isField =
      active instanceof HTMLElement && el.contains(active) && active.matches(TEXT_INPUT_SELECTOR);
    const kb = isField ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
    const typing = isField && kb > 80;
    el.style.setProperty('--kb', `${kb}px`);
    el.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
    el.classList.toggle('typing', typing);
  };

  const release = () => {
    window.clearTimeout(waitTimer);
    if (held) {
      held = false;
      lift();
    }
  };

  el.addEventListener(
    'pointerdown',
    () => {
      held = true;
      window.clearTimeout(waitTimer);
    },
    true,
  );
  el.addEventListener(
    'pointerup',
    () => {
      window.clearTimeout(waitTimer);
      waitTimer = window.setTimeout(release, 400);
    },
    true,
  );
  el.addEventListener('pointercancel', release, true);
  el.addEventListener('click', () => window.setTimeout(release, 0), true);
  vv.addEventListener('resize', lift);
  vv.addEventListener('scroll', lift);
  el.addEventListener('focusin', lift);
  el.addEventListener('focusout', () => window.setTimeout(lift, 60));
}

/**
 * Phones: drag the grip or header band down >= 80 px to dismiss the bottom sheet.
 * @param {HTMLElement} el
 * @param {PanelChassis} c
 */
function attachDragToClose(el, c) {
  /** @type {number | null} */
  let y0 = null;
  let dy = 0;

  /** @param {PointerEvent} e */
  const onDown = e => {
    const target = e.target;
    if (target instanceof Element && target.closest('.panel-close')) return;
    if (!window.matchMedia(SHEET_MQ).matches) return;
    y0 = e.clientY;
    dy = 0;
    if (e.currentTarget instanceof Element) {
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    el.classList.add('dragging');
  };

  /** @param {PointerEvent} e */
  const onMove = e => {
    if (y0 === null) return;
    dy = Math.max(0, e.clientY - y0);
    el.style.transform = `translateY(${dy}px)`;
  };

  const onUp = () => {
    if (y0 === null) return;
    y0 = null;
    el.classList.remove('dragging');
    el.style.transform = '';
    if (dy >= 80) c.onClose?.();
    dy = 0;
  };

  for (const node of [c.grip, c.band]) {
    node.addEventListener('pointerdown', onDown);
    node.addEventListener('pointermove', onMove);
    node.addEventListener('pointerup', onUp);
    node.addEventListener('pointercancel', onUp);
  }
}

/**
 * Builds the reusable panel chassis inside `#panel` once.
 * @param {HTMLElement} el
 * @returns {PanelChassis}
 */
function ensureChassis(el) {
  const existing = chassisMap.get(el);
  if (existing !== undefined) return existing;

  const existingBody = el.querySelector('.panel-body');
  const body =
    existingBody instanceof HTMLDivElement
      ? existingBody
      : Object.assign(document.createElement('div'), { className: 'panel-body' });

  el.querySelector('.close')?.setAttribute('hidden', '');

  const grip = Object.assign(document.createElement('div'), { className: 'panel-grip' });
  grip.setAttribute('aria-hidden', 'true');

  const band = document.createElement('header');
  band.className = 'panel-band';

  const where = Object.assign(document.createElement('span'), { className: 'panel-where' });
  const title = Object.assign(document.createElement('h2'), { id: 'panel-title', tabIndex: -1 });
  const closeBtn = Object.assign(document.createElement('button'), {
    className: 'panel-close',
    type: 'button',
    textContent: '×',
  });
  closeBtn.setAttribute('aria-label', 'Close panel');
  band.append(where, title, closeBtn);

  const status = Object.assign(document.createElement('p'), { className: 'panel-status sr-only' });
  status.setAttribute('role', 'status');

  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'false');
  el.setAttribute('aria-labelledby', 'panel-title');
  el.removeAttribute('aria-live');
  el.prepend(grip, band);
  el.append(status);
  if (body.parentNode === null) el.insertBefore(body, status);

  /** @type {PanelChassis} */
  const c = { grip, band, where, title, closeBtn, body, status, onClose: null };
  chassisMap.set(el, c);

  closeBtn.addEventListener('click', () => c.onClose?.());
  attachDragToClose(el, c);
  attachKeyboardLift(el);

  el.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || !el.classList.contains('open')) return;
    const focusables = [...el.querySelectorAll(FOCUSABLE)].filter(
      n => n instanceof HTMLElement && (n.offsetParent !== null || n === document.activeElement),
    );
    if (focusables.length === 0) {
      e.preventDefault();
      return;
    }
    const first = focusables[0];
    const last = focusables.at(-1);
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === c.title) && last instanceof HTMLElement) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last && first instanceof HTMLElement) {
      e.preventDefault();
      first.focus();
    } else if (!el.contains(active) && first instanceof HTMLElement) {
      e.preventDefault();
      first.focus();
    }
  });

  return c;
}

/**
 * Renders declarative `PanelData` safely using DOM nodes (no untrusted HTML injection).
 * @param {HTMLElement} body
 * @param {PanelData} data
 */
function renderPanelData(body, data) {
  body.replaceChildren();
  const safeImg = isSafeImagePath(data.image);
  if (safeImg !== null) {
    const figure = document.createElement('figure');
    figure.className = 'panel-figure';
    const img = document.createElement('img');
    img.src = safeImg;
    img.alt = data.imageAlt ?? data.title ?? '';
    img.loading = 'lazy';
    figure.append(img);
    body.append(figure);
  }
  if (typeof data.lede === 'string' && data.lede !== '') {
    const p = document.createElement('p');
    p.className = 'lede';
    p.textContent = data.lede;
    body.append(p);
  }
  const paragraphs = Array.isArray(data.body)
    ? data.body
    : typeof data.body === 'string' && data.body !== ''
      ? data.body.split(/\n{2,}/)
      : [];
  for (const text of paragraphs) {
    const p = document.createElement('p');
    p.textContent = text;
    body.append(p);
  }
  if (Array.isArray(data.links) && data.links.length > 0) {
    const nav = document.createElement('div');
    nav.className = 'links';
    for (const link of data.links) {
      if (!isSafeHref(link.url)) continue;
      const a = document.createElement('a');
      a.className = 'link-btn';
      a.href = link.url;
      a.textContent = link.label;
      if (/^https?:\/\//.test(link.url)) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      nav.append(a);
    }
    if (nav.childElementCount > 0) body.append(nav);
  }
}

/**
 * Unmounts any currently mounted panel app cleanly.
 */
export function unmountPanelApp() {
  if (state.unmount !== null) {
    try {
      state.unmount();
    } catch {
      // Never block closing on panel-app cleanup errors.
    }
    state.unmount = null;
  }
}

/**
 * Returns the first non-empty string in `values`.
 * @param {...(string | undefined)} values
 */
function firstText(...values) {
  for (const v of values) {
    if (typeof v === 'string' && v.trim() !== '') return v;
  }
  return '';
}

/**
 * Resolves an embedded or pinned `room-app@1` or `room-microapp@1` spec from `obj.app`.
 * @param {RoomObject | undefined} obj
 * @returns {RoomAppSpec | RoomMicroAppSpec | null}
 */
function resolveObjectAppSpec(obj) {
  const raw = obj?.app;
  if (raw === undefined || typeof raw !== 'object') return null;
  if ('schema' in raw) return raw;
  const embedded = raw.blueprint ?? raw.snapshot;
  if (embedded !== undefined && embedded.schema !== 'ballistic-game@1') return embedded;
  return null;
}

/**
 * Opens the side panel / bottom sheet for an interactive room object, mounting either a lazy
 * `panelApp` (e.g. `showcase`), a declarative `room-app@1`, or `PanelData`.
 * @param {{
 *   entry?: (import('./checks.js').BuiltEntry & { tag?: HTMLButtonElement }) | null,
 *   room: RoomData,
 *   label?: string,
 *   where?: string,
 *   panel?: PanelData | null,
 *   hooks?: RoomHooks,
 *   onClose: () => void,
 * }} opts
 */
export async function openPanel({
  entry = null,
  room,
  label = '',
  where = '',
  panel = null,
  hooks,
  onClose,
}) {
  const el = document.getElementById('panel');
  if (!(el instanceof HTMLElement)) return;
  const seq = ++state.openSeq;

  unmountPanelApp();
  const c = ensureChassis(el);
  c.onClose = onClose;
  state.entry = entry;

  const obj = entry?.o;
  const data = panel ?? obj?.panel ?? null;
  el.dataset['skin'] = skinFor(obj);
  el.dataset['loud'] = loudness();

  const heading = firstText(
    data?.title,
    obj?.showcase?.title,
    label,
    obj?.label,
    obj?.id,
    'Details',
  );
  const kicker = firstText(
    data?.kicker,
    obj?.showcase?.kicker,
    where,
    room.title,
    room.site?.roomName,
  );
  c.where.textContent = kicker;
  c.where.hidden = kicker === '';
  c.title.textContent = heading;

  const objectAppSpec = resolveObjectAppSpec(obj);
  const panelAppName = obj?.panelApp ?? (obj?.showcase !== undefined ? 'showcase' : undefined);
  if (
    (objectAppSpec !== null || (typeof panelAppName === 'string' && panelAppName !== '')) &&
    entry !== null
  ) {
    c.body.replaceChildren();
    const loading = document.createElement('p');
    loading.className = 'lede';
    loading.textContent = 'Loading…';
    c.body.append(loading);
  } else if (data !== null) {
    renderPanelData(c.body, data);
  } else {
    c.body.replaceChildren();
    const p = document.createElement('p');
    p.className = 'lede';
    p.textContent = heading;
    c.body.append(p);
  }

  c.body.scrollTop = 0;
  el.scrollTop = 0;
  el.classList.add('open');
  el.setAttribute('aria-hidden', 'false');
  document.body.classList.add('panel-open');
  c.title.focus({ preventScroll: true });
  c.status.textContent = '';
  window.setTimeout(() => {
    if (state.openSeq === seq) c.status.textContent = `Opened ${heading}`;
  }, 60);

  if (objectAppSpec !== null && entry !== null) {
    if (objectAppSpec.schema === 'room-microapp@1') {
      const { mountSandboxedMicroApp } = await import('./sandbox-host.js');
      if (state.openSeq !== seq) return;
      c.body.replaceChildren();
      state.unmount = mountSandboxedMicroApp(c.body, objectAppSpec, {
        room,
        objectId: entry.o.id,
      });
      return;
    }
    const { mountLiquidApp } = await import('./liquid-app.js');
    if (state.openSeq !== seq) return;
    c.body.replaceChildren();
    state.unmount = mountLiquidApp(c.body, objectAppSpec, {
      room,
      ...(hooks !== undefined ? { hooks } : {}),
    });
    return;
  }

  if (typeof panelAppName === 'string' && panelAppName !== '' && entry !== null) {
    const app = await loadPanelApp(panelAppName, room);
    if (state.openSeq !== seq) return;
    if (app !== null) {
      c.body.replaceChildren();
      const mode = window.matchMedia(SHEET_MQ).matches ? 'mobile' : 'desktop';
      const cleanup = app.mount(c.body, {
        entry,
        close: onClose,
        mode,
        room,
        ...(hooks !== undefined ? { hooks } : {}),
      });
      if (typeof cleanup === 'function') state.unmount = cleanup;
    } else if (data !== null) {
      renderPanelData(c.body, data);
    } else {
      c.body.replaceChildren();
      const fallback = document.createElement('p');
      fallback.textContent = obj?.showcase?.lede ?? heading;
      c.body.append(fallback);
    }
  }
}

/**
 * Closes the panel and restores focus to the opened object's label when appropriate.
 */
export function closePanel() {
  state.openSeq++;
  unmountPanelApp();
  const el = document.getElementById('panel');
  if (!(el instanceof HTMLElement)) return;
  const c = chassisMap.get(el);
  const hadFocus = el.contains(document.activeElement);
  el.classList.remove('open');
  el.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('panel-open');
  el.style.transform = '';
  if (c !== undefined) c.status.textContent = '';
  const tag = state.entry?.tag;
  state.entry = null;
  if (
    (hadFocus || document.activeElement === document.body) &&
    tag !== undefined &&
    tag.hidden !== true
  ) {
    tag.focus({ preventScroll: true });
  }
}

/**
 * Ensures and returns the full-screen `"Unlocking…"` door transition curtain.
 * @returns {{ root: HTMLDivElement, label: HTMLParagraphElement, bar: HTMLDivElement }}
 */
function ensureDoorOverlay() {
  const existing = document.getElementById('doorTransition');
  if (existing instanceof HTMLDivElement) {
    const label = existing.querySelector('.door-label');
    const bar = existing.querySelector('.door-progress-fill');
    if (label instanceof HTMLParagraphElement && bar instanceof HTMLDivElement) {
      return { root: existing, label, bar };
    }
  }
  const root = document.createElement('div');
  root.id = 'doorTransition';
  root.className = 'door-transition';
  root.setAttribute('aria-hidden', 'true');

  const card = document.createElement('div');
  card.className = 'door-card';

  const label = document.createElement('p');
  label.className = 'door-label';
  label.setAttribute('role', 'status');
  label.setAttribute('aria-live', 'polite');

  const track = document.createElement('div');
  track.className = 'door-progress';
  const bar = document.createElement('div');
  bar.className = 'door-progress-fill';
  track.append(bar);

  card.append(label, track);
  root.append(card);
  document.body.append(root);
  return { root, label, bar };
}

/**
 * Shows the `"Unlocking…"` overlay during a multi-room transition.
 * @param {string} text
 */
export function showDoorTransition(text) {
  const { root, label, bar } = ensureDoorOverlay();
  label.textContent = text;
  bar.style.transform = 'scaleX(0.12)';
  root.classList.add('open');
  root.setAttribute('aria-hidden', 'false');
}

/**
 * Updates progress (`0..1`) on the `"Unlocking…"` bar.
 * @param {number} frac
 */
export function updateDoorProgress(frac) {
  const root = document.getElementById('doorTransition');
  const bar = root?.querySelector('.door-progress-fill');
  if (bar instanceof HTMLDivElement) {
    const clamped = Math.max(0.08, Math.min(1, frac));
    bar.style.transform = `scaleX(${clamped})`;
  }
}

/** Hides the `"Unlocking…"` overlay after the destination room is mounted and ready. */
export function hideDoorTransition() {
  const root = document.getElementById('doorTransition');
  if (!(root instanceof HTMLElement)) return;
  root.classList.remove('open');
  root.setAttribute('aria-hidden', 'true');
}

/**
 * Renders the multi-room breadcrumb / quick-switcher bar when a manifest lists 2+ rooms.
 * Hidden automatically for single-room sites.
 * @param {RoomManifest | null} manifest
 * @param {string} currentId
 * @param {(slug: string) => void} onSelect
 */
export function renderRoomNav(manifest, currentId, onSelect) {
  let nav = document.getElementById('roomNav');
  if (!manifest || manifest.rooms.length <= 1) {
    if (nav instanceof HTMLElement) nav.hidden = true;
    return;
  }
  if (!(nav instanceof HTMLElement)) {
    nav = document.createElement('nav');
    nav.id = 'roomNav';
    nav.className = 'room-nav';
    nav.setAttribute('aria-label', 'Rooms');
    const topHud = document.querySelector('.hud-top');
    if (topHud instanceof HTMLElement) topHud.prepend(nav);
    else document.body.append(nav);
  }
  nav.hidden = false;
  nav.replaceChildren();
  for (const room of manifest.rooms) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pill room-nav-btn';
    btn.textContent = room.title;
    const isCurrent = room.id === currentId;
    btn.setAttribute('aria-current', isCurrent ? 'page' : 'false');
    btn.disabled = isCurrent;
    btn.addEventListener('click', () => onSelect(room.id));
    nav.append(btn);
  }
}

/**
 * Renders an accessible non-WebGL / memory-failure fallback notice with optional retry button.
 * @param {'webgl' | 'memory' | 'error'} reason
 * @param {string} message
 */
export function showBootFallback(reason, message) {
  let el = document.getElementById('bootFallback');
  if (!(el instanceof HTMLElement)) {
    el = document.createElement('div');
    el.id = 'bootFallback';
    el.className = 'boot-fallback';
    el.setAttribute('role', 'alert');
    document.body.append(el);
  }
  el.replaceChildren();

  const card = document.createElement('div');
  card.className = 'boot-fallback-card';

  const h = document.createElement('h2');
  h.textContent =
    reason === 'webgl'
      ? '3D view unavailable'
      : reason === 'memory'
        ? 'Low device memory'
        : 'Could not load room';

  const p = document.createElement('p');
  p.textContent =
    reason === 'webgl'
      ? 'This browser does not have WebGL enabled, so the 3D room cannot open here.'
      : reason === 'memory'
        ? 'The previous visit ran out of memory on this device. Tap Try again to reload cleanly.'
        : message !== ''
          ? message
          : 'Something went wrong while loading this room.';

  card.append(h, p);

  // Render an accessible 2D portfolio directory when WebGL is unavailable so visitors
  // can still read every room hotspot, bio, and link on restricted devices.
  if (reason === 'webgl' && typeof window !== 'undefined') {
    const roomData = window.ROOM;
    const objs = Array.isArray(roomData?.objects) ? roomData.objects : [];
    const list = document.createElement('div');
    list.className = 'boot-fallback-dir';
    for (const obj of objs) {
      const panel = obj.panel;
      const title =
        typeof panel?.title === 'string' && panel.title !== ''
          ? panel.title
          : typeof obj.label === 'string'
            ? obj.label
            : '';
      if (title === '') continue;
      const item = document.createElement('section');
      item.className = 'boot-fallback-item';
      const ih = document.createElement('h3');
      ih.textContent = title;
      item.append(ih);
      if (typeof panel?.lede === 'string' && panel.lede !== '') {
        const ip = document.createElement('p');
        ip.textContent = panel.lede;
        item.append(ip);
      }
      if (Array.isArray(panel?.links)) {
        for (const l of panel.links) {
          const href = typeof l.url === 'string' ? l.url : '';
          const label = typeof l.label === 'string' ? l.label : href;
          if (!/^https?:\/\/|^mailto:|^\.\//i.test(href)) continue;
          const a = document.createElement('a');
          a.className = 'link-btn';
          a.href = href;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = label;
          item.append(a);
        }
      }
      list.append(item);
    }
    if (list.childElementCount > 0) card.append(list);
  }

  if (reason === 'memory' || reason === 'error') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'link-btn';
    btn.textContent = 'Try again';
    btn.addEventListener('click', () => {
      if (reason === 'memory') clearCrashState();
      window.location.reload();
    });
    card.append(btn);
  }

  el.append(card);
}
