/**
 * Field edits of the Dice page that need more than "set the value" (owner 2026-11-29). Pure.
 * - A roll's purpose (damage, healing, test, other): its name follows when it still has the old purpose's name.
 * - An edit aimed at a row that is gone (a list entry removed meanwhile) is dropped instead of bringing it back
 *   as a broken entry.
 * Costs live in dice groups now (board 119 A, ui/apps/group-config).
 * → the next draft, or null when the edit is not one of these (the caller sets the value as usual).
 */
const LISTED = /^(dice|increases|effects|stacks|attached|onUse|things)\.(\d+)\./;

export function diceEdit(draft, path, raw, { label }) {
  const row = LISTED.exec(path);
  if (row && !draft[row[1]]?.[Number(row[2])]) return draft;
  // Owner 2026-12-13: the Adds formula replaces Modifier, Also add and Bonus.
  const adds = /^dice\.(\d+)\.adds$/.exec(path);
  if (adds) {
    const i = Number(adds[1]);
    const { also: _a, ...d } = draft.dice[i];
    const next = { ...d, adds: String(raw ?? ""), modifier: { kind: "none" }, bonus: 0 };
    return { ...draft, dice: draft.dice.map((x, j) => (j === i ? next : x)) };
  }
  const purpose = /^dice\.(\d+)\.purpose$/.exec(path);
  if (purpose) {
    const i = Number(purpose[1]);
    const d = draft.dice[i];
    const old = d.purpose ?? "damage";
    const keepName = d.label && d.label !== label(old);
    const next = { ...d, purpose: raw, label: keepName ? d.label : label(raw) };
    return { ...draft, dice: draft.dice.map((x, j) => (j === i ? next : x)) };
  }
  return null;
}
