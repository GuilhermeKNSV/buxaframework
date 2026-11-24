import { BUILTIN_ITEM, ITEM_CHOICES, LINE_CHOICES, defaultItemDisplay } from "../../core/items/display-defaults.mjs";

/**
 * Choices for the item configuration's display options (ADR 0015; design m2d/WorldDefaults).
 * The first choice of every option is "World default (X)": picking it removes the item's (or line's) own
 * value, so it follows the world again. Pure.
 */
export const DEFAULT_VALUE = "__default";

export function itemDisplayChoices({ draft, world = defaultItemDisplay(), localize: L, format: F }) {
  const own = draft.display ?? {};
  const w = { ...BUILTIN_ITEM, ...(world.item ?? {}) };
  const onOff = (v) => L(v ? "BUXA.Config.On" : "BUXA.Config.Off");
  const worldLabel = (text) => F("BUXA.Config.WorldDefault", { value: text });
  const tri = (key) => [
    { value: DEFAULT_VALUE, label: worldLabel(onOff(w[key])), selected: own[key] === undefined },
    { value: "true", label: onOff(true), selected: own[key] === true },
    { value: "false", label: onOff(false), selected: own[key] === false }
  ];
  const pick = (key, prefix) => [
    { value: DEFAULT_VALUE, label: worldLabel(L(`${prefix}.${w[key]}`)), swatch: w[key], selected: own[key] === undefined },
    ...ITEM_CHOICES[key].map((v) => ({ value: v, label: L(`${prefix}.${v}`), swatch: v, selected: own[key] === v }))
  ];
  const mainDice = [
    { value: DEFAULT_VALUE, label: worldLabel(L(`BUXA.Config.MainDice.${w.mainDice}`)), selected: own.mainDice === undefined },
    { value: "first", label: L("BUXA.Config.MainDice.first"), selected: own.mainDice === "first" },
    { value: "none", label: L("BUXA.Config.MainDice.none"), selected: own.mainDice === "none" },
    ...draft.dice.map((d) => ({ value: d.id, label: d.label || d.name || d.id, selected: own.mainDice === d.id }))
  ];
  return {
    rarityInSubtitle: tri("rarityInSubtitle"),
    weight: tri("weight"),
    actorLevelOnRequirement: tri("actorLevelOnRequirement"),
    framedArt: tri("framedArt"),
    plainIcon: tri("plainIcon"),
    giveIcons: tri("giveIcons"),
    tint: pick("tint", "BUXA.Config.Tint"),
    rollNote: pick("rollNote", "BUXA.Config.RollNote"),
    mainDice,
    weightUnitText: F("BUXA.Config.WeightUnitWorld", { unit: world.weightUnit ?? "lb" })
  };
}

/** Per-line choices: "Default (X)" first, then the line's own values. */
export function lineDisplayChoices({ entry, world = defaultItemDisplay(), localize: L, format: F }) {
  const own = entry.show ?? {};
  const line = { lockedValue: "show", hiddenStyle: "placeholder", condition: "auto", ...(world.line ?? {}) };
  const dflt = (text) => F("BUXA.Config.LineDefault", { value: text });
  const seg = (key, prefix) => [
    { value: DEFAULT_VALUE, label: dflt(L(`${prefix}.${line[key]}`)), selected: own[key] === undefined },
    ...LINE_CHOICES[key].map((v) => ({ value: v, label: L(`${prefix}.${v}`), selected: own[key] === v }))
  ];
  const worldCond = line.condition === "auto" || line.condition === "hide" ? L(`BUXA.Config.Condition.${line.condition}`) : `“${line.condition}”`;
  const ownCond = own.condition === undefined ? null : own.condition === "auto" || own.condition === "hide" ? own.condition : "custom";
  return {
    lockedValue: seg("lockedValue", "BUXA.Config.LockedValue"),
    hiddenStyle: seg("hiddenStyle", "BUXA.Config.HiddenStyle"),
    conditionMode: [
      { value: DEFAULT_VALUE, label: dflt(worldCond), selected: ownCond === null },
      ...["auto", "hide", "custom"].map((v) => ({ value: v, label: L(`BUXA.Config.Condition.${v}`), selected: ownCond === v }))
    ],
    isCustomCondition: ownCond === "custom",
    conditionText: ownCond === "custom" ? own.condition : "",
    placeholder: own.placeholder ?? "",
    placeholderHint: line.placeholder || L("BUXA.Item.UnknownProperty")
  };
}
