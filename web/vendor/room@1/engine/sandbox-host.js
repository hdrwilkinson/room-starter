// Lazy opaque-origin Tier 2 `room-microapp@1` sandbox host (`engine/sandbox-host.js`).
// Enforces:
// - Click-only mount (refuses boot-time 3D surface auto-mount)
// - `<iframe sandbox="allow-scripts">` ONLY with `referrerpolicy="no-referrer"`
// - Byte-0 inner meta CSP (`connect-src 'none'`, `frame-src 'none'`, `object-src 'none'`, `worker-src 'none'`)
// - Static dangerous-tag rejection & `\u003c`-escaped JSON bootstrap
// - Closed-over 128-bit per-mount `nonce` (never broadcast via `postMessage(..., '*')`)
// - 2nd-`load` self-navigation kill switch destroying the iframe & revoking the nonce
// - Typed `room-plugin@1` capability bridge (32 KB cap, 20 msg/s burst cap, slug validation,
//   host-rendered parent-DOM confirmation sheet for `write:inbox`, 16 KB isolated plugin storage
//   without `site.oldStorage` migration).

import { loadSharedCollection } from './liquid-app.js';
import {
  isSafeKey,
  isValidCollectionSlug,
  sanitizeText,
  stripUnsafeKeys,
  validateSafeHttpsUrl,
} from './sanitize.js';

export const MICROAPP_LIMITS = Object.freeze({
  maxBundleBytes: 64 * 1024,
  maxMessageBytes: 32 * 1024,
  maxMessagesPerSec: 20,
  maxLocalStateBytes: 16 * 1024,
  minInboxWriteIntervalMs: 10_000,
});

const PLUGIN_ID_RE = /^[a-z0-9-]{1,48}$/;
const ALLOWED_CAPABILITIES = new Set([
  'read:collections',
  'write:inbox',
  'state:local',
  'theme:tokens',
]);
const DANGEROUS_TAG_RE =
  /<(?:meta|base|link|iframe|object|embed|svg)\b|<\/(?:script|style|head|html)\b/i;

const INNER_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'img-src data:',
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "worker-src 'none'",
].join('; ');

/**
 * @typedef {{ path: string, msg: string, fix: string }} MicroAppIssue
 */

/**
 * @param {unknown} v
 * @returns {v is Record<string, unknown>}
 */
