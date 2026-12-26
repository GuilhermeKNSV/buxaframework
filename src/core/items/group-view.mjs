import { resolveDice } from "./dice.mjs";
import { rowsOf, groupsOf, followUpIds, leaderOf, actionChances } from "./groups.mjs";
import { discoveryOf } from "./template.mjs";
import { CHARGES } from "./charge-rules.mjs";
import { heldTotal } from "./flows.mjs";
import { costText, paysSomething } from "./roll-plan.mjs";

/**
 * Dice groups in words (board 119 A): the Use menu, the sheet card and the Dice tab strip. Pure.
 * o: { numbers (dice stats or null), L(key), resourceLabel(id), postWords(text) → "STR + AGI ÷ 2", gm }
 * → { id, name, dice: "1d20 + 3", post: "+ CHA", vs, cost, purpose, triggers: [text], after: name | "", min, max }
 */
export function groupLine(rules, group, { numbers = null, L = (k) => k, resourceLabel = (id) => id, postWords = (t) => t, gm = false } = {}) {
  const rows = rowsOf(rules, group).filter((e) => gm || (discoveryOf(e) !== "hidden" && discoveryOf(e) !== "gmOnly"));
  const parts = rows.map((e) => ({ e, r: resolveDice(e, numbers) }));
  const join = group.combine === "each" ? " · " : group.combine === "best" || group.combine === "worst" ? " | " : " + ";
  // A modifier that cannot be known yet (no character) is left out of the short line rather than shown as "?".
  let dice = parts.map((p) => String(p.r.formula ?? "").replace(/\s*[+-]\s*\?/g, "")).filter(Boolean).join(join);
  if (group.combine === "best") dice = `${L("BUXA.Grp.Best")} ${dice}`;
  if (group.combine === "worst") dice = `${L("BUXA.Grp.Worst")} ${dice}`;
  if (group.combine === "hits") dice = `${dice} · ${L("BUXA.Grp.HitsOn").replace("{n}", group.hitOn ?? 5)}`;
  if (group.combine === "keep") dice = `${dice} · ${L("BUXA.Flow.KeepBest").replace("{n}", group.keepN ?? 1)}`;
  const post = group.post ? `+ ${postWords(group.post)}` : "";
  const a = group.against;
  const vs = a?.kind === "number" ? L("BUXA.Grp.VsNumber").replace("{n}", a.value) : a?.kind === "target" ? L("BUXA.Grp.VsTarget").replace("{d}", `${a.count}d${a.faces}${a.post ? ` + ${postWords(a.post)}` : ""}`) : "";
  const cost = (group.costs ?? []).filter(paysSomething).map((c) => `${costText(c, L)} ${resourceLabel(c.resource)}`).join(" · ");
  const known = parts.length && parts.every((p) => p.r.known);
  // Only the best N of each row count (keep); the total stays between the group's lowest and highest.
  const keeps = (r, k) => { const n = group.combine === "keep" && r.count > (group.keepN ?? 1) ? r.count - (group.keepN ?? 1) : 0; return (r[k] ?? 0) - n * (k === "min" ? 1 : r.faces ?? 0); };
  const sum = (k) => heldTotal(group, parts.reduce((s, p) => s + keeps(p.r, k), 0));
  const triggers = (group.triggers ?? []).map((t) => triggerWords(t, rules, L, resourceLabel));
  const lead = leaderOf(groupsOf(rules), group.id);
  return {
    id: group.id, name: group.name || L("BUXA.Grp.Untitled"), dice, post, vs, cost, purpose: rows[0]?.purpose ?? "damage",
    triggers, after: lead?.name ?? "", min: known && group.combine !== "each" && group.combine !== "hits" ? sum("min") : null, max: known && group.combine !== "each" && group.combine !== "hits" ? sum("max") : null,
    upTo: group.upTo ? L("BUXA.Grp.UpToShort").replace("{n}", group.upTo.max).replace("{r}", group.upTo.resource === CHARGES ? L("BUXA.Charges.Word") : resourceLabel(group.upTo.resource)).replace("{d}", group.upTo.dice ?? "1d6") : ""
  };
}

/** When a trigger fires, in words: "On a max roll", "On 5 to 7", "On a total of 20", "On a win". */
export function triggerWhen(t, L) {
  const total = t.basis === "total" && (t.on === "range" || t.on === "exact") ? "Total" : "";
  return L(`BUXA.Grp.Fires.${t.on}${total}`).replace("{from}", t.from).replace("{to}", t.to);
}

/** "On a max roll: Execute · double" */
export function triggerWords(t, rules, L, resourceLabel = (id) => id) {
  const name = (id) => (rules.groups ?? []).find((g) => g.id === id)?.name ?? "?";
  const chances = actionChances(t);
  const acts = (t.do ?? []).map((a, i) => (chances[i] < 100 ? `${chances[i]}% ` : "") + (a.kind === "offer" ? L("BUXA.Grp.Opens").replace("{name}", name(a.group)) : a.kind === "resource" ? `${a.amount > 0 ? "+" : ""}${a.amount} ${resourceLabel(a.resource)}` : a.kind === "chat" ? `“${a.text}”` : L(`BUXA.Grp.Do.${a.kind}`)));
  return `${triggerWhen(t, L)}: ${acts.join(t.pick === "one" ? ` ${L("BUXA.Grp.Or")} ` : " · ") || "—"}`;
}

/** The sheet's groups (board 119 A, a small card per group): starters, each followed by what it leads to, indented. */
export function sheetGroups(rules, o = {}) {
  const groups = groupsOf(rules);
  if (!groups.length || (groups.length === 1 && !groups[0].dice.length && !groups[0].costs.length && !groups[0].triggers.length)) return [];
  const follow = followUpIds(groups);
  const out = [];
  const seen = new Set();
  const add = (g, depth) => {
    if (seen.has(g.id)) return;
    seen.add(g.id);
    out.push({ ...groupLine(rules, g, o), depth, follow: depth > 0 });
    for (const t of g.then ?? []) { const n = groups.find((x) => x.id === t.group); if (n) add(n, depth + 1); }
    for (const tr of g.triggers ?? []) for (const a of tr.do ?? []) { const n = a.kind === "offer" ? groups.find((x) => x.id === a.group) : null; if (n) add(n, depth + 1); }
  };
  for (const g of groups) if (!follow.has(g.id)) add(g, 0);
  for (const g of groups) add(g, 0);
  return out.map((x) => ({ ...x, depth: Math.min(x.depth, 3) }));
}
