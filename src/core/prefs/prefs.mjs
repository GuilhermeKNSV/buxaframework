/**
 * Player settings (board 46, owner 2026-11-14). Pure.
 * Each player setting has a world default (a world setting the GM sets in Buxa settings → Player defaults) and the
 * player's own value (client setting `myPrefs` = { schemaVersion, values: { id: value } }, only what they changed).
 * The value used: the player's own if valid, else the world default if valid, else the built-in default.
 */
import { isPlainObject } from "../deep.mjs";

export const PREFS_VERSION = 1;

export const PREFS = Object.freeze([
  { id: "carouselShow", kind: "toggle", world: "pdCarouselShow", def: true, section: "display" },
  { id: "carouselSize", kind: "range", world: "pdCarouselSize", def: 100, min: 50, max: 150, step: 5, section: "display" },
  { id: "carouselPosition", kind: "choice", world: "pdCarouselPosition", def: "top", choices: ["top", "bottom"], section: "display" },
  { id: "carouselPlate", kind: "choice", world: "pdCarouselPlate", def: "mine", choices: ["mine", "always", "never"], section: "display" },
  { id: "hotbarSize", kind: "range", world: "pdHotbarSize", def: 100, min: 60, max: 140, step: 5, section: "display" },
  { id: "noticeSeconds", kind: "number", world: "pdNoticeSeconds", def: 3, min: 1, max: 10, step: 1, section: "display" },
  { id: "motion", kind: "choice", world: "pdMotion", def: "full", choices: ["full", "reduced"], section: "display" },
  // Owner 2026-12-23: your own dice open the chat (ui/chat/chat-on-roll).
  { id: "chatOnRoll", kind: "toggle", world: "pdChatOnRoll", def: true, section: "display" },
  // Board 72 A: right-clicking a token opens Buxa's card, or Foundry's own HUD.
  { id: "tokenMenu", kind: "choice", world: "pdTokenMenu", def: "buxa", choices: ["buxa", "foundry"], section: "display" }
].map((p) => Object.freeze(p)));

export const prefDef = (id) => PREFS.find((p) => p.id === id) ?? null;

/** Is v a value this setting can hold? */
export function validPref(p, v) {
  if (!p) return false;
  if (p.kind === "toggle") return typeof v === "boolean";
  if (p.kind === "choice") return p.choices.includes(v);
  if (p.kind === "range" || p.kind === "number") return typeof v === "number" && Number.isFinite(v) && v >= p.min && v <= p.max;
  return false;
}

/** The player's stored values, cleaned (ADR 0001: unknown or unreadable data is left out). */
export function readMine(raw) {
  if (!isPlainObject(raw) || raw.schemaVersion !== PREFS_VERSION || !isPlainObject(raw.values)) return { schemaVersion: PREFS_VERSION, values: {} };
  const values = {};
  for (const [id, v] of Object.entries(raw.values)) if (validPref(prefDef(id), v)) values[id] = v;
  return { schemaVersion: PREFS_VERSION, values };
}

/** The value used for id. worldValue: the world default as stored (may be unset or invalid). */
export function effectivePref(id, mine, worldValue) {
  const p = prefDef(id);
  if (!p) return undefined;
  const m = readMine(mine).values;
  if (id in m) return m[id];
  return validPref(p, worldValue) ? worldValue : p.def;
}

/** A raw form value turned into the setting's type. → { ok, value } | { ok: false } */
export function parsePref(id, raw) {
  const p = prefDef(id);
  if (!p) return { ok: false };
  let v = raw;
  if (p.kind === "toggle") v = raw === true || raw === "true";
  if (p.kind === "range" || p.kind === "number") v = Number(raw);
  return validPref(p, v) ? { ok: true, value: v } : { ok: false };
}

/** The player's settings with id set (a value equal to the world default is still kept: they chose it). */
export function setMine(mine, id, value) {
  if (!validPref(prefDef(id), value)) return { ok: false };
  const m = readMine(mine);
  return { ok: true, mine: { ...m, values: { ...m.values, [id]: value } } };
}

/** Back to the world default: one setting, or all of them (id null). */
export function resetMine(mine, id = null) {
  const m = readMine(mine);
  if (id === null) return { ...m, values: {} };
  const { [id]: _gone, ...rest } = m.values;
  return { ...m, values: rest };
}
