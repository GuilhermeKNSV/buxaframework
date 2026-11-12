import { SLOT_TYPES, SLOT_SIZES } from "../../core/equipment/layout.mjs";
import { nativeEquipTypes } from "../../core/equipment/item-rules.mjs";
import { ART_FILLS, slotArtOf, slotArtStyle } from "../../core/equipment/art.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";

/**
 * Configure → Equipment (M5-4; design m5/ConfigEquip; equipment R4, R10, R42). Pure.
 * draft: item rules draft; layout: world equipment layout; native: { type, subtype } (dnd5e); img: the item's picture.
 */
export function buildEquipConfigView({ draft, layout, native, img, localize: L, format: F }) {
  const typeName = (t) => L(`BUXA.EqD.Type.${t}`);
  const e = draft.equip;
  const mode = !e ? "type" : e.enabled ? "choose" : "off";
  const byType = nativeEquipTypes(native?.type, native?.subtype);
  const byTypeText = byType === "any" ? L("BUXA.EqC.AnySlot") : byType ? byType.map(typeName).join(", ") : L("BUXA.EqC.NotByType");
  const types = mode === "choose" ? e.types : [];
  const grants = draft.grants ?? { cells: 0, unlocks: [] };
  const hidden = layout.slots.filter((s) => s.hidden);
  const art = draft.equipArt ?? {};
  const weaponLike = native?.type === "weapon" || ["rod", "wand"].includes(native?.subtype);
  const preview = (size) => {
    const [w, h] = SLOT_SIZES[size];
    const { fill, adj } = slotArtOf(art, size, layout.art, { weaponLike });
    return { size, w: w * 40, h: h * 40, style: slotArtStyle(fill, adj, w, h) };
  };
  return {
    modes: [
      { value: "type", label: F("BUXA.EqC.ByType", { slots: byTypeText }), on: mode === "type" },
      { value: "choose", label: L("BUXA.EqC.Choose"), on: mode === "choose" },
      { value: "off", label: L("BUXA.EqC.Off"), on: mode === "off" }
    ],
    choosing: mode === "choose",
    any: mode === "choose" && e.any === true,
    // With "Any slot" on, the type chips are off (and disabled) so the state reads clearly.
    types: Object.keys(SLOT_TYPES).map((t) => ({ value: t, label: typeName(t), on: !(mode === "choose" && e.any) && types.includes(t) })),
    level: Number.isInteger(draft.requirement?.level) ? F("BUXA.EqC.Level", { level: draft.requirement.level }) : L("BUXA.EqC.NoLevel"),
    cells: grants.cells ?? 0, wornCount: (grants.cells ? 1 : 0) + (grants.unlocks?.length ?? 0) || null,
    unlocks: chipLabels(hidden, typeName).map((label, i) => ({ value: hidden[i].id, label, on: (grants.unlocks ?? []).includes(hidden[i].id) })),
    noHidden: !hidden.length,
    // World "diagonal" only turns weapon-like pictures: say what this item gets.
    fills: [{ value: "", label: layout.art === "diagonal" && !weaponLike ? L("BUXA.EqC.WorldFillFit") : F("BUXA.EqC.WorldFill", { fill: L(`BUXA.EqC.Fill.${layout.art}`) }), on: !art.fill },
      ...ART_FILLS.map((f) => ({ value: f, label: L(`BUXA.EqC.Fill.${f}`), on: art.fill === f }))],
    adjusted: Object.keys(art.sizes ?? {}).length,
    adjustedText: F("BUXA.EqC.Adjusted", { n: Object.keys(art.sizes ?? {}).length }),
    img,
    color: rarityColorVar(draft.rarity ?? "common"),
    fade: layout.fade === true,
    previews: [preview("huge"), preview("small")],
    summary: mode === "off" || (mode === "type" && !byType) ? L("BUXA.EqC.SumNone")
      : F("BUXA.EqC.SumSlots", { slots: mode === "type" ? byTypeText : e.any ? L("BUXA.EqC.AnySlot") : (types.map(typeName).join(", ") || "—") })
  };
}

/**
 * Readable labels for hidden slot chips: the GM's own label (not the default upper-case type name), else the slot
 * type; repeated labels get a number ("Ring 1", "Ring 2").
 */
function chipLabels(slots, typeName) {
  const base = slots.map((s) => (s.label && s.label !== s.type.toUpperCase() ? s.label : typeName(s.type)));
  const count = new Map();
  for (const b of base) count.set(b, (count.get(b) ?? 0) + 1);
  const seen = new Map();
  return base.map((b) => { if (count.get(b) < 2) return b; const n = (seen.get(b) ?? 0) + 1; seen.set(b, n); return `${b} ${n}`; });
}