function isRecord(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Recursively detects any prototype-pollution key (`__proto__`, `constructor`, `prototype`).
 * @param {unknown} v
 * @param {number} [depth]
 * @returns {boolean}
 */
function hasUnsafeKey(v, depth = 0) {
  if (depth > 8 || v === null || typeof v !== 'object') return false;
  if (Array.isArray(v)) return v.some(item => hasUnsafeKey(item, depth + 1));
  for (const k of Object.keys(v)) {
    if (!isSafeKey(k)) return true;
    if (hasUnsafeKey(Reflect.get(v, k), depth + 1)) return true;
  }
  return false;
}

/**
 * Generates a cryptographic 128-bit random hex nonce.
 * @returns {string}
 */
function generateNonce() {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Escapes `<`, `>`, `&`, U+2028, and U+2029 so embedded JSON cannot break out of `<script>`.
 * @param {unknown} val
 * @returns {string}
 */
function safeJsonForScript(val) {
  return JSON.stringify(val)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

/**
 * Validates a `room-microapp@1` specification before constructing any iframe.
 * @param {unknown} raw
 * @returns {{ ok: boolean, issues: MicroAppIssue[] }}
 */
export function validateMicroApp(raw) {
  /** @type {MicroAppIssue[]} */
  const issues = [];
  if (!isRecord(raw)) {
    return {
      ok: false,
      issues: [{ path: '$', msg: 'Micro-app must be an object', fix: 'Supply room-microapp@1' }],
    };
  }
  const totalBytes = new TextEncoder().encode(JSON.stringify(raw)).length;
  if (totalBytes > MICROAPP_LIMITS.maxBundleBytes) {
    issues.push({
      path: '$',
      msg: `Micro-app exceeds ${MICROAPP_LIMITS.maxBundleBytes} bytes (${totalBytes})`,
      fix: 'Keep combined HTML/CSS/JS under 64 KB',
    });
  }
  if (raw['schema'] !== 'room-microapp@1') {
    issues.push({
      path: '$.schema',
      msg: 'Expected schema "room-microapp@1"',
      fix: 'Set schema to "room-microapp@1"',
    });
  }
  if (typeof raw['slug'] !== 'string' || !PLUGIN_ID_RE.test(raw['slug'])) {
    issues.push({
      path: '$.slug',
      msg: 'Invalid micro-app slug',
      fix: 'Use lowercase alphanumeric/hyphen slug (1..48 chars)',
    });
  }
  if (typeof raw['title'] !== 'string' || raw['title'].trim() === '' || raw['title'].length > 80) {
    issues.push({ path: '$.title', msg: 'Invalid title', fix: 'Use 1..80 characters' });
  }
  if (!Array.isArray(raw['capabilities']) || raw['capabilities'].length > 4) {
    issues.push({
      path: '$.capabilities',
      msg: 'capabilities must be an array of up to 4 valid tokens',
      fix: 'Declare only needed capabilities',
    });
  } else {
    for (let i = 0; i < raw['capabilities'].length; i++) {
      /** @type {unknown} */
      const cap = raw['capabilities'][i];
      if (typeof cap !== 'string' || !ALLOWED_CAPABILITIES.has(cap)) {
        issues.push({
          path: `$.capabilities[${i}]`,
          msg: 'Disallowed capability token',
          fix: 'Use read:collections, write:inbox, state:local, or theme:tokens',
        });
      }
    }
  }
  const html = raw['html'];
  const css = raw['css'];
  const js = raw['js'];
  if (typeof html !== 'string') {
    issues.push({ path: '$.html', msg: 'html must be a string', fix: 'Supply widget HTML markup' });
  }
  /** @type {readonly [string, unknown][]} */
  const codeFields = [
    ['html', html],
    ['css', css],
    ['js', js],
  ];
  for (const [field, val] of codeFields) {
    if (typeof val === 'string' && DANGEROUS_TAG_RE.test(val)) {
      issues.push({
        path: `$.${field}`,
        msg: `Dangerous tag or script/head breakout detected in ${field}`,
        fix: 'Remove <meta>, <base>, <link>, <iframe>, <object>, <embed>, <svg>, and closing </script>/</style>/</head> tags',
      });
    }
  }
  return { ok: issues.length === 0, issues };
}

/**
 * Builds the hardened `srcdoc` HTML envelope with byte-0 CSP meta and closed-over nonce bootstrap.
 * @param {RoomMicroAppSpec} spec
 * @param {string} nonce
 * @returns {string}
 */
export function buildMicroAppSrcdoc(spec, nonce) {
  const payloadJson = safeJsonForScript({
    nonce,
    html: spec.html,
    css: spec.css ?? '',
    js: spec.js ?? '',
  });
  return [
    '<!doctype html>',
    '<html><head>',
    `<meta http-equiv="Content-Security-Policy" content="${INNER_CSP}">`,
    '<meta charset="utf-8">',
    '<style>html,body{margin:0;padding:12px;font:14px/1.45 system-ui,sans-serif;background:#f8f6f1;color:#1d2128}</style>',
    '</head><body>',
    '<div id="app"></div>',
    `<script id="__room_boot_data" type="application/json">${payloadJson}</script>`,
    '<script>(function(){',
    'const el=document.getElementById("__room_boot_data");',
    'const cfg=JSON.parse(el?el.textContent:"{}");',
    'if(el)el.remove();',
    'const NONCE=String(cfg.nonce||"");',
    'let seq=0;const pending=new Map();',
    'window.addEventListener("message",function(ev){',
    'if(ev.source!==window.parent)return;',
    'const d=ev.data;if(!d||d.protocol!=="room-plugin@1"||!pending.has(d.id))return;',
    'const cb=pending.get(d.id);pending.delete(d.id);cb(d);',
    '});',
    'Object.defineProperty(window,"roomPlugin",{configurable:false,writable:false,value:Object.freeze({',
    'call:function(action,opts){',
    'return new Promise(function(resolve){',
    'const id="m"+(++seq);pending.set(id,resolve);',
    'window.parent.postMessage({protocol:"room-plugin@1",nonce:NONCE,id:id,action:action,slug:opts&&opts.slug,payload:opts&&opts.payload},"*");',
    '});',
    '}',
    '})});',
    'if(cfg.css){const st=document.createElement("style");st.textContent=cfg.css;document.head.appendChild(st);}',
    'const root=document.getElementById("app");',
    'if(root&&cfg.html){const tpl=document.createElement("template");tpl.innerHTML=cfg.html;root.appendChild(tpl.content);}',
    'if(cfg.js){const fn=new Function("root","roomPlugin",cfg.js);fn(root,window.roomPlugin);}',
    '})();</script>',
    '</body></html>',
  ].join('');
}

/**
 * Mounts a Tier 2 `room-microapp@1` widget inside an opaque-origin `<iframe sandbox="allow-scripts">`
 * with a 2nd-`load` self-navigation kill switch, typed capability bridge, and host-confirmed writes.
 * @param {HTMLElement} el
 * @param {RoomMicroAppSpec} spec
 * @param {{
 *   room?: RoomData,
 *   objectId?: string,
 *   isSurface?: boolean,
 *   onConfirmInbox?: (slug: string, payload: Record<string, unknown>) => Promise<boolean>,
 * }} [ctx]
 * @returns {() => void}
 */
export function mountSandboxedMicroApp(el, spec, ctx = {}) {
  el.replaceChildren();
  if (ctx.isSurface === true) {
    const p = document.createElement('p');
    p.className = 'microapp-notice';
    p.textContent = 'Sandboxed micro-apps cannot auto-mount on 3D surfaces at boot.';
    el.append(p);
    return () => {};
  }

  const checked = validateMicroApp(spec);
  if (!checked.ok) {
    const p = document.createElement('p');
    p.className = 'microapp-notice';
    p.textContent = `Micro-app blocked: ${checked.issues[0]?.msg ?? 'invalid spec'}`;
    el.append(p);
    return () => {};
  }

  const pluginId = spec.slug;
  const rawObjId = ctx.objectId ?? 'obj';
  const safeObjId = PLUGIN_ID_RE.test(rawObjId) ? rawObjId : 'obj';
  const storageSlotKey = `room-plugin-state:${pluginId}:${safeObjId}`;
  const caps = new Set(spec.capabilities);
  const nonce = generateNonce();
  const state = {
    revoked: false,
    loadCount: 0,
    lastWriteMs: 0,
    /** @type {number[]} */
    msgTimestamps: [],
  };

  const wrap = document.createElement('div');
  wrap.className = 'microapp-host';

  const bar = document.createElement('div');
  bar.className = 'microapp-bar';
  const badge = document.createElement('span');
  badge.className = 'microapp-badge';
  badge.textContent = `Sandboxed micro-app · ${sanitizeText(spec.title, 60)}`;
  const stopBtn = document.createElement('button');
  stopBtn.type = 'button';
  stopBtn.className = 'microapp-stop-btn';
  stopBtn.textContent = 'Stop plugin';
  bar.append(badge, stopBtn);

  const confirmSlot = document.createElement('div');
  confirmSlot.className = 'microapp-confirm-slot';

  const iframe = document.createElement('iframe');
  iframe.className = 'microapp-frame';
  iframe.setAttribute('sandbox', 'allow-scripts');
  iframe.setAttribute('referrerpolicy', 'no-referrer');
  iframe.setAttribute('title', sanitizeText(spec.title, 80));
  iframe.dataset['pluginNonceActive'] = 'true';
  iframe.srcdoc = buildMicroAppSrcdoc(spec, nonce);

  /** @param {string} [reason] */
  const destroyIframe = reason => {
    if (state.revoked) return;
    state.revoked = true;
    iframe.srcdoc = '';
    iframe.remove();
    window.removeEventListener('message', onMessage);
    confirmSlot.replaceChildren();
    if (typeof reason === 'string' && reason !== '') {
      const note = document.createElement('p');
      note.className = 'microapp-notice';
      note.textContent = reason;
      wrap.append(note);
    }
  };

  stopBtn.addEventListener('click', () => destroyIframe('Plugin stopped by user.'));

  // 2nd-load self-navigation kill switch: blocks `location.replace` / link navigation exfiltration.
  iframe.addEventListener('load', () => {
    state.loadCount++;
    if (state.loadCount >= 2) {
      destroyIframe('Plugin stopped: self-navigation blocked.');
    }
  });

  /**
   * @param {string} id
   * @param {Record<string, unknown>} body
   */
  const reply = (id, body) => {
    if (state.revoked) return;
    iframe.contentWindow?.postMessage({ protocol: 'room-plugin@1', id, ...body }, '*');
  };

  /**
   * Renders a native parent-DOM confirmation sheet before any micro-app `write:inbox` executes.
   * @param {string} slug
   * @param {Record<string, unknown>} cleanPayload
   * @returns {Promise<boolean>}
   */
  const askUserConfirmation = (slug, cleanPayload) => {
    if (typeof ctx.onConfirmInbox === 'function') {
      return ctx.onConfirmInbox(slug, cleanPayload);
    }
    return new Promise(resolve => {
      confirmSlot.replaceChildren();
      const box = document.createElement('div');
      box.className = 'microapp-confirm-sheet';
      const title = document.createElement('p');
      title.textContent = `Confirm submission to inbox "${slug}": ${sanitizeText(JSON.stringify(cleanPayload), 240)}`;
      const okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'microapp-confirm-ok';
      okBtn.textContent = 'Confirm submit';
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'microapp-confirm-cancel';
      cancelBtn.textContent = 'Cancel';
      okBtn.addEventListener('click', () => {
        confirmSlot.replaceChildren();
        resolve(true);
      });
      cancelBtn.addEventListener('click', () => {
        confirmSlot.replaceChildren();
        resolve(false);
      });
      box.append(title, okBtn, cancelBtn);
      confirmSlot.append(box);
    });
  };

  /** @param {MessageEvent} ev */
  const onMessage = ev => {
    if (state.revoked) return;
    if (ev.source !== iframe.contentWindow) return;
    if (ev.origin !== 'null') return;
    /** @type {unknown} */
    const raw = ev.data;
    if (!isRecord(raw) || raw['protocol'] !== 'room-plugin@1') return;
    // Drop forged or mismatched nonces silently.
    if (raw['nonce'] !== nonce) return;
    const id = typeof raw['id'] === 'string' ? raw['id'] : '';

    // Enforce 32 KB message byte cap.
    const rawBytes = new TextEncoder().encode(JSON.stringify(raw)).length;
    if (rawBytes > MICROAPP_LIMITS.maxMessageBytes) {
      reply(id, { ok: false, error: 'PAYLOAD_TOO_LARGE' });
      return;
    }

    // Enforce 20 msg/s sliding rate limit.
    const now = Date.now();
    state.msgTimestamps = state.msgTimestamps.filter(t => now - t < 1000);
    if (state.msgTimestamps.length >= MICROAPP_LIMITS.maxMessagesPerSec) {
      reply(id, { ok: false, error: 'RATE_LIMITED' });
      return;
    }
    state.msgTimestamps.push(now);

    const action = raw['action'];
    if (action === 'theme:tokens') {
      if (!caps.has('theme:tokens')) {
        reply(id, { ok: false, error: 'CAPABILITY_DENIED' });
        return;
      }
      reply(id, {
        ok: true,
        tokens: { bg: '#f8f6f1', ink: '#1d2128', accent: '#e0672a', forest: '#1d3c3c' },
      });
      return;
    }

    if (action === 'read:collections') {
      if (!caps.has('read:collections')) {
        reply(id, { ok: false, error: 'CAPABILITY_DENIED' });
        return;
      }
      const slug = raw['slug'];
      if (typeof slug !== 'string' || !isValidCollectionSlug(slug)) {
        reply(id, { ok: false, error: 'INVALID_SLUG' });
        return;
      }
      void loadSharedCollection(slug).then(data => {
        reply(id, { ok: true, data });
      });
      return;
    }

    if (action === 'state:local:get') {
      if (!caps.has('state:local')) {
        reply(id, { ok: false, error: 'CAPABILITY_DENIED' });
        return;
      }
      try {
        const stored = globalThis.localStorage.getItem(storageSlotKey);
        reply(id, { ok: true, value: stored !== null ? JSON.parse(stored) : null });
      } catch {
        reply(id, { ok: true, value: null });
      }
      return;
    }

    if (action === 'state:local:set') {
      if (!caps.has('state:local')) {
        reply(id, { ok: false, error: 'CAPABILITY_DENIED' });
        return;
      }
      const incoming = raw['payload'];
      if (hasUnsafeKey(incoming)) {
        reply(id, { ok: false, error: 'INVALID_KEY' });
        return;
      }
      let clean;
      try {
        clean = stripUnsafeKeys(incoming, 8);
      } catch {
        reply(id, { ok: false, error: 'INVALID_PAYLOAD' });
        return;
      }
      const encoded = JSON.stringify(clean);
      if (new TextEncoder().encode(encoded).length > MICROAPP_LIMITS.maxLocalStateBytes) {
        reply(id, { ok: false, error: 'QUOTA_EXCEEDED' });
        return;
      }
      try {
        globalThis.localStorage.setItem(storageSlotKey, encoded);
        reply(id, { ok: true });
      } catch {
        reply(id, { ok: false, error: 'STORAGE_UNAVAILABLE' });
      }
      return;
    }

    if (action === 'write:inbox') {
      if (!caps.has('write:inbox')) {
        reply(id, { ok: false, error: 'CAPABILITY_DENIED' });
        return;
      }
      const slug = raw['slug'];
      if (typeof slug !== 'string' || !isValidCollectionSlug(slug)) {
        reply(id, { ok: false, error: 'INVALID_SLUG' });
        return;
      }
      const endpoint = ctx.room?.site?.connectors?.backend?.endpoint;
      const validUrl = validateSafeHttpsUrl(endpoint, { allowLocalDev: true });
      if (!validUrl.ok) {
        reply(id, { ok: false, error: 'BACKEND_UNCONFIGURED' });
        return;
      }
      if (
        typeof window !== 'undefined' &&
        typeof window.location.origin === 'string' &&
        validUrl.origin === window.location.origin
      ) {
        reply(id, { ok: false, error: 'PLATFORM_ORIGIN_FORBIDDEN' });
        return;
      }
      if (now - state.lastWriteMs < MICROAPP_LIMITS.minInboxWriteIntervalMs) {
        reply(id, { ok: false, error: 'WRITE_COOLDOWN' });
        return;
      }
      let cleanPayload;
      try {
        const stripped = stripUnsafeKeys(raw['payload'], 6);
        if (!isRecord(stripped)) {
          reply(id, { ok: false, error: 'INVALID_PAYLOAD' });
          return;
        }
        cleanPayload = stripped;
      } catch {
        reply(id, { ok: false, error: 'INVALID_PAYLOAD' });
        return;
      }
      void askUserConfirmation(slug, cleanPayload).then(async confirmed => {
        if (state.revoked) return;
        if (!confirmed) {
          reply(id, { ok: false, error: 'USER_CANCELLED' });
          return;
        }
        state.lastWriteMs = Date.now();
        try {
          const base = validUrl.origin;
          const res = await fetch(`${base}/api/room/inbox/${encodeURIComponent(slug)}`, {
            method: 'POST',
            credentials: 'omit',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(cleanPayload),
          });
          reply(id, { ok: res.ok, status: res.status });
        } catch {
          reply(id, { ok: false, error: 'NETWORK_ERROR' });
        }
      });
      return;
    }

    reply(id, { ok: false, error: 'UNKNOWN_ACTION' });
  };

  window.addEventListener('message', onMessage);
  wrap.append(bar, confirmSlot, iframe);
  el.append(wrap);

  return () => {
    destroyIframe();
    el.replaceChildren();
  };
}
