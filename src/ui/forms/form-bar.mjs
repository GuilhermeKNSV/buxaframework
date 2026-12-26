/**
 * Board 95: the bar under the sheet header for each form the character is in. Pure.
 * rows: forms service view(actor) → [{ id, name, img, rarity, left, total, upkeep: { amount, label } | null }]
 */
export function formBarView(rows, { F, L, canEnd, isGM = true }) {
  if (!rows?.length) return null;
  return rows.map((r) => ({
    id: r.id, name: r.name, img: r.img, rarity: r.rarity, canEnd: canEnd && (isGM || !r.locked), endLabel: L("BUXA.Form.Bar.end"),
    line: [r.left !== null && r.total ? F("BUXA.Form.Bar.left", { n: r.left, total: r.total }) : L("BUXA.Form.Bar.untilEnded"), r.upkeep ? F("BUXA.Form.Bar.upkeep", { n: r.upkeep.amount, res: r.upkeep.label }) : ""].filter(Boolean).join(" · ")
  }));
}
