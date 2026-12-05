import { RARITIES, rarityColorVar } from "../../core/rarity.mjs";
import { useItemView } from "./use-item.mjs";
import { formulaWords, worldProficiencies } from "../base/formula-context.mjs";
import { catalog } from "../base/gives.mjs";
import { formatIncrease } from "../../core/items/increases.mjs";
import { ITEM_RULES_VERSION, validateItemRules } from "../../core/items/rules.mjs";
import { buildShapeView } from "./shape-context.mjs";
import { itemDisplayChoices, lineDisplayChoices } from "./display-choices.mjs";
import { buildWritingView, powerLookView } from "./writing-context.mjs";
import { thumbOf, thumbStyle } from "../../core/items/thumb.mjs";
import { buildChargesExtra, pickerOptions } from "./charges-context.mjs";
import { buildLooksView } from "./looks-context.mjs";
import { prepareItemSheetContext } from "../sheets/item-sheet-context.mjs";
import {
  DISCOVERY, ROLL_MODES, MODIFIER_KINDS, ACTIVATIONS, INCREASE_MODES, RANGE_DISPLAY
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
export function prepareItemConfigContext({ draft, name, attributes, errors = {}, dirty = false, localize, format = null, defaults = undefined }) {
  const L = localize;
  const F = format ?? ((k, d) => L(k).replace(/\{(\w+)\}/g, (_, x) => d[x]));
  const opts = (values, prefix, current) => values.map((v) => ({ value: v, label: L(`${prefix}.${v}`), selected: v === current }));
  const attrOpts = (current) => attributes.map((a) => ({ value: a.key, label: a.label, selected: a.key === current }));
  const err = (path) => errors[path] ?? "";
  // "World default (X)" is the first choice of every display option (ADR 0015).
  const displayChoices = itemDisplayChoices({ draft, world: defaults, localize: L, format: F });

  const lineOptions = (entry, path) => {
    const choices = lineDisplayChoices({ entry, world: defaults, localize: L, format: F });
    return {
      discovery: opts(DISCOVERY, "BUXA.Config.Discovery", entry.discovery),
      ...choices,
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
      // ADR 0018: Dice · Range · Fixed (a number or a formula).
      kindSeg: ["dice", "range", "fixed"].map((k) => ({ value: k, label: L(`BUXA.Config.DiceKind.${k}`), selected: (d.kind ?? "dice") === k })),
      // Owner 2026-11-29: what the roll is for (a CON test is not damage).
      purposeSeg: ["damage", "healing", "check", "other"].map((k) => ({ value: k, label: L(`BUXA.Config.DicePurpose.${k}`), selected: (d.purpose ?? "damage") === k })),
      isDiceKind: (d.kind ?? "dice") === "dice", isRange: d.kind === "range", isFixedKind: d.kind === "fixed",
      useFormula: d.kind === "fixed" && d.useFormula === true, min: d.min ?? 1, max: d.max ?? 10, amount: d.amount ?? 0, formula: d.formula ?? "",
      showModifier: !(d.kind === "fixed" && d.useFormula === true),
      mode: opts(["fixed", "attribute"], "BUXA.Config.DiceMode", d.mode),
      countFrom: attrOpts(d.countFrom),
      // proficiency modifiers arrive with proficiencies (M3)
      modifierKind: opts(MODIFIER_KINDS.filter((k) => k !== "proficiency" || d.modifier?.kind === k), "BUXA.Config.ModifierKind", d.modifier?.kind ?? "none"),
      modifierKey: attrOpts(d.modifier?.key),
      hasModifierKey: (d.modifier?.kind ?? "none") === "attribute",
      // Board 109 A: Also add — one Buxa proficiency on top of the modifier (both add).
      ...alsoView(d.also, L),
      rollMode: opts(ROLL_MODES, "BUXA.Config.RollMode", d.rollMode),
      range: opts(RANGE_DISPLAY, "BUXA.Config.Range", d.range ?? "default"),
      err: { min: err(`${p}.min`), max: err(`${p}.max`), amount: err(`${p}.amount`), formula: err(`${p}.formula`), name: err(`${p}.name`), count: err(`${p}.count`), countFrom: err(`${p}.countFrom`), faces: err(`${p}.faces`), bonus: err(`${p}.bonus`), modifier: err(`${p}.modifier.key`) || err(`${p}.modifier`) }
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
    display: displayChoices,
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

const FIELD_KEYS = {
  count: "BUXA.Config.Count", faces: "BUXA.Config.Faces", bonus: "BUXA.Config.Bonus", countFrom: "BUXA.Config.CountFrom",
  modifier: "BUXA.Config.Modifier", value: "BUXA.Config.Value", target: "BUXA.Config.Target", text: "BUXA.Config.EffectText",
  name: "BUXA.Config.Name", typeLabel: "BUXA.Config.TypeLabel", flavor: "BUXA.Config.Flavor", level: "BUXA.Config.RequireLevel"
};

/**
 * Dashboard view of the configuration (approved design: design/m2 ConfigV2): adds the sidebar
 * item header, nav badges, per-row summaries, the first problem in plain words and a live
 * preview of what players see for each line. Builds on prepareItemConfigContext.
 */
export function prepareItemConfigView({ img, transformChoices = [], styleOpen = null, resources = [], materialChoices = transformChoices, ...args }) {
  const base = prepareItemConfigContext(args);
  const fmt = args.format ?? ((k, d) => args.localize(k).replace(/\{(\w+)\}/g, (_, x) => d[x]));
  const writing = buildWritingView({ draft: args.draft, styleOpen, localize: args.localize, format: fmt });
  const L = args.localize;
  const draft = args.draft;
  const sel = (list) => list.find((o) => o.selected) ?? list[0];

  const dice = base.dice.map((d, i) => {
    const src = draft.dice[i];
    const count = d.isFixed ? src.count : sel(d.countFrom)?.label ?? "?";
    // ADR 0018: a Range says its numbers, a Fixed its number or formula.
    const head = src.kind === "range" ? `${src.min ?? 1}–${src.max ?? 10}` : src.kind === "fixed" ? (src.useFormula ? (formulaWords(src.formula) || L("BUXA.Config.UseFormula")) : String(src.amount ?? 0)) : d.isFixed ? `${count}d${src.faces}` : `(${count})d${src.faces}`;
    const parts = [head];
    if (d.hasModifierKey && d.showModifier) parts.push(`+ ${sel(d.modifierKey)?.label ?? ""}`);
    if (d.showAlso && d.showModifier && src.also?.kind === "proficiency") parts.push(`+ ${sel(d.alsoOpts)?.label ?? ""}`);
    if (Number.isInteger(src.bonus) && src.bonus !== 0) parts.push(`${src.bonus > 0 ? "+" : "−"} ${Math.abs(src.bonus)}`);
    const roll = d.isDiceKind ? sel(d.rollMode).value : "normal";
    const summary = [parts.join(" "), roll === "normal" ? "" : L(`BUXA.Config.Summary.${roll}`)].filter(Boolean).join(" · ");
    const isMain = (draft.display?.mainDice ?? args.defaults?.item?.mainDice ?? "first") === src.id || ((draft.display?.mainDice ?? args.defaults?.item?.mainDice ?? "first") === "first" && i === 0);
    // Board 92: what this roll costs when it is rolled.
    const cost = { resources: [{ value: "", label: L("BUXA.Config.NoCost"), selected: !src.cost?.resource }, ...resources.map((r) => ({ value: r.id, label: r.label, selected: r.id === src.cost?.resource }))], amount: src.cost?.amount ?? 0, on: Boolean(src.cost?.resource), ...costKindView(src.cost, L),
      // Owner 2026-11-29: on top of the item's own cost, or instead of it.
      modes: ["add", "replace"].map((v) => ({ value: v, label: L(`BUXA.Config.CostMode.${v}`), selected: (src.cost?.mode ?? "add") === v })) };
    return { ...d, summary, isMain, cost, title: src.label || L("BUXA.Config.Untitled") };
  });

  const bonuses = base.bonuses.map((b, i) => {
    const disc = draft.increases[i].discovery;
    // Board 65 A: the row shows what it gives with its icon; clicking it opens the Give picker.
    const t = draft.increases[i].target;
    const e = t ? catalog().find(t) : null;
    const give = e ? { label: e.label, sub: e.sub, icon: e.icon, color: e.color, flatOnly: e.flatOnly, noAmount: e.noAmount === true } : { label: t?.key ?? "?", sub: L("BUXA.Gives.Unknown"), icon: "", color: "", flatOnly: false };
    return { ...b, give, mode: b.mode.map((o) => ({ ...o, label: L(`BUXA.Config.ShortMode.${o.value}`) })), activation: b.activation.map((o) => ({ ...o, label: L(`BUXA.Config.ShortActivation.${o.value}`) })), attrLabel: sel(b.targetKey)?.label ?? "", initial: (sel(b.targetKey)?.label ?? "?").slice(0, 1), fieldLabel: sel(b.targetField)?.label ?? "", discoveryValue: disc, discoveryLabel: L(`BUXA.Config.Discovery.${disc}`) };
  });

  const effects = base.effects.map((e, i) => {
    const disc = draft.effects[i].discovery;
    return { ...e, discoveryValue: disc, discoveryLabel: L(`BUXA.Config.Discovery.${disc}`), look: powerLookView(draft.effects[i], i, L) };
  });

  const placeholder = L("BUXA.Item.UnknownProperty");
  const accessLines = base.accessLines.map((line) => {
    const disc = sel(line.discovery).value;
    let preview;
    if (disc === "gmOnly") preview = L("BUXA.Config.Preview.gmOnly");
    else if (disc === "hidden") preview = sel(line.hiddenStyle).value === "invisible" ? L("BUXA.Config.Preview.nothing") : `◇ ${line.placeholder || placeholder}`;
    else if (disc === "locked" && sel(line.lockedValue).value === "mask") preview = `◇ ${line.label.replace(/^[+−-]?[\d.]+%?/, "?")}`;
    else preview = `◇ ${line.label}`;
    return { ...line, preview, previewMuted: disc !== "revealed" };
  });

  const errorPaths = Object.keys(args.errors ?? {});
  let firstProblem = "";
  if (errorPaths.length) {
    const path = errorPaths[0];
    const segs = path.split(".");
    const field = segs.at(-1) === "key" ? segs.at(-2) : segs.at(-1);
    const fieldLabel = L(FIELD_KEYS[field] ?? "BUXA.Config.Field");
    if (segs[0] === "dice") firstProblem = L("BUXA.Config.ProblemIn").replace("{field}", fieldLabel).replace("{where}", draft.dice[Number(segs[1])]?.label || L("BUXA.Config.Dice"));
    else if (segs[0] === "increases") firstProblem = L("BUXA.Config.ProblemIn").replace("{field}", fieldLabel).replace("{where}", `${L("BUXA.Config.Bonuses")} ${Number(segs[1]) + 1}`);
    else firstProblem = fieldLabel;
  }

  const u = draft.uses;
  const turns = u?.recharge?.turns ?? null;
  const exhaustValues = ["disable", "destroy", "transform"];
  const charges = {
    limited: Boolean(u),
    max: u?.max ?? 1,
    onExhaust: exhaustValues.map((v) => ({ value: v, label: L(`BUXA.Config.OnExhaust.${v}`), selected: (u?.onExhaust ?? "disable") === v })),
    isTransform: u?.onExhaust === "transform",
    transformTo: pickerOptions(transformChoices, u?.transformTo, { localize: L, format: (k, d) => L(k).replace(/\{(\w+)\}/g, (_, x) => d[x]) }),
    button: u?.recharge?.button === true,
    turnsOn: Boolean(turns),
    turnsEvery: turns?.every ?? 3,
    turnsRule: ["own", "any"].map((v) => ({ value: v, label: L(`BUXA.Config.TurnRule.${v}`), selected: (turns?.rule ?? "own") === v })),
    rest: ["none", "short", "long"].map((v) => ({ value: v, label: L(`BUXA.Config.Rest.${v}`), selected: (u?.recharge?.rest ?? "none") === v })),
    err: { max: args.errors?.["uses.max"] ?? "", transformTo: args.errors?.["uses.transformTo"] ?? "", every: args.errors?.["uses.recharge.turns.every"] ?? "" }
  };

  const secretCount = [...draft.increases, ...draft.effects].filter((e) => e.discovery === "hidden" || e.discovery === "gmOnly").length;
  const rarity = sel(base.rarities);
  return {
    ...base,
    dice,
    // Board 92: an item with several rolls says how a use rolls them.
    // Owner 2026-11-29: what every use of the item or skill costs.
    // Owner 2026-11-29: an item this one needs (and may use up) to be used.
    useItem: useItemView(draft, materialChoices ?? [], L),
    useCost: { resources: [{ value: "", label: L("BUXA.Config.NoCost"), selected: !draft.useCost?.resource }, ...resources.map((r) => ({ value: r.id, label: r.label, selected: r.id === draft.useCost?.resource }))], amount: draft.useCost?.amount ?? 1, on: Boolean(draft.useCost?.resource), ...costKindView(draft.useCost, L), err: args.errors?.["useCost.amount"] ?? args.errors?.["useCost.resource"] ?? "" },
    rollUse: draft.dice.length > 1 ? ["each", "sum", "pick"].map((v) => ({ value: v, label: L(`BUXA.Config.RollUse.${v}`), selected: (draft.rollUse ?? "each") === v })) : null,
    bonuses,
    effects,
    accessLines,
    firstProblem,
    // Board 90 A: the small picture framing (whole picture centred until set).
    thumb: { ...thumbOf(draft), whole: thumbOf(draft).fit === "whole", style: thumbStyle(draft) || "--tz:1;--tx:50%;--ty:50%", set: Boolean(draft.thumb) },
    header: { img, name: args.name, color: `var(--bxf-rarity-${rarity.value}-name)`, rarityColor: rarity.color, kind: [rarity.label, draft.typeLabel].filter(Boolean).join(" · ") },
    badges: {
      function: base.groupErrors.function ? null : String(draft.dice.length + draft.increases.length + draft.effects.length || "") || null,
      access: base.groupErrors.access ? null : secretCount ? L("BUXA.Config.SecretCount").replace("{n}", secretCount) : null
    },
    counts: { dice: draft.dice.length, bonuses: draft.increases.length, effects: draft.effects.length },
    charges,
    chargesError: Object.keys(args.errors ?? {}).some((k) => k.startsWith("uses")),
    writing,
    looks: buildLooksView({ draft, img, localize: args.localize, format: fmt }),
    chargesExtra: buildChargesExtra({ draft, resources, itemChoices: materialChoices, localize: L, format: (k, d) => L(k).replace(/\{(\w+)\}/g, (_, x) => d[x]) }),
    shape: buildShapeView(draft, { img, rarityColor: rarity.color, localize: L, format: (k, d) => L(k).replace(/\{(\w+)\}/g, (_, x) => d[x]) }),
    shapeError: Object.keys(args.errors ?? {}).some((k) => k.startsWith("shape") || k.startsWith("art") || k.startsWith("stack"))
  };
}

/**
 * Live preview of the item sheet from the unsaved draft (owner request: preview beside the config).
 * Shows the draft when it is valid, otherwise the last valid version with `stale: true`.
 * `viewer` is "player" or "gm" so the GM can check exactly what players will see.
 */
export function previewSheetContext({ draft, lastValid, name, item, viewer, defaults, gmTags = true, framedArt, showRanges, localize, format, targetLabel, resourceLabel, materialName, skillInfo, effectInfo, attributeLabel }) {
  let candidate = { ...draft, schemaVersion: ITEM_RULES_VERSION };
  // Owner 2026-11-29: an evolution still being written (a quest with no name yet) must not freeze the whole preview:
  // it is left out of the preview until it is complete.
  const problems = validateItemRules(candidate);
  if (problems.length && problems.every((p) => /^evolutions\.\d+[.:]/.test(p))) {
    const bad = new Set(problems.map((p) => Number(/^evolutions\.(\d+)/.exec(p)[1])));
    const keep = (candidate.evolutions ?? []).filter((_, i) => !bad.has(i));
    const ids = new Set(keep.map((e) => e.id));
    const trimmed = { ...candidate, evolutions: keep.map((e) => ({ ...e, after: ids.has(e.after) ? e.after : "", excludes: (e.excludes ?? []).filter((x) => ids.has(x)) })) };
    if (!validateItemRules(trimmed).length) candidate = trimmed;
  }
  const valid = validateItemRules(candidate).length === 0;
  const rules = valid ? candidate : lastValid ? { ...lastValid, schemaVersion: ITEM_RULES_VERSION } : null;
  const sheet = prepareItemSheetContext({
    item: { ...item, name, flagRules: rules ?? undefined, owned: true },
    isGM: viewer === "gm", formulaWords,
    defaults,
    gmTags,
    framedArt,
    showRanges,
    resourceLabel,
    materialName,
    skillInfo,
    effectInfo,
    attributeLabel,
    localize,
    format,
    targetLabel
  });
  return { sheet, stale: !valid, viewer };
}

/** Board 109 A: the "Also add" box of a dice row: None or one of the world's proficiencies (a deleted one still shows). */
function alsoView(also, L) {
  const profs = worldProficiencies();
  const key = also?.kind === "proficiency" ? also.key : "";
  const known = !key || profs.some((p) => p.key === key);
  const alsoOpts = [{ value: "", label: L("BUXA.Config.AlsoNone"), selected: !key }, ...profs.map((p) => ({ value: p.key, label: p.label, selected: p.key === key })), ...(known ? [] : [{ value: key, label: key, selected: true }])];
  return { alsoOpts, showAlso: profs.length > 0 || Boolean(key) };
}

/** Owner 2026-12-05: how a cost is worked out (a number, % of now, % of total, half, a roll) and which box shows. */
function costKindView(c, L) {
  const kind = ["flat", "current", "max", "half", "roll"].includes(c?.kind) ? c.kind : "flat";
  return {
    kinds: ["flat", "current", "max", "half", "roll"].map((k) => ({ value: k, label: L(`BUXA.Config.CostKind.${k}`), selected: k === kind })),
    showAmount: kind === "flat" || kind === "current" || kind === "max", isPercent: kind === "current" || kind === "max", isRoll: kind === "roll", roll: c?.roll ?? "", need: c?.need ?? ""
  };
}
