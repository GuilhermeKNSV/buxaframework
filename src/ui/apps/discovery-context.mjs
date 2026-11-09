import { DISCOVERY } from "../../core/items/rules.mjs";
import { discoveryEntries, ownRuleKeys, ITEM_KINDS } from "../../core/items/template.mjs";
import { formatIncrease } from "../../core/items/increases.mjs";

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
    kinds: ITEM_KINDS.map((k) => ({ value: k, label: L(`BUXA.Disc.ItemKind.${k}`), selected: k === kind })),
    kindHint: L(`BUXA.Disc.KindHint.${kind}`),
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
