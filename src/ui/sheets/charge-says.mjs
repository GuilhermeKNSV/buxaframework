import { groupsOf } from "../../core/items/groups.mjs";
import { groupCharge, isDiceAmount, CHARGES } from "../../core/items/charge-rules.mjs";

/**
 * What an item's charges do, in plain sentences for its card and tooltip (2026-12-24). Pure. Only what the item sets
 * is said; what one roll takes is said on that roll (item-sheet-facts groupFacts).
 * o: { localize, format, resourceLabel(id), words(equation) } → [text]
 */
export function chargeSays(rules, { localize: L, format: F, resourceLabel = (id) => id, words = (t) => t }) {
  const u = rules?.uses;
  if (!u) return [];
  const out = [];
  const K = "BUXA.Item.Ch";
  const groups = groupsOf(rules);
  const count = (n) => (n === 0 ? L(`${K}.AllOf`) : n === 1 ? L(`${K}.One`) : F(`${K}.Some`, { n }));
  if (!groups.length && (u.cost ?? 1) > 1) out.push(F(`${K}.EachUse`, { n: u.cost }));
  if (u.keep > 0) out.push(F(`${K}.Keep`, { n: u.keep }));
  for (const [dir, key] of [["gains", "Gain"], ["drains", "Drain"]]) {
    for (const r of u[dir] ?? []) out.push(F((r.chance ?? 100) < 100 ? `${K}.${key}Chance` : `${K}.${key}`, { n: count(r.n), when: L(`${K}.Ev.${r.on}`), chance: r.chance }));
  }
  const free = groups.filter((g) => groupCharge(rules, g).n === 0 && g.upTo?.resource !== CHARGES);
  if (u.empty?.kind === "pay" && u.empty.resource) out.push(F(`${K}.Pays`, { n: u.empty.amount, resource: resourceLabel(u.empty.resource) }));
  else if (free.length && u.empty?.kind !== "lock") out.push(F(`${K}.StillWorks`, { names: free.map((g) => g.name).filter(Boolean).join(", ") || L(`${K}.FreeRolls`) }));
  if (u.maxPlus) out.push(F(`${K}.Grows`, { words: words(u.maxPlus) }));
  if (u.start === "empty") out.push(L(`${K}.StartsEmpty`));
  if (u.bonuses && u.bonuses !== "always") out.push(L(`${K}.Bonuses.${u.bonuses}`));
  if (u.shared?.trim()) out.push(F(`${K}.Shared`, { name: u.shared.trim() }));
  return out;
}

/** What one dice group takes, for its facts: "" when it is the usual one charge and nothing on the item differs. */
export function tollWords(rules, group, { localize: L, format: F }) {
  if (!rules?.uses) return "";
  const c = groupCharge(rules, group);
  if (c.n === 0) return L("BUXA.Facts.NoCharge");
  const odd = c.when !== "rolls" || groupsOf(rules).some((g) => { const x = groupCharge(rules, g); return x.n !== 1 || x.when !== "rolls"; });
  if (!odd) return "";
  const n = c.n === 1 ? L("BUXA.Facts.Charge1") : F("BUXA.Facts.ChargeN", { n: c.n });
  return c.when === "rolls" ? n : `${n} ${L(`BUXA.Facts.ChargeOn.${c.when}`)}`;
}

/** "all", "+2" or "+1d4": an amount that comes back. */
export const backWords = (n, { localize: L, format: F }) => (n || isDiceAmount(n) ? F("BUXA.Item.Ch.Plus", { n }) : L("BUXA.Item.Ch.Fully"));
