import { isPlainObject, deepClone } from "../deep.mjs";
import { NPC_KINDS, NPC_VERSION, OVERRIDE_FIELDS, OVERRIDE_LIMITS, readNpc } from "../npc/npc.mjs";
import { readSummon, SUMMON_VERSION } from "../summons/summon.mjs";
import { LOOKS_VERSION, LOOK_LIMITS, readCard, readLooks } from "../looks/looks.mjs";
import { CATEGORIES_VERSION, readActorCategories } from "../categories/categories.mjs";
import { resourceMaxFormula } from "../progression/calculated.mjs";
import { fillRows } from "./complete.mjs";
import { lostIn } from "./settings.mjs";
import { showcaseFlag, shortShowcase } from "./music.mjs";

/**
 * A creature (NPC, mob, boss or summon) from short rules (AI Bridge, owner 2026-12-24). Pure.
 * c = { kind, name, img, token, hp, size, speed, cr, type, bio, attributes: { [id]: number | { value, modifier, dice } },
 *       resources: { [id]: number | { value, max } }, looks: [card], showcase: { img, subtitle, music }, summon: setup, categories: [id], system }
 * cfg: the world's progression settings (which attributes and resources exist).
 * → { data: actor data without its items, errors: [text] }
 */
export const CREATURE_SIZES = Object.freeze(["tiny", "sm", "med", "lg", "huge", "grg"]);
const CELLS = { tiny: 0.5, sm: 1, med: 1, lg: 2, huge: 3, grg: 4 };
const SIZE_WORD = { small: "sm", medium: "med", large: "lg", gargantuan: "grg" };
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const put = (o, path, v) => { const keys = path.split("."); let at = o; for (const k of keys.slice(0, -1)) at = at[k] ??= {}; at[keys.at(-1)] = v; };

export function creatureData(given, cfg) {
  const c = isPlainObject(given) ? deepClone(given) : {};
  const errors = [];
  const flags = {};
  const system = isPlainObject(c.system) ? c.system : {};
  const kind = c.kind ?? "npc";
  if (!NPC_KINDS.includes(kind)) errors.push(`kind: ${NPC_KINDS.join(", ")}`);
  const attrs = new Set((cfg?.attributes ?? []).map((a) => a.id));
  const pools = new Map((cfg?.resources ?? []).map((r) => [r.id, r]));

  const overrides = {};
  for (const [id, raw] of Object.entries(c.attributes ?? {})) {
    if (!attrs.has(id)) { errors.push(`attributes.${id}: no such attribute (${[...attrs].join(", ")})`); continue; }
    const o = typeof raw === "number" ? { value: raw } : raw;
    const clean = {};
    for (const f of OVERRIDE_FIELDS) {
      if (o?.[f] === undefined || o[f] === null) continue;
      const [lo, hi] = OVERRIDE_LIMITS[f];
      if (isInt(o[f], lo, hi)) clean[f] = o[f]; else errors.push(`attributes.${id}.${f}: ${lo} to ${hi}`);
    }
    if (Object.keys(clean).length) overrides[id] = clean;
  }
  flags.npc = { schemaVersion: NPC_VERSION, kind, overrides };

  const amount = (v) => (typeof v === "number" ? { value: v, max: v } : { value: v?.value ?? v?.max, max: v?.max ?? v?.value });
  const hp = c.hp ?? c.resources?.hp;
  if (hp !== undefined && hp !== null) {
    const a = amount(hp);
    if (isInt(a.max, 0, 999999) && isInt(a.value, 0, 999999)) { put(system, "attributes.hp.max", a.max); put(system, "attributes.hp.value", a.value); }
    else errors.push("hp: a whole number, or { \"value\": 20, \"max\": 40 }");
  }
  const kept = {};
  const typed = {};
  for (const [id, v] of Object.entries(c.resources ?? {})) {
    if (id === "hp") continue;
    const res = pools.get(id);
    if (!res) { errors.push(`resources.${id}: no such resource (${[...pools.keys()].join(", ")})`); continue; }
    const a = amount(v);
    if (!isInt(a.max, 0, 999999) || !isInt(a.value, 0, 999999)) { errors.push(`resources.${id}: a whole number, or { "value": 5, "max": 10 }`); continue; }
    kept[id] = a;
    // A max worked out by a formula: the number typed for this creature wins (services/progression npcMax).
    if (resourceMaxFormula(res)) typed[id] = a.max;
  }
  if (Object.keys(kept).length) flags.resources = kept;
  if (Object.keys(typed).length) flags.npcMax = { schemaVersion: 1, values: typed };

  const size = SIZE_WORD[c.size] ?? c.size;
  if (size !== undefined) { if (CREATURE_SIZES.includes(size)) put(system, "traits.size", size); else errors.push(`size: ${CREATURE_SIZES.join(", ")}`); }
  if (c.speed !== undefined) { if (Number.isFinite(c.speed) && c.speed >= 0) put(system, "attributes.movement.speeds.walk", String(c.speed)); else errors.push("speed: a number"); }
  if (c.cr !== undefined) { if (Number.isFinite(c.cr)) put(system, "details.cr", c.cr); else errors.push("cr: a number"); }
  if (c.bio !== undefined) put(system, "details.biography.value", String(c.bio));

  if (c.looks !== undefined) {
    const rows = fillRows(Array.isArray(c.looks) ? c.looks : [], "look");
    const cards = rows.map(readCard).filter(Boolean).slice(0, LOOK_LIMITS.cards);
    if (!Array.isArray(c.looks) || cards.length !== rows.length) errors.push(`looks: a list of up to ${LOOK_LIMITS.cards} looks`);
    flags.looks = { schemaVersion: LOOKS_VERSION, worn: null, cards };
  }
  if (c.showcase !== undefined) { const f = c.showcase === null ? null : showcaseFlag(c.showcase, errors); if (f) flags.showcase = f; }
  if (c.summon !== undefined) {
    const asked = { ...c.summon, ...(c.summon?.auras ? { auras: fillRows(c.summon.auras, "aura") } : {}) };
    flags.summon = readSummon({ ...asked, schemaVersion: SUMMON_VERSION });
    for (const p of lostIn(asked, flags.summon)) errors.push(`summon.${p}: not a value Buxa knows`);
    for (const a of flags.summon.auras) if (!a.effect) errors.push(`summon.auras.${a.id}.effect: pick an effect`);
  } else if (kind === "summon") flags.summon = readSummon({ schemaVersion: SUMMON_VERSION, resources: ["hp"], skills: true });
  if (Array.isArray(c.categories)) flags.categories = { schemaVersion: CATEGORIES_VERSION, list: c.categories };

  const proto = isPlainObject(c.prototypeToken) ? c.prototypeToken : {};
  if (c.token) put(proto, "texture.src", c.token);
  if (size && CELLS[size]) { proto.width ??= CELLS[size]; proto.height ??= CELLS[size]; }
  return {
    data: { type: "npc", system, flags, ...(c.img ? { img: c.img } : {}), ...(Object.keys(proto).length ? { prototypeToken: { name: c.name, ...proto } } : {}) },
    errors
  };
}

