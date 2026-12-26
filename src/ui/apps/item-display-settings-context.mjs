import { rarityLists } from "../base/rarity-lists.mjs";
import { ITEM_CHOICES, LINE_CHOICES, DESCRIPTION_MODES, WEIGHT_UNITS } from "../../core/items/display-defaults.mjs";
import { ANIMATED_RARITIES, baseRarity, RARITIES, rarityColorVar } from "../../core/rarity.mjs";
import { LOOK_BACKGROUNDS } from "../../core/items/display-defaults.mjs";
import { POWER_FORMS, DICE_PAINTS, DICE_SIZES, DICE_GLOWS } from "../../core/items/writing.mjs";
import { DAMAGE_COLORS } from "../../core/items/damage-types.mjs";

export const DISPLAY_SECTIONS = Object.freeze(["item", "line", "newItem", "look", "units"]);

/**
 * "Item display defaults" window (ADR 0015; items R87-R88, R95; design m2d/WorldDefaults). Pure.
 * draft: the world setting being edited; counts: overrideCounts() of every item in the world.
 */
export function prepareItemDisplayView({ draft, counts = {}, errors = [], dirty = false, localize: L, format: F }) {
  const differ = (key, unit = "Items") => (counts[key] ? F(`BUXA.IDS.Differ${unit}${counts[key] === 1 ? "One" : ""}`, { n: counts[key] }) : "");
  const seg = (path, values, current, prefix) => values.map((v) => ({ path, value: v, label: L(`${prefix}.${v}`), selected: v === current }));
  const sw = (key, title, hint, unit) => ({ isSwitch: true, path: `item.${key}`, title: L(title), hint: hint ? L(hint) : "", on: draft.item[key] === true, differ: differ(`item.${key}`, unit) });
  const choice = (key, title, hint, prefix) => ({ kind: "seg", title: L(title), hint: hint ? L(hint) : "", options: seg(`item.${key}`, ITEM_CHOICES[key], draft.item[key], prefix), differ: differ(`item.${key}`) });

  return {
    nav: DISPLAY_SECTIONS.map((id) => ({ id, label: L(`BUXA.IDS.Section.${id}`) })),
    itemRows: [
      sw("rarityInSubtitle", "BUXA.Config.RarityInSubtitle", "BUXA.Config.Explain.rarityInSubtitle"),
      sw("flavor", "BUXA.Config.ShowFlavor", "BUXA.Config.Explain.flavor"),
      sw("weight", "BUXA.Config.ShowWeight", "BUXA.Config.Explain.weight"),
      sw("actorLevelOnRequirement", "BUXA.Config.ShowActorLevel", "BUXA.Config.Explain.actorLevel"),
      choice("tint", "BUXA.Config.TintLabel", "BUXA.IDS.TintHint", "BUXA.Config.Tint"),
      choice("mainDice", "BUXA.Config.MainDiceLabel", "BUXA.IDS.MainDiceHint", "BUXA.Config.MainDice"),
      choice("rollNote", "BUXA.Config.RollNoteLabel", "BUXA.IDS.RollNoteHint", "BUXA.Config.RollNote"),
      sw("ranges", "BUXA.IDS.Ranges", "BUXA.IDS.RangesHint", "Lines"),
      sw("framedArt", "BUXA.Config.FramedArt", "BUXA.Config.Explain.framedArt"),
      sw("giveIcons", "BUXA.Config.GiveIcons", "BUXA.Config.Explain.giveIcons"),
      { isSwitch: true, path: "treeIcons", title: L("BUXA.IDS.TreeIcons"), hint: L("BUXA.IDS.TreeIconsHint"), on: draft.treeIcons !== false, differ: "" }
    ],
    lineRows: [
      { kind: "seg", title: L("BUXA.Config.LockedValueLabel"), hint: L("BUXA.IDS.LockedHint"), options: seg("line.lockedValue", LINE_CHOICES.lockedValue, draft.line.lockedValue, "BUXA.Config.LockedValue"), differ: differ("line.lockedValue", "Lines") },
      { kind: "seg", title: L("BUXA.Config.HiddenStyleLabel"), hint: L("BUXA.IDS.HiddenHint"), options: seg("line.hiddenStyle", LINE_CHOICES.hiddenStyle, draft.line.hiddenStyle, "BUXA.Config.HiddenStyle"), differ: differ("line.hiddenStyle", "Lines") }
    ],
    placeholder: draft.line.placeholder,
    placeholderDiffer: differ("line.placeholder", "Lines"),
    conditionMode: seg("line.conditionMode", ["auto", "hide", "custom"], ["auto", "hide"].includes(draft.line.condition) ? draft.line.condition : "custom", "BUXA.Config.Condition"),
    conditionCustom: !["auto", "hide"].includes(draft.line.condition),
    conditionText: ["auto", "hide"].includes(draft.line.condition) ? "" : draft.line.condition,
    conditionDiffer: differ("line.condition", "Lines"),
    ...rarityLists(L, draft.newItem.rarity),
    descriptionModes: seg("newItem.descriptionMode", DESCRIPTION_MODES, draft.newItem.descriptionMode, "BUXA.IDS.DescMode"),
    stackSize: draft.newItem.stackSize,
    weightUnits: seg("weightUnit", WEIGHT_UNITS, draft.weightUnit, "BUXA.Config.WeightUnit"),
    look: {
      animated: draft.look.animated, nameColor: draft.look.nameColor,
      backgrounds: seg("look.background", LOOK_BACKGROUNDS, draft.look.background, "BUXA.IDS.Background"),
      powerForms: seg("look.powerForm", POWER_FORMS, draft.look.powerForm ?? "line", "BUXA.Writing.Power"),
      // Board 102: dice line look for lines that don't set their own.
      dicePaints: seg("look.dicePaint", DICE_PAINTS, draft.look.dicePaint ?? "dice", "BUXA.Writing.DiceLook.paint"),
      diceSizes: seg("look.diceSize", DICE_SIZES, draft.look.diceSize ?? "normal", "BUXA.Writing.DiceLook.size"),
      diceGlows: seg("look.diceGlow", DICE_GLOWS, draft.look.diceGlow ?? "off", "BUXA.Writing.DiceLook.glow"),
      bgOpacity: draft.look.bgOpacity, bgBrightness: draft.look.bgBrightness,
      beams: [...RARITIES, ...ANIMATED_RARITIES.filter((id) => baseRarity(id) === id)].map((id) => ({ id, label: L(`BUXA.Rarity.${id}`), color: rarityColorVar(id), value: draft.look.beamOpacity[id] ?? 100 })),
      // Owner 2026-11-27: the damage type written under a roll, in its colour; each one changeable.
      damage: Object.keys(DAMAGE_COLORS).map((id) => ({ id, label: L(`BUXA.Dmg.${id}`), value: draft.look.damageColors?.[id] ?? DAMAGE_COLORS[id], own: Boolean(draft.look.damageColors?.[id]) }))
    },
    errors,
    errorCount: errors.length,
    dirty
  };
}
