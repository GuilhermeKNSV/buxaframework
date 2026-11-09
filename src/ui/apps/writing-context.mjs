import { RARITIES, rarityColorVar } from "../../core/rarity.mjs";
import { descriptionOf, LINE_ICONS, JOINS, PIECE_STATES, DESCRIPTION_MODES, DECORATION_PLACES, colorCss } from "../../core/items/writing.mjs";
import { lineIconSvg } from "../base/line-icons.mjs";

/**
 * Item configuration, writing the item (items R64-R68; design m2d/Writing). Pure view helpers:
 * type label switch, description builder, decorations, and the line-style panel for the open row.
 */
export function buildWritingView({ draft, styleOpen = null, localize: L, format: F }) {
  const desc = descriptionOf(draft);
  const seg = (path, values, current, prefix) => values.map((v) => ({ path, value: v, label: L(`${prefix}.${v}`), selected: v === current }));
  const pieces = desc.pieces.map((p, i) => ({
    i, id: p.id, path: `description.pieces.${i}`, text: p.text, reveal: p.reveal ?? "", first: i === 0, last: i === desc.pieces.length - 1,
    number: F("BUXA.Writing.Piece", { n: i + 1 }),
    discovery: seg(`description.pieces.${i}.discovery`, PIECE_STATES, p.discovery, "BUXA.Config.Discovery"),
    join: seg(`description.pieces.${i}.join`, JOINS, p.join, "BUXA.Writing.Join"),
    state: p.discovery
  }));
  const decorations = (draft.decorations ?? []).map((d, i) => ({
    i, id: d.id, path: `decorations.${i}`, kind: d.kind, kindLabel: L(`BUXA.Writing.Deco.${d.kind}`), first: i === 0, last: i === (draft.decorations.length - 1),
    isSymbols: d.kind === "symbols", isText: d.kind === "text", glyph: d.glyph ?? "✦", count: d.count ?? 3, text: d.text ?? "",
    place: DECORATION_PLACES.map((v) => ({ value: v, label: L(`BUXA.Writing.Place.${v}`), selected: v === d.place })),
    color: colorChoices(`decorations.${i}.color`, d.color ?? "neutral", L)
  }));
  return {
    typeLabelOn: draft.typeLabelOn !== false,
    description: {
      modes: seg("description.mode", DESCRIPTION_MODES, desc.mode, "BUXA.IDS.DescMode"),
      isStandard: desc.mode === "standard",
      isModular: desc.mode === "modular",
      text: desc.text,
      pieces
    },
    decorations,
    lineStyle: styleOpen ? stylePanel(draft, styleOpen, L) : null
  };
}

/** Colour choices: neutral, item rarity, a rarity (select), a custom colour (picker). */
function colorChoices(path, current, L) {
  const isRarity = typeof current === "string" && current.startsWith("rarity:");
  const isCustom = /^#[0-9a-fA-F]{6}$/.test(current ?? "");
  return {
    path,
    options: [
      { value: "neutral", label: L("BUXA.Writing.Color.neutral"), selected: current === "neutral" || !current },
      { value: "item", label: L("BUXA.Writing.Color.item"), selected: current === "item" }
    ],
    rarities: RARITIES.map((id) => ({ value: `rarity:${id}`, label: L(`BUXA.Rarity.${id}`), selected: current === `rarity:${id}` })),
    isRarity,
    isCustom,
    custom: isCustom ? current : "#d9b25a",
    swatch: colorCss(current) ?? "var(--bxf-ink)"
  };
}

function iconChoices(path, current) {
  return [
    { path, value: "__default", svg: "", none: true, selected: !current },
    ...LINE_ICONS.map((id) => ({ path, value: id, svg: lineIconSvg(id), selected: current === id }))
  ];
}

/** The style panel for one row ("dice.0", "increases.2", "effects.1"). */
function stylePanel(draft, rowPath, L) {
  const [list, index] = rowPath.split(".");
  const entry = draft[list]?.[Number(index)];
  if (!entry) return null;
  const style = entry.style ?? {};
  const base = `${rowPath}.style`;
  const reveal = style.reveal ?? null;
  const title = list === "dice" ? (entry.label || L("BUXA.Config.Filter.dice")) : list === "effects" ? `★ ${entry.text}` : L("BUXA.Writing.BonusLine");
  return {
    rowPath,
    title,
    isDice: list === "dice",
    canReveal: list !== "dice",
    show: style.show !== false,
    showPath: `${base}.show`,
    labelPath: `${base}.label`,
    label: style.label ?? "",
    color: colorChoices(`${base}.color`, style.color ?? "neutral", L),
    icons: iconChoices(`${base}.icon`, style.icon),
    revealOn: Boolean(reveal),
    reveal: reveal ? {
      labelPath: `${base}.reveal.label`,
      label: reveal.label ?? "",
      color: colorChoices(`${base}.reveal.color`, reveal.color ?? "item", L),
      icons: iconChoices(`${base}.reveal.icon`, reveal.icon)
    } : null,
    rarityColor: rarityColorVar(draft.rarity)
  };
}
