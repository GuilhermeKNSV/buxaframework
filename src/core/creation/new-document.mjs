/**
 * Quick creation of items and effects (owner 2026-11-12; design m5/NewItemEffect, board 23). Pure.
 */
import { validateItemRules } from "../items/rules.mjs";
import { defaultEffect } from "../effects/template.mjs";
import { withKind } from "../npc/npc.mjs";
import { newItemRules } from "../items/new-rules.mjs";
import { RARITIES } from "../rarity.mjs";

/**
 * Owner 2026-12-05: no "What is it?" at creation. Picking a dnd5e type there locked items into it (materials made
 * as Weapon went to weapon slots). Every new item is dnd5e "loot", the type with no behaviour of its own; stacking,
 * equipping, dice and the type label are all Buxa settings in Configure. Skills and DNA stay dnd5e features.
 */
export const NEW_ITEM_TYPE = "loot";

/** Ready setups for a new effect ("Start from"). Each returns a full, valid effect. resource: the health resource id. */
export const EFFECT_STARTS = Object.freeze(["dot", "hot", "boost", "condition", "once", "empty"]);
export function effectStart(id, { resource = "hp", attribute = "str" } = {}) {
  const e = defaultEffect();
  const pay = (op, value) => ({ kind: "resource", op, resource, amount: { mode: "dice", value }, label: "" });
  switch (id) {
    case "dot": return { ...e, turns: 3, countAt: "end", nature: "harmful", triggers: { ...e.triggers, end: { on: true, payloads: [pay("drain", "1d4")] } } };
    case "hot": return { ...e, turns: 3, countAt: "start", nature: "helpful", triggers: { ...e.triggers, start: { on: true, payloads: [pay("fill", "1d4")] } } };
    case "boost": return { ...e, mode: "passive", nature: "helpful", modifiers: [{ target: { kind: "attribute", key: attribute, field: "value" }, mode: "flat", value: 1 }] };
    case "condition": return { ...e, mode: "permanent" };
    case "once": return { ...e, turns: 1, triggers: { ...e.triggers, apply: { on: true, payloads: [pay("drain", "1d6")] } } };
    default: return e;
  }
}

/**
 * Data for a new world item. d: { name, img, rarity, skill: "" | "magic" | "passive" | "branch" | "form" (owner 2026-11-14; board 95), folder }
 * → { ok: true, data } | { ok: false, problems }
 */
export function newItemData(d) {
  const name = String(d.name ?? "").trim();
  const rules = newItemRules(d);
  const problems = validateItemRules(rules);
  if (!name) problems.push("name");
  if (problems.length) return { ok: false, problems };
  // A skill is a dnd5e feature (no weapon or equipment data); board 57 A.
  const data = { name, type: rules.kind === "item" ? NEW_ITEM_TYPE : "feat", folder: d.folder ?? null, flags: { buxaframework: { item: rules } } };
  if (d.img) data.img = d.img;
  return { ok: true, data };
}

/**
 * New actor presets (directories R21, board 39 A): creation-time choices, not new document types. Player is the
 * character type; NPC, Boss and Mob are the npc type with its kind stored (owner 2026-11-14; no Visual sheet). Owner 2026-11-14: nothing else
 * (encounter, group, vehicle are left out).
 * types: the system's actor types (CONFIG.Actor.documentClass.TYPES without "base").
 */
export function actorPresets(types) {
  const out = [];
  if (types.includes("character")) out.push({ id: "player", type: "character" });
  if (types.includes("npc")) out.push({ id: "npc", type: "npc", kind: "npc" }, { id: "boss", type: "npc", kind: "boss" }, { id: "mob", type: "npc", kind: "mob" }, { id: "summon", type: "npc", kind: "summon" });
  return out;
}

/** The new actor's data. d: { name, img, folder, preset } → { ok, data } | { ok: false, reason } */
export function newActorData(d, presets) {
  const p = presets.find((x) => x.id === d.preset);
  const name = String(d.name ?? "").trim().slice(0, 120);
  if (!p) return { ok: false, reason: "preset" };
  if (!name) return { ok: false, reason: "name" };
  const data = { name, type: p.type, folder: d.folder ?? null };
  if (d.img) data.img = d.img;
  if (p.kind) data.flags = { buxaframework: { npc: withKind(null, p.kind) } };
  return { ok: true, data };
}

/** How many to make at once (owner 2026-12-05: "create 5 or 10 and configure each one later"). */
export const NEW_COUNT_MAX = 50;
export const newCount = (raw) => { const n = Math.trunc(Number(raw)); return Number.isFinite(n) ? Math.min(NEW_COUNT_MAX, Math.max(1, n)) : 1; };
/** Their names: the name as typed for one, numbered for several ("Bandit 1", "Bandit 2"…). */
export const newNames = (name, n) => (n <= 1 ? [name] : Array.from({ length: n }, (_, i) => `${name} ${i + 1}`));

/**
 * The choices remembered from last time (this browser's localStorage), kept only when still valid: a damaged or
 * outdated value is dropped so the window starts on its defaults instead of failing every creation.
 */
const REMEMBER_OK = Object.freeze({
  rarity: (v) => RARITIES.includes(v),
  skill: (v) => ["", "magic", "passive", "branch", "form", "mob", "dna"].includes(v),
  start: (v) => EFFECT_STARTS.includes(v),
  nature: (v) => v === "helpful" || v === "harmful",
  preset: (v) => v.length > 0
});
export function rememberedChoices(stored, fields) {
  const out = {};
  if (!stored || typeof stored !== "object") return out;
  for (const k of fields) if (typeof stored[k] === "string" && REMEMBER_OK[k]?.(stored[k])) out[k] = stored[k];
  return out;
}
