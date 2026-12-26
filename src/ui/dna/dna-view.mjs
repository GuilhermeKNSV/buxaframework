import { readDna, switchBlock, dnaFieldsOf, fitsOf, activeFieldOf, canSwitch, tabVisible, isDnaKind, fieldFor, tabFor } from "../../core/dna/dna.mjs";
import { thumbStyle } from "../../core/items/thumb.mjs";
import { rarityRank, cleanRarity } from "../../core/rarity.mjs";

/**
 * The DNA tab and the DNA fields in the sheet header (board 86 + owner 2026-11-28: on the Basic tab a DNA field is a
 * normal-looking field, a small picture and the name). Pure.
 * a: { cfg (progression config), owned: [{ id, name, img, rules }], flag (actor dna flag), isGM, isOwner,
 *      level (the character's: a DNA may awaken later), query, filter (fieldId | "all"), field (the field picked on top, board 118 A: the collection shows what fits it
 *      and a click on a row puts it there), all (show the whole collection while a field is picked), L }
 * → { show, fields: [field], cards: [card], count, header: { [fieldId]: { name, img, color } | null }, filters }
 */
export function buildDnaView({ cfg, owned, flag, isGM, isOwner, level = Infinity, query = "", filter = "all", field = null, all = false, L }) {
  const dna = readDna(flag);
  const defs = dnaFieldsOf(cfg).map((f) => fieldFor(f, dna));
  const mine = owned.filter((o) => isDnaKind(o.rules?.kind));
  const byId = new Map(mine.map((o) => [o.id, o]));
  const where = activeFieldOf(dna);
  const rarityOf = (o) => cleanRarity(o.rules?.rarity, "common");
  // Board 90 A: each picture in its small-box framing.
  const look = (o) => ({ id: o.id, name: o.name, img: o.img, thumb: thumbStyle(o.rules), rarity: rarityOf(o), color: `var(--bxf-rarity-${rarityOf(o)})`, nameColor: `var(--bxf-rarity-${rarityOf(o)}-name)` });
  const labelOf = (id) => defs.find((f) => f.id === id)?.label ?? id;
  // Phase 2: a DNA held only by temporary sources says so (turns left, or while an item is worn / carried).
  const tempOf = (id) => {
    const list = dna.sources[id] ?? [];
    if (!list.length || list.some((x) => x.kind === "gm" || x.kind === "permanent")) return "";
    const timed = list.filter((x) => x.kind === "timed").map((x) => Number(x.left) || 0);
    return timed.length ? L(Math.max(...timed) === 1 ? "BUXA.Dna.TempTurn" : "BUXA.Dna.TempTurns").replace("{n}", Math.max(...timed)) : L("BUXA.Dna.TempItem");
  };
  const backOf = (fieldId, id) => {
    const s = (dna.sources[id] ?? []).find((x) => x.field === fieldId && x.fallback);
    return s ? byId.get(s.fallback)?.name ?? "" : "";
  };

  // Owner 2026-12-22: a DNA that awakens at a level, or that stays once active (players only).
  const stop = (fieldId, id) => (isGM ? null : switchBlock(dna, fieldId, id, { rulesOf: (x) => byId.get(x)?.rules, level }));
  const picked = defs.find((f) => f.id === field) ?? null;
  const stuck = picked ? stop(picked.id, null)?.reason === "stuck" : false;
  const pickedCan = picked ? canSwitch(picked, { isGM, isOwner }) && !stuck : false;
  const pickedNow = picked ? dna.active[picked.id] ?? null : null;
  if (picked && !all) filter = picked.id;

  const fields = defs.map((f) => {
    const cur = byId.get(dna.active[f.id]) ?? null;
    const fitting = mine.filter((o) => fitsOf(o.rules).includes(f.id));
    return {
      id: f.id, label: f.label,
      active: cur ? look(cur) : null,
      selected: f.id === picked?.id,
      short: cur ? "" : fitting.length ? L(fitting.length === 1 ? "BUXA.Dna.FitsOne" : "BUXA.Dna.Fits").replace("{n}", fitting.length) : "—",
      canSwitch: canSwitch(f, { isGM, isOwner }),
      locked: !canSwitch(f, { isGM, isOwner }),
      hint: cur && tempOf(cur.id) ? [L("BUXA.Dna.Temporary"), tempOf(cur.id), backOf(f.id, cur.id) ? L("BUXA.Dna.BackTo").replace("{name}", backOf(f.id, cur.id)) : ""].filter(Boolean).join(" · ")
        : cur ? L(`BUXA.Rarity.${rarityOf(cur)}`) : fitting.length ? L(fitting.length === 1 ? "BUXA.Dna.FitsOne" : "BUXA.Dna.Fits").replace("{n}", fitting.length) : L("BUXA.Dna.NoneFits")
    };
  });

  const q = String(query ?? "").trim().toLowerCase();
  const cards = mine
    .filter((o) => (filter === "all" || fitsOf(o.rules).includes(filter)) && (!q || o.name.toLowerCase().includes(q)))
    .sort((a, b) => rarityRank(rarityOf(b)) - rarityRank(rarityOf(a)) || a.name.localeCompare(b.name))
    .map((o) => ({
      ...look(o),
      rarityLabel: L(`BUXA.Rarity.${rarityOf(o)}`),
      fits: fitsOf(o.rules).map(labelOf).join(" · "),
      activeIn: where.has(o.id) ? labelOf(where.get(o.id)) : "",
      temp: tempOf(o.id),
      // Board 118 A: with a field picked, a row that fits it is put there with one click.
      canPut: !!picked && pickedCan && pickedNow !== o.id && fitsOf(o.rules).includes(picked.id) && !stop(picked.id, o.id),
      asleep: !isGM && !where.has(o.id) && (o.rules?.dna?.level ?? 0) > level ? L("BUXA.Item.LevelShort").replace("{level}", o.rules.dna.level) : "",
      fitsPicked: !!picked && fitsOf(o.rules).includes(picked.id)
    }));

  return {
    show: defs.length > 0 && tabVisible(tabFor(cfg?.general?.dnaTab, dna), isGM),
    fields,
    cards,
    count: mine.length,
    empty: mine.length === 0,
    noMatch: mine.length > 0 && cards.length === 0,
    query,
    emptyLabel: picked ? L("BUXA.Dna.Empty1").replace("{field}", picked.label) : "",
    picked: picked ? { id: picked.id, label: picked.label, all, fitsLabel: L("BUXA.Dna.FitsField").replace("{field}", picked.label),
      canEmpty: pickedCan && !!pickedNow, locked: !pickedCan, lockedWhy: pickedCan ? "" : L(stuck ? "BUXA.Dna.Why.stuck" : `BUXA.Dna.Locked.${picked.switch ?? "gm"}`) } : null,
    filters: [{ id: "all", label: L("BUXA.Dna.All"), on: filter === "all" }, ...defs.map((f) => ({ id: f.id, label: f.label, on: filter === f.id }))],
    header: Object.fromEntries(fields.map((f) => [f.id, f.active]))
  };
}
