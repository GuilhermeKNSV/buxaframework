import { flowSays, flowRoll } from "./flow-says.mjs";
import { cardBlocks } from "./card-blocks.mjs";
import { skillBlocks } from "./skill-card.mjs";
import { chargesBlock, grantRows } from "./item-sheet-extras.mjs";
import { readVersioned } from "../../core/versioned.mjs";
import { lineIconSvg } from "../base/line-icons.mjs";
import { rarityColorVar, isAnimated } from "../../core/rarity.mjs";
import { ITEM_RULES_VERSION, defaultItemRules, validateItemRules } from "../../core/items/rules.mjs";
import { buildItemView } from "../../core/items/view.mjs";
import { tokenize } from "../../core/formula/formula.mjs";
import { chargeState } from "../../core/items/uses.mjs";
import { lockedOut } from "../../core/items/charge-rules.mjs";
import { chargeSays } from "./charge-says.mjs";
import { giveIcon } from "../base/gives.mjs";
import { damageColorOf } from "../../core/items/damage-types.mjs";
import { costText as useCostText } from "../../core/items/roll-plan.mjs";
import { discoveryOf } from "../../core/items/template.mjs";
import { upgradeGroups, groupsOf, starterGroups, rowsOf } from "../../core/items/groups.mjs";
import { sheetGroups, triggerWords } from "../../core/items/group-view.mjs";
import { actionChances } from "../../core/items/groups.mjs";
import { effectEntries } from "./effect-uses.mjs";
import { richText, isRich } from "../../core/items/rich-text.mjs";
import { descriptionLook } from "../../core/items/writing.mjs";
import { scaleRules } from "../../core/options/plus.mjs";
import { tagChips, groupFacts, followWords, sheetSections, useStrip } from "./item-sheet-facts.mjs";
import { formOf } from "../../core/forms/forms.mjs";

/**
 * Turns an item document's plain data into the item sheet's template context.
 * Pure apart from the injected `localize`/`format`/`targetLabel`, so it is unit-testable.
 *
 * @param {object} a
 * @param {object} a.item  { name, img, typeName, weight, flagRules, actor: { abilities, level } | null }
 */
