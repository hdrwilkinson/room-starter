// Lazy zero-code-execution `room-app@1` declarative interpreter:
// - Schema & DOM DoS validation (`validateRoomApp`)
// - Cambria-style deterministic schema lenses (`applyLenses`)
// - Multi-view shared collection store (`subscribeCollection`, `notifyCollection`)
// - Zero-`innerHTML` DOM renderer with hardened `safeHref`, safe Markdown, semantic tokens only,
//   and non-overridable submission attribution notices.

import { siteAssetUrl } from './rooms.js';
import {
  assertSafeKey,
  isSafeKey,
  isValidCollectionSlug,
  safeCollectionFile,
  safeHref,
  sanitizeText,
  validateSafeHttpsUrl,
} from './sanitize.js';

export const LIQUID_APP_LIMITS = Object.freeze({
  maxBlueprintBytes: 64 * 1024,
  maxCollections: 8,
  maxLensesPerCollection: 16,
  maxInboxes: 4,
  maxInboxFields: 12,
  maxInboxBytes: 4096,
  maxViews: 12,
  maxBlocksPerView: 24,
  maxRenderItems: 100,
  maxTabDepth: 1,
  maxTabs: 6,
  maxMarkdownBytes: 16 * 1024,
});

const ALLOWED_LENS_OPS = new Set(['rename', 'default', 'coerce', 'drop', 'pick']);
const ALLOWED_COERCE_TYPES = new Set(['string', 'number', 'boolean']);
const ALLOWED_FIELD_TYPES = new Set(['text', 'email', 'url', 'number', 'select']);
const ALLOWED_LEAF_BLOCKS = new Set([
  'cards',
  'shelf',
  'list',
  'markdown',
  'form',
  'metric',
  'empty',
]);
const ALLOWED_ACCENTS = new Set(['default', 'terracotta', 'forest', 'brass', 'ink']);
const ALLOWED_SURFACES = new Set(['paper', 'cream', 'stone', 'charcoal']);
const ALLOWED_DENSITIES = new Set(['compact', 'comfortable']);
const SLUG_RE = /^[a-z][a-z0-9-]{1,39}$/;

/**
 * @typedef {{ path: string, msg: string, fix: string }} AppValidationIssue
 * @typedef {{ collection: string, title: string, items: Record<string, unknown>[] }} CollectionData
 */

/**
 * @param {unknown} v
 * @returns {v is Record<string, unknown>}
 */
