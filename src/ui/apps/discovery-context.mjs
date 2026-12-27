import { DISCOVERY } from "../../core/items/rules.mjs";
import { discoveryEntries, ownRuleKeys } from "../../core/items/template.mjs";
import { formatIncrease } from "../../core/items/increases.mjs";
const SKILL_TYPES = ["magic", "passive", "branch", "form"];

/**
 * One row per thing: a bonus or unique effect line also carries what players see of it while it is not revealed
 * (they were two pages with the same rows until 2026-12-26). open: Map "see:<id>" → the GM folded or opened it.
 */
export function withLineLooks(entries, lines = [], open = new Map()) {
  const by = new Map(lines.map((l) => [`${l.path}.discovery`, l]));
  return entries.map((e) => {
    const line = by.get(e.path) ?? null;
    return { ...e, line, open: Boolean(line) && (open.get(`see:${e.id}`) ?? (e.state !== "revealed" || line.isCustomCondition === true)) };
  });
}

/**
 * Discovery group, item kind, world item vs. copy, spent uses (items R62-R63, R69, R71; design m2d/Discovery). Pure.
 * copy: null for a world item, else { actorName, templateRules|null, isGM, usageUsed }.
 */
export function buildDiscoveryView({ draft, attributes = [], copy = null, isGM = true, localize: L, format: F }) {
  const attr = (key) => attributes.find((a) => a.key === key)?.label ?? key;
  const clip = (t) => { const s = String(t ?? "").trim(); return s.length > 70 ? `${s.slice(0, 69)}…` : s; };
  const label = (kind, e, i) => {
    if (kind === "dice") return clip(`${e.label || e.name || L("BUXA.Config.Filter.dice")}`);
    if (kind === "bonus") return clip(`${formatIncrease(e)} ${attr(e.target?.key)}${e.target?.field === "mod" ? ` ${L("BUXA.Item.Field.mod")}` : ""}`);
    if (kind === "effect") return clip(`★ ${e.text}`);
    return clip(e.text) || F("BUXA.Writing.Piece", { n: i + 1 });
  };
  const entries = discoveryEntries(draft, label).map((e) => ({
    ...e,
    kindLabel: L(`BUXA.Disc.Kind.${e.kind}`),
    options: DISCOVERY.map((s) => ({ value: s, label: L(`BUXA.Config.Discovery.${s}`), selected: s === e.state }))
  }));
  const own = copy?.templateRules ? ownRuleKeys(draft, copy.templateRules) : [];
  const kind = draft.kind ?? "item";
  return {
    entries,
    secretCount: entries.filter((e) => e.state !== "revealed").length,
    // Owner 2026-11-14: Passive and Branch are types of skill, not kinds of their own.
    // ADR 0017: DNA is a kind of its own (a character identity, kept in the DNA collection).
    kinds: ["item", "skill", "effect", "dna"].map((k) => ({
      value: k === "skill" ? (SKILL_TYPES.includes(kind) ? kind : "magic") : k,
      label: L(k === "skill" ? "BUXA.Disc.ItemKind.magic" : `BUXA.Disc.ItemKind.${k}`),
      selected: k === "skill" ? SKILL_TYPES.includes(kind) : k === (kind ?? "item")
    })),
    skillTypes: SKILL_TYPES.includes(kind) ? [...SKILL_TYPES, "mob"].map((k) => ({ value: k, label: L(`BUXA.Disc.SkillType.${k}`), selected: draft.mobOnly === true ? k === "mob" : k === kind })) : null,
    // Only the kinds whose name does not say how they work.
    kindHint: ["passive", "branch", "dna", "form"].includes(kind) ? L(`BUXA.Disc.KindHint.${kind}`) : "",
    copy: copy ? {
      text: copy.templateRules
        ? (own.length ? F(own.length === 1 ? "BUXA.Disc.CopyOwnOne" : "BUXA.Disc.CopyOwn", { actor: copy.actorName, n: own.length }) : F("BUXA.Disc.CopyFollows", { actor: copy.actorName }))
        : F("BUXA.Disc.CopyNoTemplate", { actor: copy.actorName }),
      chip: F("BUXA.Disc.CopyChip", { actor: copy.actorName }),
      canFollow: Boolean(copy.templateRules) && own.length > 0 && isGM,
      showUsage: isGM && Boolean(draft.uses),
      used: copy.usageUsed ?? 0,
      max: draft.uses?.max ?? 0
    } : null,
    worldText: L("BUXA.Disc.WorldItem")
  };
}
