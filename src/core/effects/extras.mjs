import { isPlainObject } from "../deep.mjs";
import { validatePlus } from "../options/plus.mjs";
import { plusWords } from "../options/words.mjs";

/** The words for one of something ("after 1 hit"): the key, or its "One" twin. */
export const one = (key, n) => (n === 1 ? `${key}One` : key);

/**
 * More effect options (owner 2026-12-12: "lots of options for effects and stacks, all automated"). Pure.
 * Every block is optional: an effect without them behaves exactly as before (ADR 0001: absent = old behaviour).
 *
 * effect.ends = {                               more ways for an effect to end (any that happens first)
 *   combat: bool,                               when its combat ends
 *   rest: "none" | "short" | "long",            short: any rest · long: a long rest only
 *   down: bool,                                 when the holder drops to 0 HP
 *   hits: 0..99,                                after the holder takes this many hits (0 = off)
 *   uses: 0..99,                                after the holder uses this many items or skills (0 = off)
 *   save: { ability, dc: 1..40, at: "start" | "end" } | null,   a saving throw on each of its turns shakes it off
 *   minutes: 0..100000                          outside combat: game minutes on Foundry's clock (0 = off)
 * }
 * effect.extra = {                              what it also does while on
 *   statuses: [status id],                      Foundry / dnd5e conditions (Prone, Stunned…) with their own rules
 *   resist / immune / vuln: [damage type],      damage resistance, immunity, vulnerability
 *   shield: { mode: "flat" | "dice", value } | null,   temporary HP when it lands; what is left goes when it ends
 *   lifesteal: 0..100, reflect: 0..100,         % of damage dealt healed back · % of damage taken sent back
 *   healTaken: -100..200,                       % more (or less) healing received
 *   tint: "#rrggbb" | null                      the holder's token is tinted while it is on
 * }
 * effect.extra.blocks = { items: bool, skills: bool, cats: [category id] } | null   the holder can't use these (disarm, silence)
 * effect.guard = 0..99                          once it ends it can't land on the same holder again for this many turns
 * effect.tags = [text ≤ 24] (≤ 6)               Poison, Magic, Curse… a "cleanse" removes every effect with a tag
 * effect.group = text ≤ 24                      only one effect of a group at a time: a new one replaces the old
 * effect.aura = { radius: 1..30 squares, who: "allies" | "enemies" | "all", give: uuid, self: bool } | null
 * effect.resistable = bool                      a harmful effect may be shrugged off with the Effect resist stat
 * counter (stacks) adds: decay 0..9999 (stacks lost each turn) · perSource (each attacker's own pile)
 *   · spread: { down: 0..99 (stacks passed on when the holder drops), range: 1..30 squares } | null
 * payload (resource drain on hit points) adds: dtype (a damage type: resistances count).
 */
export const DAMAGE_TYPES = Object.freeze(["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison", "psychic", "radiant", "slashing", "thunder"]);
export const ABILITIES = Object.freeze(["str", "dex", "con", "int", "wis", "cha"]);
export const RESTS = Object.freeze(["none", "short", "long"]);
export const AURA_WHO = Object.freeze(["allies", "enemies", "all"]);
export const EXTRA_LIMITS = Object.freeze({ tags: 6, tag: 24, statuses: 12, hits: 99, uses: 99, minutes: 100000, radius: 30, spread: 99, decay: 9999, cats: 12, guard: 99 });
const HEX = /^#[0-9a-fA-F]{6}$/;
const STATUS = /^[a-zA-Z0-9-]{1,32}$/;
const DICE = /^\s*\d{0,3}d\d{1,4}(\s*[+-]\s*\d{1,4})?\s*$/i;
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isNum = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

