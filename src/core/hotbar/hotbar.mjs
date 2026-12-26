/**
 * Hotbar data and actions (M8; spec hotbar-hud R5, R6, R8, R13–R16, R38–R41, I1–I7; owner board 31 A). Pure.
 *
 * User flag `hotbar` = {
 *   schemaVersion, enabled, locked, rows, cols, accent, tabs: [{ id, name }], active,
 *   orbs: [{ resource, show }] × 4 (the bars by the portrait; owner 2026-12-05: up to four, so a new resource shows),
 *   bindings: { [actorUuid]: { [tabId]: { "row,col": itemId } } }
 * }
 * Slots are keyed by tab, row and column, never a linear index (R6): resizing hides slots, never moves them.
 * Shortcuts are references; nothing here touches items (I1).
 * A slot can also hold one attack of an item (board 113 A): "itemId~attackId" (combat dice rework).
 */
import { isPlainObject } from "../deep.mjs";

export const HOTBAR_VERSION = 1;
export const HOTBAR_BARS = 4;
export const HOTBAR_LIMITS = Object.freeze({ tabs: 12, rows: [1, 4], cols: [4, 14], name: 16 });
const COLOR = /^#[0-9a-f]{6}$/i;
const ID = /^[A-Za-z0-9_-]{1,32}$/;

export const defaultHotbar = () => ({
  schemaVersion: HOTBAR_VERSION, enabled: false, locked: false, rows: 1, cols: 10, accent: "#d9b25a",
  tabs: [{ id: "t1", name: "" }, { id: "t2", name: "" }, { id: "t3", name: "" }], active: "t1",
  orbs: Array.from({ length: HOTBAR_BARS }, () => ({ resource: "auto", show: true })), bindings: {}
});
/** The bar's first colour, before it matched the rest of Buxa's gold: whoever still has it never picked it. */
const OLD_ACCENT = "#bc965b";

// Actor uuids and tab ids are data: only own entries count, and "__proto__" is never a key (it would set a prototype).
const own = (o, k) => (o && Object.hasOwn(o, k) ? o[k] : undefined);
const safeKey = (k) => typeof k === "string" && k !== "__proto__";
const intIn = (v, [lo, hi]) => Number.isInteger(v) && v >= lo && v <= hi;
const key = (r, c) => `${r},${c}`;
/** The size typed in the settings: a field left blank keeps the current value (never 0); anything else goes as typed. */
export function gridInput(h, raw) {
  const pick = (v, cur) => (v === undefined || v === null || String(v).trim() === "" ? cur : Number(v));
  return { rows: pick(raw?.rows, h.rows), cols: pick(raw?.cols, h.cols) };
}
/** A bar's resource: an id, "none", or "auto"; missing, null or blank means "auto" (one value, so a save never sees a change that isn't one). */
const orbResource = (v) => (typeof v === "string" && v ? v : "auto");

/** Read the flag; anything malformed falls back field by field, never misread (ADR 0001). */
export function readHotbar(flag) {
  const d = defaultHotbar();
  if (!isPlainObject(flag) || flag.schemaVersion !== HOTBAR_VERSION) return d;
  const tabs = Array.isArray(flag.tabs) ? flag.tabs.filter((t) => isPlainObject(t) && ID.test(t.id ?? "")).slice(0, HOTBAR_LIMITS.tabs)
    .map((t) => ({ id: t.id, name: typeof t.name === "string" ? t.name.slice(0, HOTBAR_LIMITS.name) : "" })) : [];
  const out = {
    ...d,
    enabled: flag.enabled === true, locked: flag.locked === true,
    rows: intIn(flag.rows, HOTBAR_LIMITS.rows) ? flag.rows : d.rows,
    cols: intIn(flag.cols, HOTBAR_LIMITS.cols) ? flag.cols : d.cols,
    accent: COLOR.test(flag.accent ?? "") && flag.accent.toLowerCase() !== OLD_ACCENT ? flag.accent : d.accent,
    tabs: tabs.length ? tabs : d.tabs,
    orbs: d.orbs.map((_, i) => ({ resource: orbResource(flag.orbs?.[i]?.resource), show: flag.orbs?.[i]?.show !== false })),
    bindings: {}
  };
  out.active = out.tabs.some((t) => t.id === flag.active) ? flag.active : out.tabs[0].id;
  for (const [actor, tabsMap] of Object.entries(isPlainObject(flag.bindings) ? flag.bindings : {})) {
    if (!safeKey(actor) || !isPlainObject(tabsMap)) continue;
    const clean = {};
    for (const [tab, slots] of Object.entries(tabsMap)) {
      if (!safeKey(tab) || !isPlainObject(slots)) continue;
      const s = {};
      for (const [k, id] of Object.entries(slots)) if (/^\d+,\d+$/.test(k) && typeof id === "string" && id) s[k] = id;
      if (Object.keys(s).length) clean[tab] = s;
    }
    if (Object.keys(clean).length) out.bindings[actor] = clean;
  }
  return out;
}

