import { isPlainObject } from "../deep.mjs";
import { readNpc } from "../npc/npc.mjs";
import { BODIES, readPose } from "./pose.mjs";

/**
 * Summons (board 100, owner 2026-11-29). Pure.
 * A Summon is an NPC of kind "summon" (core/npc). Its own setup, actor flag `summon`:
 *   { schemaVersion, attributes: [attrId], resources: [resId], skills, effects, inventory, equipment, auras: [aura] }
 *   attributes / resources: the ones its sheet shows (none by default); the booleans turn whole sections on.
 *   categories: [catId] — what the summon itself counts as (an Undead spirit: "against Undead" bonuses hit it).
 *   grow: { hp?: formula, [attrId]: formula } (board 101) — numbers worked out from the SUMMONER when it is called
 *   ({lv} = the summoner's level, {a:str} = their Strength…); a summon already on the field keeps its numbers.
 *   body: "physical" (its own token) | "image" (a picture on its summoner's token, core/summons/pose) · picture: the
 *   image file it shows then ("" = its token's) · pose: how it stands until its summoner moves it (owner 2026-12-23)
 *   aura = { id, name, range (squares), who: "allies" | "enemies" | "everyone" | "summoner" | "actor" | "category", cat, actor (uuid),
 *            effect (effect or stack uuid), how: "inside" | "enter" | "turn", linger (turns kept after leaving, "inside") }
 *   Allies / enemies follow token disposition relative to the summon (friendly / hostile), not D&D rules.
 * The item or skill that calls it, rules.summon:
 *   { uuid (the Summon actor), count: "one" | "several" | "replace", max, lasts: "dismissed" | "turns", turns,
 *     body: "physical" | "image" | null (as the summon is set), place: "pick" (its summoner picks the square) | "beside",
 *     range (squares, "pick"), upkeep: { resource, amount } | null, need: { uuid, how: "owned" | "equipped" | "used" | "each" } | null,
 *     ends: { cantPay, itemGone, summonerDown, selfDown (it drops to 0 HP) } }
 * A summoned token carries flag `summoned`: { schemaVersion, by: summoner actor uuid, byToken, from: item uuid,
 *   left (turns, null = until dismissed), upkeep, need, ends, lingers: [{ actor, aura, effectId, left }],
 *   image: its pose | null (its own token), bound: true for a summon kept in its summoner's inventory }
 */
export const SUMMON_VERSION = 1;
export const AURA_WHO = Object.freeze(["allies", "enemies", "everyone", "summoner", "actor", "category"]);
export const AURA_HOW = Object.freeze(["inside", "enter", "turn"]);
export const SUMMON_COUNT = Object.freeze(["one", "several", "replace"]);
export const SUMMON_PLACE = Object.freeze(["pick", "beside"]);
export const NEED_HOW = Object.freeze(["owned", "equipped", "used", "each"]);
export const SUMMON_LIMITS = Object.freeze({ auras: 8, range: 30, max: 10, turns: 99, linger: 20, reach: 30 });
const ID = /^[A-Za-z0-9]{1,24}$/;
const ids = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === "string" && x))].slice(0, 40) : []);
const int = (v, lo, hi, d) => (Number.isInteger(v) ? Math.min(hi, Math.max(lo, v)) : d);
const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");

export function readAura(a) {
  if (!isPlainObject(a) || !ID.test(a.id ?? "")) return null;
  return {
    id: a.id, name: str(a.name, 60), range: int(a.range, 1, SUMMON_LIMITS.range, 3), who: AURA_WHO.includes(a.who) ? a.who : "allies",
    cat: str(a.cat, 40), actor: str(a.actor, 300), effect: str(a.effect, 300), how: AURA_HOW.includes(a.how) ? a.how : "inside", linger: int(a.linger, 0, SUMMON_LIMITS.linger, 0)
  };
}

const GROW_KEY = /^[A-Za-z0-9_-]{1,40}$/;
/** Board 101: which numbers grow, and their formulas (text; an empty one is dropped). */
export function readGrow(g) {
  const out = {};
  if (!isPlainObject(g)) return out;
  for (const [k, v] of Object.entries(g)) if (GROW_KEY.test(k) && !(k in Object.prototype) && typeof v === "string" && v.trim()) out[k] = v.slice(0, 400);
  return out;
}

