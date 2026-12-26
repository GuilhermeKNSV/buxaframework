import { plusOf } from "../options/plus.mjs";
import { defaultEffect } from "./template.mjs";
import { seenAs } from "./display.mjs";

/**
 * Special rules of effects (owner 2026-12-22): what each does to a running effect. Pure.
 * instance.age = how many of its holder's own turns it has been on (kept only for effects that need it).
 */
const rule = (effect, id) => plusOf(effect, id, "effect");
const lastId = (uuid) => String(uuid ?? "").split(".").pop();

/** How strong its numbers are now: "grows 25 % each turn, up to 100 %" / "fades 25 % each turn". 1 = as written. */
export function rampFactor(instance) {
  const r = rule(instance.effect, "ramp");
  const age = instance.age ?? 0;
  if (!r || !age) return 1;
  if (r.dir === "down") return Math.max(0, 1 - (r.pct * age) / 100);
  const pct = r.pct * age;
  return 1 + (r.limit > 0 ? Math.min(r.limit, pct) : pct) / 100;
}

/** Its age after this turn, or null when nothing about it depends on time. */
export function nextAge(instance, phase, own, passed = null) {
  if (!rule(instance.effect, "ramp") && !rule(instance.effect, "reveal")) return null;
  const n = passed ? passed.n : own && phase === "end" ? 1 : 0;
  return n > 0 ? (instance.age ?? 0) + n : null;
}

/** Who may see it, now: an effect that "shows itself later" is hidden from its holder until then. */
export function discoveryNow(instance) {
  const r = rule(instance?.effect, "reveal");
  const set = instance?.effect?.discovery;
  if (!r) return set;
  if ((instance.age ?? 0) >= r.turns) return "revealed";
  return set === undefined || set === "revealed" ? "hidden" : set;
}
export const seenNow = (instance, isGM) => seenAs(discoveryNow(instance), isGM);

/** An effect waiting to start: it does nothing, runs out at the start of a turn, and then the real one lands. */
export function waitingEffect(effect, turns, count = 1) {
  return { ...defaultEffect(), mode: "timed", turns, countAt: "start", turnRule: effect.turnRule ?? "own", nature: effect.nature, discovery: effect.discovery, later: { count } };
}
export const isWaiting = (instance) => Boolean(instance?.effect?.later);

/** Two effects that mix: `uuid` lands on a holder of `current`. Either of them may carry the rule. → { id, instance, into, count } | null */
export function mixFor(current, effect, uuid) {
  const mine = rule(effect, "mix");
  for (const c of current) {
    if (c.instance.via === "equipped" || isWaiting(c.instance) || !c.instance.template || c.instance.template === uuid) continue;
    const theirs = rule(c.instance.effect, "mix");
    const hit = mine?.with === c.instance.template ? mine : theirs?.with === uuid ? theirs : null;
    if (hit?.into) return { id: c.id, instance: c.instance, into: hit.into, count: hit.count };
  }
  return null;
}

/** Ended by itself (ran out, used up), not taken off, cleansed or replaced. */
const RAN_OUT = new Set(["expired", "hits", "uses", "used", "decay"]);
export function becomesAfter(instance, reason) {
  const b = rule(instance.effect, "becomes");
  return b?.when === "ends" && b.into && RAN_OUT.has(reason) && instance.via !== "equipped" ? { uuid: b.into, count: b.count } : null;
}
/** At its highest stack count. */
export function becomesAtMax(instance) {
  const b = rule(instance.effect, "becomes");
  if (b?.when !== "max" || !b.into || instance.via === "equipped") return null;
  const e = instance.effect;
  const max = e.kind === "stack" ? e.counter?.max ?? 0 : e.stack?.rule === "stack" ? e.stack.max : 0;
  return max > 1 && instance.stacks >= max ? { uuid: b.into, count: b.count } : null;
}

/** The turns it lasts the n-th time in one fight (n = times before). 0 = it no longer lands. */
export const fadedTurns = (turns, less, n) => Math.round(turns * (1 - less / 100) ** n);
/** seen: { fight, n: { [effect id]: times } } → times this effect landed in this fight */
export const timesSeen = (seen, fight, uuid) => (fight && seen?.fight === fight ? seen.n?.[lastId(uuid)] ?? 0 : 0);
export const seenMore = (seen, fight, uuid) => ({ fight, n: { ...(seen?.fight === fight ? seen.n : {}), [lastId(uuid)]: timesSeen(seen, fight, uuid) + 1 } });

/** The best of a rule among running effects. rows: [{ id, instance }] → { id, instance, rule } | null */
export function holding(rows, id, better = () => false) {
  let best = null;
  for (const r of rows) {
    const b = rule(r.instance.effect, id);
    if (b && (!best || better(b, best.rule))) best = { ...r, rule: b };
  }
  return best;
}

/** Damage or healing shared through a link. → { kept, each } (whole numbers that add up to the amount) */
export function linkSplit(amount, share, others) {
  if (!(others > 0) || !(amount > 0)) return { kept: amount, each: 0 };
  const each = Math.floor((amount * share) / 100 / others);
  return { kept: amount - each * others, each };
}

/** The actor behind an effect: whoever owns the item it came from. "Actor.x.Item.y" → "Actor.x" */
export const casterOf = (instance) => /^(?:Scene\.[^.]+\.Token\.[^.]+\.)?Actor\.[^.]+/.exec(instance?.source?.item ?? "")?.[0] ?? null;

/** Creatures near a token, closest first. tokens: [{ id, x, y, disposition }] (centres) · who: allies | enemies | all */
export function nearby(from, tokens, { range, who = "all", grid }) {
  const reach = range * grid + grid / 2;
  return tokens.filter((t) => t.id !== from.id && (who === "all" || (who === "allies") === (t.disposition === from.disposition)))
    .map((t) => ({ ...t, d: Math.hypot(t.x - from.x, t.y - from.y) })).filter((t) => t.d <= reach).sort((a, b) => a.d - b.d);
}
