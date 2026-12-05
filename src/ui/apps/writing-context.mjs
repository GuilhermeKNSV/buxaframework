import { RARITIES, rarityColorVar } from "../../core/rarity.mjs";
import { POWER_FORMS, descriptionOf, LINE_ICONS, JOINS, PIECE_STATES, DESCRIPTION_MODES, DESCRIPTION_LOOKS, DECORATION_PLACES, colorCss, DICE_PAINTS, DICE_SIZES, DICE_GLOWS } from "../../core/items/writing.mjs";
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
      looks: seg("description.look", DESCRIPTION_LOOKS, desc.look, "BUXA.Writing.Look"),
      isStandard: desc.mode === "standard",
      isOff: desc.mode === "off",
      isModular: desc.mode === "modular",
      text: desc.text,
      pieces
    },
    decorations,
    lineStyle: styleOpen ? stylePanel(draft, styleOpen, L) : null
  };
}

/** Board 88: a ★ power row's style and colour, right on the row. */
export function powerLookView(entry, i, L) {
  const style = entry?.style ?? {};
  const base = `effects.${i}.style`;
  const form = POWER_FORMS.includes(style.form) ? style.form : "";
  return {
    formPath: `${base}.form`,
    forms: [{ value: "__default", label: L("BUXA.Writing.Power.default"), selected: !form }, ...POWER_FORMS.map((f) => ({ value: f, label: L(`BUXA.Writing.Power.${f}`), selected: form === f }))],
    isMarker: form === "marker", isBanner: form === "banner",
    glyphPath: `${base}.glyph`, glyph: style.glyph ?? "",
    titlePath: `${base}.title`, title: style.title ?? "",
    color: colorChoices(`${base}.color`, style.color ?? "neutral", L)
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
    // Board 102: dice look rows; "World setting" drops the line's own value.
    diceLook: list === "dice" ? [["paint", DICE_PAINTS], ["size", DICE_SIZES], ["glow", DICE_GLOWS]].map(([k, vals]) => ({
      label: L(`BUXA.Writing.DiceLook.${k[0].toUpperCase()}${k.slice(1)}`),
      opts: [{ path: `${base}.${k}`, value: "__default", label: L("BUXA.Writing.DiceLook.default"), selected: !vals.includes(style[k]) },
        ...vals.map((v) => ({ path: `${base}.${k}`, value: v, label: L(`BUXA.Writing.DiceLook.${k}.${v}`), selected: style[k] === v }))]
    })) : null,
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
