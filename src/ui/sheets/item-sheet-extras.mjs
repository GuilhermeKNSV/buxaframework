import { nativeEquipTypes } from "../../core/equipment/item-rules.mjs";
import { openingOf } from "../../core/storage/opening.mjs";
import { rowWords } from "../../core/items/stack-rows.mjs";
import { scopeWords, formRows } from "./item-sheet-facts.mjs";
import { backWords } from "./charge-says.mjs";

/**
 * Item sheet: the charges block (owner pick board 19: A, with a bar instead of gems) and the grant rows. Pure.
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
  const amount = (n) => backWords(n, o);
  const ways = [];
  if (rc.turns) ways.push(F(rc.turns.rule === "any" ? "BUXA.Item.Ch.TurnsAny" : "BUXA.Item.Ch.Turns", { amount: amount(rc.turns.restore), n: rc.turns.every }));
  if (["short", "long", "day"].includes(rc.rest)) ways.push(F(`BUXA.Item.Ch.Rest.${rc.rest}`, { amount: amount(rc.restRestore) }));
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
    says: o.says ?? [],
    empty: o.onExhaust && o.onExhaust !== "disable" && (o.exhaustChance ?? 100) < 100 ? F("BUXA.Item.Ch.EmptyChance", { n: o.exhaustChance, what: o.onExhaust === "transform" && o.transformName ? F("BUXA.Item.Ch.Maybe.transformTo", { name: o.transformName }) : L(`BUXA.Item.Ch.Maybe.${o.onExhaust}`) })
      : o.onExhaust === "disable" && o.stillWorks ? "" : o.onExhaust === "transform" && o.transformName ? F("BUXA.Item.Ch.Empty.transformTo", { name: o.transformName }) : o.onExhaust ? L(`BUXA.Item.Ch.Empty.${o.onExhaust}`) : ""
  };
}

const GRANT_ICONS = {
  bag: "M7 8V6a5 5 0 0 1 10 0v2M5 8h14l-1 13H6z",
  cells: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  unlock: "M7 11V7a5 5 0 0 1 9.9-1M5 11h14v10H5zM12 15v2",
  skill: "M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z",
  passive: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 3",
  worn: "M7 4l5 3 5-3 3 4-3 3v9H7v-9L4 8z",
  lock: "M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5zM12 15v2",
  key: "M14 10a4 4 0 1 0-1.2 2.8L20 20M17 17l2-2M15 19l1.5-1.5"
};
const grantSvg = (id) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${GRANT_ICONS[id]}"/></svg>`;

/** "Hands", "Ring, Neck", "Any slot", or "" (not worn / a skill). Same rules as Configure → Equipment. */
export function equipSlotsText(rules, native, L) {
  if (["magic", "passive", "branch", "form", "effect"].includes(rules?.kind)) return "";
  const typeName = (t) => L(`BUXA.EqD.Type.${t}`);
  const e = rules?.equip;
  if (e && !e.enabled) return "";
  if (e?.enabled) return e.any ? L("BUXA.EqC.AnySlot") : (e.types ?? []).map(typeName).join(", ");
  const byType = native ? nativeEquipTypes(native.type, native.subtype) : null;
  return byType === "any" ? L("BUXA.EqC.AnySlot") : Array.isArray(byType) ? byType.map(typeName).join(", ") : "";
}

/**
 * What an item gives, as styled lines (owner 2026-11-14: nothing on the card is bare text): icon, a highlighted
 * number, a label and a faint "while equipped / carried". Compartments, inventory cells, hidden slots, skill slots.
 */