/** The same short form, read from a stored creature (its source data), without its items. */
export function shortCreature(src, cfg, moduleId = "buxaframework") {
  const f = src?.flags?.[moduleId] ?? {};
  const npc = readNpc(f.npc);
  const out = { kind: npc.kind, name: src.name, img: src.img };
  const token = src.prototypeToken?.texture?.src;
  if (token && token !== src.img) out.token = token;
  const hp = src.system?.attributes?.hp;
  if (hp) out.hp = { value: hp.value ?? 0, max: hp.max ?? 0 };
  const attributes = {};
  // A number left from an attribute the world no longer has counts for nothing: it is not said.
  const known = new Set((cfg?.attributes ?? []).map((a) => a.id));
  for (const [id, o] of Object.entries(npc.overrides)) if (!known.size || known.has(id)) attributes[id] = Object.keys(o).length === 1 && "value" in o ? o.value : o;
  if (Object.keys(attributes).length) out.attributes = attributes;
  const resources = {};
  for (const r of cfg?.resources ?? []) {
    const v = f.resources?.[r.id];
    if (r.id !== "hp" && v && (v.max || v.value)) resources[r.id] = { value: v.value ?? 0, max: v.max ?? 0 };
  }
  if (Object.keys(resources).length) out.resources = resources;
  const size = src.system?.traits?.size;
  if (size) out.size = size;
  const walk = Number(src.system?.attributes?.movement?.speeds?.walk ?? src.system?.attributes?.movement?.walk);
  if (Number.isFinite(walk) && walk > 0) out.speed = walk;
  if (Number.isFinite(src.system?.details?.cr)) out.cr = src.system.details.cr;
  const bio = src.system?.details?.biography?.value;
  if (bio) out.bio = bio;
  const cards = readLooks(f.looks).cards;
  if (cards.length) out.looks = cards;
  const show = shortShowcase(f.showcase);
  if (show) out.showcase = show;
  if (npc.kind === "summon") { const { schemaVersion: _v, ...setup } = readSummon(f.summon); out.summon = setup; }
  const cats = readActorCategories(f.categories);
  if (cats.length) out.categories = cats;
  return out;
}
