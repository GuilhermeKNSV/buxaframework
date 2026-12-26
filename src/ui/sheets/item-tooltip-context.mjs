/**
 * Item tooltip content (items R98; design m2d/Tooltip). Pure, built from the item sheet's own context so the
 * tooltip never says something the sheet does not. Order:
 * name ×N · Rarity · Type · Level N (red when unmet) and total weight · charges with when-empty and recharge
 * lines · When used · dice · bonuses (PASSIVE tag) · decorations · description with lock marks.
 * Empty state when nothing is configured.
 */
export function buildTooltipContext(sheet, { quantity = 1, weight = null, rarityLabel = "", localize: L, format: F }) {
  const level = sheet.requirementText
    ? { text: sheet.levelBadge?.text ?? sheet.requirementText, unmet: !sheet.view?.requirement?.met } : null;
  const isSkill = ["magic", "passive", "branch", "form", "dna"].includes(sheet.view?.kind);
  const total = !isSkill && Number.isFinite(weight) && weight > 0 ? Math.round(weight * quantity * 100) / 100 : null;
  const weightText = total !== null && sheet.view?.display?.weight !== false
    ? F(sheet.view?.display?.weightUnit === "kg" ? "BUXA.Item.WeightKg" : "BUXA.Item.Weight", { weight: total }) : "";
  const dice = [
    ...(sheet.view?.main ? [{ formula: sheet.view.main.formula, label: sheet.view.main.label, range: sheet.mainRange ?? "", style: sheet.mainStyle ?? "", tag: sheet.rollTag || sheet.mainTagText || "" }] : []),
    ...(sheet.extraDice ?? []).map((d) => ({ formula: d.formula, label: d.label, range: d.range ?? "", style: d.style ?? "", tag: d.rollTag || d.tagText || "" }))
  ];
  const lines = (sheet.lines ?? []).map((l) => ({ ...l, passiveTag: l.passive ? L("BUXA.Sheet.Passive") : "" }));
  const deco = (at) => (sheet.decorations?.[at] ?? []).filter((d) => d.text || d.kind === "divider");
  const decorations = [...deco("beforeDice"), ...deco("afterDice"), ...deco("beforeDescription")];
  const description = sheet.description ?? [];
  const charges = sheet.charges ?? null;
  const storage = sheet.grants ?? [];
  const effects = sheet.effects ?? [];
  const teaches = sheet.skill?.teaches ?? null;
  const attacks = sheet.attacks ?? [];
  const groups = sheet.groups ?? [];
  const sections = sheet.sections ?? [];
  const empty = !groups.length && !sections.length && !attacks.length && !dice.length && !lines.length && !(sheet.rows ?? []).length && !charges && !description.length && !decorations.length && !storage.length && !effects.length && !teaches;
  return {
    name: quantity > 1 ? `${sheet.name} ×${quantity}` : sheet.name,
    // Same subtitle as the card (respects "Rarity in subtitle").
    kind: sheet.kindText ?? [rarityLabel, sheet.view?.typeLabel].filter(Boolean).join(" · "),
    kindBadge: sheet.kindBadge ?? "",
    color: sheet.rarityColor,
    nameColor: sheet.nameColor,
    level,
    weightText,
    meta: Boolean(level || weightText),
    charges,
    storage,
    effects,
    teaches,
    teachesLabel: L("BUXA.SkillCard.Teaches"),
    dice,
    lines,
    // Board 80: the same roll blocks and ledger rows as the card.
    rolls: sheet.rolls ?? [],
    // Owner 2026-12-22: an item with several dice groups showed no dice at all when hovered.
    groups,
    tags: sheet.tags ?? [],
    sections,
    // Board 112 A: one line per attack (name, test, cost) and its results in short.
    attacks,
    facts: sheet.headFacts ?? [],
    use: sheet.use ?? [],
    rows: (sheet.rows ?? []).map((r) => ({ ...r, passiveTag: r.passive ? L("BUXA.Sheet.Passive") : "" })),
    powers: sheet.powers ?? [],
    decorations,
    decoBeforeDice: deco("beforeDice"),
    decoAfterDice: deco("afterDice"),
    decoBeforeDescription: deco("beforeDescription"),
    description,
    empty,
    emptyText: L("BUXA.Tip.Empty")
  };
}