export const defaultEnds = () => ({ combat: false, rest: "none", down: false, hits: 0, uses: 0, save: null, minutes: 0 });
export const defaultExtra = () => ({ statuses: [], resist: [], immune: [], vuln: [], shield: null, lifesteal: 0, reflect: 0, healTaken: 0, tint: null, blocks: null });
export const endsOf = (e) => ({ ...defaultEnds(), ...(isPlainObject(e?.ends) ? e.ends : {}) });
export const extraOf = (e) => ({ ...defaultExtra(), ...(isPlainObject(e?.extra) ? e.extra : {}) });
export const tagsOf = (e) => (Array.isArray(e?.tags) ? e.tags.filter((t) => typeof t === "string" && t.trim()).map((t) => t.trim()) : []);
export const sameTag = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Problems through err (the effect validator). */
export function validateExtras(e, err, f = "effect") {
  validatePlus(e.plus, "effect", err, `${f}.plus`);
  if (e.ends !== undefined) {
    const n = e.ends;
    if (!isPlainObject(n)) err(`${f}.ends`, "ways to end");
    else {
      if (n.rest !== undefined && !RESTS.includes(n.rest)) err(`${f}.ends.rest`, "none, short or long");
      if (n.hits !== undefined && !isInt(n.hits, 0, EXTRA_LIMITS.hits)) err(`${f}.ends.hits`, `0 to ${EXTRA_LIMITS.hits}`);
      if (n.uses !== undefined && !isInt(n.uses, 0, EXTRA_LIMITS.uses)) err(`${f}.ends.uses`, `0 to ${EXTRA_LIMITS.uses}`);
      if (n.minutes !== undefined && !isInt(n.minutes, 0, EXTRA_LIMITS.minutes)) err(`${f}.ends.minutes`, `0 to ${EXTRA_LIMITS.minutes.toLocaleString("en")} minutes`);
      if (n.save != null) {
        if (!isPlainObject(n.save) || !ABILITIES.includes(n.save.ability)) err(`${f}.ends.save.ability`, "an ability");
        else if (!isInt(n.save.dc, 1, 40)) err(`${f}.ends.save.dc`, "a DC from 1 to 40");
        else if (!["start", "end"].includes(n.save.at ?? "end")) err(`${f}.ends.save.at`, "start or end of turn");
      }
    }
  }
  if (e.extra !== undefined) {
    const x = e.extra;
    if (!isPlainObject(x)) err(`${f}.extra`, "what it also does");
    else {
      if (x.statuses !== undefined && !(Array.isArray(x.statuses) && x.statuses.length <= EXTRA_LIMITS.statuses && x.statuses.every((s) => STATUS.test(s ?? "")))) err(`${f}.extra.statuses`, "conditions");
      for (const k of ["resist", "immune", "vuln"]) if (x[k] !== undefined && !(Array.isArray(x[k]) && x[k].every((t) => DAMAGE_TYPES.includes(t)))) err(`${f}.extra.${k}`, "damage types");
      if (x.shield != null && !(isPlainObject(x.shield) && (x.shield.mode === "dice" ? DICE.test(String(x.shield.value ?? "")) : x.shield.mode === "flat" && isInt(x.shield.value, 1, 99999)))) err(`${f}.extra.shield`, "a number or dice like 2d6");
      for (const k of ["lifesteal", "reflect"]) if (x[k] !== undefined && !isNum(x[k], 0, 100)) err(`${f}.extra.${k}`, "0 to 100 %");
      if (x.healTaken !== undefined && !isNum(x.healTaken, -100, 200)) err(`${f}.extra.healTaken`, "-100 to 200 %");
      if (x.tint != null && !HEX.test(x.tint)) err(`${f}.extra.tint`, "a colour");
      if (x.blocks != null && !(isPlainObject(x.blocks) && (x.blocks.cats === undefined || (Array.isArray(x.blocks.cats) && x.blocks.cats.length <= EXTRA_LIMITS.cats && x.blocks.cats.every((c) => typeof c === "string" && c))))) err(`${f}.extra.blocks`, "what it stops");
    }
  }
  if (e.guard !== undefined && !isInt(e.guard, 0, EXTRA_LIMITS.guard)) err(`${f}.guard`, `0 to ${EXTRA_LIMITS.guard} turns`);
  if (e.tags !== undefined && !(Array.isArray(e.tags) && e.tags.length <= EXTRA_LIMITS.tags && e.tags.every((t) => typeof t === "string" && t.trim() && t.length <= EXTRA_LIMITS.tag))) err(`${f}.tags`, `up to ${EXTRA_LIMITS.tags} tags of ${EXTRA_LIMITS.tag} characters`);
  if (e.group !== undefined && e.group !== null && !(typeof e.group === "string" && e.group.length <= EXTRA_LIMITS.tag)) err(`${f}.group`, `up to ${EXTRA_LIMITS.tag} characters`);
  if (e.aura != null) {
    const a = e.aura;
    if (!isPlainObject(a) || !isInt(a.radius, 1, EXTRA_LIMITS.radius)) err(`${f}.aura.radius`, `1 to ${EXTRA_LIMITS.radius} squares`);
    else if (!AURA_WHO.includes(a.who)) err(`${f}.aura.who`, "allies, enemies or everyone");
    else if (typeof a.give !== "string" || !a.give) err(`${f}.aura.give`, "pick the effect it gives");
  }
  const c = e.counter;
  if (isPlainObject(c)) {
    if (c.decay !== undefined && !isInt(c.decay, 0, EXTRA_LIMITS.decay)) err(`${f}.counter.decay`, `0 to ${EXTRA_LIMITS.decay}`);
    if (c.spread != null && !(isPlainObject(c.spread) && isInt(c.spread.down, 0, EXTRA_LIMITS.spread) && isInt(c.spread.range, 1, EXTRA_LIMITS.radius))) err(`${f}.counter.spread`, "stacks and a range");
  }
}