function isRecord(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Recursively scans plain JSON for reserved prototype-pollution keys (`__proto__`, `constructor`,
 * `prototype`) or excessive nesting depth.
 * @param {unknown} val
 * @param {string} path
 * @param {AppValidationIssue[]} issues
 * @param {number} depth
 */
function scanPrototypeKeys(val, path, issues, depth = 0) {
  if (depth > 14) {
    issues.push({ path, msg: 'Blueprint nesting depth exceeds 14', fix: 'Flatten nested objects' });
    return;
  }
  if (val === null || typeof val !== 'object') return;
  if (Array.isArray(val)) {
    for (let i = 0; i < val.length; i++) {
      scanPrototypeKeys(val[i], `${path}[${i}]`, issues, depth + 1);
    }
    return;
  }
  for (const key of Object.keys(val)) {
    if (!isSafeKey(key)) {
      issues.push({
        path: `${path}.${key}`,
        msg: `Forbidden prototype key "${key}"`,
        fix: 'Remove __proto__, constructor, and prototype keys',
      });
      continue;
    }
    scanPrototypeKeys(Reflect.get(val, key), `${path}.${key}`, issues, depth + 1);
  }
}

/**
 * Validates one UI block (enforcing max tab nesting depth of 1, max 24 blocks, max 16 KB markdown).
 * @param {unknown} raw
 * @param {string} path
 * @param {number} tabDepth
 * @param {AppValidationIssue[]} issues
 */
function validateBlock(raw, path, tabDepth, issues) {
  if (!isRecord(raw)) {
    issues.push({ path, msg: 'Block must be an object', fix: 'Supply { type: ... }' });
    return;
  }
  const type = raw['type'];
  if (type === 'tabs') {
    if (tabDepth >= LIQUID_APP_LIMITS.maxTabDepth) {
      issues.push({
        path: `${path}.type`,
        msg: 'Tab nesting depth cannot exceed 1',
        fix: 'Move nested tabs into top-level views',
      });
      return;
    }
    const tabs = raw['tabs'];
    if (!Array.isArray(tabs) || tabs.length === 0 || tabs.length > LIQUID_APP_LIMITS.maxTabs) {
      issues.push({
        path: `${path}.tabs`,
        msg: `tabs must contain 1..${LIQUID_APP_LIMITS.maxTabs} items`,
        fix: 'Provide 1 to 6 tab entries',
      });
      return;
    }
    for (let i = 0; i < tabs.length; i++) {
      /** @type {unknown} */
      const t = tabs[i];
      if (!isRecord(t) || typeof t['label'] !== 'string' || !Array.isArray(t['blocks'])) {
        issues.push({
          path: `${path}.tabs[${i}]`,
          msg: 'Tab requires string label and blocks array',
          fix: 'Set { label, blocks: [...] }',
        });
        continue;
      }
      if (t['blocks'].length > LIQUID_APP_LIMITS.maxBlocksPerView) {
        issues.push({
          path: `${path}.tabs[${i}].blocks`,
          msg: `Tab blocks exceed ${LIQUID_APP_LIMITS.maxBlocksPerView}`,
          fix: 'Reduce block count per tab',
        });
      }
      for (let j = 0; j < t['blocks'].length; j++) {
        validateBlock(t['blocks'][j], `${path}.tabs[${i}].blocks[${j}]`, tabDepth + 1, issues);
      }
    }
    return;
  }

  if (typeof type !== 'string' || !ALLOWED_LEAF_BLOCKS.has(type)) {
    issues.push({
      path: `${path}.type`,
      msg: `Unsupported block type "${String(type)}"`,
      fix: 'Use cards, shelf, list, markdown, form, tabs, metric, or empty',
    });
    return;
  }
  if (typeof raw['text'] === 'string') {
    const bytes = new TextEncoder().encode(raw['text']).length;
    if (bytes > LIQUID_APP_LIMITS.maxMarkdownBytes) {
      issues.push({
        path: `${path}.text`,
        msg: `Markdown text exceeds ${LIQUID_APP_LIMITS.maxMarkdownBytes} bytes`,
        fix: 'Keep markdown blocks under 16 KB',
      });
    }
  }
  if (
    raw['maxItems'] !== undefined &&
    (typeof raw['maxItems'] !== 'number' ||
      raw['maxItems'] < 1 ||
      raw['maxItems'] > LIQUID_APP_LIMITS.maxRenderItems)
  ) {
    issues.push({
      path: `${path}.maxItems`,
      msg: `maxItems must be in 1..${LIQUID_APP_LIMITS.maxRenderItems}`,
      fix: 'Clamp maxItems to <= 100',
    });
  }
}

/**
 * Validates a `room-app@1` blueprint against all structural, DOM DoS, and security rules.
 * @param {unknown} raw
 * @returns {{ ok: boolean, issues: AppValidationIssue[] }}
 */
export function validateRoomApp(raw) {
  /** @type {AppValidationIssue[]} */
  const issues = [];
  if (!isRecord(raw)) {
    return {
      ok: false,
      issues: [
        { path: '$', msg: 'Blueprint must be a JSON object', fix: 'Supply room-app@1 object' },
      ],
    };
  }
  const serializedBytes = new TextEncoder().encode(JSON.stringify(raw)).length;
  if (serializedBytes > LIQUID_APP_LIMITS.maxBlueprintBytes) {
    issues.push({
      path: '$',
      msg: `Blueprint exceeds ${LIQUID_APP_LIMITS.maxBlueprintBytes} bytes (${serializedBytes})`,
      fix: 'Keep room-app@1 blueprint under 64 KB',
    });
  }
  scanPrototypeKeys(raw, '$', issues);

  if (raw['schema'] !== 'room-app@1') {
    issues.push({
      path: '$.schema',
      msg: `Expected schema "room-app@1"`,
      fix: 'Set schema to "room-app@1"',
    });
  }
  if (typeof raw['slug'] !== 'string' || !SLUG_RE.test(raw['slug'])) {
    issues.push({
      path: '$.slug',
      msg: 'Invalid app slug',
      fix: 'Use lowercase kebab-case starting with a letter (2..40 chars)',
    });
  }
  if (typeof raw['title'] !== 'string' || raw['title'].trim() === '' || raw['title'].length > 80) {
    issues.push({
      path: '$.title',
      msg: 'Title must be 1..80 characters',
      fix: 'Provide a concise app title',
    });
  }
  if (raw['css'] !== undefined || raw['html'] !== undefined || raw['script'] !== undefined) {
    issues.push({
      path: '$',
      msg: 'Raw html/css/script fields are forbidden in room-app@1',
      fix: 'Use declarative blocks and semantic theme tokens only',
    });
  }
  if (raw['theme'] !== undefined) {
    if (!isRecord(raw['theme'])) {
      issues.push({
        path: '$.theme',
        msg: 'theme must be an object',
        fix: 'Use semantic token keys',
      });
    } else {
      const t = raw['theme'];
      if (
        t['accent'] !== undefined &&
        (typeof t['accent'] !== 'string' || !ALLOWED_ACCENTS.has(t['accent']))
      ) {
        issues.push({
          path: '$.theme.accent',
          msg: 'Invalid accent token',
          fix: 'Use default|terracotta|forest|brass|ink',
        });
      }
      if (
        t['surface'] !== undefined &&
        (typeof t['surface'] !== 'string' || !ALLOWED_SURFACES.has(t['surface']))
      ) {
        issues.push({
          path: '$.theme.surface',
          msg: 'Invalid surface token',
          fix: 'Use paper|cream|stone|charcoal',
        });
      }
      if (
        t['density'] !== undefined &&
        (typeof t['density'] !== 'string' || !ALLOWED_DENSITIES.has(t['density']))
      ) {
        issues.push({
          path: '$.theme.density',
          msg: 'Invalid density token',
          fix: 'Use compact|comfortable',
        });
      }
    }
  }

  // Collections & lenses
  if (!isRecord(raw['collections'])) {
    issues.push({
      path: '$.collections',
      msg: 'collections must be an object',
      fix: 'Declare at least one collection mapping or {}',
    });
  } else {
    const colEntries = Object.entries(raw['collections']);
    if (colEntries.length > LIQUID_APP_LIMITS.maxCollections) {
      issues.push({
        path: '$.collections',
        msg: `Exceeds max ${LIQUID_APP_LIMITS.maxCollections} collections`,
        fix: 'Reduce collection count to <= 8',
      });
    }
    for (const [k, colDef] of colEntries) {
      if (!isValidCollectionSlug(k)) {
        issues.push({
          path: `$.collections.${k}`,
          msg: `Invalid collection key "${k}"`,
          fix: 'Use valid kebab-case or built-in collection slug',
        });
      }
      if (
        !isRecord(colDef) ||
        typeof colDef['source'] !== 'string' ||
        !isValidCollectionSlug(colDef['source'])
      ) {
        issues.push({
          path: `$.collections.${k}.source`,
          msg: 'Collection requires valid source slug',
          fix: 'Set source to a built-in or custom:<slug> collection',
        });
        continue;
      }
      if (colDef['lenses'] !== undefined) {
        if (!Array.isArray(colDef['lenses'])) {
          issues.push({
            path: `$.collections.${k}.lenses`,
            msg: 'lenses must be an array',
            fix: 'Supply an array of RoomLensOp objects',
          });
        } else {
          if (colDef['lenses'].length > LIQUID_APP_LIMITS.maxLensesPerCollection) {
            issues.push({
              path: `$.collections.${k}.lenses`,
              msg: `Exceeds max ${LIQUID_APP_LIMITS.maxLensesPerCollection} lenses`,
              fix: 'Keep lens pipeline <= 16 ops',
            });
          }
          for (let i = 0; i < colDef['lenses'].length; i++) {
            /** @type {unknown} */
            const op = colDef['lenses'][i];
            if (!isRecord(op) || typeof op['op'] !== 'string' || !ALLOWED_LENS_OPS.has(op['op'])) {
              issues.push({
                path: `$.collections.${k}.lenses[${i}]`,
                msg: 'Unsupported lens operator',
                fix: 'Use rename, default, coerce, drop, or pick',
              });
              continue;
            }
            for (const keyField of ['from', 'to', 'field']) {
              const kv = op[keyField];
              if (kv !== undefined && !isSafeKey(kv)) {
                issues.push({
                  path: `$.collections.${k}.lenses[${i}].${keyField}`,
                  msg: `Disallowed field name "${typeof kv === 'string' ? kv : typeof kv}"`,
                  fix: 'Use safe non-prototype field identifiers',
                });
              }
            }
            if (
              op['op'] === 'coerce' &&
              (typeof op['type'] !== 'string' || !ALLOWED_COERCE_TYPES.has(op['type']))
            ) {
              issues.push({
                path: `$.collections.${k}.lenses[${i}].type`,
                msg: 'Invalid coerce target type',
                fix: 'Use string, number, or boolean',
              });
            }
          }
        }
      }
    }
  }

  // Inboxes
  if (raw['inboxes'] !== undefined) {
    if (!isRecord(raw['inboxes'])) {
      issues.push({
        path: '$.inboxes',
        msg: 'inboxes must be an object',
        fix: 'Use { [slug]: RoomInboxPolicy }',
      });
    } else {
      const inboxEntries = Object.entries(raw['inboxes']);
      if (inboxEntries.length > LIQUID_APP_LIMITS.maxInboxes) {
        issues.push({
          path: '$.inboxes',
          msg: `Exceeds max ${LIQUID_APP_LIMITS.maxInboxes} inboxes`,
          fix: 'Keep inboxes <= 4',
        });
      }
      for (const [slug, def] of inboxEntries) {
        if (!isRecord(def)) {
          issues.push({
            path: `$.inboxes.${slug}`,
            msg: 'Inbox policy must be an object',
            fix: 'Supply valid policy',
          });
          continue;
        }
        if (def['moderation'] !== 'owner-approve') {
          issues.push({
            path: `$.inboxes.${slug}.moderation`,
            msg: 'Inbox moderation must be "owner-approve"',
            fix: 'Set moderation: "owner-approve"',
          });
        }
        if (def['powRequired'] !== true) {
          issues.push({
            path: `$.inboxes.${slug}.powRequired`,
            msg: 'powRequired must be true',
            fix: 'Set powRequired: true',
          });
        }
        if (
          typeof def['maxBytes'] !== 'number' ||
          def['maxBytes'] < 64 ||
          def['maxBytes'] > LIQUID_APP_LIMITS.maxInboxBytes
        ) {
          issues.push({
            path: `$.inboxes.${slug}.maxBytes`,
            msg: `maxBytes must be in 64..${LIQUID_APP_LIMITS.maxInboxBytes}`,
            fix: 'Set maxBytes <= 4096',
          });
        }
        const fields = def['fields'];
        if (
          !Array.isArray(fields) ||
          fields.length === 0 ||
          fields.length > LIQUID_APP_LIMITS.maxInboxFields
        ) {
          issues.push({
            path: `$.inboxes.${slug}.fields`,
            msg: `fields must have 1..${LIQUID_APP_LIMITS.maxInboxFields} items`,
            fix: 'Declare 1 to 12 inbox fields',
          });
        } else {
          for (let i = 0; i < fields.length; i++) {
            /** @type {unknown} */
            const f = fields[i];
            if (!isRecord(f) || typeof f['name'] !== 'string' || !isSafeKey(f['name'])) {
              issues.push({
                path: `$.inboxes.${slug}.fields[${i}]`,
                msg: 'Invalid inbox field name',
                fix: 'Use safe non-prototype field names',
              });
              continue;
            }
            if (typeof f['type'] !== 'string' || !ALLOWED_FIELD_TYPES.has(f['type'])) {
              issues.push({
                path: `$.inboxes.${slug}.fields[${i}].type`,
                msg: `Disallowed inbox field type "${String(f['type'])}"`,
                fix: 'Use text, email, url, number, or select (password inputs are forbidden)',
              });
            }
          }
        }
      }
    }
  }

  // Views
  if (!isRecord(raw['views']) || Object.keys(raw['views']).length === 0) {
    issues.push({
      path: '$.views',
      msg: 'views must define at least one view',
      fix: 'Add at least one named view with blocks',
    });
  } else {
    const viewEntries = Object.entries(raw['views']);
    if (viewEntries.length > LIQUID_APP_LIMITS.maxViews) {
      issues.push({
        path: '$.views',
        msg: `Exceeds max ${LIQUID_APP_LIMITS.maxViews} views`,
        fix: 'Keep views <= 12',
      });
    }
    for (const [vName, vDef] of viewEntries) {
      if (!isRecord(vDef) || !Array.isArray(vDef['blocks']) || vDef['blocks'].length === 0) {
        issues.push({
          path: `$.views.${vName}`,
          msg: 'View must contain a non-empty blocks array',
          fix: 'Provide { blocks: [...] }',
        });
        continue;
      }
      if (vDef['blocks'].length > LIQUID_APP_LIMITS.maxBlocksPerView) {
        issues.push({
          path: `$.views.${vName}.blocks`,
          msg: `View exceeds max ${LIQUID_APP_LIMITS.maxBlocksPerView} blocks`,
          fix: 'Keep blocks per view <= 24',
        });
      }
      for (let i = 0; i < vDef['blocks'].length; i++) {
        validateBlock(vDef['blocks'][i], `$.views.${vName}.blocks[${i}]`, 0, issues);
      }
    }
  }

  return { ok: issues.length === 0, issues };
}

/**
 * Applies a Cambria-style ordered pipeline of pure deterministic lenses (`rename`, `default`,
 * `coerce`, `drop`, `pick`) to `records` without mutating the source objects.
 * Throws if any lens targets a reserved prototype key or uses an unsupported operator.
 * @param {Record<string, unknown>[]} records
 * @param {RoomLensOp[]} lenses
 * @returns {Record<string, unknown>[]}
 */
export function applyLenses(records, lenses = []) {
  if (!Array.isArray(lenses) || lenses.length === 0) {
    return records.map(r => ({ ...r }));
  }
  if (lenses.length > LIQUID_APP_LIMITS.maxLensesPerCollection) {
    throw new RangeError(`Lens pipeline exceeds ${LIQUID_APP_LIMITS.maxLensesPerCollection} ops`);
  }
  for (const lens of lenses) {
    if (!ALLOWED_LENS_OPS.has(lens.op)) {
      throw new TypeError(`Unsupported lens operator "${lens.op}"`);
    }
    if (lens.from !== undefined) assertSafeKey(lens.from);
    if (lens.to !== undefined) assertSafeKey(lens.to);
    if (lens.field !== undefined) assertSafeKey(lens.field);
    if (Array.isArray(lens.fields)) {
      for (const f of lens.fields) assertSafeKey(f);
    }
  }

  return records.map(src => {
    /** @type {Record<string, unknown>} */
    let cur = {};
    for (const [k, v] of Object.entries(src)) {
      if (isSafeKey(k)) cur[k] = v;
    }
    for (const lens of lenses) {
      if (lens.op === 'rename' && lens.from !== undefined && lens.to !== undefined) {
        if (Object.hasOwn(cur, lens.from)) {
          cur[lens.to] = cur[lens.from];
          if (lens.from !== lens.to) delete cur[lens.from];
        }
      } else if (lens.op === 'default' && lens.field !== undefined && lens.value !== undefined) {
        if (
          !Object.hasOwn(cur, lens.field) ||
          cur[lens.field] === undefined ||
          cur[lens.field] === null
        ) {
          cur[lens.field] = lens.value;
        }
      } else if (lens.op === 'coerce' && lens.field !== undefined && lens.type !== undefined) {
        if (Object.hasOwn(cur, lens.field)) {
          const val = cur[lens.field];
          if (lens.type === 'number') {
            const n = Number(val);
            if (Number.isFinite(n)) cur[lens.field] = n;
          } else if (lens.type === 'string') {
            cur[lens.field] =
              typeof val === 'string'
                ? val
                : typeof val === 'number' || typeof val === 'boolean'
                  ? String(val)
                  : '';
          } else {
            cur[lens.field] = val === true || val === 'true' || val === 1 || val === '1';
          }
        }
      } else if (lens.op === 'drop' && lens.field !== undefined) {
        delete cur[lens.field];
      } else if (lens.op === 'pick' && Array.isArray(lens.fields)) {
        /** @type {Record<string, unknown>} */
        const next = {};
        for (const f of lens.fields) {
          if (Object.hasOwn(cur, f)) next[f] = cur[f];
        }
        cur = next;
      }
    }
    return cur;
  });
}

// ── Shared Multi-View Collection Substrate ───────────────────────────────────

/** @type {Map<string, CollectionData>} */
const collectionCache = new Map();
/** @type {Map<string, Promise<CollectionData>>} */
const inflightCollections = new Map();
/** @type {Map<string, Set<(data: CollectionData) => void>>} */
const collectionListeners = new Map();

/** Clears the shared collection cache and listeners (primarily for tests & room disposal). */
export function clearCollectionStore() {
  collectionCache.clear();
  inflightCollections.clear();
  collectionListeners.clear();
}

/**
 * Publishes updated items for `slug`, updating every mounted view subscribed to `slug`.
 * @param {string} slug
 * @param {Record<string, unknown>[]} items
 * @param {string} [title]
 */
export function notifyCollection(slug, items, title) {
  const prev = collectionCache.get(slug);
  /** @type {CollectionData} */
  const next = {
    collection: slug,
    title: title ?? prev?.title ?? slug,
    items: items.slice(0, LIQUID_APP_LIMITS.maxRenderItems),
  };
  collectionCache.set(slug, next);
  const subs = collectionListeners.get(slug);
  if (subs !== undefined) {
    for (const fn of subs) {
      try {
        fn(next);
      } catch {
        // Isolate subscriber errors.
      }
    }
  }
}

/**
 * Subscribes a view callback to reactive updates on `slug`. Returns an unsubscribe function.
 * @param {string} slug
 * @param {(data: CollectionData) => void} fn
 * @returns {() => void}
 */
export function subscribeCollection(slug, fn) {
  let set = collectionListeners.get(slug);
  if (set === undefined) {
    set = new Set();
    collectionListeners.set(slug, set);
  }
  set.add(fn);
  return () => {
    set.delete(fn);
  };
}

/**
 * Fetches `rooms/content/<safeCollectionFile(slug)>` once per slug across all views in the room.
 * @param {string} slug
 * @returns {Promise<CollectionData>}
 */
export async function loadSharedCollection(slug) {
  const cached = collectionCache.get(slug);
  if (cached !== undefined) return cached;
  const pending = inflightCollections.get(slug);
  if (pending !== undefined) return await pending;

  const job = (async () => {
    // Support in-browser Studio preview (`window.CONTENT`) first.
    if (typeof window !== 'undefined' && isRecord(window.CONTENT)) {
      const col = window.CONTENT[slug];
      if (isRecord(col) && Array.isArray(col['items'])) {
        const data = {
          collection: slug,
          title: typeof col['title'] === 'string' ? col['title'] : slug,
          items: col['items'].filter(isRecord).filter(it => it['draft'] !== true),
        };
        collectionCache.set(slug, data);
        return data;
      }
    }
    let filename;
    try {
      filename = safeCollectionFile(slug);
    } catch {
      return { collection: slug, title: slug, items: [] };
    }
    const url = siteAssetUrl(`rooms/content/${filename}`);
    try {
      let res = await fetch(url);
      if (!res.ok && slug.startsWith('custom:')) {
        res = await fetch(siteAssetUrl(`rooms/content/${encodeURIComponent(slug)}.json`));
      }
      if (!res.ok) {
        const empty = { collection: slug, title: slug, items: [] };
        collectionCache.set(slug, empty);
        return empty;
      }
      /** @type {unknown} */
      const json = await res.json();
      const rawItems = isRecord(json) && Array.isArray(json['items']) ? json['items'] : [];
      const data = {
        collection: slug,
        title: isRecord(json) && typeof json['title'] === 'string' ? json['title'] : slug,
        items: rawItems.filter(isRecord).filter(it => it['draft'] !== true),
      };
      collectionCache.set(slug, data);
      return data;
    } catch {
      const empty = { collection: slug, title: slug, items: [] };
      collectionCache.set(slug, empty);
      return empty;
    }
  })();

  inflightCollections.set(slug, job);
  try {
    return await job;
  } finally {
    inflightCollections.delete(slug);
  }
}

// ── Zero-innerHTML Declarative DOM Renderer ──────────────────────────────────

/**
 * Appends safe inline markdown (`**bold**`, `*italic*`, `` `code` ``, `[label](url)`) using
 * DOM text nodes and hardened `safeHref` only — zero `innerHTML`.
 * @param {HTMLElement} parent
 * @param {string} line
 */
function appendInlineSafe(parent, line) {
  const tokenRe = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  for (const m of line.matchAll(tokenRe)) {
    const idx = m.index;
    if (idx > last) parent.append(document.createTextNode(line.slice(last, idx)));
    const tok = m[0];
    if (tok.startsWith('**') && tok.endsWith('**')) {
      const s = document.createElement('strong');
      s.textContent = tok.slice(2, -2);
      parent.append(s);
    } else if (tok.startsWith('*') && tok.endsWith('*')) {
      const e = document.createElement('em');
      e.textContent = tok.slice(1, -1);
      parent.append(e);
    } else if (tok.startsWith('`') && tok.endsWith('`')) {
      const c = document.createElement('code');
      c.textContent = tok.slice(1, -1);
      parent.append(c);
    } else if (tok.startsWith('[')) {
      const lm = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(tok);
      const label = lm?.[1] ?? tok;
      const href = safeHref(lm?.[2] ?? '');
      if (href !== null) {
        const a = document.createElement('a');
        a.href = href;
        a.textContent = label;
        if (/^https?:/i.test(href)) {
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
        }
        parent.append(a);
      } else {
        parent.append(document.createTextNode(label));
      }
    }
    last = idx + tok.length;
  }
  if (last < line.length) parent.append(document.createTextNode(line.slice(last)));
}

/**
 * Renders safe plain Markdown into DOM nodes (zero `innerHTML`).
 * @param {HTMLElement} container
 * @param {string} md
 */
function renderMarkdownBlock(container, md) {
  const clean = sanitizeText(md, LIQUID_APP_LIMITS.maxMarkdownBytes, { multiline: true });
  for (const rawLine of clean.split('\n')) {
    const line = rawLine.trim();
    if (line === '') continue;
    const hm = /^(#{1,3})\s+(.*)$/.exec(line);
    if (hm !== null) {
      const lvl = Math.min(4, (hm[1]?.length ?? 1) + 1);
      const h = document.createElement(`h${lvl}`);
      appendInlineSafe(h, hm[2] ?? '');
      container.append(h);
      continue;
    }
    const p = document.createElement('p');
    appendInlineSafe(p, line);
    container.append(p);
  }
}

/**
 * @param {Record<string, unknown>} rec
 * @param {string | undefined} field
 * @returns {string}
 */
function fieldText(rec, field) {
  if (field === undefined || !isSafeKey(field) || !Object.hasOwn(rec, field)) return '';
  const v = rec[field];
  if (typeof v === 'string') return sanitizeText(v, 400);
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return '';
}

/**
 * Mounts a validated `room-app@1` declarative blueprint into `el` with zero `innerHTML`.
 * Subscribes to the shared collection store so multiple objects sharing one collection stay in sync.
 * @param {HTMLElement} el
 * @param {RoomAppSpec} spec
 * @param {{
 *   room?: RoomData,
 *   viewName?: string,
 *   hooks?: RoomHooks,
 * }} [ctx]
 * @returns {() => void}
 */
export function mountLiquidApp(el, spec, ctx = {}) {
  const checked = validateRoomApp(spec);
  if (!checked.ok) {
    el.replaceChildren();
    const err = document.createElement('p');
    err.className = 'liquid-app-error';
    err.textContent = `Plugin "${sanitizeText(spec.slug, 40)}" failed validation: ${checked.issues[0]?.msg ?? 'invalid schema'}`;
    el.append(err);
    return () => {};
  }

  const root = document.createElement('div');
  root.className = 'liquid-app';
  root.dataset['appSlug'] = spec.slug;
  if (typeof spec.theme?.accent === 'string' && spec.theme.accent !== '') {
    root.dataset['accent'] = spec.theme.accent;
  }
  if (typeof spec.theme?.surface === 'string' && spec.theme.surface !== '') {
    root.dataset['surface'] = spec.theme.surface;
  }
  if (spec.theme?.density !== undefined) {
    root.dataset['density'] = spec.theme.density;
  }

  const targetViewName =
    ctx.viewName ?? spec.bindings?.panelView ?? Object.keys(spec.views)[0] ?? '';
  const view = Object.hasOwn(spec.views, targetViewName) ? spec.views[targetViewName] : undefined;

  /** @type {Map<string, Record<string, unknown>[]>} */
  const projectedData = new Map();
  /** @type {(() => void)[]} */
  const unsubs = [];

  const backendEndpoint = ctx.room?.site?.connectors?.backend?.endpoint;
  const validatedBackend =
    typeof backendEndpoint === 'string'
      ? validateSafeHttpsUrl(backendEndpoint, { allowLocalDev: true })
      : null;

  /**
   * @param {HTMLElement} host
   * @param {RoomAppBlock[]} blocks
   */
  const renderBlocks = (host, blocks) => {
    for (const block of blocks.slice(0, LIQUID_APP_LIMITS.maxBlocksPerView)) {
      const section = document.createElement('section');
      section.className = `liquid-block liquid-block-${block.type}`;
      if (typeof block.title === 'string' && block.title !== '') {
        const h = document.createElement('h3');
        h.className = 'liquid-block-title';
        h.textContent = sanitizeText(block.title, 120);
        section.append(h);
      }

      if (block.type === 'markdown' && typeof block.text === 'string') {
        renderMarkdownBlock(section, block.text);
      } else if (block.type === 'empty') {
        const p = document.createElement('p');
        p.className = 'liquid-empty';
        p.textContent = sanitizeText(block.text ?? 'Nothing here yet.', 240);
        section.append(p);
      } else if (block.type === 'metric') {
        const colKey = block.collection ?? '';
        const items = colKey !== '' ? (projectedData.get(colKey) ?? []) : [];
        const val = document.createElement('div');
        val.className = 'liquid-metric-value';
        val.textContent = String(items.length);
        const lbl = document.createElement('div');
        lbl.className = 'liquid-metric-label';
        lbl.textContent = sanitizeText(block.label ?? block.collection ?? 'Items', 80);
        section.append(val, lbl);
      } else if (block.type === 'cards' || block.type === 'shelf' || block.type === 'list') {
        const colKey = block.collection ?? '';
        const items = (colKey !== '' ? (projectedData.get(colKey) ?? []) : []).slice(
          0,
          LIQUID_APP_LIMITS.maxRenderItems,
        );
        if (items.length === 0) {
          const empty = document.createElement('p');
          empty.className = 'liquid-empty';
          empty.textContent = 'No items yet.';
          section.append(empty);
        } else {
          const listEl = document.createElement('ul');
          listEl.className = `liquid-${block.type}`;
          for (const rec of items) {
            const li = document.createElement('li');
            li.className = 'liquid-item';
            const titleTxt = fieldText(rec, block.titleField ?? 'title') || 'Untitled';
            const subTxt = fieldText(rec, block.subtitleField ?? 'author');
            const bodyTxt = fieldText(rec, block.bodyField ?? 'note');
            const badgeTxt = fieldText(rec, block.badgeField ?? 'rating');
            const urlKey =
              block.urlField !== undefined && block.urlField !== '' ? block.urlField : 'url';
            const rawUrl = fieldText(rec, urlKey);
            const cleanHref = safeHref(rawUrl);

            if (cleanHref !== null) {
              const a = document.createElement('a');
              a.className = 'liquid-item-title';
              a.href = cleanHref;
              a.textContent = titleTxt;
              if (/^https?:/i.test(cleanHref)) {
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
              }
              li.append(a);
            } else {
              const strong = document.createElement('strong');
              strong.className = 'liquid-item-title';
              strong.textContent = titleTxt;
              li.append(strong);
            }
            if (badgeTxt !== '') {
              const badge = document.createElement('span');
              badge.className = 'liquid-item-badge';
              badge.textContent = badgeTxt;
              li.append(badge);
            }
            if (subTxt !== '') {
              const sub = document.createElement('div');
              sub.className = 'liquid-item-sub';
              sub.textContent = subTxt;
              li.append(sub);
            }
            if (bodyTxt !== '') {
              const body = document.createElement('p');
              body.className = 'liquid-item-body';
              body.textContent = bodyTxt;
              li.append(body);
            }
            listEl.append(li);
          }
          section.append(listEl);
        }
      } else if (block.type === 'form') {
        const policy =
          typeof block.inbox === 'string' &&
          spec.inboxes &&
          Object.hasOwn(spec.inboxes, block.inbox)
            ? spec.inboxes[block.inbox]
            : undefined;
        if (policy === undefined) {
          const p = document.createElement('p');
          p.textContent = 'Form inbox is not configured.';
          section.append(p);
        } else if (validatedBackend === null || !validatedBackend.ok) {
          const ro = document.createElement('p');
          ro.className = 'liquid-readonly-notice';
          ro.textContent =
            'Read-only static mode — connect a Bring-Your-Own backend to enable visitor submissions.';
          section.append(ro);
        } else {
          const form = document.createElement('form');
          form.className = 'liquid-form';
          for (const field of policy.fields) {
            const label = document.createElement('label');
            label.textContent = sanitizeText(field.label ?? field.name, 60);
            if (field.type === 'select' && Array.isArray(field.options)) {
              const sel = document.createElement('select');
              sel.name = field.name;
              for (const opt of field.options) {
                const o = document.createElement('option');
                o.value = sanitizeText(opt, 60);
                o.textContent = sanitizeText(opt, 60);
                sel.append(o);
              }
              label.append(sel);
            } else {
              const input = document.createElement('input');
              input.type = field.type;
              input.name = field.name;
              if (field.required === true) input.required = true;
              if (typeof field.maxLen === 'number') input.maxLength = field.maxLen;
              label.append(input);
            }
            form.append(label);
          }
          const btn = document.createElement('button');
          btn.type = 'submit';
          btn.textContent = 'Submit for owner review';
          const notice = document.createElement('p');
          notice.className = 'liquid-submit-notice';
          notice.textContent = `Submits to ${validatedBackend.url.host} · Never enter passwords`;
          form.append(btn, notice);
          section.append(form);
        }
      } else if (block.type === 'tabs' && Array.isArray(block.tabs)) {
        const nav = document.createElement('div');
        nav.className = 'liquid-tabs-nav';
        const pane = document.createElement('div');
        pane.className = 'liquid-tabs-pane';
        let activeIdx = 0;
        const drawTab = () => {
          nav.replaceChildren();
          pane.replaceChildren();
          block.tabs?.forEach((t, idx) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = idx === activeIdx ? 'is-active' : '';
            b.textContent = sanitizeText(t.label, 40);
            b.addEventListener('click', () => {
              activeIdx = idx;
              drawTab();
            });
            nav.append(b);
          });
          const curTab = block.tabs?.[activeIdx];
          if (curTab) renderBlocks(pane, curTab.blocks);
        };
        drawTab();
        section.append(nav, pane);
      }
      host.append(section);
    }
  };

  const renderAll = () => {
    root.replaceChildren();
    if (view !== undefined) renderBlocks(root, view.blocks);
  };

  let disposed = false;
  for (const [colKey, colDef] of Object.entries(spec.collections)) {
    const lenses = colDef.lenses ?? [];
    const cached = collectionCache.get(colDef.source);
    if (cached !== undefined) {
      projectedData.set(colKey, applyLenses(cached.items, lenses));
    }
    const apply = (/** @type {CollectionData} */ data) => {
      if (disposed) return;
      projectedData.set(colKey, applyLenses(data.items, lenses));
      renderAll();
    };
    unsubs.push(subscribeCollection(colDef.source, apply));
    if (cached === undefined) {
      void loadSharedCollection(colDef.source).then(apply);
    }
  }

  renderAll();
  el.replaceChildren(root);

  return () => {
    disposed = true;
    for (const off of unsubs) off();
    root.replaceChildren();
  };
}
