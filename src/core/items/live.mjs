import { isPlainObject } from "../deep.mjs";
import { plusOf, hasPlus, levelFrom, timesScale, addScale, scaleRules } from "../options/plus.mjs";
import { readPlayedRules } from "./played.mjs";
import { withMax, bonusesOn, chargesLive } from "./charge-rules.mjs";

/**
 * Special rules of items at play time (owner 2026-12-22). Pure.
 *
 * What one copy is at, its flag `live` (absent = a new copy):
 *   { wear: points lost, up: upgrade level, xp: mastery points, gems: [item data], identified, lifted (its curse),
 *     bound (put on once), unbound (the GM freed it) }
 * While a copy is not identified its flag `masked` holds the real name (the document carries the made-up one).
 */
const M = "buxaframework";
const count = (n) => (Number.isInteger(n) && n > 0 ? n : 0);
export function readLive(flags) {
  const l = isPlainObject(flags?.live) ? flags.live : {};
  return { wear: count(l.wear), up: count(l.up), xp: count(l.xp), gems: Array.isArray(l.gems) ? l.gems.filter(isPlainObject) : [], identified: l.identified === true, lifted: l.lifted === true, bound: l.bound === true, unbound: l.unbound === true };
}
/** Is this copy different from a new one? (Then it never joins a stack.) */
export const hasLive = (flags) => { const l = readLive(flags); return Boolean(l.wear || l.up || l.xp || l.gems.length || l.bound || l.unbound || l.lifted); };
const kindOf = (rules) => rules?.kind ?? "item";
export const itemPlus = (rules, id) => plusOf(rules, id, kindOf(rules));

export function wearOf(rules, live) {
  const d = itemPlus(rules, "durability");
  return d ? { max: d.max, left: Math.max(0, d.max - live.wear), rule: d } : null;
}
export function masteryOf(rules, live) {
  const m = itemPlus(rules, "mastery");
  return m ? { ...levelFrom(live.xp, m.xp, m.harder, m.max), max: m.max, rule: m } : null;
}
export const growSteps = (rules, level) => { const g = itemPlus(rules, "grows"); return g && Number.isFinite(level) ? Math.floor(Math.max(0, level) / g.every) : 0; };

/** Everything that raises this copy's numbers. more: raises of one use (a combo, a held charge). → { pct, dice, add } */
export function raiseOf(rules, live, { level = null, more = null } = {}) {
  const u = itemPlus(rules, "upgrade");
  const m = masteryOf(rules, live);
  return addScale(
    u ? timesScale(u, Math.min(live.up, u.max)) : null,
    m ? timesScale(m.rule, m.level) : null,
    timesScale(itemPlus(rules, "grows"), growSteps(rules, level)),
    more
  );
}

/**
 * "Bonuses only while…". now: { hp: { value, max }, dark: 0..1, zones: [names], forms: [ids and uuids on], fight: bool }
 */
export function whileHolds(rule, now) {
  if (!rule) return true;
  const pct = now.hp?.max > 0 ? (now.hp.value / now.hp.max) * 100 : 100;
  const name = (s) => String(s ?? "").trim().toLowerCase();
  switch (rule.when) {
    case "hpBelow": return pct < rule.pct;
    case "hpAbove": return pct >= rule.pct;
    case "night": return (now.dark ?? 0) >= 0.5;
    case "day": return (now.dark ?? 0) < 0.5;
    case "zone": return (now.zones ?? []).some((z) => name(z) === name(rule.zone));
    case "form": return rule.form ? (now.forms ?? []).includes(rule.form) : (now.forms ?? []).length > 0;
    case "fight": return now.fight === true;
    case "noFight": return now.fight !== true;
    default: return true;
  }
}

/** Broken by wear or by a failed upgrade: it gives nothing until it is repaired. */
export const isSpent = (rules, flags) => flags?.broken === true && Boolean(itemPlus(rules, "durability") || itemPlus(rules, "upgrade") || rules?.uses?.onExhaust === "break");
/** Does a copy of this item play differently from what its rules say? */
export const playsLive = (rules) => hasPlus(rules) || chargesLive(rules) || rules?.uses?.onExhaust === "break";

/**
 * The rules this copy plays with: raised, with its gems' bonuses, or without bonuses while it is broken or its
 * condition does not hold. The rules come back untouched when nothing special is set.
 * now: () → the state whileHolds reads (asked only when needed)
 * resolve(ref) → a number of who holds it, for a max that follows them (null: the plain max)
 */