/**
 * Board 101: the called summon's numbers. grow: readGrow · run(formula) → number | null (the summoner's numbers)
 * npc: the summon's own npc flag. → { hp: number | null, npc: next npc flag | null } (nothing grows → both null)
 */
export function growNumbers(grow, run, npc) {
  let hp = null;
  const overrides = { ...(isPlainObject(npc?.overrides) ? npc.overrides : {}) };
  let any = false;
  for (const [k, f] of Object.entries(grow ?? {})) {
    const v = run(f);
    if (!Number.isFinite(v)) continue;
    if (k === "hp") { hp = Math.max(1, Math.round(v)); continue; }
    overrides[k] = { ...(isPlainObject(overrides[k]) ? overrides[k] : {}), value: Math.max(0, Math.round(v)) };
    any = true;
  }
  return { hp, npc: any ? { ...(isPlainObject(npc) ? npc : {}), schemaVersion: npc?.schemaVersion ?? 1, kind: npc?.kind ?? "summon", overrides } : null };
}

export function readSummon(flag) {
  const f = isPlainObject(flag) && flag.schemaVersion === SUMMON_VERSION ? flag : {};
  return {
    schemaVersion: SUMMON_VERSION, attributes: ids(f.attributes), resources: ids(f.resources), categories: ids(f.categories),
    skills: f.skills === true, effects: f.effects === true, inventory: f.inventory === true, equipment: f.equipment === true, noSlots: ids(f.noSlots),
    auras: (Array.isArray(f.auras) ? f.auras : []).map(readAura).filter(Boolean).slice(0, SUMMON_LIMITS.auras),
    grow: readGrow(f.grow), body: BODIES.includes(f.body) ? f.body : "physical", picture: str(f.picture, 500), pose: readPose(f.pose)
  };
}

/**
 * A Summon and a creature bound to a character are played by players, so they wear things by the players' rules: slots,
 * levels, types (owner 2026-12-27). Other NPCs are the GM's: anything can be put on, no slots.
 */
export const wearsLikePlayers = (flags) => readNpc(flags?.npc).kind === "summon" || Boolean(flags?.boundTo);

/** The equipment slots one Summon has: none when its Equipment is off, else all but the ones the GM took away. */
export function summonLayout(flags, layout) {
  if (readNpc(flags?.npc).kind !== "summon") return layout;
  const s = readSummon(flags?.summon);
  if (s.equipment && !s.noSlots.length) return layout;
  return { ...layout, slots: s.equipment ? layout.slots.filter((x) => !s.noSlots.includes(x.id)) : [] };
}

/** Summon setup edits. op: { kind: "toggle" | "list" | "addAura" | "aura" | "removeAura", ... } → next setup */
export function summonEdit(s, op) {
  switch (op.kind) {
    case "toggle": return ["skills", "effects", "inventory", "equipment"].includes(op.field) ? { ...s, [op.field]: !s[op.field] } : s;
    case "list": {
      if (!["attributes", "resources", "categories", "noSlots"].includes(op.field)) return s;
      const has = s[op.field].includes(op.id);
      return { ...s, [op.field]: has ? s[op.field].filter((x) => x !== op.id) : [...s[op.field], op.id] };
    }
    case "addAura": return s.auras.length >= SUMMON_LIMITS.auras ? s : { ...s, auras: [...s.auras, readAura({ id: op.id, name: op.name ?? "", range: 3 })] };
    case "aura": return { ...s, auras: s.auras.map((a) => (a.id === op.id ? readAura({ ...a, ...op.patch }) ?? a : a)) };
    case "removeAura": return { ...s, auras: s.auras.filter((a) => a.id !== op.id) };
    case "grow": return { ...s, grow: readGrow({ ...s.grow, [op.key]: op.formula }) };
    case "body": return BODIES.includes(op.body) ? { ...s, body: op.body } : s;
    case "picture": return { ...s, picture: str(op.picture, 500) };
    case "pose": return { ...s, pose: readPose({ ...s.pose, ...op.patch }) };
    default: return s;
  }
}

