import { resolveRarity } from "../rarity.mjs";
import { resolveDice } from "./dice.mjs";
import { formatIncrease } from "./increases.mjs";

/**
 * Builds what one viewer sees of an item (pure). Players never get GM-only entries, and hidden
 * entries reach them only as a placeholder with no label or value (spec R36, R37).
 * NOTE: the item's flag data itself still reaches every client until the secret store lands (ADR 0010).
 *
 * @param {object} args
 * @param {object} args.rules         validated item rules
 * @param {boolean} args.isGM
 * @param {object|null} args.stats    actor stats for dice, or null for world items
 * @param {number|null} args.actorLevel
 * @param {(target) => string} args.targetLabel  display name for an increase target
 */
export function buildItemView({ rules, isGM, stats = null, actorLevel = null, targetLabel = (t) => t.key, showRanges = true }) {
  const rarity = resolveRarity(rules.rarity);
  const lines = [];

  for (const inc of rules.increases) {
    const line = discoveryLine(inc.discovery, isGM, {
      kind: "stat",
      value: formatIncrease(inc),
      text: targetLabel(inc.target),
      condition: inc.activation === "passive" ? "carried" : ""
    });
    if (line) lines.push(line);
  }
  for (const effect of rules.effects) {
    const line = discoveryLine(effect.discovery, isGM, { kind: "star", value: "", text: effect.text, condition: "" });
    if (line) lines.push(line);
  }

  const [first, ...otherDice] = rules.dice;
  const main = first ? diceLine(first, stats, showRanges) : null;
  const extraDice = otherDice.map((d) => diceLine(d, stats, showRanges));

  const level = rules.requirement?.level ?? null;
  const requirement = level === null ? null : {
    level,
    actorLevel,
    met: Number.isInteger(actorLevel) && actorLevel >= level
  };

  return {
    rarity: rarity.id,
    rarityKnown: rarity.known,
    typeLabel: rules.typeLabel,
    flavor: rules.flavor,
    main,
    extraDice,
    lines,
    requirement,
    uses: rules.uses ? { max: rules.uses.max } : null
  };
}

/** Range shows when the entry says "show", or says "default" (or nothing) and the world setting is on. */
function diceLine(entry, stats, showRanges) {
  const r = resolveDice(entry, stats);
  const wanted = entry.range === "show" || ((entry.range ?? "default") === "default" && showRanges);
  return {
    formula: r.formula,
    label: entry.label,
    name: entry.name,
    rollMode: entry.rollMode,
    range: wanted && r.known ? `${r.min}–${r.max}` : null
  };
}

function discoveryLine(discovery, isGM, base) {
  switch (discovery) {
    case "revealed":
      return { ...base, tag: null };
    case "locked":
      return { ...base, kind: "lock", tag: "locked" };
    case "hidden":
      return isGM ? { ...base, tag: "hidden" } : { kind: "hidden", value: "", text: "", condition: "", tag: null };
    case "gmOnly":
      return isGM ? { ...base, tag: "gmOnly" } : null;
    default:
      return null;
  }
}
