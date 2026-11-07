import { readVersioned } from "../../core/versioned.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { ITEM_RULES_VERSION, defaultItemRules, validateItemRules } from "../../core/items/rules.mjs";
import { buildItemView } from "../../core/items/view.mjs";

/**
 * Turns an item document's plain data into the item sheet's template context.
 * Pure apart from the injected `localize`/`format`/`targetLabel`, so it is unit-testable.
 *
 * @param {object} a
 * @param {object} a.item  { name, img, typeName, weight, flagRules, actor: { abilities, level } | null }
 */
export function prepareItemSheetContext({ item, isGM, framedArt, showRanges = true, localize, format, targetLabel }) {
  const read = readVersioned(item.flagRules, [ITEM_RULES_VERSION]);
  let rules = defaultItemRules();
  let warning = "";
  if (read.ok) {
    const errors = validateItemRules(read.value);
    if (errors.length) warning = isGM ? format("BUXA.Item.Damaged", { count: errors.length }) : "";
    else rules = read.value;
  }

  const stats = item.actor ? { attributes: item.actor.abilities ?? {}, proficiencies: {} } : null;
  const view = buildItemView({ rules, isGM, stats, actorLevel: item.actor?.level ?? null, targetLabel, showRanges });
  if (!view.rarityKnown && isGM) warning ||= localize("BUXA.Item.UnknownRarity");

  const rarityName = localize(`BUXA.Rarity.${view.rarity}`);
  const typeText = view.typeLabel || item.typeName;
  const tagKeys = { locked: "BUXA.Item.Tag.Locked", hidden: "BUXA.Item.Tag.Hidden", gmOnly: "BUXA.Item.Tag.GmOnly" };

  const lines = view.lines.map((line) => ({
    kind: line.kind,
    star: line.kind === "star",
    value: line.value,
    text: line.kind === "hidden" ? localize("BUXA.Item.UnknownProperty") : line.text,
    condition: line.condition === "carried" ? localize("BUXA.Item.WhileCarried") : line.condition,
    tag: line.tag,
    tagText: line.tag ? localize(tagKeys[line.tag]) : ""
  }));

  const noteParts = [];
  if (view.main?.rollMode === "advantage") noteParts.push(localize("BUXA.Item.RolledAdvantage"));
  if (view.main?.rollMode === "disadvantage") noteParts.push(localize("BUXA.Item.RolledDisadvantage"));
  if (view.main?.range) noteParts.push(format("BUXA.Item.Range", { range: view.main.range }));

  const req = view.requirement;
  let requirementText = "";
  if (req) {
    requirementText = format("BUXA.Item.Requires", { level: req.level });
    if (!req.met && Number.isInteger(req.actorLevel)) requirementText += ` · ${format("BUXA.Item.YouAre", { level: req.actorLevel })}`;
  }

  const metaParts = [typeText];
  if (Number.isFinite(item.weight) && item.weight > 0) metaParts.push(format("BUXA.Item.Weight", { weight: item.weight }));

  return {
    view,
    name: item.name,
    img: item.img,
    framedArt: Boolean(framedArt),
    rarityColor: rarityColorVar(view.rarity),
    nameColor: `var(--bxf-rarity-${view.rarity}-name)`,
    kindText: `${rarityName} ${typeText}`.trim(),
    mainNote: noteParts.join(" · "),
    lines,
    flavor: view.flavor,
    meta: metaParts.join(" · "),
    requirementText,
    warning,
    fx: Object.fromEntries(["mythical", "special", "masterwork", "relic"].map((t) => [t, view.rarity === t]))
  };
}
