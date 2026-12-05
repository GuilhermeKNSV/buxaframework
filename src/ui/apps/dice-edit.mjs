/**
 * Field edits of the Dice page that need more than "set the value" (owner 2026-11-29). Pure.
 * - A roll's purpose (damage, healing, test, other): its name follows when it still has the old purpose's name.
 * - The item's own use cost: picking "no cost" removes it.
 * - An edit aimed at a row that is gone (a list entry removed meanwhile) is dropped instead of bringing it back
 *   as a broken entry.
 * → the next draft, or null when the edit is not one of these (the caller sets the value as usual).
 */
import { setPath } from "../../core/forms.mjs";

const LISTED = /^(dice|increases|effects|stacks|attached|onUse|things)\.(\d+)\./;

export function diceEdit(draft, path, raw, { label }) {
  const row = LISTED.exec(path);
  if (row && !draft[row[1]]?.[Number(row[2])]) return draft;
  const purpose = /^dice\.(\d+)\.purpose$/.exec(path);
  if (purpose) {
    const i = Number(purpose[1]);
    const d = draft.dice[i];
    const old = d.purpose ?? "damage";
    const keepName = d.label && d.label !== label(old);
    const next = { ...d, purpose: raw, label: keepName ? d.label : label(raw) };
    return { ...draft, dice: draft.dice.map((x, j) => (j === i ? next : x)) };
  }
  if (path === "useCost.resource") {
    if (!raw) { const { useCost: _gone, ...rest } = draft; return rest; }
    return { ...draft, useCost: { amount: draft.useCost?.amount ?? 1, ...draft.useCost, resource: raw } };
  }
  if (path === "useCost.amount" && !draft.useCost) return draft;
  // Owner 2026-12-05: how a cost is worked out; a percent starts at 10 %, a roll at 1d6.
  const kind = /^(useCost|dice\.\d+\.cost)\.kind$/.exec(path);
  if (kind) {
    const base = kind[1];
    const cur = base === "useCost" ? draft.useCost : draft.dice[Number(base.split(".")[1])]?.cost;
    if (!cur) return draft;
    const next = { ...cur, kind: raw };
    if ((raw === "current" || raw === "max") && !(cur.amount >= 1 && cur.amount <= 100)) next.amount = 10;
    if (raw === "roll" && !cur.roll) next.roll = "1d6";
    if (raw === "flat" && !(cur.amount >= 1)) next.amount = 1;
    return setPath(draft, base, next);
  }
  if (/^dice\.\d+\.cost\.mode$/.test(path)) return setPath(draft, path, raw === "replace" ? "replace" : "add");
  return null;
}