/** The calling item's summon rules, read safely (null = this item summons nothing). */
export function readSummonRule(r) {
  if (!isPlainObject(r) || typeof r.uuid !== "string" || !r.uuid) return null;
  const up = isPlainObject(r.upkeep) && typeof r.upkeep.resource === "string" && r.upkeep.resource ? { resource: r.upkeep.resource, amount: int(r.upkeep.amount, 1, 999999, 1) } : null;
  const need = isPlainObject(r.need) && typeof r.need.uuid === "string" && r.need.uuid ? { uuid: r.need.uuid, how: NEED_HOW.includes(r.need.how) ? r.need.how : "owned" } : null;
  const e = isPlainObject(r.ends) ? r.ends : {};
  return {
    uuid: r.uuid, count: SUMMON_COUNT.includes(r.count) ? r.count : "one", max: int(r.max, 1, SUMMON_LIMITS.max, 3),
    lasts: r.lasts === "turns" ? "turns" : "dismissed", turns: int(r.turns, 1, SUMMON_LIMITS.turns, 3), upkeep: up, need,
    body: BODIES.includes(r.body) ? r.body : null, place: SUMMON_PLACE.includes(r.place) ? r.place : "pick", range: int(r.range, 1, SUMMON_LIMITS.reach, 6),
    ends: { cantPay: e.cantPay !== false, itemGone: e.itemGone !== false, summonerDown: e.summonerDown === true, selfDown: e.selfDown === true }
  };
}
export const newSummonRule = (uuid = "") => ({ uuid, count: "one", max: 3, lasts: "dismissed", turns: 3, body: null, place: "pick", range: 6, upkeep: null, need: null, ends: { cantPay: true, itemGone: true, summonerDown: false, selfDown: true } });

/**
 * Before calling: is it allowed, and which summons go first? active: this summoner's summons from this item (token ids).
 * hasItem: { owned, equipped } of the needed item. → { ok, replace: [tokenId] } | { ok: false, reason }
 */
export function callPlan(rule, active, hasItem = { owned: true, equipped: true }) {
  if (rule.need) {
    if (!hasItem.owned) return { ok: false, reason: "needs-item" };
    if (rule.need.how === "equipped" && !hasItem.equipped) return { ok: false, reason: "needs-equipped" };
  }
  if (rule.count === "replace") return { ok: true, replace: [...active] };
  if (rule.count === "one" && active.length) return { ok: false, reason: "already-out" };
  if (rule.count === "several" && active.length >= rule.max) return { ok: false, reason: "too-many" };
  return { ok: true, replace: [] };
}

/** How a call shows its summon: the item's own choice, else the summon's. setup: readSummon */
export const bodyOf = (rule, setup) => rule?.body ?? setup?.body ?? "physical";

/** The flag a new summoned token carries. */
export const summonedFlag = (rule, { by, byToken, from, image = null }) => ({
  schemaVersion: SUMMON_VERSION, by, byToken: byToken ?? null, from, left: rule.lasts === "turns" ? rule.turns : null,
  upkeep: rule.upkeep, need: rule.need, ends: rule.ends, lingers: [], image
});
/** A summon kept in its summoner's inventory (core/summons/companions): nothing ends it but sending it back. */
export const boundFlag = ({ by, byToken, image = null }) => ({
  schemaVersion: SUMMON_VERSION, by, byToken: byToken ?? null, from: "", left: null, upkeep: null, need: null,
  ends: { cantPay: false, itemGone: false, summonerDown: false, selfDown: false }, lingers: [], image, bound: true
});

