import { rarityColorVar } from "../../core/rarity.mjs";
import { TRIGGERS, describeEffect } from "../../core/effects/template.mjs";

/**
 * Effects on the sheet (M5-6; owner pick board 14 A: one strip under the header with every active effect). Pure.
 * list: [{ id, instance }] (services/effect-instances list) · o: { canDrop, localize, format }
 */
export function buildStripView(list, { canDrop, format: F }) {
  const chips = list.map(({ id, instance: i }) => {
    const time = i.effect.mode === "timed" && Number.isInteger(i.remaining) ? F("BUXA.FxChip.Turns", { n: i.remaining }) : "∞";
    return {
      id, img: i.img, color: rarityColorVar(i.rarity), stacks: i.stacks > 1 ? i.stacks : 0, time,
      harmful: i.effect.nature === "harmful",
      label: `${i.name}${i.stacks > 1 ? ` ×${i.stacks}` : ""}`
    };
  });
  return { show: chips.length > 0 || canDrop === true, empty: !chips.length, chips, canDrop: canDrop === true };
}

/**
 * The card shown when a chip is hovered or focused: what it does now (amounts and modifiers at its stacks), where it
 * came from, and Remove when this user may.
 * o: { localize, format, resource(id), attribute(key), field(f), userName(id), canRemove: boolean, isGM: boolean }
 */
export function buildChipTip(id, i, o) {
  const { localize: L, format: F } = o;
  const e = i.effect;
  // Modifiers are shown at their current strength; turn ticks say "×N".
  const scaled = { ...e, modifiers: (e.modifiers ?? []).map((m) => ({ ...m, value: m.value * i.stacks })) };
  const all = describeEffect(scaled, { L, F, resource: o.resource, attribute: o.attribute, field: o.field });
  const ticking = TRIGGERS.filter((t) => e.triggers?.[t]?.on && e.triggers[t].payloads.length);
  const lines = all.slice(1, -1).map((line, n) => {
    const t = ticking[n];
    return i.stacks > 1 && (t === "start" || t === "end") ? { parts: [...line.parts, { text: ` ×${i.stacks}` }] } : line;
  }).filter((line) => line.parts.some((p) => p.tone));
  const time = e.mode === "timed" ? (Number.isInteger(i.remaining) ? F("BUXA.FxChip.TurnsLeft", { n: i.remaining }) : L("BUXA.Fx.Mode.timed")) : L(`BUXA.Fx.Mode.${e.mode}`);
  const sub = [F("BUXA.FxChip.RarityEffect", { rarity: L(`BUXA.Rarity.${i.rarity}`) }), e.nature === "harmful" ? L("BUXA.FxChip.Harmful") : null, time].filter(Boolean).join(" · ");
  const from = [
    i.via === "condition" ? L("BUXA.FxChip.Condition") : i.source?.name ? F(i.via === "equipped" ? "BUXA.FxChip.FromEquipped" : "BUXA.FxChip.From", { item: i.source.name }) : null,
    i.via !== "equipped" && o.userName(i.by) ? F("BUXA.FxChip.By", { user: o.userName(i.by) }) : null
  ].filter(Boolean).join(" · ");
  return {
    id, color: rarityColorVar(i.rarity), title: `${i.name}${i.stacks > 1 ? ` ×${i.stacks}` : ""}`, sub, lines,
    description: i.description ?? "", from,
    // A worn item's effect ends by taking the item off.
    removable: i.via !== "equipped",
    canRemove: o.canRemove === true,
    cannotText: i.via === "equipped" ? L("BUXA.FxChip.TakeOff") : L("BUXA.FxChip.GmOnly")
  };
}
