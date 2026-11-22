import { giveLabel } from "./gives.mjs";

/**
 * An evolution's reward in a few plain words (board 70): "+20% Health max · 1 effect · 2 new moves". The same words on
 * the sheet, the cards in chat and the tracker. L(key), F(key, data); resourceLabel(id) for "when used" lines.
 */
export function rewardWords(reward, { L, F, resourceLabel = (id) => id }) {
  const r = reward ?? {};
  const out = [];
  for (const inc of r.increases ?? []) {
    const v = `${inc.value > 0 ? "+" : ""}${inc.value}${inc.mode === "percent" ? "%" : ""}`;
    out.push(`${v} ${giveLabel(inc.target)}`);
  }
  for (const d of r.dice ?? []) out.push(`${d.count}d${d.faces}${d.bonus ? (d.bonus > 0 ? `+${d.bonus}` : d.bonus) : ""} ${d.label || d.name || ""}`.trim());
  for (const u of r.onUse ?? []) out.push(F("BUXA.Evo.Words.onUse", { amount: /^[+-]/.test(u.amount) ? u.amount : `+${u.amount}`, resource: resourceLabel(u.resource) }));
  for (const e of r.effects ?? []) out.push(`★ ${e.text}`);
  const count = (list, key) => { const n = (list ?? []).length; if (n) out.push(F(`BUXA.Evo.Words.${key}${n === 1 ? "One" : ""}`, { n })); };
  count(r.attached, "effects");
  count(r.things, "things");
  count(r.stacks, "stacks");
  count(r.moves, "moves");
  if (r.look?.name) out.push(F("BUXA.Evo.Words.name", { name: r.look.name }));
  if (r.look?.rarity) out.push(F("BUXA.Evo.Words.rarity", { rarity: L(`BUXA.Rarity.${r.look.rarity}`) }));
  if (r.look?.img && !r.look?.name) out.push(L("BUXA.Evo.Words.img"));
  return out;
}
