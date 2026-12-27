/** The compact NPC sheet (owner 2026-12-27). Pure. */
const ORDER = ["weapon", "equipment", "consumable"];
const rank = (t) => { const i = ORDER.indexOf(t); return i < 0 ? ORDER.length : i; };

/** Items as lines: weapons, armour, things to use, the rest; by name inside each. Putting one on never moves its line. */
export const gearRows = (items) => [...items].sort((a, b) => rank(a.type) - rank(b.type) || String(a.name).localeCompare(String(b.name)))
  .map((i) => ({ id: i.id, name: i.name, img: i.img, rarity: i.rarity, stackKey: i.stackKey ?? "", qty: i.quantity > 1 ? i.quantity : null, can: i.can === true, on: i.can === true && i.on === true, note: i.note ?? "" }));

/** A number typed over another one: "12" sets it, "-5" and "+3" change it. → integer | null */
export function typedNumber(text, now = 0) {
  const s = String(text ?? "").trim().replace(/\u2212/g, "-");
  if (!/^[+-]?\d{1,9}$/.test(s)) return null;
  return /^[+-]/.test(s) ? (Number.isFinite(now) ? now : 0) + Number(s) : Number(s);
}
