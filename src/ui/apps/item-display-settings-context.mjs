import { rarityLists } from "../base/rarity-lists.mjs";
import { ITEM_CHOICES, LINE_CHOICES, DESCRIPTION_MODES, WEIGHT_UNITS } from "../../core/items/display-defaults.mjs";
import { ANIMATED_RARITIES, baseRarity, RARITIES, rarityColorVar } from "../../core/rarity.mjs";
import { LOOK_BACKGROUNDS, defaultItemDisplay } from "../../core/items/display-defaults.mjs";
import { getPath } from "../../core/forms.mjs";
import { POWER_FORMS, DICE_PAINTS, DICE_SIZES, DICE_GLOWS } from "../../core/items/writing.mjs";
import { DAMAGE_COLORS } from "../../core/items/damage-types.mjs";

/**
 * How items look in this world (ADR 0015; items R87-R88, R95), as sections of the Buxa settings window. Pure.
 * draft: the world setting; counts: overrideCounts() of every item in the world. A row that differs from Buxa's own
 * value carries reset: its path.
 * → { sections: [{ id: "ids-…", label, sub, rows, colours?, newItem? }] }; a row: { name, hint, differ, reset } with one
 * control: sw { path, on } · seg { path, options } · text { path, value, max, ph } · num { path, value, min, max, unit }
 * · cond (Condition: a choice and its own text) · rarity { … }.
 */
