import { SLOT_TYPES, SLOT_SIZES } from "../../core/equipment/layout.mjs";
import { nativeEquipTypes } from "../../core/equipment/item-rules.mjs";
import { ART_FILLS, slotArtOf, slotArtStyle } from "../../core/equipment/art.mjs";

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
  const preview = (size) => {
    const [w, h] = SLOT_SIZES[size];
    const { fill, adj } = slotArtOf(art, size, layout.art, { weaponLike: native?.type === "weapon" || ["rod", "wand"].includes(native?.subtype) });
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
    types: Object.keys(SLOT_TYPES).map((t) => ({ value: t, label: typeName(t), on: types.includes(t) })),
    level: Number.isInteger(draft.requirement?.level) ? F("BUXA.EqC.Level", { level: draft.requirement.level }) : L("BUXA.EqC.NoLevel"),
    cells: grants.cells ?? 0,
    unlocks: hidden.map((s) => ({ value: s.id, label: s.label || typeName(s.type), on: (grants.unlocks ?? []).includes(s.id) })),
    noHidden: !hidden.length,
    fills: [{ value: "", label: F("BUXA.EqC.WorldFill", { fill: L(`BUXA.EqC.Fill.${layout.art}`) }), on: !art.fill },
      ...ART_FILLS.map((f) => ({ value: f, label: L(`BUXA.EqC.Fill.${f}`), on: art.fill === f }))],
    adjusted: Object.keys(art.sizes ?? {}).length,
    adjustedText: F("BUXA.EqC.Adjusted", { n: Object.keys(art.sizes ?? {}).length }),
    img,
    previews: [preview("huge"), preview("small")],
    summary: mode === "off" || (mode === "type" && !byType) ? L("BUXA.EqC.SumNone")
      : F("BUXA.EqC.SumSlots", { slots: mode === "type" ? byTypeText : e.any ? L("BUXA.EqC.AnySlot") : (types.map(typeName).join(", ") || "—") })
  };
}
