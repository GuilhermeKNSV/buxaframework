import { rarityColorVar } from "../../core/rarity.mjs";
import { effectDoes } from "../../core/effects/template.mjs";
import { seenAs } from "../../core/effects/display.mjs";

/**
 * Item sheet: the charges block and the Effects section (owner pick board 19: A, with a bar instead of gems). Pure.
 */

/** Up to this many charges the bar is drawn as one segment per charge; above it, one continuous bar. */
export const SEGMENTS_MAX = 20;

/**
 * The charges block: a bar, "N of M charges", and one plain sentence for how it recharges and what happens when empty.
 * charges: chargeState(...) · rc: rules.uses.recharge · o: { localize, format, costText, materialName(uuid), onExhaust }
 */
export function chargesBlock(charges, rc = {}, o) {
  const { localize: L, format: F } = o;
  if (!charges.limited) return null;
  const amount = (n) => (n ? F("BUXA.Item.Ch.Plus", { n }) : L("BUXA.Item.Ch.Fully"));
  const ways = [];
  if (rc.turns) ways.push(F(rc.turns.rule === "any" ? "BUXA.Item.Ch.TurnsAny" : "BUXA.Item.Ch.Turns", { amount: amount(rc.turns.restore), n: rc.turns.every }));
  if (rc.rest === "short" || rc.rest === "long") ways.push(F(`BUXA.Item.Ch.Rest.${rc.rest}`, { amount: amount(rc.restRestore) }));
  if (rc.button) ways.push(F(o.costText ? "BUXA.Item.Ch.ButtonCost" : "BUXA.Item.Ch.Button", { amount: amount(rc.buttonRestore), cost: o.costText }));
  if (rc.material?.origin) ways.push(F("BUXA.Item.Ch.Material", { amount: amount(rc.material.restore), name: o.materialName(rc.material.origin) ?? L("BUXA.Item.MethodMaterial") }));
  const or = ` ${L("BUXA.Item.Ch.Or")} `;
  const list = ways.length > 1 ? `${ways.slice(0, -1).join(", ")}${or}${ways.at(-1)}` : ways[0] ?? "";
  const max = Math.max(1, charges.max);
  const segmented = max <= SEGMENTS_MAX;
  return {
    text: F("BUXA.Item.Ch.Count", { n: charges.remaining, max: charges.max }),
    exhausted: charges.exhausted,
    segmented,
    segments: segmented ? Array.from({ length: max }, (_, i) => ({ on: i < charges.remaining })) : [],
    fill: Math.round((Math.max(0, Math.min(charges.remaining, max)) / max) * 100),
    recharge: list ? F("BUXA.Item.Ch.Recharges", { ways: list }) : "",
    empty: o.onExhaust ? L(`BUXA.Item.Ch.Empty.${o.onExhaust}`) : ""
  };
}

/**
 * The Effects section: one row per attached effect, as this viewer may see it (effects R29).
 * attached: rules.attached · info(uuid) → { name, img, rarity, effect } | null · o: { isGM, localize, format, resource, attribute, field }
 */
export function effectRows(attached = [], info, o) {
  const { localize: L } = o;
  const rows = [];
  for (const a of attached) {
    const t = info(a.uuid);
    if (!t) continue;
    const seen = seenAs(t.effect.discovery, o.isGM === true);
    if (seen === "none") continue;
    const hidden = seen === "hidden";
    const when = L(`BUXA.Att.When.${a.when}`);
    const who = a.when === "equipped" ? L("BUXA.Att.Who.wearer") : L(`BUXA.Att.Who.${a.target}`);
    const timed = t.effect.mode === "timed" ? ` · ${o.format("BUXA.Fx.Turns", { n: t.effect.turns })}` : "";
    let does = [];
    if (seen === "full") {
      const d = effectDoes(t.effect, { L, F: o.format, resource: o.resource, attribute: o.attribute, field: o.field });
      // A worn item's effect keeps only its lasting part (owner 2026-11-12): its one-time triggers are not listed.
      const triggers = a.when === "equipped" ? d.triggers.filter((x) => x.trigger === "start" || x.trigger === "end") : d.triggers;
      does = [...triggers.flatMap((x) => x.payloads.map((p) => [...p, { text: ` ${L(`BUXA.Item.Fx.When.${x.trigger}`)}` }])), ...d.modifiers].slice(0, 2);
    }
    rows.push({
      uuid: a.uuid,
      name: hidden ? L("BUXA.FxChip.Unknown") : t.name, img: hidden ? "" : t.img,
      color: hidden ? "var(--bxf-ink-faint)" : rarityColorVar(t.rarity),
      when, who: `${who}${timed}`, does,
      unknown: seen === "locked" ? L("BUXA.FxSheet.Unknown") : ""
    });
  }
  return rows;
}

/**
 * Storage lines (M6; spec R27, R49, board 25): one row per compartment, "Vials · 6 slots · 6 × 1" (slots count the
 * painted cells, not the box), plus what wearing it adds. Empty when the item is neither a bag nor grants anything.
 */
export function storageRows(rules, { localize: L, format: F }) {
  const comps = Array.isArray(rules?.storage?.compartments) ? rules.storage.compartments : [];
  const rows = comps.map((c, i) => ({
    text: F("BUXA.Store.TipRow", { name: c.label || (comps.length > 1 ? F("BUXA.Store.TipNth", { n: i + 1 }) : L("BUXA.Store.TipBag")), n: c.mask?.length ?? 0, w: c.cols, h: c.rows })
  }));
  const cells = rules?.grants?.cells ?? 0;
  if (cells > 0) rows.push({ text: F("BUXA.Store.TipCells", { n: cells }), bonus: true });
  const unlocks = rules?.grants?.unlocks?.length ?? 0;
  if (unlocks > 0) rows.push({ text: F(unlocks === 1 ? "BUXA.Store.TipUnlock" : "BUXA.Store.TipUnlocks", { n: unlocks }), bonus: true });
  return rows;
}