export function prepareItemDisplayView({ draft, counts = {}, errors = {}, localize: L, format: F }) {
  const base = defaultItemDisplay();
  const own = (path) => (JSON.stringify(getPath(draft, path)) === JSON.stringify(getPath(base, path)) ? "" : path);
  const differ = (key, unit = "Items") => (counts[key] ? F(`BUXA.IDS.Differ${unit}${counts[key] === 1 ? "One" : ""}`, { n: counts[key] }) : "");
  const seg = (values, current, prefix) => values.map((v) => ({ value: v, label: L(`${prefix}.${v}`), selected: v === current }));
  const row = (path, name, hint, control, unit) => ({ path, name: L(name), hint: hint ? L(hint) : "", err: errors[path] ?? "", reset: own(path), differ: differ(path, unit), ...control });
  const sw = (path, name, hint) => row(path, name, hint, { one: true, sw: { on: getPath(draft, path) === true } });
  const pick = (path, name, hint, values, prefix, unit) => row(path, name, hint, { seg: seg(values, getPath(draft, path) ?? getPath(base, path), prefix) }, unit);
  const num = (path, name, hint, min, max, unit = "") => row(path, name, hint, { one: true, num: { value: getPath(draft, path), min, max, unit } });
  const cond = draft.line.condition;
  const free = !["auto", "hide"].includes(cond);

  const sections = [
    { id: "item", rows: [
      sw("item.rarityInSubtitle", "BUXA.Config.RarityInSubtitle"), sw("item.flavor", "BUXA.Config.ShowFlavor"), sw("item.weight", "BUXA.Config.ShowWeight"),
      pick("weightUnit", "BUXA.IDS.WeightUnit", "", WEIGHT_UNITS, "BUXA.Config.WeightUnit"),
      sw("item.actorLevelOnRequirement", "BUXA.Config.ShowActorLevel", "BUXA.Config.Explain.actorLevel"),
      pick("item.tint", "BUXA.Config.TintLabel", "BUXA.IDS.TintHint", ITEM_CHOICES.tint, "BUXA.Config.Tint"),
      pick("item.mainDice", "BUXA.Config.MainDiceLabel", "BUXA.IDS.MainDiceHint", ITEM_CHOICES.mainDice, "BUXA.Config.MainDice"),
      pick("item.rollNote", "BUXA.Config.RollNoteLabel", "BUXA.IDS.RollNoteHint", ITEM_CHOICES.rollNote, "BUXA.Config.RollNote"),
      sw("item.ranges", "BUXA.IDS.Ranges", "BUXA.IDS.RangesHint"), sw("item.framedArt", "BUXA.Config.FramedArt"),
      sw("item.giveIcons", "BUXA.Config.GiveIcons", "BUXA.Config.Explain.giveIcons"), sw("treeIcons", "BUXA.IDS.TreeIcons", "BUXA.IDS.TreeIconsHint")
    ] },
    { id: "line", rows: [
      pick("line.lockedValue", "BUXA.Config.LockedValueLabel", "BUXA.IDS.LockedHint", LINE_CHOICES.lockedValue, "BUXA.Config.LockedValue", "Lines"),
      pick("line.hiddenStyle", "BUXA.Config.HiddenStyleLabel", "BUXA.IDS.HiddenHint", LINE_CHOICES.hiddenStyle, "BUXA.Config.HiddenStyle", "Lines"),
      row("line.placeholder", "BUXA.Config.PlaceholderLabel", "", { one: true, text: { value: draft.line.placeholder, max: 80, ph: L("BUXA.Item.UnknownProperty") } }, "Lines"),
      row("line.condition", "BUXA.Config.ConditionLabel", "BUXA.IDS.ConditionHint", { cond: { free, value: free ? cond : "", label: L("BUXA.Config.ConditionText") }, seg: seg(["auto", "hide", "custom"], free ? "custom" : cond, "BUXA.Config.Condition") }, "Lines")
    ] },
    { id: "look", rows: [
      sw("look.animated", "BUXA.IDS.Animated", "BUXA.IDS.AnimatedHint"), sw("look.nameColor", "BUXA.IDS.NameColor"),
      pick("look.background", "BUXA.IDS.BackgroundStyle", "BUXA.IDS.BackgroundHint", LOOK_BACKGROUNDS, "BUXA.IDS.Background"),
      num("look.bgOpacity", "BUXA.IDS.BgStrength", "", 0, 200, "%"), num("look.bgBrightness", "BUXA.IDS.BgBrightness", "", 0, 200, "%"),
      row("look.powerForm", "BUXA.IDS.PowerForm", "BUXA.IDS.PowerFormHint", { one: true, list: seg(POWER_FORMS, getPath(draft, "look.powerForm") ?? getPath(base, "look.powerForm"), "BUXA.Writing.Power") }),
      // Board 102: dice line look for lines that don't set their own.
      pick("look.dicePaint", "BUXA.IDS.DicePaint", "BUXA.IDS.DicePaintHint", DICE_PAINTS, "BUXA.Writing.DiceLook.paint"),
      pick("look.diceSize", "BUXA.IDS.DiceSize", "", DICE_SIZES, "BUXA.Writing.DiceLook.size"), pick("look.diceGlow", "BUXA.IDS.DiceGlow", "", DICE_GLOWS, "BUXA.Writing.DiceLook.glow")
    ],
    // How strong each rarity's beam is; the damage type written under a roll, in its colour (owner 2026-11-27).
    grids: [
      { name: L("BUXA.IDS.BeamOpacity"), hint: L("BUXA.IDS.BeamOpacityHint"), reset: own("look.beamOpacity"),
        cells: [...RARITIES, ...ANIMATED_RARITIES.filter((id) => baseRarity(id) === id)].map((id) => ({ path: `look.beamOpacity.${id}`, label: L(`BUXA.Rarity.${id}`), color: rarityColorVar(id), num: true, value: draft.look.beamOpacity[id] ?? 100 })) },
      { name: L("BUXA.IDS.DamageColors"), hint: L("BUXA.IDS.DamageColorsHint"), reset: own("look.damageColors"),
        cells: Object.keys(DAMAGE_COLORS).map((id) => ({ path: `look.damageColors.${id}`, label: L(`BUXA.Dmg.${id}`), color: draft.look.damageColors?.[id] ?? DAMAGE_COLORS[id], value: draft.look.damageColors?.[id] ?? DAMAGE_COLORS[id] })) }
    ] },
    { id: "newItem", rows: [
      row("newItem.rarity", "BUXA.IDS.NewRarity", "", { one: true, rarity: rarityLists(L, draft.newItem.rarity) }),
      pick("newItem.descriptionMode", "BUXA.IDS.NewDescription", "", DESCRIPTION_MODES, "BUXA.IDS.DescMode"),
      num("newItem.stackSize", "BUXA.IDS.NewStack", "BUXA.IDS.NewStackHint", 1, 999999)
    ] }
  ];
  const changed = (s) => [...s.rows, ...(s.grids ?? [])].filter((r) => r.reset).length;
  return { sections: sections.map((s) => ({ ...s, id: `ids-${s.id}`, label: L(`BUXA.Set.Sec.ids-${s.id}`), sub: changed(s) ? F("BUXA.Set.Changed", { n: changed(s) }) : "" })) };
}