export function grantRows(rules, { localize: L, format: F, native = null, slotName = null, thingName = defaultThingName, resourceName = null, userName = null, thingColor = () => null }) {
  const worn = L(rules?.kind === "form" ? "BUXA.Facts.WhileOn" : "BUXA.Grant.WhileEquipped");
  const comps = Array.isArray(rules?.storage?.compartments) ? rules.storage.compartments : [];
  const rows = [];
  // Where it is worn (owner 2026-11-14: the player should see the slot), skills excepted.
  const slots = equipSlotsText(rules, native, L);
  // Owner 2026-11-25: where it is worn and its storage read best right under the name (head: true), not as rows.
  if (slots) rows.push({ icon: grantSvg("worn"), value: slots, text: "", note: L("BUXA.Grant.Slot"), head: slots === L("BUXA.EqC.AnySlot") ? slots : F("BUXA.Grant.HeadSlot", { slot: slots }) });
  rows.push(...comps.map((c, i) => ({
    icon: grantSvg("bag"), value: `${c.mask?.length ?? 0}`,
    text: c.label || (comps.length > 1 ? F("BUXA.Store.TipNth", { n: i + 1 }) : L("BUXA.Store.TipBag")),
    note: F("BUXA.Grant.Box", { w: c.cols, h: c.rows }),
    head: F("BUXA.Grant.HeadBag", { name: c.label || (comps.length > 1 ? F("BUXA.Store.TipNth", { n: i + 1 }) : L("BUXA.Store.TipBag")), w: c.cols, h: c.rows })
  })));
  // Who can open it, and the key it needs.
  if (comps.length && rules.storage?.opening) {
    const o = openingOf(rules.storage);
    if (o.who !== "reach") rows.push({ icon: grantSvg("lock"), value: (o.who === "players" && userName ? o.players.map(userName).filter(Boolean).join(", ") : "") || L(`BUXA.Grant.Who.${o.who}`), text: "", note: L("BUXA.Grant.CanOpen") });
    if (o.key?.name) {
      const then = o.then === "turn" && o.turnInto?.name ? F("BUXA.Grant.Then.turnTo", { name: o.turnInto.name }) : L(`BUXA.Grant.Then.${o.then}`);
      rows.push({ icon: grantSvg("key"), value: o.key.name, text: L("BUXA.Grant.Opens"), note: [then, o.once ? L("BUXA.Grant.Once") : ""].filter(Boolean).join(" · ") });
    }
  }
  const cells = rules?.grants?.cells ?? 0;
  if (cells > 0) rows.push({ icon: grantSvg("cells"), value: `+${cells}`, text: L("BUXA.Grant.Cells"), note: worn });
  const unlocks = rules?.grants?.unlocks?.length ?? 0;
  const names = slotName ? (rules.grants?.unlocks ?? []).map(slotName).filter(Boolean) : [];
  if (unlocks > 0) rows.push({ icon: grantSvg("unlock"), value: `+${unlocks}`, text: names.length ? names.join(", ") : L(unlocks === 1 ? "BUXA.Grant.Unlock" : "BUXA.Grant.Unlocks"), note: names.length ? L("BUXA.Grant.UnlockedWhile") : worn });
  const s = rules?.skillSlots ?? {};
  if (s.skill > 0) rows.push({ icon: grantSvg("skill"), value: `+${s.skill}`, text: L("BUXA.SkillCfg.SkillSlots"), note: L("BUXA.Grant.WhileCarried") });
  if (s.passive > 0) rows.push({ icon: grantSvg("passive"), value: `+${s.passive}`, text: L("BUXA.SkillCfg.PassiveSlots"), note: L("BUXA.Grant.WhileCarried") });
  // Board 65: another item, a skill or an effect given while worn (or carried).
  for (const t of Array.isArray(rules?.things) ? rules.things : []) {
    // Owner 2026-11-23: "Enables Spin while worn".
    if (t?.kind === "resource") {
      const label = t.resource ? resourceName?.(t.resource) ?? t.resource : null;
      if (label) rows.push({ icon: grantSvg("passive"), value: label, text: L("BUXA.Gives.Thing.resource"), note: t.activation === "passive" ? L("BUXA.Grant.WhileCarried") : worn });
      continue;
    }
    const name = t?.uuid ? thingName(t.uuid) : null;
    if (!name) continue;
    rows.push({ icon: grantSvg({ item: "bag", skill: "skill", effect: "passive" }[t.kind] ?? "bag"), value: name, color: thingColor(t.uuid), text: L(`BUXA.Gives.Thing.${t.kind}`), note: [t.activation === "passive" ? L("BUXA.Grant.WhileCarried") : worn, t.ready ? L("BUXA.Gives.ReadyNote") : ""].filter(Boolean).join(" · ") });
  }
  // Board 68 C: what it does with stacks, in its order ("Needs 3 Holy Power on you", "Gives Bleed ×1 to the target, 20% on a hit").
  for (const r of Array.isArray(rules?.stacks) ? rules.stacks : []) {
    if (!r?.uuid) continue;
    rows.push({ icon: grantSvg(r.kind === "need" ? "lock" : r.kind === "take" ? "passive" : "skill"), value: "", text: rowWords(r, { L, F, nameOf: thingName }), note: scopeWords(r, rules, F) });
  }
  rows.push(...formRows(rules, { localize: L, resource: resourceName ?? ((id) => id) }));
  return rows;
}

/** A given thing's name (world items and loaded compendium entries); null when it cannot be found. */
function defaultThingName(uuid) {
  try { return globalThis.foundry?.utils?.fromUuidSync?.(uuid)?.name ?? null; } catch { return null; }
}
