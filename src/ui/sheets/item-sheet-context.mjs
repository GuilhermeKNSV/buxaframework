import { skillBlocks } from "./skill-card.mjs";
import { chargesBlock, effectRows, grantRows } from "./item-sheet-extras.mjs";
import { readVersioned } from "../../core/versioned.mjs";
import { lineIconSvg } from "../base/line-icons.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { ITEM_RULES_VERSION, defaultItemRules, validateItemRules } from "../../core/items/rules.mjs";
import { buildItemView } from "../../core/items/view.mjs";
import { chargeState } from "../../core/items/uses.mjs";
import { giveIcon } from "../base/gives.mjs";
import { damageColorOf } from "../../core/items/damage-types.mjs";
import { costText as useCostText, paysSomething } from "../../core/items/roll-plan.mjs";
import { rollableDice } from "../../core/items/template.mjs";
import { richText, isRich } from "../../core/items/rich-text.mjs";
import { descriptionLook } from "../../core/items/writing.mjs";
import { attacksOf } from "../../core/attacks/attacks.mjs";
import { isCombatMode } from "../../core/attacks/defaults.mjs";
import { attackSummary, shortRows } from "../../core/attacks/summary.mjs";

/**
 * Turns an item document's plain data into the item sheet's template context.
 * Pure apart from the injected `localize`/`format`/`targetLabel`, so it is unit-testable.
 *
 * @param {object} a
 * @param {object} a.item  { name, img, typeName, weight, flagRules, actor: { abilities, level } | null }
 */