/**
 * The ActiveEffect changes for resistances (dnd5e reads them like any other: system.traits.dr/di/dv).
 * mode 2 = ADD (CONST.ACTIVE_EFFECT_MODES.ADD), which adds to a set.
 */
export function traitChanges(e) {
  const x = extraOf(e);
  const keys = { resist: "dr", immune: "di", vuln: "dv" };
  return Object.entries(keys).flatMap(([k, t]) => (x[k] ?? []).map((value) => ({ key: `system.traits.${t}.value`, mode: 2, value })));
}

/** What this effect stops its holder from using, always complete. */
export const blocksOf = (e) => ({ items: extraOf(e).blocks?.items === true, skills: extraOf(e).blocks?.skills === true, cats: Array.isArray(extraOf(e).blocks?.cats) ? extraOf(e).blocks.cats : [] });
export const guardOf = (e) => (Number.isInteger(e?.guard) && e.guard > 0 ? e.guard : 0);
/** The name of the first effect on the user that stops this. list: [{ name, effect }] · use: { skill, categories } → name | null */
export function blockedByEffects(list, { skill, categories = [] }) {
  const hit = list.find(({ effect }) => { const b = blocksOf(effect); return (skill ? b.skills : b.items) || b.cats.some((c) => categories.includes(c)); });
  return hit ? hit.name : null;
}

/** Does a rest of this type end the effect? type: "short" | "long" */
export const endsOnRest = (e, type) => { const r = endsOf(e).rest; return r === "short" || (r === "long" && type === "long"); };

/**
 * A count-to-end option (hits, uses) after one more: → { ends: bool, left } with left the count still to go.
 * done: how many have happened so far (kept on the running effect).
 */
export function countDown(limit, done) {
  if (!(limit > 0)) return { ends: false, left: null };
  const n = (Number.isInteger(done) ? done : 0) + 1;
  return { ends: n >= limit, left: Math.max(0, limit - n), done: n };
}

/** Out-of-combat time: the world time (seconds) it ends at, for an effect applied at `worldTime`; null when off. */
export const endsAt = (e, worldTime) => { const m = endsOf(e).minutes; return m > 0 && Number.isFinite(worldTime) ? worldTime + m * 60 : null; };

/** A save to end: did this roll total shake it off? */
export const saveShakes = (save, total) => Boolean(save) && Number.isFinite(total) && total >= save.dc;

/** Healing received after healTaken % of every effect on (they add up; never below 0). */
export function healingAfter(amount, effects) {
  const pct = effects.reduce((s, e) => s + (extraOf(e).healTaken || 0), 0);
  return Math.max(0, Math.round(amount * (1 + pct / 100)));
}
/** Highest lifesteal / reflect of the effects on (they don't add up). */
export const bestOf = (effects, key) => effects.reduce((m, e) => Math.max(m, extraOf(e)[key] || 0), 0);

/** Effects (instances) on an actor that a cleanse of `tag` removes. → [id] */
export const cleansed = (list, tag) => list.filter(({ instance }) => tagsOf(instance.effect).some((t) => sameTag(t, tag))).map(({ id }) => id);

/** Effects (instances) of the same only-one group as `effect`, other than the one with `key`. → [id] */
export function sameGroup(list, effect, key) {
  const g = typeof effect?.group === "string" ? effect.group.trim().toLowerCase() : "";
  if (!g) return [];
  return list.filter(({ instance }) => instance.key !== key && typeof instance.effect?.group === "string" && instance.effect.group.trim().toLowerCase() === g).map(({ id }) => id);
}

/** A resist roll: d100 at or under the chance shrugs off a harmful effect that may be resisted. */
export const resisted = (effect, chance, d100) => effect?.resistable === true && (effect.nature ?? "helpful") === "harmful" && chance > 0 && d100 <= Math.min(95, chance);

/** Stacks after a turn of decay. → the new count (0 = the effect ends). */
export const decayed = (stacks, decay) => (decay > 0 ? Math.max(0, stacks - decay) : stacks);

