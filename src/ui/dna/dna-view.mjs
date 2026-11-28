import { readDna, dnaFieldsOf, fitsOf, activeFieldOf, canSwitch, tabVisible, isDnaKind } from "../../core/dna/dna.mjs";
import { RARITIES } from "../../core/rarity.mjs";

/**
 * The DNA tab and the DNA fields in the sheet header (board 86 + owner 2026-11-28: on the Basic tab a DNA field is a
 * normal-looking field, a small picture and the name). Pure.
 * a: { cfg (progression config), owned: [{ id, name, img, rules }], flag (actor dna flag), isGM, isOwner,
 *      query, filter (fieldId | "all"), L }
 * → { show, fields: [field], cards: [card], count, header: { [fieldId]: { name, img, color } | null }, filters }
 */
export function buildDnaView({ cfg, owned, flag, isGM, isOwner, query = "", filter = "all", L }) {
  const defs = dnaFieldsOf(cfg);
  const dna = readDna(flag);
  const mine = owned.filter((o) => isDnaKind(o.rules?.kind));
  const byId = new Map(mine.map((o) => [o.id, o]));
  const where = activeFieldOf(dna);
  const rarityOf = (o) => (RARITIES.includes(o.rules?.rarity) ? o.rules.rarity : "common");
  const look = (o) => ({ id: o.id, name: o.name, img: o.img, rarity: rarityOf(o), color: `var(--bxf-rarity-${rarityOf(o)})`, nameColor: `var(--bxf-rarity-${rarityOf(o)}-name)` });
  const labelOf = (id) => defs.find((f) => f.id === id)?.label ?? id;

  const fields = defs.map((f) => {
    const cur = byId.get(dna.active[f.id]) ?? null;
    const fitting = mine.filter((o) => fitsOf(o.rules).includes(f.id));
    return {
      id: f.id, label: f.label,
      active: cur ? look(cur) : null,
      canSwitch: canSwitch(f, { isGM, isOwner }),
      locked: !canSwitch(f, { isGM, isOwner }),
      hint: cur ? L(`BUXA.Rarity.${rarityOf(cur)}`) : fitting.length ? L(fitting.length === 1 ? "BUXA.Dna.FitsOne" : "BUXA.Dna.Fits").replace("{n}", fitting.length) : L("BUXA.Dna.NoneFits")
    };
  });

  const q = String(query ?? "").trim().toLowerCase();
  const cards = mine
    .filter((o) => (filter === "all" || fitsOf(o.rules).includes(filter)) && (!q || o.name.toLowerCase().includes(q)))
    .sort((a, b) => RARITIES.indexOf(rarityOf(b)) - RARITIES.indexOf(rarityOf(a)) || a.name.localeCompare(b.name))
    .map((o) => ({
      ...look(o),
      rarityLabel: L(`BUXA.Rarity.${rarityOf(o)}`),
      fits: fitsOf(o.rules).map(labelOf).join(" · "),
      activeIn: where.has(o.id) ? labelOf(where.get(o.id)) : ""
    }));

  return {
    show: defs.length > 0 && tabVisible(cfg?.general?.dnaTab, isGM),
    fields,
    cards,
    count: mine.length,
    empty: mine.length === 0,
    noMatch: mine.length > 0 && cards.length === 0,
    query,
    filters: [{ id: "all", label: L("BUXA.Dna.All"), on: filter === "all" }, ...defs.map((f) => ({ id: f.id, label: f.label, on: filter === f.id }))],
    header: Object.fromEntries(fields.map((f) => [f.id, f.active]))
  };
}
