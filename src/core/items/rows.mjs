/** New-entry factories for the item configuration (pure). Each new row is valid as created. */
export function newDice(id) {
  return { id, name: "", label: "Damage", purpose: "damage", mode: "fixed", count: 1, faces: 6, modifier: { kind: "none" }, bonus: 0, rollMode: "normal", range: "default" };
}

export function newIncrease(id, attributeKey) {
  return { id, target: { kind: "attribute", key: attributeKey, field: "value" }, mode: "flat", value: 1, activation: "equipped", discovery: "revealed" };
}

export function newEffect(id) {
  return { id, text: "New effect.", discovery: "revealed" };
}

/** Removes one entry by id from a list at `listKey`; returns a new rules object. */
export function removeEntry(rules, listKey, id) {
  const next = { ...rules, [listKey]: rules[listKey].filter((e) => e.id !== id) };
  // Board 119 A: a dice row taken out of the item leaves every group it was in.
  if (listKey === "dice" && Array.isArray(rules.groups)) next.groups = rules.groups.map((g) => ({ ...g, dice: (g.dice ?? []).filter((x) => x !== id) }));
  if (listKey === "dice" && rules.display?.mainDice === id) {
    next.display = { ...rules.display, mainDice: "first" };
  }
  return next;
}