export function prepareItemSheetContext({ item, isGM, usedElsewhere = false, defaults = undefined, gmTags = true, framedArt = undefined, showRanges = undefined, localize, format, targetLabel, resourceLabel = (id) => id, materialName = () => null, skillInfo = () => null, slotName = null, effectInfo = () => null, attributeLabel = (k) => k, damageNames = {}, dnaFieldLabels = {}, category = () => null, fxWords = {}, userName = null, formulaWords = null, special = null }) {
  const read = readVersioned(item.flagRules, [ITEM_RULES_VERSION]);
  let rules = defaultItemRules();
  let warning = "";
  if (read.ok) {
    const errors = validateItemRules(read.value);
    if (errors.length) warning = isGM ? format("BUXA.Item.Damaged", { count: errors.length }) : "";
    // Owner 2026-12-22: what this copy is raised by now (upgrade, level, mastery) shows in its numbers.
    else rules = scaleRules(upgradeGroups(read.value), special?.raise);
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
    src: line.src ?? null, // board 118 A: which entry it is, for Configure's preview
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
  // The max can follow who holds it: liveUses are the charges as this copy plays (services/item-live).
  const charged = item.liveUses ? { ...rules, uses: item.liveUses } : rules;
  const charges = chargeState(charged, item.usageFlag);
  const noCharge = lockedOut(charged, item.usageFlag, starterGroups(groupsOf(rules)));
  const usable = Boolean(item.actor) && item.owned !== false && rules.kind !== "passive" && rules.kind !== "branch";
  // Use section (items R77): one line per recharge method with what it restores, the on-empty outcome, "When used".
  const rc = rules.uses?.recharge ?? {};
  const amount = (n) => (n ? format("BUXA.Item.RestoreN", { n }) : localize("BUXA.Item.RestoreAll"));
  const costText = rc.cost && rc.cost.kind !== "free" && rc.cost.resource
    ? format(rc.cost.kind === "percent" ? "BUXA.Item.CostPercent" : "BUXA.Item.CostFlat", { n: rc.cost.amount, resource: resourceLabel(rc.cost.resource) }) : "";
  const methods = [];
  if (rc.button) methods.push(`${localize("BUXA.Item.MethodButton")}: ${amount(rc.buttonRestore)}${costText ? ` · ${costText}` : ""}`);
  if (rc.turns) methods.push(`${format(rc.turns.rule === "any" ? "BUXA.Item.RechargeEveryAny" : "BUXA.Item.RechargeEvery", { n: rc.turns.every })}: ${amount(rc.turns.restore)}`);
  if (["short", "long", "day"].includes(rc.rest)) methods.push(`${localize({ short: "BUXA.Item.RechargeShort", long: "BUXA.Item.RechargeLong", day: "BUXA.Item.RechargeDay" }[rc.rest])}: ${amount(rc.restRestore)}`);
  if (rc.material?.origin) methods.push(`${materialName(rc.material.origin) ?? localize("BUXA.Item.MethodMaterial")}: ${amount(rc.material.restore)}`);
  const exhaust = rules.uses ? localize(`BUXA.Item.WhenEmpty.${rules.uses.onExhaust}`) : "";
  // Owner pick board 19: a bar, "N of M charges" and one plain sentence (any number of charges).
  const chargesView = chargesBlock(charges, rc, { localize, format, costText, materialName, says: chargeSays(rules, { localize, format, resourceLabel, words: (t) => { try { return formulaWords?.(t) || t; } catch { return t; } } }), stillWorks: rules.uses?.empty?.kind === "pay" || !lockedOut(charged, { schemaVersion: 1, used: charges.max }, starterGroups(groupsOf(rules))), exhaustChance: rules.uses?.exhaustChance, onExhaust: rules.uses?.onExhaust, transformName: rules.uses?.transformTo ? materialName(rules.uses.transformTo) : null });
  if (chargesView) Object.assign(chargesView, { exhaust, methods: methods.map((m) => ({ text: m })) });
  const whenUsed = (rules.onUse ?? []).map((u) => ({ resource: resourceLabel(u.resource), amount: u.amount.startsWith("-") || u.amount.startsWith("+") ? u.amount : `+${u.amount}`, down: u.amount.startsWith("-") }));
  // Board 69: "when used" changes read like every other line: value first, then what, then when.
  for (const [i, u] of whenUsed.entries()) {
    lines.push({ kind: "use", value: u.amount, text: u.resource, condition: localize("BUXA.Item.WhenUsedLine"), tone: u.down ? "down" : "up",
      give: giveIcon({ kind: "resource", key: rules.onUse[i].resource, field: "value" }), iconSvg: "", style: "" });
  }
  // A form's keep-up cost, like a when-used line.
  const costLine = (c, cond) => lines.push({ kind: "use", value: `−${useCostText(c, localize)}`, text: resourceLabel(c.resource), condition: cond, tone: "down", give: giveIcon({ kind: "resource", key: c.resource, field: "value" }), iconSvg: "", style: "" });
  // Board 95: a form says how long it lasts and what it costs to keep up.
  if (rules.kind === "form") {
    const fm = rules.form ?? {};
    lines.push({ kind: "use", value: fm.lasts === "turns" ? format(fm.turns === 1 ? "BUXA.Fx.Turn" : "BUXA.Fx.Turns", { n: fm.turns ?? 1 }) : localize("BUXA.Form.Sheet.untilEnded"), text: localize("BUXA.Form.Sheet.stays"), condition: "", tone: "", give: null, iconSvg: "", style: "" });
    if (fm.upkeep?.resource) costLine(fm.upkeep, localize("BUXA.Form.Sheet.eachTurn"));
  }
  // Owner 2026-12-13: one dice group with no follow-ups reads like before the groups: its cost goes on the "to use" strip.
  const soloGroup = groupsOf(rules).length === 1 && !groupsOf(rules)[0].then.length ? groupsOf(rules)[0] : null;
  // Board 80 (ledger): the name always takes the colour of what it gives; the icon only when it is switched on.
  for (const l of lines) if (l.give) { l.nameColor = l.give.color; if (display.giveIcons === false) { l.give = null; l.bare = true; } }
  const actions = {
    // Board 69 (F1): Use only when using the item does something.
    show: usable && (usedElsewhere || doesSomethingOnUse(rules)),
    canUse: usable && !noCharge,
    showRecharge: usable && charges.limited && rc.button === true && charges.used > 0,
    rechargeLabel: costText ? format("BUXA.Item.RechargeFor", { cost: costText }) : localize("BUXA.Item.RechargeAction"),
    why: usable && noCharge ? localize(noCharge.reason === "few-charges" ? "BUXA.Item.Why.few-charges" : "BUXA.Item.NoCharges") : ""
  };

  const rollWord = (m) => (display.rollNote === "hide" ? "" : m === "advantage" ? localize("BUXA.Item.RollAdv") : m === "disadvantage" ? localize("BUXA.Item.RollDis") : "");
  const chipOf = (u) => {
    if (!u) return null;
    if (u.kind === "adds") return addsChip(u.text);
    const look = giveIcon({ kind: u.kind, key: u.key, field: u.kind === "attribute" ? "mod" : "value" });
    const short = (x) => `+ ${String(x.kind === "attribute" ? attributeLabel(x.key) : x.label ?? x.key).replace(/[^\p{L}\p{N}]/gu, "").slice(0, 3).toUpperCase()}`;
    // Board 109 A: a row that also adds a proficiency shows both ("+ STR + SWO").
    return { text: [u, u.also].filter(Boolean).map(short).join(" "), color: look?.color ?? "var(--bxf-ink-muted)" };
  };
  // Owner 2026-12-13: a row's Adds formula as the same big "+ STR" chip ("+ STR + SWO + 2"): attributes and
  // proficiencies in short, other names in full, numbers and signs as written.
  const addsChip = (text) => {
    const tk = tokenize(text);
    if (!tk.ok) return { text: `+ ${text}`, color: "var(--bxf-ink-muted)" };
    const short = (s) => String(s).replace(/[^\p{L}\p{N}]/gu, "").slice(0, 3).toUpperCase();
    const ops = { "+": "+", "-": "−", "*": "×", "/": "÷" };
    let first = null;
    const words = tk.tokens.map((t) => {
      if (t.type === "num") return String(t.value);
      if (t.type === "fn") return t.value;
      if (t.type === "op") return ops[t.value] ?? t.value;
      if (t.kind === "res") return localize("BUXA.Formula.Result");
      if (t.kind === "a" || t.kind === "p") {
        first ??= t;
        return t.kind === "a" ? short(attributeLabel(t.id)) : short(formulaWords?.(`{p:${t.id}}`) || t.id);
      }
      return formulaWords?.(`{${t.kind}${t.id ? `:${t.id}` : ""}${t.field ? `.${t.field}` : ""}}`) || "?";
    }).join(" ").replace(/\( /g, "(").replace(/ \)/g, ")");
    const look = first ? giveIcon({ kind: first.kind === "a" ? "attribute" : "proficiency", key: first.id, field: first.kind === "a" ? "mod" : "value" }) : null;
    return { text: /^[−+]/.test(words) ? words : `+ ${words}`, color: look?.color ?? "var(--bxf-ink-muted)" };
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
  const rolls = [...(view.main ? [rollOf(view.main, view.main.tag)] : []), ...view.extraDice.map((d) => rollOf(d, d.tag))];
  // Board 119 A: a small card per dice group (name and cost on a line, its dice big, triggers in a short line, follow-ups
  // indented with a gold edge). One plain group with nothing but dice keeps the dice on their own.
  const all = groupsOf(rules);
  // Owner 2026-12-22: how the dice are read, the item a group needs, ties and "no charge" are said under its dice.
  const factsOf = (g) => groupFacts(g, rules, { localize, format, itemName: materialName, note: display.rollNote !== "hide" });
  const plain = all.length === 1 && !all[0].flows?.length && !all[0].more?.length && all[0].combine !== "keep" && !factsOf(all[0]).length && !all[0].apply && !all[0].triggers.length && !all[0].then.length && !all[0].post && all[0].against.kind === "none" && !all[0].upTo && !all[0].useItem && !(all[0].perTurn > 0);
  const starters = starterGroups(all).filter((g) => !g.dice.length || rowsOf(rules, g).some((e) => discoveryOf(e) === "revealed"));
  const words = (t) => { try { return formulaWords?.(t) || t; } catch { return t; } };
  const drawn = plain ? [] : sheetGroups(rules, { numbers: stats, L: localize, resourceLabel, postWords: words, gm: isGM });
  // Owner 2026-12-22: an effect several parts of the item use is described once, with every way it lands (effect-uses.mjs).
  const isSkill = ["magic", "passive", "branch", "form", "dna"].includes(rules.kind);
  const fx = effectEntries(rules, effectInfo, { ...fxWords, form: rules.kind === "form", isGM, localize, format, skill: isSkill, resource: resourceLabel, attribute: attributeLabel, field: (f) => localize(`BUXA.Fx.Field.${f}`) },
    { shown: drawn.map((g) => g.id), after: rules.kind === "form" ? formOf(rules).after ?? [] : [] });
  const groups = drawn.map((g) => {
    const src = all.find((x) => x.id === g.id);
    const idx = starters.findIndex((x) => x.id === g.id);
    // A trigger's line keeps only what is not already shown as an effect.
    const triggers = (src.triggers ?? []).map((t) => {
      const pct = actionChances(t);
      const as = fx.fired(g.id, t);
      const left = (t.do ?? []).map((a, k) => ({ ...a, chance: pct[k] })).filter((_, k) => !as.has(k));
      return !as.size ? triggerWords(t, rules, localize, resourceLabel) : left.length ? triggerWords({ ...t, pick: "all", do: left }, rules, localize, resourceLabel) : "";
    }).filter(Boolean);
    return { ...g, fx: fx.of(g.id), triggers: [...flowSays(src, { localize, format, resourceLabel, words, effectName: (id) => effectInfo?.((rules.attached ?? []).find((a) => a.id === id)?.uuid)?.name ?? "" }), ...triggers], facts: factsOf(src), cond: g.follow ? followWords(all, g.id, localize) : "", rolls: rolls.filter((r) => r.id && src.dice.includes(r.id)).map((r) => flowRoll(r, src, g, localize)), pick: actions.canUse && starters.length > 1 && idx >= 0 ? String(idx) : "",
      perTurn: src.perTurn > 0 ? format("BUXA.Grp.PerTurnShort", { n: src.perTurn }) : "", ...(soloGroup ? { solo: true, name: "", cost: "" } : {}) };
  });
  const grants = grantRows(fx.rules, { localize, format, native: item.native ?? null, slotName, resourceName: resourceLabel, userName, thingColor: (uuid) => { const r = skillInfo(uuid)?.rarity; return r ? `var(--bxf-rarity-${r}-name)` : null; } });
  const ledger = ledgerOf(lines, grants);
  const levelBadge = req ? { text: format("BUXA.Item.LevelShort", { level: req.level }), unmet: !req.met } : null;

  const ctx = {
    view,
    rolls: groups.length ? [] : rolls,
    groups,
    rows: ledger.rows,
    // Board 88: each power in its own style (or the world's), colour and symbol.
    powers: ledger.powers.map((p) => { const blocks = richText(p.text); return { ...p, form: p.form ?? defaults?.look?.powerForm ?? "line", glyph: p.glyph ?? "★", blocks, multi: blocks.length > 1 || blocks.some((b) => b.kind !== "p") }; }),
    levelBadge,
    // Board 90 A: a DNA shows the fields it goes in as tags beside its DNA badge.
    dnaFields: rules.kind === "dna" ? (rules.dna?.fields ?? []).map((f) => dnaFieldLabels[f] ?? f) : [],
    headFacts: grants.filter((g) => g.head).map((g) => g.head),
    grants,
    skill: skillBlocks(rules, skillInfo, { localize, format }),
    tags: tagChips(rules, category),
    sections: sheetSections(rules, { localize, format, resource: resourceLabel, info: skillInfo, category, give: targetLabel, state: special?.state, hidden: isGM ? [] : ["unidentified", ...(special?.worn ? [] : ["cursed"])] }),
    charges: chargesView,
    // What using it takes (cost, cooldown, only in combat): one strip above everything else.
    use: useStrip(rules, soloGroup?.costs ?? [], { localize, format, resourceLabel }),
    effects: fx.rest,
    effectsCap: fx.rest.length > 1,
    whenUsed,
    actions,
    name: item.name,
    img: item.img,
    // Board 75 (B + C): how many are in this pile on the picture's corner, and the most a pile holds as a label.
    stack: rules.stack?.max > 1 ? { max: format("BUXA.Item.StacksTo", { n: rules.stack.max }), count: Number(item.quantity) > 1 ? `×${item.quantity}` : "" } : null,
    framedArt: Boolean(framedArt ?? view.display.framedArt),
    plainIcon: view.display.plainIcon === true,
    // Board 136: a first guess (skill pictures fill the stage's side); <bxf-plate> looks at the picture and corrects it.
    artFill: isSkill || view.kind === "effect",
    nameLong: String(item.name ?? "").length > 26,
    rarityColor: rarityColorVar(view.rarity),
    nameColor: `var(--bxf-rarity-${view.rarity}-name)`,
    kindBadge: ["magic", "passive", "branch", "form", "dna"].includes(view.kind) ? [typeText.toLowerCase().split(/\s+/).includes(localize(`BUXA.Disc.ItemKind.${view.kind}`).toLowerCase()) ? "" : localize(`BUXA.Disc.ItemKind.${view.kind}`), isGM && rules.mobOnly ? localize("BUXA.Disc.SkillType.mob") : ""].filter(Boolean).join(" · ") : view.kind === "effect" ? localize("BUXA.Disc.EffectBadge") : "",
    kindText: (display.rarityInSubtitle ? `${rarityName} ${typeText}` : typeText).trim(),
    granted: item.grantedBy ? format("BUXA.Item.GrantedBy", { source: item.grantedBy }) : "",
    tintClass: `bxf-card--tint-${display.tint}`,
    // The painted material (src/ui/rarity) goes cold at 0 and sends a wave when this number drops.
    tint: display.tint,
    // A solid rarity keeps its first look: the drawn layers instead of the material.
    solid: isAnimated(view.rarity) ? null : { [view.rarity]: true },
    chargesLeft: charges ? charges.remaining : "",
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
    meta: metaParts.filter(Boolean).join(" · "),
    requirementText,
    warning
  };
  // Board 118 A: the parts in the item's order, a line above each but the first, unboxed ones placed freely.
  return { ...ctx, blk: cardBlocks(ctx, rules) };
}

/**
 * Board 80 (ledger): lines with a value, unknown lines and grant rows become rows (name left, value right); lines
 * that are only words (★ powers) are written as text under them.
 */
export function ledgerOf(lines, grants = []) {
  const isRow = (l) => l.kind === "hidden" || (l.value !== "" && l.value !== null && l.value !== undefined);
  const rows = lines.filter(isRow).map((l) => ({ ...l, unknown: l.kind === "hidden", value: l.kind === "hidden" ? "?" : l.value }));
  for (const g of grants) if (!g.head) rows.push({ grant: true, text: g.text || g.note, condition: g.text ? g.note : "", value: g.value, valueColor: g.color ?? null, tone: "" });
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
  return Boolean(rules.kind === "form" || rules.dice?.length || rules.groups?.length || rules.onUse?.length || rules.uses || rules.learn?.uuid || rules.stacks?.length
    || (rules.attached ?? []).some((a) => a.when === "use")
    // ADR 0017: DNA given for good or for some turns, or evolved, when used.
    || (rules.dnaGrants ?? []).some((g) => g.lasts === "permanent" || g.lasts === "turns"));
}
