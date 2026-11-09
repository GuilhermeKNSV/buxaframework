import { readVersioned } from "../../core/versioned.mjs";
import { lineIconSvg } from "../base/line-icons.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { ITEM_RULES_VERSION, defaultItemRules, validateItemRules } from "../../core/items/rules.mjs";
import { buildItemView } from "../../core/items/view.mjs";
import { chargeState } from "../../core/items/uses.mjs";

/**
 * Turns an item document's plain data into the item sheet's template context.
 * Pure apart from the injected `localize`/`format`/`targetLabel`, so it is unit-testable.
 *
 * @param {object} a
 * @param {object} a.item  { name, img, typeName, weight, flagRules, actor: { abilities, level } | null }
 */
export function prepareItemSheetContext({ item, isGM, defaults = undefined, gmTags = true, framedArt = undefined, showRanges = undefined, localize, format, targetLabel }) {
  const read = readVersioned(item.flagRules, [ITEM_RULES_VERSION]);
  let rules = defaultItemRules();
  let warning = "";
  if (read.ok) {
    const errors = validateItemRules(read.value);
    if (errors.length) warning = isGM ? format("BUXA.Item.Damaged", { count: errors.length }) : "";
    else rules = read.value;
  }

  const stats = item.actor ? { attributes: item.actor.abilities ?? {}, proficiencies: {} } : null;
  const view = buildItemView({ rules, isGM, stats, actorLevel: item.actor?.level ?? null, targetLabel, defaults, gmTags, showRanges });
  if (!view.rarityKnown && isGM) warning ||= localize("BUXA.Item.UnknownRarity");

  const rarityName = localize(`BUXA.Rarity.${view.rarity}`);
  // Never the system's item type (items R91): no label means no type in the subtitle.
  const typeText = view.typeLabel;
  const tagKeys = { locked: "BUXA.Item.Tag.Locked", hidden: "BUXA.Item.Tag.Hidden", gmOnly: "BUXA.Item.Tag.GmOnly" };

  const conditionText = (c) => (!c ? "" : c.kind === "carried" ? localize("BUXA.Item.WhileCarried") : c.kind === "custom" ? c.text : "");
  const lines = view.lines.map((line) => ({
    kind: line.kind,
    star: line.kind === "star",
    value: line.value,
    text: line.kind === "hidden" ? (line.placeholder ?? localize("BUXA.Item.UnknownProperty")) : line.text,
    condition: conditionText(line.condition),
    tag: line.tag,
    tagText: line.tag ? localize(tagKeys[line.tag]) : "",
    iconSvg: lineIconSvg(line.icon),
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

  const metaParts = typeText ? [typeText] : [];
  if (display.weight && Number.isFinite(item.weight) && item.weight > 0) {
    metaParts.push(format(display.weightUnit === "kg" ? "BUXA.Item.WeightKg" : "BUXA.Item.Weight", { weight: item.weight }));
  }

  // Charges and actions (spec R19–R26, R54): only actions that apply are offered.
  const charges = chargeState(rules, item.usageFlag);
  const usable = Boolean(item.actor) && item.owned !== false;
  const rc = rules.uses?.recharge ?? {};
  let rechargeNote = "";
  if (rc.turns) rechargeNote = format(rc.turns.rule === "any" ? "BUXA.Item.RechargeEveryAny" : "BUXA.Item.RechargeEvery", { n: rc.turns.every });
  else if (rc.rest === "short") rechargeNote = localize("BUXA.Item.RechargeShort");
  else if (rc.rest === "long") rechargeNote = localize("BUXA.Item.RechargeLong");
  const chargesView = charges.limited ? {
    pips: Array.from({ length: Math.min(charges.max, 20) }, (_, i) => ({ on: i < charges.remaining })),
    text: `${charges.remaining} / ${charges.max}`,
    exhausted: charges.exhausted,
    note: rechargeNote
  } : null;
  const actions = {
    show: usable,
    canUse: usable && !charges.exhausted,
    showRecharge: usable && charges.limited && rc.button === true && charges.used > 0,
    why: usable && charges.exhausted ? localize("BUXA.Item.NoCharges") : ""
  };

  return {
    view,
    charges: chargesView,
    actions,
    name: item.name,
    img: item.img,
    framedArt: Boolean(framedArt ?? view.display.framedArt),
    rarityColor: rarityColorVar(view.rarity),
    nameColor: `var(--bxf-rarity-${view.rarity}-name)`,
    kindBadge: view.kind === "magic" ? localize("BUXA.Disc.ItemKind.magic") : view.kind === "effect" ? localize("BUXA.Disc.EffectBadge") : "",
    kindText: (display.rarityInSubtitle ? `${rarityName} ${typeText}` : typeText).trim(),
    tintClass: `bxf-card--tint-${display.tint}`,
    mainNote: noteParts.join(" · "),
    rollTag,
    lines,
    flavor: view.flavor,
    description: view.description.map((p) => ({ ...p, newline: p.sep === "\n", space: p.sep === " " })),
    decorations: view.decorations,
    mainRange: view.main?.range ? `[${view.main.range}]` : "",
    mainIconSvg: lineIconSvg(view.main?.icon),
    mainStyle: view.main?.color ? `--lc: ${view.main.color}` : "",
    extraDice: view.extraDice.map((d) => ({ ...d, iconSvg: lineIconSvg(d.icon), range: d.range ? `[${d.range}]` : "", style: d.color ? `--lc: ${d.color}` : "" })),
    meta: metaParts.join(" · "),
    requirementText,
    warning,
    fx: Object.fromEntries(["mythical", "special", "masterwork", "relic"].map((t) => [t, view.rarity === t]))
  };
}