/** The visible grid of one tab for one actor: [{ r, c, key, itemId }] in reading order (R6). */
export function slotsOf(h, actor, tabId = h.active) {
  const map = own(own(h.bindings, actor), tabId) ?? {};
  const out = [];
  for (let r = 0; r < h.rows; r++) for (let c = 0; c < h.cols; c++) out.push({ r, c, key: key(r, c), itemId: map[key(r, c)] ?? null });
  return out;
}

/** A slot value → { itemId, attack } (attack: null for the whole item). */
export function slotRef(id) {
  const i = typeof id === "string" ? id.indexOf("~") : -1;
  return i < 0 ? { itemId: id ?? null, attack: null } : { itemId: id.slice(0, i), attack: id.slice(i + 1) || null };
}
export const attackSlot = (itemId, attackId) => `${itemId}~${attackId}`;

/** Where an item is bound for this actor ([{ tab, key }]). exact: only that very value (an attack slot is not the item). */
export function placesOf(h, actor, itemId, { exact = false } = {}) {
  const out = [];
  const hit = (id) => id === itemId || (!exact && slotRef(id).itemId === itemId && !slotRef(itemId).attack);
  for (const [tab, map] of Object.entries(own(h.bindings, actor) ?? {})) for (const [k, id] of Object.entries(map)) if (hit(id)) out.push({ tab, key: k });
  return out;
}

/** Is this place on screen? A smaller grid hides slots without clearing them (R6). */
const shows = (h, p) => { const [r, c] = p.key.split(",").map(Number); return r < h.rows && c < h.cols && h.tabs.some((t) => t.id === p.tab); };
/** How many shortcuts the grid's size hides, over every character. */
export const hiddenCount = (h) => Object.values(h.bindings).reduce((n, b) => n + Object.entries(b).reduce((m, [tab, map]) => m + Object.keys(map).filter((k) => !shows(h, { tab, key: k })).length, 0), 0);
/** The first empty slot: the open page first, then the others. */
function firstFree(h, actor) {
  for (const tab of [h.active, ...h.tabs.map((t) => t.id).filter((id) => id !== h.active)]) {
    const free = slotsOf(h, actor, tab).find((s) => !s.itemId);
    if (free) return { tab, key: free.key };
  }
  return null;
}
/** Where this very shortcut can be seen (one hidden by a smaller grid does not count as "on the bar"). */
export const shownPlaces = (h, actor, itemId) => placesOf(h, actor, itemId, { exact: true }).filter((p) => shows(h, p));

const clone = (h) => structuredClone(h);
const setSlot = (h, actor, tab, k, itemId) => {
  if (!safeKey(actor) || !safeKey(tab) || !safeKey(k)) return;
  const b = own(h.bindings, actor) ?? (h.bindings[actor] = {});
  const t = own(b, tab) ?? (b[tab] = {});
  if (itemId) t[k] = itemId; else delete t[k];
  if (!Object.keys(t).length) delete b[tab];
  if (!Object.keys(b).length) delete h.bindings[actor];
};
const nextTabId = (h) => { let n = h.tabs.length + 1; while (h.tabs.some((t) => t.id === `t${n}`)) n++; return `t${n}`; };

/**
 * Apply one action (R20: actions are applied in order to the latest data). → { ok, value } | { ok: false, reason }
 * Lock blocks assign, remove and move; use and layout stay allowed (R14).
 */
