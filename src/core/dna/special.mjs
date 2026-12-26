import { plusOf, levelFrom } from "../options/plus.mjs";

/**
 * Special rules of DNA at play time (owner 2026-12-22): levels, synergy, rejection, awakening, random evolution. Pure.
 *
 * An owned DNA here is { id, uuid, name, img, rules, flags, uuids } (uuids: every world DNA it stands for).
 * What one copy is at, its flag `live`: { xp, awake: { fight, left } } (left 0: it already awakened in this fight).
 */
const rule = (rules, id) => plusOf(rules, id, "dna");
const count = (n) => (Number.isInteger(n) && n > 0 ? n : 0);

/** Its level, out of what its rules say. → { level, max, next, into, rule } | null */
export function dnaLevel(rules, flags) {
  const x = rule(rules, "xp");
  return x ? { ...levelFrom(count(flags?.live?.xp), x.need, x.harder, x.levels.length), max: x.levels.length, rule: x } : null;
}

/** The rules with what its levels unlocked: more bonuses, and skills it gives while active (rules.things). */
export function grownDna(rules, flags) {
  const l = rules?.kind === "dna" ? dnaLevel(rules, flags) : null;
  if (!l?.level) return rules;
  const got = l.rule.levels.slice(0, l.level);
  return {
    ...rules,
    increases: [...(rules.increases ?? []), ...got.flatMap((g, i) => (g.bonuses ?? []).map((b, j) => ({ ...b, id: `level${i + 1}-${j}`, activation: "passive", discovery: "revealed" })))],
    things: [...(rules.things ?? []), ...got.flatMap((g, i) => (g.skill ? [{ id: `level${i + 1}`, kind: "skill", uuid: g.skill, activation: "passive" }] : []))]
  };
}

const together = (d, others, uuid) => Boolean(uuid) && others.some((o) => o.id !== d.id && o.uuids.includes(uuid));
/** Do these two refuse to be active together? Either one's rule is enough. */
const refuses = (a, b) => { const c = rule(a.rules, "clash"); return c?.how === "block" && b.uuids.includes(c.with); };
/** The active DNA this one can't stand next to, or null. */
export const clashOf = (d, others) => others.find((o) => o.id !== d.id && (refuses(d, o) || refuses(o, d))) ?? null;

/** Takes a DNA out of its field when another active one refuses it. owned: every owned DNA. → { dna, clash: name | null } */
export function settleClash(dna, itemId, owned) {
  const d = owned.find((o) => o.id === itemId);
  const field = Object.keys(dna.active).find((f) => dna.active[f] === itemId);
  if (!d || !field) return { dna, clash: null };
  const on = new Set(Object.values(dna.active));
  const c = clashOf(d, owned.filter((o) => on.has(o.id)));
  if (!c) return { dna, clash: null };
  const { [field]: _out, ...active } = dna.active;
  return { dna: { ...dna, active }, clash: c.name };
}

export const synergyOn = (d, active) => together(d, active, rule(d.rules, "synergy")?.with);
export const penaltyOn = (d, active) => { const c = rule(d.rules, "clash"); return c?.how === "penalty" && together(d, active, c.with); };
/** Turns of its awakened state left (0: asleep). */
export const awakeLeft = (d) => (rule(d.rules, "awaken") ? count(d.flags?.live?.awake?.left) : 0);

/** Bonuses the active DNA have because of each other, and while awakened. → [{ inc, from: { uuid, name, img } }] */
export function dnaBonuses(active) {
  return active.flatMap((d) => [
    ...(synergyOn(d, active) ? rule(d.rules, "synergy").bonuses : []),
    ...(penaltyOn(d, active) ? rule(d.rules, "clash").bonuses : []),
    ...(awakeLeft(d) ? rule(d.rules, "awaken").bonuses : [])
  ].map((b) => ({ inc: { ...b, activation: "passive" }, from: { uuid: d.uuid, name: d.name, img: d.img } })));
}

/** Does it awaken now? Once in a fight. now: { fight: id | null, hp: { value, max }, res(id) → { value, max } | null } */
export function awakens(d, now) {
  const a = rule(d.rules, "awaken");
  if (!a || !now.fight || d.flags?.live?.awake?.fight === now.fight || !(now.hp.value > 0)) return false;
  if (a.when === "low") return now.hp.max > 0 && (now.hp.value / now.hp.max) * 100 < a.pct;
  const r = now.res(a.resource);
  return Boolean(r) && r.max > 0 && r.value >= r.max;
}
/** What the awakening costs when it ends. keep: the least that stays (health never drops to 0 by this). */
export function wakeCost(d, res, keep = 0) {
  const a = rule(d.rules, "awaken");
  const r = a?.after ? res(a.after) : null;
  return r ? { resource: a.after, amount: Math.max(0, Math.min(r.value - keep, Math.floor((r.max * a.lose) / 100))) } : null;
}

/** What it evolves into: a weighted pick when its rules say so. random() → 0..1 → uuid | null */
export function mutates(rules, random) {
  const into = (rule(rules, "mutate")?.into ?? []).filter((x) => x.dna);
  let at = random() * into.reduce((n, x) => n + x.chance, 0);
  return into.find((x) => (at -= x.chance) < 0)?.dna ?? into.at(-1)?.dna ?? null;
}
export const mutations = (rules) => (rule(rules, "mutate")?.into ?? []).map((x) => x.dna).filter(Boolean);
