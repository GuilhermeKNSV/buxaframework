import { resolveRarity } from "../rarity.mjs";
import { resolveDice, hasAdds, addsRun } from "./dice.mjs";
import { formatIncrease } from "./increases.mjs";
import { isRollModeTarget } from "../categories/categories.mjs";
import { displayOf, lineDisplayOf } from "./rules.mjs";
import { lineLook, readDescription, decorationsAt, typeLabelOf } from "./writing.mjs";

/**
 * Builds what one viewer sees of an item (pure). Players never get GM-only entries; hidden entries
 * reach them only as a placeholder (or not at all), with no label or value (spec R36, R37).
 * Display choices: the item's own options over the world defaults (spec R60, ADR 0015).
 * NOTE: the item's flag data itself still reaches every client until the secret store lands (ADR 0010).
 */
export function buildItemView({ rules, isGM, stats = null, actorLevel = null, targetLabel = (t) => t.key, defaults = undefined, gmTags = true, showRanges = undefined, formulaWords = null }) {
  const rarity = resolveRarity(rules.rarity);
  const display = displayOf(rules, defaults, { gmTags });
  // Dice ranges: the line's own choice, else the world default (ADR 0015). An explicit showRanges still wins (tests, previews).
  showRanges = showRanges ?? display.ranges;
  const lines = [];

  rules.increases.forEach((inc, src) => {
    const line = entryLine(inc, isGM, display, defaults, {
      kind: "stat",
      // A roll mode against a category has no amount: it reads as words ("Advantage against Spiders").
      value: isRollModeTarget(inc.target) ? "" : formatIncrease(inc),
      text: targetLabel(inc.target),
      target: inc.target,
      autoCondition: inc.activation === "passive" ? "carried" : null,
      passive: inc.activation === "passive"
    });
    // Board 118 A: which line it is (Configure's preview edits, copies or deletes it in place).
    if (line) lines.push({ ...line, src: `increases.${src}` });
  });
  rules.effects.forEach((effect, src) => {
    const line = entryLine(effect, isGM, display, defaults, { kind: "star", value: "", text: effect.text, autoCondition: null });
    // Board 118 A: which ★ line it is (Configure's preview edits it in place).
    if (line) lines.push({ ...line, src: `effects.${src}` });
  });

  const mainEntry = display.mainDice === "none" ? null
    : display.mainDice === "first" ? rules.dice[0] ?? null
    : rules.dice.find((d) => d.id === display.mainDice) ?? null;
  const dl = (d) => diceLine(d, stats, showRanges, isGM, targetLabel, display.gmTags, formulaWords);
  const seen = (d) => lineLook(d.style, "revealed", isGM).show && (isGM || !["hidden", "gmOnly"].includes(d.discovery ?? "revealed"));
  const main = mainEntry && seen(mainEntry) ? dl(mainEntry) : null;
  const extraDice = rules.dice.filter((d) => d !== mainEntry && seen(d)).map(dl);

  const level = rules.requirement?.level ?? null;
  const requirement = level === null ? null : {
    level,
    actorLevel: display.actorLevelOnRequirement ? actorLevel : null,
    met: Number.isInteger(actorLevel) && actorLevel >= level
  };

  return {
    rarity: rarity.id,
    rarityKnown: rarity.known,
    typeLabel: typeLabelOf(rules),
    kind: rules.kind ?? "item",
    // The description (Standard text or Modular pieces, items R65) fills the italic block; "flavor" switches it.
    description: display.flavor ? readDescription(rules, isGM) : [],
    flavor: display.flavor ? readDescription(rules, isGM).map((p) => p.sep + p.text).join("") : "",
    decorations: { beforeDice: decorationsAt(rules, "beforeDice"), afterDice: decorationsAt(rules, "afterDice"), beforeDescription: decorationsAt(rules, "beforeDescription"), free: decorationsAt(rules, "free") },
    main,
    extraDice,
    lines,
    requirement,
    display: {
      rarityInSubtitle: display.rarityInSubtitle,
      weight: display.weight,
      weightUnit: display.weightUnit,
      tint: display.tint,
      rollNote: display.rollNote,
      framedArt: display.framedArt,
      plainIcon: display.plainIcon,
      giveIcons: display.giveIcons !== false
    },
    uses: rules.uses ? { max: rules.uses.max } : null
  };
}