export function prepareItemSheetContext({ item, isGM, usedElsewhere = false, defaults = undefined, gmTags = true, framedArt = undefined, showRanges = undefined, localize, format, targetLabel, resourceLabel = (id) => id, materialName = () => null, skillInfo = () => null, slotName = null, effectInfo = () => null, attributeLabel = (k) => k, damageNames = {}, dnaFieldLabels = {}, formulaWords = null, combat = null, resourceInfo = () => null, effectName = () => null, catName = (id) => id }) {
  const read = readVersioned(item.flagRules, [ITEM_RULES_VERSION]);
  let rules = defaultItemRules();
  let warning = "";
  if (read.ok) {
    const errors = validateItemRules(read.value);
    if (errors.length) warning = isGM ? format("BUXA.Item.Damaged", { count: errors.length }) : "";
    else rules = read.value;
  }

  const stats = item.actor ? { attributes: item.actor.abilities ?? {}, proficiencies: {}, formula: item.actor.formula ?? null } : null;
  const view = buildItemView({ rules, isGM, stats, actorLevel: item.actor?.level ?? null, targetLabel, defaults, gmTags, showRanges, formulaWords });
  if (!view.rarityKnown && isGM) warning ||= localize("BUXA.Item.UnknownRarity");

  const rarityName = localize(`BUXA.Rarity.${view.rarity}`);
  // Never the system's item type (items R91): no label means no type in the subtitle.
  const typeText = view.typeLabel;
  const tagKeys = { locked: "BUXA.Item.Tag.Locked", hidden: "BUXA.Item.Tag.Hidden", gmOnly: "BUXA.Item.Tag.GmOnly" };

  const conditionText = (c) => (!c ? "" : c.kind === "carried" ? localize("BUXA.Item.WhileCarried") : c.kind === "custom" ? c.text : "");
  const lines = view.lines.map((line) => ({
    kind: line.kind,
    star: line.kind === "star",
    form: line.form ?? null, glyph: line.glyph ?? null, title: line.title ?? null,
    value: line.value,
    text: line.kind === "hidden" ? (line.placeholder ?? localize("BUXA.Item.UnknownProperty")) : line.text,
    condition: conditionText(line.condition),
    tag: line.tag,
    tagText: line.tag ? localize(tagKeys[line.tag]) : "",
    iconSvg: lineIconSvg(line.icon),
    // Board 65: a stat line without its own icon shows the icon of what it gives.
    give: line.target && !line.icon ? giveIcon(line.target) : null,
    passive: line.passive === true,
    // Board 69: gains and losses read at a glance (value first, its colour).
    tone: toneOf(line.value),
    style: line.color ? `--lc: ${line.color}` : ""
  }));

  const { display } = view;
  const noteParts = [];
  const mode = view.main?.rollMode;
  if (display.rollNote === "full" && mode === "advantage") noteParts.push(localize("BUXA.Item.RolledAdvantage"));
  if (display.rollNote === "full" && mode === "disadvantage") noteParts.push(localize("BUXA.Item.RolledDisadvantage"));

  const rollTag = display.rollNote === "tag" && (mode === "advantage" || mode === "disadvantage")
    ? localize(mode === "advantage" ? "BUXA.Item.TagAdvantage" : "BUXA.Item.TagDisadvantage") : "";

  const req = view.requirement;
  let requirementText = "";
  if (req) {
    requirementText = format("BUXA.Item.Requires", { level: req.level });
    if (!req.met && Number.isInteger(req.actorLevel)) requirementText += ` · ${format("BUXA.Item.YouAre", { level: req.actorLevel })}`;
  }

  // Board 69: the type is already under the name; the footer keeps only what is not said elsewhere.
  const metaParts = [];
  if (display.weight && !["magic", "passive", "branch", "form", "dna"].includes(rules.kind) && Number.isFinite(item.weight) && item.weight > 0) {
    metaParts.push(format(display.weightUnit === "kg" ? "BUXA.Item.WeightKg" : "BUXA.Item.Weight", { weight: item.weight }));
  }

  // Charges and actions (spec R19–R26, R54): only actions that apply are offered.
  const charges = chargeState(rules, item.usageFlag);
  const usable = Boolean(item.actor) && item.owned !== false && rules.kind !== "passive" && rules.kind !== "branch";
  // Use section (items R77): one line per recharge method with what it restores, the on-empty outcome, "When used".
  const rc = rules.uses?.recharge ?? {};
  const amount = (n) => (n ? format("BUXA.Item.RestoreN", { n }) : localize("BUXA.Item.RestoreAll"));
  const costText = rc.cost && rc.cost.kind !== "free" && rc.cost.resource
    ? format(rc.cost.kind === "percent" ? "BUXA.Item.CostPercent" : "BUXA.Item.CostFlat", { n: rc.cost.amount, resource: resourceLabel(rc.cost.resource) }) : "";
  const methods = [];
  if (rc.button) methods.push(`${localize("BUXA.Item.MethodButton")}: ${amount(rc.buttonRestore)}${costText ? ` · ${costText}` : ""}`);
  if (rc.turns) methods.push(`${format(rc.turns.rule === "any" ? "BUXA.Item.RechargeEveryAny" : "BUXA.Item.RechargeEvery", { n: rc.turns.every })}: ${amount(rc.turns.restore)}`);
  if (rc.rest === "short" || rc.rest === "long") methods.push(`${localize(rc.rest === "short" ? "BUXA.Item.RechargeShort" : "BUXA.Item.RechargeLong")}: ${amount(rc.restRestore)}`);
  if (rc.material?.origin) methods.push(`${materialName(rc.material.origin) ?? localize("BUXA.Item.MethodMaterial")}: ${amount(rc.material.restore)}`);
  const exhaust = rules.uses ? localize(`BUXA.Item.WhenEmpty.${rules.uses.onExhaust}`) : "";
  // Owner pick board 19: a bar, "N of M charges" and one plain sentence (any number of charges).
  const chargesView = chargesBlock(charges, rc, { localize, format, costText, materialName, onExhaust: rules.uses?.onExhaust, transformName: rules.uses?.transformTo ? materialName(rules.uses.transformTo) : null });
  if (chargesView) Object.assign(chargesView, { exhaust, methods: methods.map((m) => ({ text: m })) });
  // Effects attached to the item (board 19), as this viewer may see them.
  const effects = effectRows(rules.attached ?? [], effectInfo, { isGM, localize, format, skill: ["magic", "passive", "branch", "form", "dna"].includes(rules.kind), resource: resourceLabel, attribute: attributeLabel, field: (f) => localize(`BUXA.Fx.Field.${f}`) });
  const whenUsed = (rules.onUse ?? []).map((u) => ({ resource: resourceLabel(u.resource), amount: u.amount.startsWith("-") || u.amount.startsWith("+") ? u.amount : `+${u.amount}`, down: u.amount.startsWith("-") }));
  // Board 69: "when used" changes read like every other line: value first, then what, then when.
  for (const [i, u] of whenUsed.entries()) {
    lines.push({ kind: "use", value: u.amount, text: u.resource, condition: localize("BUXA.Item.WhenUsedLine"), tone: u.down ? "down" : "up",
      give: giveIcon({ kind: "resource", key: rules.onUse[i].resource, field: "value" }), iconSvg: "", style: "" });
  }
  // Owner 2026-11-29: what a use costs (the item's own cost; a roll's cost added or paid instead), like a when-used line.
  const costLine = (c, cond) => lines.push({ kind: "use", value: `−${useCostText(c, localize)}`, text: resourceLabel(c.resource), condition: cond, tone: "down", give: giveIcon({ kind: "resource", key: c.resource, field: "value" }), iconSvg: "", style: "" });
  if (paysSomething(rules.useCost)) costLine(rules.useCost, localize("BUXA.Item.CostToUse"));
  for (const d of rules.dice ?? []) if (paysSomething(d.cost) && d.discovery !== "hidden" && d.discovery !== "gmOnly") costLine(d.cost, format(d.cost.mode === "replace" ? "BUXA.Item.CostRollInstead" : "BUXA.Item.CostRoll", { roll: d.name || d.label || "" }));
  // Board 95: a form says how long it lasts and what it costs to keep up.
  if (rules.kind === "form") {
    const fm = rules.form ?? {};
    lines.push({ kind: "use", value: fm.lasts === "turns" ? String(fm.turns ?? 1) : "∞", text: localize(fm.lasts === "turns" ? "BUXA.Form.Sheet.turns" : "BUXA.Form.Sheet.untilEnded"), condition: localize("BUXA.Form.Sheet.lasts"), tone: "up", give: null, iconSvg: "", style: "" });
    if (fm.upkeep?.resource) costLine(fm.upkeep, localize("BUXA.Form.Sheet.eachTurn"));
  }
  // Board 80 (ledger): the name always takes the colour of what it gives; the icon only when it is switched on.
  for (const l of lines) if (l.give) { l.nameColor = l.give.color; if (display.giveIcons === false) { l.give = null; l.bare = true; } }
  const actions = {
    // Board 69 (F1): Use only when using the item does something.
    show: usable && (usedElsewhere || doesSomethingOnUse(rules)),
    canUse: usable && !charges.exhausted,
    showRecharge: usable && charges.limited && rc.button === true && charges.used > 0,
    rechargeLabel: costText ? format("BUXA.Item.RechargeFor", { cost: costText }) : localize("BUXA.Item.RechargeAction"),
    why: usable && charges.exhausted ? localize("BUXA.Item.NoCharges") : ""
  };

  const grants = grantRows(rules, { localize, format, native: item.native ?? null, slotName, resourceName: resourceLabel });
  const ledger = ledgerOf(lines, grants);
  const rollWord = (m) => (display.rollNote === "hide" ? "" : m === "advantage" ? localize("BUXA.Item.RollAdv") : m === "disadvantage" ? localize("BUXA.Item.RollDis") : "");
  const chipOf = (u) => {
    if (!u) return null;
    const look = giveIcon({ kind: u.kind, key: u.key, field: u.kind === "attribute" ? "mod" : "value" });
    const short = (x) => `+ ${String(x.kind === "attribute" ? attributeLabel(x.key) : x.label ?? x.key).replace(/[^\p{L}\p{N}]/gu, "").slice(0, 3).toUpperCase()}`;
    // Board 109 A: a row that also adds a proficiency shows both ("+ STR + SWO").
    return { text: [u, u.also].filter(Boolean).map(short).join(" "), color: look?.color ?? "var(--bxf-ink-muted)" };
  };
  // Board 80: one roll block per dice line: the dice big (+STR chip with no owner), the type in its colour under it.
  const rollOf = (d, tag) => {
    const chip = chipOf(d.unresolved);
    // Board 102: the line's colour (its own, else its damage type's) paints the label, the dice too, or the whole line.
    const lc = d.color || damageColorOf(d.label, damageNames, defaults?.look?.damageColors);
    const dl = defaults?.look ?? {};
    const look = `is-paint-${d.paint ?? dl.dicePaint ?? "dice"} is-size-${d.size ?? dl.diceSize ?? "normal"}${(d.glow ?? dl.diceGlow) === "on" ? " is-glow" : ""}`;
    return { id: d.id ?? null, formula: chip && d.base ? d.base : d.formula, chip, type: d.label, iconSvg: lineIconSvg(d.icon), typeColor: lc, look,
      range: d.range ?? "", roll: rollWord(d.rollMode), tag, tagText: tag ? localize(tagKeys[tag]) : "", style: lc ? `--lc: ${lc}` : "",
      // ADR 0018: a formula's steps under the number ("FOR 12 + Ki Efetivo 8 ÷ 2"), unless the number is the formula.
      steps: d.steps && d.steps !== d.formula ? d.steps : d.sources ?? "" };
  };
  // Board 112: in Combat mode an item with attacks says what each attack does (its own dice stay unused, so hidden).
  const shortOf = (m) => String(m.kind === "attribute" ? attributeLabel(m.key) : m.label ?? m.key).replace(/[^\p{L}\p{N}]/gu, "").slice(0, 3).toUpperCase();
  const attacks = isCombatMode(combat) ? attacksOf(rules).map((a) => attackSummary(a, { defaults: combat, L: localize, F: format, stats, short: shortOf,
    resource: (id) => resourceInfo(id) ?? { label: resourceLabel(id), color: "" }, damageNames, damageColors: defaults?.look?.damageColors, effectName, catName }))
    .map((a) => ({ ...a, short: shortRows(a) })) : [];
  const rolls = attacks.length ? [] : [...(view.main ? [rollOf(view.main, view.main.tag)] : []), ...view.extraDice.map((d) => rollOf(d, d.tag))];
  // Owner 2026-12-05: with several rolls, each line can be clicked to use the item with that roll only.
  const rollIds = rollableDice(rules).map((d) => d.id);
  if (actions.canUse && rolls.filter((r) => r.id && rollIds.includes(r.id)).length > 1) for (const r of rolls) if (r.id && rollIds.includes(r.id)) r.pick = String(rollIds.indexOf(r.id));
  const levelBadge = req ? { text: format("BUXA.Item.LevelShort", { level: req.level }), unmet: !req.met } : null;

  return {
    view,
    rolls,
    attacks,
    attacksTitle: localize("BUXA.Atk.Sum.Title"),
    rows: ledger.rows,
    // Board 88: each power in its own style (or the world's), colour and symbol.
    powers: ledger.powers.map((p) => ({ ...p, form: p.form ?? defaults?.look?.powerForm ?? "line", glyph: p.glyph ?? "★" })),
    levelBadge,
    // Board 90 A: a DNA shows the fields it goes in as tags beside its DNA badge.
    dnaFields: rules.kind === "dna" ? (rules.dna?.fields ?? []).map((f) => dnaFieldLabels[f] ?? f) : [],
    headFacts: grants.filter((g) => g.head).map((g) => g.head),
    grants,
    skill: skillBlocks(rules, skillInfo, { localize, format }),
    charges: chargesView,
    effects,
    effectsCap: effects.length > 1,
    whenUsed,
    actions,
    name: item.name,
    img: item.img,
    // Board 75 (B + C): how many are in this pile on the picture's corner, and the most a pile holds as a label.
    stack: rules.stack?.max > 1 ? { max: format("BUXA.Item.StacksTo", { n: rules.stack.max }), count: Number(item.quantity) > 1 ? `×${item.quantity}` : "" } : null,
    framedArt: Boolean(framedArt ?? view.display.framedArt),
    plainIcon: view.display.plainIcon === true,
    rarityColor: rarityColorVar(view.rarity),
    nameColor: `var(--bxf-rarity-${view.rarity}-name)`,
    kindBadge: ["magic", "passive", "branch", "form", "dna"].includes(view.kind) ? localize(`BUXA.Disc.ItemKind.${view.kind}`) : view.kind === "effect" ? localize("BUXA.Disc.EffectBadge") : "",
    kindText: (display.rarityInSubtitle ? `${rarityName} ${typeText}` : typeText).trim(),
    granted: item.grantedBy ? format("BUXA.Item.GrantedBy", { source: item.grantedBy }) : "",
    tintClass: `bxf-card--tint-${display.tint}`,
    mainNote: noteParts.join(" · "),
    rollTag,
    lines,
    flavor: view.flavor,
    // Owner 2026-11-28: line breaks, bullets, dividers and bold/italic as written (rich-text.mjs).
    description: view.description.map((p) => { const blocks = richText(p.text); return { ...p, newline: p.sep === "\n", space: p.sep === " ", blocks: isRich(blocks) ? blocks : null }; }),
    // Owner 2026-12-05: plain body text unless the item picks the quote look (was: any short text became a quote).
    descriptionQuote: descriptionLook(rules) === "quote",
    decorations: view.decorations,
    mainRange: view.main?.range ? `[${view.main.range}]` : "",
    mainIconSvg: lineIconSvg(view.main?.icon),
    mainStyle: view.main?.color ? `--lc: ${view.main.color}` : "",
    extraDice: view.extraDice.map((d) => ({ ...d, iconSvg: lineIconSvg(d.icon), range: d.range ? `[${d.range}]` : "", style: d.color ? `--lc: ${d.color}` : "",
      rollTag: d.rollMode === "advantage" ? localize("BUXA.Item.TagAdvantage") : d.rollMode === "disadvantage" ? localize("BUXA.Item.TagDisadvantage") : "",
      tagText: d.tag ? localize(tagKeys[d.tag]) : "" })),
    mainTag: view.main?.tag ?? "",
    mainTagText: view.main?.tag ? localize(tagKeys[view.main.tag]) : "",
    meta: metaParts.join(" · "),
    requirementText,
    warning,
    fx: Object.fromEntries(["mythical", "special", "masterwork", "relic"].map((t) => [t, view.rarity === t]))
  };
}

