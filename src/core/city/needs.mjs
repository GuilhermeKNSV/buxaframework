import { groupNow, isActive, sideOf } from "./city.mjs";

/**
 * Requirements. ctx: { level(uuid, skillId) → number } (an NPC proficiency; 0 when they do not have it).
 * Several people named in one place mean "one of these"; everything else must all be true.
 */
const split = (needs) => ({ who: needs.filter((n) => n.type === "actor"), rest: needs.filter((n) => n.type !== "actor") });

/** What stops this person from entering. → [need] ([]: may enter) */
export function missingFor(person, needs, ctx) {
  const { who, rest } = split(needs);
  const out = rest.filter((n) => n.type === "skill" && n.skill && ctx.level(person.uuid, n.skill) < n.level);
  if (who.length && !who.some((n) => n.uuid === person.uuid)) out.push(...who);
  return out;
}

/** What the city does not have yet (a conversion, a building). group: only the people of that group count. */
export function missingIn(city, needs, ctx) {
  const people = city.people.filter((p) => isActive(city, p));
  const { who, rest } = split(needs);
  const out = rest.filter((n) => (n.type === "kind" ? Boolean(n.kind) && countKind(city, n.kind) < n.n : Boolean(n.skill) && !people.some((p) => ctx.level(p.uuid, n.skill) >= n.level)));
  if (who.length && !who.some((n) => people.some((p) => p.uuid === n.uuid))) out.push(...who);
  return out;
}
/** Buildings of a type that stand and work. */
export const countKind = (city, kindId, all = false) => city.groups.filter((g) => g.kind === kindId && (all || !g.off)).length;

/** Why this person cannot go into that group. → null | { reason, needs? } */
export function moveProblem(city, personId, groupId, ctx, { gm = false, qty = null } = {}) {
  const p = city.people.find((x) => x.id === personId);
  const raw = city.groups.find((g) => g.id === groupId && g.side === "town");
  if (!p || (groupId && !raw)) return { reason: "gone" };
  const n = qty ?? p.qty;
  if (!(Number.isInteger(n) && n >= 1 && n <= p.qty)) return { reason: "bad-amount" };
  const from = city.groups.find((g) => g.id === p.group);
  const fence = (g) => g && groupNow(city, g).parts.people?.move === "gm";
  if (!gm && (p.dead || fence(from) || fence(raw) || !raw)) return { reason: "gm-only" };
  if (!raw) return null;
  const rules = groupNow(city, raw).parts.people;
  if (!rules) return null;
  const here = city.people.filter((x) => x.group === groupId && !x.dead && x.id !== p.id).reduce((s, x) => s + x.qty, 0);
  if (rules.max && here + n > rules.max) return { reason: "full" };
  const needs = missingFor(p, rules.needs, ctx);
  return needs.length ? { reason: "needs", needs } : null;
}

/** Moves some or all of a stack. A stack of the same person already there takes them in. newId: for a stack that splits. */
export function movePerson(city, personId, groupId, qty, newId) {
  const p = city.people.find((x) => x.id === personId);
  const n = qty ?? p.qty;
  const twin = p.named ? null : city.people.find((x) => x.id !== p.id && x.group === groupId && x.uuid === p.uuid && !x.named && x.off === p.off && x.dead === p.dead && x.times === p.times);
  let people = city.people.flatMap((x) => (x.id !== p.id ? [x] : n < p.qty ? [{ ...x, qty: x.qty - n }] : []));
  people = twin ? people.map((x) => (x.id === twin.id ? { ...x, qty: x.qty + n } : x)) : [...people, { ...p, id: n < p.qty ? newId : p.id, group: groupId, qty: n }];
  return { ...city, people };
}

/** People to add: a stack joins the same people already there; a named one is alone in the whole city. → { city, refused } */
export function addPeople(city, groupId, entries) {
  const refused = [];
  let next = city;
  for (const e of entries) {
    if (e.named && next.people.some((p) => p.named && p.uuid === e.uuid)) { refused.push(e); continue; }
    const twin = e.named ? null : next.people.find((p) => p.group === groupId && p.uuid === e.uuid && !p.named && !p.off && !p.dead);
    next = { ...next, people: twin ? next.people.map((p) => (p.id === twin.id ? { ...p, qty: p.qty + e.qty } : p)) : [...next.people, { off: false, dead: false, times: 1, ...e, qty: e.named ? 1 : e.qty, group: groupId }] };
  }
  return { city: next, refused };
}

/** The conversions no standing building has unlocked. A conversion that no type unlocks is open to all. */
export function lockedRules(city) {
  const by = new Map();
  for (const k of city.kinds) for (const r of k.parts.building?.on !== false ? k.parts.building?.unlocks ?? [] : []) by.set(r, [...(by.get(r) ?? []), k.id]);
  return new Map([...by].filter(([, kinds]) => !kinds.some((id) => countKind(city, id) > 0)));
}
export const townOf = (city) => sideOf(city, "town");