/** Plain-language lines for the summary (parts like describeEffect's). o: { L, F, status(id), dtype(id), nameOf(uuid) } */
export function describeExtras(e, o) {
  const { L, F } = o;
  const out = [];
  const n = endsOf(e);
  const ends = [];
  if (n.combat) ends.push(L("BUXA.Fx.X.Say.combat"));
  if (n.rest !== "none") ends.push(L(`BUXA.Fx.X.Say.rest.${n.rest}`));
  if (n.down) ends.push(L("BUXA.Fx.X.Say.down"));
  if (n.hits > 0) ends.push(F(one("BUXA.Fx.X.Say.hits", n.hits), { n: n.hits }));
  if (n.uses > 0) ends.push(F(one("BUXA.Fx.X.Say.uses", n.uses), { n: n.uses }));
  if (n.minutes > 0) ends.push(F(one("BUXA.Fx.X.Say.minutes", n.minutes), { n: n.minutes }));
  if (n.save) ends.push(F("BUXA.Fx.X.Say.save", { ability: L(`BUXA.Fx.X.Ability.${n.save.ability}`), dc: n.save.dc }));
  if (ends.length) out.push({ parts: [{ text: `${L("BUXA.Fx.X.Say.endsWhen")}: ` }, { text: ends.join(" · "), tone: "strong" }] });
  const x = extraOf(e);
  if (x.statuses.length) out.push({ parts: [{ text: `${L("BUXA.Fx.X.Say.statuses")} ` }, { text: x.statuses.map((s) => o.status?.(s) ?? s).join(", "), tone: "strong" }] });
  for (const k of ["resist", "immune", "vuln"]) if (x[k].length) out.push({ parts: [{ text: `${L(`BUXA.Fx.X.Say.${k}`)} ` }, { text: x[k].map((t) => o.dtype?.(t) ?? t).join(", "), tone: k === "vuln" ? "debuff" : "buff" }] });
  if (x.shield) out.push({ parts: [{ text: F("BUXA.Fx.X.Say.shield", { n: x.shield.value }), tone: "heal" }] });
  if (x.lifesteal) out.push({ parts: [{ text: F("BUXA.Fx.X.Say.lifesteal", { n: x.lifesteal }), tone: "heal" }] });
  if (x.reflect) out.push({ parts: [{ text: F("BUXA.Fx.X.Say.reflect", { n: x.reflect }), tone: "dmg" }] });
  if (x.healTaken) out.push({ parts: [{ text: F("BUXA.Fx.X.Say.healTaken", { n: `${x.healTaken > 0 ? "+" : ""}${x.healTaken}` }), tone: x.healTaken > 0 ? "buff" : "debuff" }] });
  const b = blocksOf(e);
  const stops = [b.items ? L("BUXA.Fx.X.Block.items") : "", b.skills ? L("BUXA.Fx.X.Block.skills") : "", ...b.cats.map((c) => o.cat?.(c) ?? c)].filter(Boolean);
  if (stops.length) out.push({ parts: [{ text: `${L("BUXA.Fx.X.Blocks")}: ` }, { text: stops.join(", "), tone: "debuff" }] });
  if (guardOf(e)) out.push({ parts: [{ text: F(one("BUXA.Fx.X.Say.guard", guardOf(e)), { n: guardOf(e) }) }] });
  if (isPlainObject(e.aura)) out.push({ parts: [{ text: F(`BUXA.Fx.X.Say.${one("aura", e.aura.radius)}.${e.aura.who}`, { n: e.aura.radius, name: o.nameOf?.(e.aura.give) ?? "?" }), tone: "strong" }] });
  if (e.group) out.push({ parts: [{ text: F("BUXA.Fx.X.Say.group", { name: e.group }) }] });
  if (tagsOf(e).length) out.push({ parts: [{ text: F("BUXA.Fx.X.Say.tags", { tags: tagsOf(e).join(", ") }) }] });
  if (e.resistable && (e.nature ?? "helpful") === "harmful") out.push({ parts: [{ text: L("BUXA.Fx.X.Say.resistable") }] });
  const c = e.counter;
  if (isPlainObject(c) && c.decay > 0) out.push({ parts: [{ text: F("BUXA.Fx.X.Say.decay", { n: c.decay }) }] });
  if (isPlainObject(c) && c.perSource) out.push({ parts: [{ text: L("BUXA.Fx.X.Say.perSource") }] });
  if (isPlainObject(c?.spread) && c.spread.down > 0) out.push({ parts: [{ text: F(one("BUXA.Fx.X.Say.spread", c.spread.down), { n: c.spread.down, r: c.spread.range }), tone: "dmg" }] });
  for (const w of plusWords(e, "effect", o)) out.push({ parts: [{ text: w.text, ...(w.tone ? { tone: w.tone } : {}) }] });
  return out;
}