/** Range shows when the entry says "show", or says "default" (or nothing) and the world setting is on. */
function diceLine(entry, stats, showRanges, isGM, targetLabel, gmTags = true, formulaWords = null) {
  const discovery = entry.discovery ?? "revealed";
  const masked = !isGM && discovery === "locked";
  // Board 109 A: the modifier and the one it also adds, by name ("Strength + Swords").
  const nameOf = (m) => (m.kind === "attribute" ? targetLabel({ kind: "attribute", key: m.key, field: "mod" }) : m.kind === "proficiency" ? targetLabel({ kind: "proficiency", key: m.key, field: "value" }) : m.key);
  const mods = [entry.modifier, entry.also].filter((m) => m && m.kind !== "none" && m.key);
  const modifierName = mods.length ? mods.map(nameOf).join(" + ") : null;
  const adds = hasAdds(entry) && entry.adds.trim() ? entry.adds : null;
  const r = resolveDice(entry, stats, { modifierName: adds ? formulaWords?.(adds) || adds : modifierName, formulaWords });
  const addsSteps = adds && r.modifier !== null ? addsRun(entry, stats).steps : "";
  const parts = (r.parts ?? []).map((p) => ({ ...p, label: nameOf(p) }));
  const miss = parts.filter((p) => p.value === null);
  const formulaRow = entry.kind === "fixed" && entry.useFormula;
  const wanted = entry.range === "show" || ((entry.range ?? "default") === "default" && showRanges);
  // R89: a locked or hidden row never shows its colour or after-reveal look to players.
  const look = lineLook(entry.style, discovery, isGM);
  return {
    id: entry.id ?? null,
    formula: masked ? "?" : r.formula,
    // Board 80: no owner → the dice alone plus the unresolved modifier, so the card can show it as a "+STR" chip.
    base: masked || r.base === null ? null : r.base,
    unresolved: masked || formulaRow ? null : adds && r.modifier === null ? { kind: "adds", text: adds } : r.modifier !== null || !miss.length ? null : { kind: parts[0].kind, key: parts[0].key, label: parts[0].label, also: parts[1] ? { kind: parts[1].kind, key: parts[1].key, label: parts[1].label } : null },
    // Where each added number comes from, once the row adds two ("Strength +3 · Swords +2").
    sources: masked || formulaRow ? null : addsSteps && /[+−\-×÷*/]/.test(addsSteps) ? addsSteps : parts.length < 2 || miss.length ? null : parts.map((p) => `${p.label} ${p.value < 0 ? "−" : "+"}${Math.abs(p.value)}`).join(" · "),
    label: look.label ?? entry.label,
    tag: discovery === "revealed" ? null : isGM ? (gmTags ? discovery : null) : "locked",
    icon: look.icon,
    color: look.color,
    paint: look.paint, size: look.size, glow: look.glow,
    name: entry.name,
    rollMode: (entry.kind ?? "dice") === "dice" ? entry.rollMode : "normal",
    // ADR 0018: what the row makes, and a formula's steps ("FOR 12 + Ki Efetivo 8 ÷ 2").
    kind: entry.kind ?? "dice",
    steps: masked ? null : r.steps ?? null,
    range: r.kind === "fixed" ? null : !wanted || masked ? null : r.known ? `${r.min}–${r.max}` : r.baseMin !== null ? `${r.baseMin}–${r.baseMax}` : null
  };
}

function conditionOf(choice, autoCondition) {
  if (choice === "hide") return null;
  if (choice === "auto") return autoCondition ? { kind: autoCondition } : null;
  return { kind: "custom", text: choice };
}

function entryLine(entry, isGM, display, defaults, base) {
  const show = lineDisplayOf(entry, defaults);
  const look = lineLook(entry.style, entry.discovery, isGM);
  // "Show on item" off: the line still counts, it just is not written on the item (items R66).
  if (!look.show) return null;
  const condition = conditionOf(show.condition, base.autoCondition);
  const visible = { kind: base.kind, value: base.value, text: look.label ?? base.text, condition, icon: look.icon, color: look.color, form: look.form, glyph: look.glyph, title: look.title, passive: base.passive === true, ...(base.target ? { target: base.target } : {}) };
  const tag = (name) => (display.gmTags ? name : null);
  switch (entry.discovery) {
    case "revealed":
      return { ...visible, tag: null };
    case "locked": {
      const masked = !isGM && show.lockedValue === "mask";
      return { ...visible, kind: "lock", value: masked && visible.value ? "?" : visible.value, tag: isGM ? tag("locked") : "locked" };
    }
    case "hidden":
      if (isGM) return { ...visible, tag: tag("hidden") };
      if (show.hiddenStyle === "invisible") return null;
      return { kind: "hidden", value: "", text: "", condition: null, placeholder: show.placeholder || null, tag: null };
    case "gmOnly":
      return isGM ? { ...visible, tag: tag("gmOnly") } : null;
    default:
      return null;
  }
}
