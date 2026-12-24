// Interior-design Showcase panel app (`panelApp: "showcase"`):
// image carousel, before/after compare slider, clickable material swatches copying hex,
// project specs <dl>, design notes, and full-screen floorplan lightbox.

import { P, registerPanelApp, registerPart } from 'room/api.js';

export const meta = { freestanding: false };

/**
 * Fallback 3D plaque builder if an object sets `kind: "showcase"` directly.
 * @param {import('../../engine/build.js').PartKit} k
 * @param {RoomObject} o
 */
export function build(k, o) {
  const w = o.w ?? 0.6;
  const h = o.h ?? 0.8;
  k.rounded(w, h, 0.032, 0.008, {
    color: o.frameColor ?? P.walnut,
    grain: true,
    pos: [0, h / 2, 0.016],
    part: 'frame',
  });
  k.box(w - 0.06, h - 0.06, 0.01, {
    color: P.cream,
    pos: [0, h / 2, 0.034],
    part: 'mat',
  });
}

/**
 * Builds the interactive showcase DOM inside a panel body and returns a cleanup callback.
 * @param {HTMLElement} container
 * @param {{ entry: { o: RoomObject }, close: () => void, mode: 'desktop' | 'mobile' }} ctx
 * @returns {() => void}
 */
export function mount(container, { entry, close }) {
  const data = entry.o.showcase;
  const root = document.createElement('div');
  root.className = 'showcase';

  if (data === undefined) {
    const empty = document.createElement('p');
    empty.className = 'lede';
    empty.textContent = entry.o.label ?? entry.o.id;
    root.append(empty);
    container.append(root);
    return () => {};
  }

  /** @type {(() => void)[]} */
  const cleanups = [];

  if (typeof data.lede === 'string' && data.lede !== '') {
    const lede = document.createElement('p');
    lede.className = 'lede';
    lede.textContent = data.lede;
    root.append(lede);
  }

  // 1. Image gallery + optional before/after compare slider.
  const images = Array.isArray(data.images) ? data.images : [];
  let slideIdx = 0;
  /** @type {HTMLDivElement | null} */
  let stageBox = null;
  /** @type {HTMLParagraphElement | null} */
  let captionEl = null;
  /** @type {HTMLSpanElement | null} */
  let counterEl = null;

  const renderSlide = () => {
    if (stageBox === null) return;
    const item = images[slideIdx];
    stageBox.replaceChildren();
    if (!item) return;

    if (typeof item.before === 'string' && item.before !== '') {
      const wrap = document.createElement('div');
      wrap.className = 'showcase-compare';

      const afterImg = document.createElement('img');
      afterImg.src = item.src;
      afterImg.alt = item.alt;

      const beforeWrap = document.createElement('div');
      beforeWrap.className = 'showcase-before-wrap';
      beforeWrap.style.width = '50%';

      const beforeImg = document.createElement('img');
      beforeImg.src = item.before;
      beforeImg.alt = `Before: ${item.alt}`;
      beforeWrap.append(beforeImg);

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = '5';
      slider.max = '95';
      slider.value = '50';
      slider.className = 'showcase-compare-range';
      slider.setAttribute('aria-label', 'Before and after comparison');
      slider.addEventListener('input', () => {
        beforeWrap.style.width = `${slider.value}%`;
      });

      wrap.append(afterImg, beforeWrap, slider);
      stageBox.append(wrap);
    } else {
      const img = document.createElement('img');
      img.src = item.src;
      img.alt = item.alt;
      stageBox.append(img);
    }

    if (captionEl !== null) {
      captionEl.textContent = item.caption ?? item.alt;
      captionEl.hidden = captionEl.textContent === '';
    }
    if (counterEl !== null) {
      counterEl.textContent = `${slideIdx + 1} / ${images.length}`;
    }
  };

  if (images.length > 0) {
    const gallery = document.createElement('section');
    gallery.className = 'showcase-gallery';

    stageBox = document.createElement('div');
    stageBox.className = 'showcase-stage';
    gallery.append(stageBox);

    captionEl = document.createElement('p');
    captionEl.className = 'showcase-caption';
    gallery.append(captionEl);

    if (images.length > 1) {
      const nav = document.createElement('div');
      nav.className = 'showcase-nav';

      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.textContent = '← Prev';
      prevBtn.setAttribute('aria-label', 'Previous image');
      prevBtn.addEventListener('click', () => {
        slideIdx = (slideIdx - 1 + images.length) % images.length;
        renderSlide();
      });

      counterEl = document.createElement('span');
      counterEl.className = 'showcase-counter';

      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.textContent = 'Next →';
      nextBtn.setAttribute('aria-label', 'Next image');
      nextBtn.addEventListener('click', () => {
        slideIdx = (slideIdx + 1) % images.length;
        renderSlide();
      });

      nav.append(prevBtn, counterEl, nextBtn);
      gallery.append(nav);
    }

    renderSlide();
    root.append(gallery);
  }

  // 2. Material palette swatches (click copies hex colour).
  const swatches = Array.isArray(data.swatches) ? data.swatches : [];
  if (swatches.length > 0) {
    const section = document.createElement('section');
    const h = document.createElement('h3');
    h.textContent = 'Material Palette';
    const list = document.createElement('div');
    list.className = 'showcase-swatches';
    const status = document.createElement('p');
    status.className = 'showcase-caption';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');

    for (const sw of swatches) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'showcase-swatch';
      btn.title = `Copy ${sw.color}`;

      const chip = document.createElement('span');
      chip.className = 'showcase-swatch-chip';
      chip.style.backgroundColor = sw.color;

      const label = document.createElement('span');
      label.textContent =
        typeof sw.finish === 'string' && sw.finish !== ''
          ? `${sw.name} · ${sw.finish}`
          : `${sw.name} (${sw.color})`;

      btn.append(chip, label);
      btn.addEventListener('click', () => {
        if (typeof globalThis.navigator !== 'undefined') {
          const clip = /** @type {{ writeText?: (text: string) => Promise<void> } | undefined} */ (
            globalThis.navigator.clipboard
          );
          if (typeof clip?.writeText === 'function') {
            void clip.writeText(sw.color).catch(() => {});
          }
        }
        status.textContent = `Copied ${sw.name} (${sw.color})`;
      });
      list.append(btn);
    }

    section.append(h, list, status);
    root.append(section);
  }

  // 3. Project specs table (<dl>).
  const specs = Array.isArray(data.specs) ? data.specs : [];
  if (specs.length > 0) {
    const section = document.createElement('section');
    const h = document.createElement('h3');
    h.textContent = 'Specifications';
    const dl = document.createElement('dl');
    dl.className = 'showcase-specs';
    for (const row of specs) {
      const dt = document.createElement('dt');
      dt.textContent = row.label;
      const dd = document.createElement('dd');
      dd.textContent = row.value;
      dl.append(dt, dd);
    }
    section.append(h, dl);
    root.append(section);
  }

  // 4. Design notes.
  const notes = Array.isArray(data.notes)
    ? data.notes
    : typeof data.notes === 'string' && data.notes !== ''
      ? data.notes.split(/\n{2,}/)
      : [];
  if (notes.length > 0) {
    const section = document.createElement('section');
    const h = document.createElement('h3');
    h.textContent = 'Design Notes';
    section.append(h);
    for (const para of notes) {
      const p = document.createElement('p');
      p.textContent = para;
      section.append(p);
    }
    root.append(section);
  }

  // 5. Floorplan thumbnail + lightbox modal.
  /** @type {HTMLDivElement | null} */
  let lightbox = null;
  const closeLightbox = () => {
    if (lightbox !== null) {
      lightbox.remove();
      lightbox = null;
    }
  };
  cleanups.push(closeLightbox);

  if (data.floorplan !== undefined && data.floorplan.src !== '') {
    const fp = data.floorplan;
    const section = document.createElement('section');
    const h = document.createElement('h3');
    h.textContent = 'Floorplan';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'showcase-floorplan-btn';
    btn.setAttribute('aria-label', `Enlarge floorplan: ${fp.alt}`);
    const thumb = document.createElement('img');
    thumb.src = fp.src;
    thumb.alt = fp.alt;
    btn.append(thumb);

    btn.addEventListener('click', () => {
      closeLightbox();
      const overlay = document.createElement('div');
      overlay.className = 'showcase-lightbox';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-label', fp.alt);
      const fullImg = document.createElement('img');
      fullImg.src = fp.src;
      fullImg.alt = fp.alt;
      overlay.append(fullImg);
      overlay.addEventListener('click', closeLightbox);
      document.body.append(overlay);
      lightbox = overlay;
    });

    section.append(h, btn);
    root.append(section);
  }

  // 6. Keyboard navigation: Left/Right cycle gallery, Esc closes lightbox first then panel.
  /** @param {KeyboardEvent} ev */
  const onKey = ev => {
    if (ev.key === 'ArrowRight' && images.length > 1) {
      slideIdx = (slideIdx + 1) % images.length;
      renderSlide();
      ev.preventDefault();
    } else if (ev.key === 'ArrowLeft' && images.length > 1) {
      slideIdx = (slideIdx - 1 + images.length) % images.length;
      renderSlide();
      ev.preventDefault();
    } else if (ev.key === 'Escape' && lightbox !== null) {
      closeLightbox();
      ev.stopPropagation();
      ev.preventDefault();
    } else if (ev.key === 'Escape') {
      close();
    }
  };

  if (typeof globalThis.addEventListener === 'function') {
    globalThis.addEventListener('keydown', onKey, true);
    cleanups.push(() => globalThis.removeEventListener('keydown', onKey, true));
  }

  container.append(root);
  return () => {
    for (const fn of cleanups) fn();
  };
}

registerPart('showcase', build, meta);
registerPanelApp('showcase', { mount });