export function applyAction(flag, a) {
  const h = clone(readHotbar(flag));
  const locked = h.locked && ["assign", "put", "remove", "move", "add"].includes(a.type);
  if (locked) return { ok: false, reason: "locked" };
  switch (a.type) {
    case "toggle": h.enabled = a.on ?? !h.enabled; break;
    case "lock": h.locked = a.on ?? !h.locked; break;
    case "tab": if (!h.tabs.some((t) => t.id === a.tab)) return { ok: false, reason: "no-tab" }; h.active = a.tab; break;
    case "assign": setSlot(h, a.actor, a.tab, a.key, a.itemId); break;
    case "put": {
      // Dropped on a slot (R13: one place each). Whatever stood there takes the place the new one left, else the first
      // free slot; only a completely full bar loses it.
      const there = own(own(own(h.bindings, a.actor), a.tab), a.key) ?? null;
      if (there === a.itemId) break;
      const left = shownPlaces(h, a.actor, a.itemId)[0] ?? null;
      for (const p of placesOf(h, a.actor, a.itemId, { exact: true })) setSlot(h, a.actor, p.tab, p.key, null);
      setSlot(h, a.actor, a.tab, a.key, a.itemId);
      const to = there ? left ?? firstFree(h, a.actor) : null;
      if (to) setSlot(h, a.actor, to.tab, to.key, there);
      break;
    }
    case "remove":
      if (a.itemId) for (const p of placesOf(h, a.actor, a.itemId)) setSlot(h, a.actor, p.tab, p.key, null);
      else setSlot(h, a.actor, a.tab, a.key, null);
      break;
    case "move": {
      const at = (p) => own(own(own(h.bindings, a.actor), p?.tab), p?.key) ?? null;
      const from = at(a.from);
      if (!from) return { ok: false, reason: "empty" };
      const to = at(a.to);
      setSlot(h, a.actor, a.from.tab, a.from.key, to);
      setSlot(h, a.actor, a.to.tab, a.to.key, from);
      break;
    }
    case "add": {
      // R13, R41: no duplicates; active tab first, then the others.
      if (shownPlaces(h, a.actor, a.itemId).length) return { ok: false, reason: "already" };
      const free = firstFree(h, a.actor);
      if (!free) return { ok: false, reason: "full" };
      for (const p of placesOf(h, a.actor, a.itemId, { exact: true })) setSlot(h, a.actor, p.tab, p.key, null);
      setSlot(h, a.actor, free.tab, free.key, a.itemId);
      h.enabled = true;
      return { ok: true, value: h, placed: free };
    }
    case "grid":
      // I6: blank, boolean and non-numeric input is refused, not coerced.
      if (!intIn(a.rows, HOTBAR_LIMITS.rows) || !intIn(a.cols, HOTBAR_LIMITS.cols)) return { ok: false, reason: "bad-grid" };
      h.rows = a.rows; h.cols = a.cols; break;
    case "accent": if (!COLOR.test(a.color ?? "")) return { ok: false, reason: "bad-color" }; h.accent = a.color; break;
    case "orb": if (!Number.isInteger(a.index) || a.index < 0 || a.index >= HOTBAR_BARS) return { ok: false, reason: "bad-orb" }; h.orbs[a.index] = { resource: orbResource(a.resource), show: a.show !== false }; break;
    case "addTab": {
      if (h.tabs.length >= HOTBAR_LIMITS.tabs) return { ok: false, reason: "max-tabs" };
      const id = nextTabId(h);
      h.tabs.push({ id, name: "" });
      h.active = id;
      break;
    }
    case "renameTab": { const t = h.tabs.find((x) => x.id === a.tab); if (!t) return { ok: false, reason: "no-tab" }; t.name = String(a.name ?? "").slice(0, HOTBAR_LIMITS.name); break; }
    case "removeTab": {
      if (h.tabs.length <= 1) return { ok: false, reason: "last-tab" };
      const i = h.tabs.findIndex((t) => t.id === a.tab);
      if (i < 0) return { ok: false, reason: "no-tab" };
      h.tabs.splice(i, 1);
      for (const b of Object.values(h.bindings)) delete b[a.tab];
      for (const [k, b] of Object.entries(h.bindings)) if (!Object.keys(b).length) delete h.bindings[k];
      if (h.active === a.tab) h.active = h.tabs[Math.min(i, h.tabs.length - 1)].id;
      break;
    }
    case "forgetActor": delete h.bindings[a.actor]; break;
    default: return { ok: false, reason: "unknown" };
  }
  return { ok: true, value: h };
}

/** How many shortcuts a tab holds over every actor (the delete question, R16, R39). */
export const tabCount = (h, tab) => Object.values(h.bindings).reduce((n, b) => n + Object.keys(b[tab] ?? {}).length, 0);

/** Tab label: its name, else its position (R38). */
export const tabLabel = (h, tab) => tab.name || String(h.tabs.indexOf(tab) + 1);