/**
 * Board 80 (ledger): lines with a value, unknown lines and grant rows become rows (name left, value right); lines
 * that are only words (★ powers) are written as text under them.
 */
export function ledgerOf(lines, grants = []) {
  const isRow = (l) => l.kind === "hidden" || (l.value !== "" && l.value !== null && l.value !== undefined);
  const rows = lines.filter(isRow).map((l) => ({ ...l, unknown: l.kind === "hidden", value: l.kind === "hidden" ? "?" : l.value }));
  for (const g of grants) if (!g.head) rows.push({ grant: true, text: g.text || g.note, condition: g.text ? g.note : "", value: g.value, tone: "" });
  return { rows, powers: lines.filter((l) => !isRow(l)) };
}

const toneOf = (value) => (/^\s*[-−]/.test(String(value ?? "")) ? "down" : /^\s*\+/.test(String(value ?? "")) ? "up" : "");

/**
 * Whether pressing Use does anything (board 69, F1): dice, "when used" changes, effects on use, charges, a skill it
 * teaches, stack rows, or a used skill. A ring with only a passive bonus, a letter, a belt with a ★ line: no Use.
 */
export function doesSomethingOnUse(rules) {
  if (!rules) return false;
  if (rules.kind === "magic") return true;
  return Boolean(rules.kind === "form" || rules.dice?.length || rules.onUse?.length || rules.useCost?.resource || rules.uses || rules.learn?.uuid || rules.stacks?.length
    || (rules.attached ?? []).some((a) => a.when === "use")
    // ADR 0017: DNA given for good or for some turns, or evolved, when used.
    || (rules.dnaGrants ?? []).some((g) => g.lasts === "permanent" || g.lasts === "turns"));
}
