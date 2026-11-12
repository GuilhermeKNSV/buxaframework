/**
 * Quick creation of items and effects (owner 2026-11-12; design m5/NewItemEffect, board 23). Pure.
 */
import { defaultItemRules, ITEM_RULES_VERSION, validateItemRules } from "../items/rules.mjs";
import { defaultEffect } from "../effects/template.mjs";
import { RARITIES } from "../rarity.mjs";

/** "What is it?" in plain words → the dnd5e item type behind it (and, through it, where it equips). */
export const ITEM_KINDS = Object.freeze([
  { id: "weapon", type: "weapon", icon: "fa-sword" },
  { id: "gear", type: "equipment", icon: "fa-shield-halved" },
  { id: "consumable", type: "consumable", icon: "fa-flask" },
  { id: "tool", type: "tool", icon: "fa-screwdriver-wrench" },
  { id: "loot", type: "loot", icon: "fa-gem" },
  { id: "container", type: "container", icon: "fa-sack" },
  { id: "feature", type: "feat", icon: "fa-wand-sparkles" }
]);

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
 * Data for a new world item. d: { name, img, rarity, kind: ITEM_KINDS id, magic, folder }
 * → { ok: true, data } | { ok: false, problems }
 */
export function newItemData(d) {
  const kind = ITEM_KINDS.find((k) => k.id === d.kind) ?? ITEM_KINDS[0];
  const name = String(d.name ?? "").trim();
  const rules = { ...defaultItemRules(), rarity: RARITIES.includes(d.rarity) ? d.rarity : "common", kind: d.magic ? "magic" : "item", schemaVersion: ITEM_RULES_VERSION };
  const problems = validateItemRules(rules);
  if (!name) problems.push("name");
  if (problems.length) return { ok: false, problems };
  const data = { name, type: kind.type, folder: d.folder ?? null, flags: { buxaframework: { item: rules } } };
  if (d.img) data.img = d.img;
  return { ok: true, data };
}