export function readSummoned(flag) {
  if (!isPlainObject(flag) || flag.schemaVersion !== SUMMON_VERSION || typeof flag.by !== "string") return null;
  const r = readSummonRule({ uuid: "x", upkeep: flag.upkeep, need: flag.need, ends: flag.ends }) ?? {};
  return {
    by: flag.by, byToken: typeof flag.byToken === "string" ? flag.byToken : null, from: str(flag.from, 300),
    image: isPlainObject(flag.image) ? readPose(flag.image) : null, bound: flag.bound === true,
    left: Number.isInteger(flag.left) && flag.left > 0 ? flag.left : null, upkeep: r.upkeep ?? null, need: r.need ?? null, ends: r.ends,
    lingers: (Array.isArray(flag.lingers) ? flag.lingers : []).filter((l) => isPlainObject(l) && typeof l.actor === "string" && typeof l.effectId === "string").map((l) => ({ actor: l.actor, aura: str(l.aura, 24), effectId: l.effectId, left: int(l.left, 0, 99, 0) }))
  };
}

/** Whether a token (document or its data) is a picture on its summoner's token: map zones and movement leave it alone. */
export const isPicture = (token) => { const s = (token?._source ?? token)?.flags?.buxaframework?.summoned; return isPlainObject(s) && isPlainObject(s.image); };

/**
 * The start of the summoner's turn: what keeps the summon. resource → { value } | null; item: { owned, equipped, count }.
 * → { pay: { resource, amount } | null, consume: uuid | null, end: reason | null }
 */
export function upkeepCheck(s, { resource, item }) {
  if (s.need && s.ends.itemGone) {
    if (!item.owned) return { pay: null, consume: null, end: "item-gone" };
    if (s.need.how === "equipped" && !item.equipped) return { pay: null, consume: null, end: "item-gone" };
    if (s.need.how === "each" && !(item.count > 0)) return { pay: null, consume: null, end: "item-gone" };
  }
  if (s.upkeep) {
    const r = resource(s.upkeep.resource);
    if ((r?.value ?? 0) < s.upkeep.amount) return { pay: null, consume: null, end: s.ends.cantPay ? "cant-pay" : null };
  }
  return { pay: s.upkeep, consume: s.need?.how === "each" ? s.need.uuid : null, end: null };
}

/** The end of the summoner's turn (n: turns, more when turns were jumped over): timed summons count down. → { left, end: bool } */
export const tickSummon = (s, n = 1) => (s.left === null ? { left: null, end: false } : { left: Math.max(0, s.left - n), end: s.left - n <= 0 });

/** Lingering auras of one actor count down n turns (played or jumped over). → { next (kept lingers), ended (run out) } */
export function tickLingers(lingers, actorUuid, n = 1) {
  const next = [];
  const ended = [];
  for (const l of lingers) {
    if (l.actor !== actorUuid) next.push(l);
    else if (l.left - n > 0) next.push({ ...l, left: l.left - n });
    else ended.push(l);
  }
  return { next, ended };
}

/**
 * Who an aura reaches. center: the summon's centre; tokens: [{ id, actorUuid, baseUuid, x, y (centres), disposition, tags }];
 * summon: { disposition, by (summoner actor uuid), id }. gridSize: pixels per square. → [token id]
 */
export function auraTargets(aura, { center, summon, tokens, gridSize }) {
  const reach = aura.range * gridSize + gridSize / 2;
  return tokens.filter((t) => {
    if (t.id === summon.id) return false;
    if (Math.hypot(t.x - center.x, t.y - center.y) > reach) return false;
    if (aura.who === "summoner") return t.actorUuid === summon.by;
    if (aura.who === "actor") return Boolean(aura.actor) && (t.actorUuid === aura.actor || t.baseUuid === aura.actor);
    if (aura.who === "category") return (t.tags ?? []).includes(aura.cat);
    if (aura.who === "allies") return t.disposition === summon.disposition || t.actorUuid === summon.by;
    if (aura.who === "enemies") return t.disposition !== summon.disposition && t.actorUuid !== summon.by && t.disposition !== 0;
    return true;
  }).map((t) => t.id);
}

/** Who stepped in and who left an aura. → { entered, left } */
export function auraChange(before, now) {
  const b = new Set(before);
  const n = new Set(now);
  return { entered: [...n].filter((x) => !b.has(x)), left: [...b].filter((x) => !n.has(x)) };
}