export function liveRules(rules, flags, { level = null, now = () => ({}), more = null, resolve = null } = {}) {
  if (!rules || (!playsLive(rules) && !more)) return rules;
  const live = readLive(flags);
  let out = scaleRules(rules, raiseOf(rules, live, { level, more }));
  const m = masteryOf(rules, live);
  if (m?.level && m.rule.cooldown && out.limits?.cooldown > 0) out = { ...out, limits: { ...out.limits, cooldown: Math.max(0, out.limits.cooldown - m.rule.cooldown * m.level) } };
  const holes = itemPlus(rules, "sockets");
  if (holes && live.gems.length) out = { ...out, increases: [...(out.increases ?? []), ...live.gems.slice(0, holes.n).flatMap(gemBonuses)] };
  const only = itemPlus(rules, "while");
  if (isSpent(rules, flags) || !bonusesOn(rules, flags?.usage) || (only && !whileHolds(only, now()))) out = { ...out, increases: [] };
  return withMax(out, resolve);
}
export const gemBonuses = (data) => readPlayedRules(data?.flags?.[M])?.increases ?? [];
/** How much cheaper mastery makes it, in percent. */
export function masteryDiscount(rules, flags) { const m = masteryOf(rules, readLive(flags)); return m ? Math.min(100, m.rule.cost * m.level) : 0; }

const setKey = (s) => String(s ?? "").trim().toLowerCase();
/**
 * Set bonuses. worn: [{ name, uuid, img, rules }] (what is put on). Two copies of one piece count once; the bonuses
 * come from the piece that has the most of them, never twice. → [{ inc, from: { uuid, name, img } }]
 */
export function setBonuses(worn) {
  const sets = new Map();
  for (const w of worn) {
    const s = itemPlus(w.rules, "set");
    const key = setKey(s?.name);
    if (!key) continue;
    const e = sets.get(key) ?? { name: s.name.trim(), pieces: new Set(), best: null };
    e.pieces.add(setKey(w.name));
    const size = s.tiers.reduce((n, t) => n + 1 + t.bonuses.length, 0);
    if (!e.best || size > e.best.size) e.best = { size, tiers: s.tiers, w };
    sets.set(key, e);
  }
  return [...sets.values()].flatMap((e) => e.best.tiers.filter((t) => e.pieces.size >= t.n).flatMap((t) => t.bonuses).map((b) => ({ inc: { ...b, activation: "passive" }, from: { uuid: e.best.w.uuid, name: e.name, img: e.best.w.img } })));
}
/** How many different pieces of this item's set are put on. */
export function setCount(rules, worn) {
  const key = setKey(itemPlus(rules, "set")?.name);
  return key ? new Set(worn.filter((w) => setKey(itemPlus(w.rules, "set")?.name) === key).map((w) => setKey(w.name))).size : 0;
}

/** Why this item may not leave its owner, or null. ctx: { character: owned by a player character, worn } */
export function holdsOn(rules, flags, { character = false, worn = false } = {}) {
  const live = readLive(flags);
  if (worn && isCursed(rules, flags)) return "cursed";
  const b = itemPlus(rules, "bound");
  if (b && !live.unbound && (b.when === "pickup" ? character : live.bound)) return "bound";
  return null;
}
export const isCursed = (rules, flags) => Boolean(itemPlus(rules, "cursed")) && !readLive(flags).lifted;

// ── Unidentified ────────────────────────────────────────────────────────────────────────────────────────────────
/** Should a new copy arrive hidden? → its made-up name | null */
export function maskFor(rules, flags) {
  const u = itemPlus(rules, "unidentified");
  return u && u.name && typeof flags?.masked !== "string" && !readLive(flags).identified ? u.name : null;
}
export const isMasked = (flags) => typeof flags?.masked === "string";
/** Item data that lies on the map or goes to someone, hidden when its rules say so (a copy). */
export function maskData(data) {
  const flags = data?.flags?.[M];
  const fake = maskFor(readPlayedRules(flags), flags);
  return fake ? { ...data, name: fake, flags: { ...data.flags, [M]: { ...flags, masked: data.name } } } : data;
}
/** Item data with its real name back (it becomes a world item, a template). */
export function unmaskData(data) {
  const flags = data?.flags?.[M];
  if (!isMasked(flags)) return data;
  return { ...data, name: flags.masked, flags: { ...data.flags, [M]: Object.fromEntries(Object.entries(flags).filter(([k]) => k !== "masked")) } };
}

// ── Upgrades ────────────────────────────────────────────────────────────────────────────────────────────────────
/** The next upgrade: { level (now), next, chance } or null at the top. */
export function nextUpgrade(rules, live) {
  const u = itemPlus(rules, "upgrade");
  if (!u || live.up >= u.max) return null;
  return { level: live.up, next: live.up + 1, chance: Math.max(1, Math.min(100, u.chance - u.harder * live.up)), rule: u };
}
/** What a try leads to. roll: 0..100 → { ok, live, broken } */
export function tryUpgrade(rules, live, roll) {
  const n = nextUpgrade(rules, live);
  if (roll < n.chance) return { ok: true, up: n.next, broken: false };
  return { ok: false, up: n.rule.fail === "down" ? Math.max(0, live.up - 1) : live.up, broken: n.rule.fail === "break" };
}

/** Which of n spent pieces of ammo come back. roll() → 0..1 */
export const ammoBack = (n, pct, roll) => Array.from({ length: n }, () => roll() * 100 < pct).filter(Boolean).length;
