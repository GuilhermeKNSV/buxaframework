import { RARITIES, rarityColorVar } from "../../core/rarity.mjs";
import { formatIncrease } from "../../core/items/increases.mjs";
import {
  DISCOVERY, ROLL_MODES, MODIFIER_KINDS, ACTIVATIONS, INCREASE_MODES, RANGE_DISPLAY,
  DISPLAY_CHOICES, displayOf, lineDisplayOf
} from "../../core/items/rules.mjs";

/**
 * Template context for the item configuration window, built from the editable draft (pure apart
 * from `localize`). Every select is pre-computed with `selected` flags, so the template needs no helpers.
 *
 * @param {object} a
 * @param {object} a.draft       rules being edited
 * @param {string} a.name        item name being edited
 * @param {{key:string,label:string}[]} a.attributes  attribute choices (dnd5e abilities)
 * @param {Record<string,string>} a.errors  path → message
 */
export function prepareItemConfigContext({ draft, name, attributes, errors = {}, dirty = false, localize }) {
  const L = localize;
  const opts = (values, prefix, current) => values.map((v) => ({ value: v, label: L(`${prefix}.${v}`), selected: v === current }));
  const attrOpts = (current) => attributes.map((a) => ({ value: a.key, label: a.label, selected: a.key === current }));
  const err = (path) => errors[path] ?? "";
  const display = displayOf(draft);

  const lineOptions = (entry, path) => {
    const show = lineDisplayOf(entry);
    const conditionMode = show.condition === "auto" || show.condition === "hide" ? show.condition : "custom";
    return {
      discovery: opts(DISCOVERY, "BUXA.Config.Discovery", entry.discovery),
      lockedValue: opts(["show", "mask"], "BUXA.Config.LockedValue", show.lockedValue),
      hiddenStyle: opts(["placeholder", "invisible"], "BUXA.Config.HiddenStyle", show.hiddenStyle),
      placeholder: show.placeholder,
      conditionMode: opts(["auto", "hide", "custom"], "BUXA.Config.Condition", conditionMode),
      conditionText: conditionMode === "custom" ? show.condition : "",
      isCustomCondition: conditionMode === "custom",
      showLocked: entry.discovery === "locked",
      showHidden: entry.discovery === "hidden",
      path
    };
  };

  const dice = draft.dice.map((d, i) => {
    const p = `dice.${i}`;
    return {
      id: d.id, path: p, name: d.name, label: d.label, count: d.count, faces: d.faces, bonus: d.bonus,
      isFixed: d.mode === "fixed",
      mode: opts(["fixed", "attribute"], "BUXA.Config.DiceMode", d.mode),
      countFrom: attrOpts(d.countFrom),
      // proficiency modifiers arrive with proficiencies (M3)
      modifierKind: opts(MODIFIER_KINDS.filter((k) => k !== "proficiency" || d.modifier?.kind === k), "BUXA.Config.ModifierKind", d.modifier?.kind ?? "none"),
      modifierKey: attrOpts(d.modifier?.key),
      hasModifierKey: (d.modifier?.kind ?? "none") === "attribute",
      rollMode: opts(ROLL_MODES, "BUXA.Config.RollMode", d.rollMode),
      range: opts(RANGE_DISPLAY, "BUXA.Config.Range", d.range ?? "default"),
      err: { name: err(`${p}.name`), count: err(`${p}.count`), countFrom: err(`${p}.countFrom`), faces: err(`${p}.faces`), bonus: err(`${p}.bonus`), modifier: err(`${p}.modifier.key`) || err(`${p}.modifier`) }
    };
  });

  const bonuses = draft.increases.map((inc, i) => {
    const p = `increases.${i}`;
    return {
      id: inc.id, path: p, value: inc.value, valueText: typeof inc.value === "number" ? formatIncrease(inc) : String(inc.value),
      targetKey: attrOpts(inc.target?.key),
      targetField: opts(["value", "mod"], "BUXA.Config.TargetField", inc.target?.field || "value"),
      mode: opts(INCREASE_MODES, "BUXA.Config.IncreaseMode", inc.mode),
      activation: opts(ACTIVATIONS, "BUXA.Config.Activation", inc.activation),
      line: lineOptions(inc, p),
      err: { target: err(`${p}.target`), value: err(`${p}.value`) }
    };
  });

  const effects = draft.effects.map((e, i) => {
    const p = `effects.${i}`;
    return { id: e.id, path: p, text: e.text, line: lineOptions(e, p), err: { text: err(`${p}.text`) } };
  });

  const mainDice = [
    { value: "first", label: L("BUXA.Config.MainDice.first"), selected: display.mainDice === "first" },
    { value: "none", label: L("BUXA.Config.MainDice.none"), selected: display.mainDice === "none" },
    ...draft.dice.map((d) => ({ value: d.id, label: d.label || d.name || d.id, selected: display.mainDice === d.id }))
  ];

  const errorCount = Object.keys(errors).length;
  const status = errorCount ? "errors" : dirty ? "dirty" : "clean";
  const selectedLabel = (list) => list.find((o) => o.selected)?.label ?? "";
  const accessLines = [
    ...bonuses.map((b) => ({ ...b.line, label: `${b.valueText} ${selectedLabel(b.targetKey)} ${selectedLabel(b.targetField)}`.replace(/\s+/g, " ").trim() })),
    ...effects.map((e) => ({ ...e.line, label: `★ ${e.text}` }))
  ];
  return {
    accessLines,
    statusText: errorCount ? `${L("BUXA.Config.Status.errors")} (${errorCount})` : L(`BUXA.Config.Status.${status}`),
    name,
    typeLabel: draft.typeLabel,
    flavor: draft.flavor,
    rarities: RARITIES.map((id) => ({ value: id, label: L(`BUXA.Rarity.${id}`), color: rarityColorVar(id), selected: id === draft.rarity })),
    requirementOn: draft.requirement !== null,
    requirementLevel: draft.requirement?.level ?? "",
    dice,
    bonuses,
    effects,
    display: {
      rarityInSubtitle: display.rarityInSubtitle,
      flavor: display.flavor,
      weight: display.weight,
      actorLevelOnRequirement: display.actorLevelOnRequirement,
      gmTags: display.gmTags,
      weightUnit: opts(DISPLAY_CHOICES.weightUnit, "BUXA.Config.WeightUnit", display.weightUnit),
      tint: opts(DISPLAY_CHOICES.tint, "BUXA.Config.Tint", display.tint),
      rollNote: opts(DISPLAY_CHOICES.rollNote, "BUXA.Config.RollNote", display.rollNote),
      mainDice
    },
    err: { typeLabel: err("typeLabel"), flavor: err("flavor"), requirement: err("requirement.level"), name: err("name") },
    groupErrors: {
      overview: ["typeLabel", "flavor", "requirement.level", "rarity", "name"].some((k) => errors[k]),
      function: Object.keys(errors).some((k) => /^(dice|increases|effects)\./.test(k) && !/\.(discovery|show)/.test(k)),
      visuals: Object.keys(errors).some((k) => k.startsWith("display")),
      access: Object.keys(errors).some((k) => /\.(discovery|show)/.test(k))
    },
    errorCount,
    status
  };
}
