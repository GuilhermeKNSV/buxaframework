/**
 * Writing the item (items R64-R68, R89, R91; design m2d/Writing). Pure.
 * - typeLabelOn: the type label can be switched off; it never falls back to the dnd5e type (R91).
 * - description: Off / Standard (one text) / Modular (pieces). Switching keeps both texts (R65).
 *   Items without a description keep using their old flavor text as a Standard description.
 * - style on dice, bonus and ★ lines: show on item, label, colour style, icon, and a different look once revealed (R66).
 *   Locked and hidden lines never show their colour (R89).
 * - decorations: divider, symbols, text, spacer at three places, with a colour style (R68).
 */
import { isPlainObject } from "../deep.mjs";
import { RARITIES } from "../rarity.mjs";
import { richText } from "./rich-text.mjs";

export const DESCRIPTION_MODES = Object.freeze(["off", "standard", "modular"]);
export const DESCRIPTION_LOOKS = Object.freeze(["plain", "quote"]);
export const JOINS = Object.freeze(["space", "direct", "newline"]);
export const PIECE_STATES = Object.freeze(["revealed", "locked", "hidden", "gmOnly"]);
export const LINE_ICONS = Object.freeze(["bolt", "frost", "fire", "star", "skull", "heart", "shield", "sword", "eye", "moon", "sun", "drop"]);
export const DECORATION_KINDS = Object.freeze(["divider", "symbols", "text", "spacer"]);
export const DECORATION_PLACES = Object.freeze(["beforeDice", "afterDice", "beforeDescription"]);
export const TYPE_LABEL_MAX = 48;
// Owner 2026-11-28: "remove limit on text" — only a safety cap so one item cannot bloat the world.
const TEXT_MAX = 100000;
const LABEL_MAX = 40;
const HEX = /^#[0-9a-fA-F]{6}$/;

/** Colour style: "neutral", "item", "rarity:<id>" or a custom "#rrggbb". */
export const isColorStyle = (v) => v === "neutral" || v === "item" || HEX.test(v ?? "") || (typeof v === "string" && v.startsWith("rarity:") && RARITIES.includes(v.slice(7)));

/** CSS colour for a style; null = the normal text colour. Only #rrggbb ever reaches inline style. */
export function colorCss(style) {
  if (!style || style === "neutral") return null;
  if (style === "item") return "var(--c)";
  if (style.startsWith("rarity:")) return `var(--bxf-rarity-${style.slice(7)})`;
  return HEX.test(style) ? style : null;
}

// ---- validation ---------------------------------------------------------------------------

function checkLook(look, f, err, { label = true } = {}) {
  if (!isPlainObject(look)) return err(f, "object");
  if (label && look.label !== undefined && !(typeof look.label === "string" && look.label.length <= LABEL_MAX)) err(`${f}.label`, `text up to ${LABEL_MAX} characters`);
  if (look.color !== undefined && !isColorStyle(look.color)) err(`${f}.color`, "neutral, item rarity, a rarity or a #rrggbb colour");
  if (look.icon !== undefined && look.icon !== null && !LINE_ICONS.includes(look.icon)) err(`${f}.icon`, "one of the icons, or none");
  return undefined;
}

/** Board 88: how a ★ power is drawn on the card (the world picks the default in Item display → Rarity look). */
// Owner 2026-12-12: more styles (frame, split, ribbon, underline, shimmer).
export const POWER_FORMS = Object.freeze(["line", "marker", "box", "banner", "glow", "frame", "split", "ribbon", "underline", "shimmer"]);
export const POWER_FORMS_TEXT = POWER_FORMS.join(", ");

/** Board 102: what a dice line's colour paints, its size, and the glow (each line, or the world default). */
export const DICE_PAINTS = Object.freeze(["label", "dice", "line"]);
export const DICE_SIZES = Object.freeze(["small", "normal", "big"]);
export const DICE_GLOWS = Object.freeze(["off", "on"]);

/** Style of one dice / bonus / ★ line. */
export function validateLineStyle(style, f, err) {
  if (style === undefined) return;
  checkLook(style, f, err);
  if (!isPlainObject(style)) return;
  if (style.show !== undefined && typeof style.show !== "boolean") err(`${f}.show`, "on or off");
  if (style.form !== undefined && !POWER_FORMS.includes(style.form)) err(`${f}.form`, POWER_FORMS_TEXT);
  if (style.glyph !== undefined && !(typeof style.glyph === "string" && [...style.glyph].length <= 2)) err(`${f}.glyph`, "one symbol");
  if (style.title !== undefined && !(typeof style.title === "string" && style.title.length <= LABEL_MAX)) err(`${f}.title`, `text up to ${LABEL_MAX} characters`);
  if (style.reveal !== undefined && style.reveal !== null) checkLook(style.reveal, `${f}.reveal`, err);
  if (style.paint !== undefined && !DICE_PAINTS.includes(style.paint)) err(`${f}.paint`, "label, dice or line");
  if (style.size !== undefined && !DICE_SIZES.includes(style.size)) err(`${f}.size`, "small, normal or big");
  if (style.glow !== undefined && !DICE_GLOWS.includes(style.glow)) err(`${f}.glow`, "off or on");
}

export function validateDescription(desc, err) {
  if (desc === undefined) return;
  if (!isPlainObject(desc)) return err("description", "object");
  if (!DESCRIPTION_MODES.includes(desc.mode)) err("description.mode", "off, standard or modular");
  if (desc.text !== undefined && !(typeof desc.text === "string" && desc.text.length <= TEXT_MAX)) err("description.text", `text up to ${TEXT_MAX} characters`);
  if (desc.look !== undefined && !DESCRIPTION_LOOKS.includes(desc.look)) err("description.look", "plain or quote");
  const pieces = desc.pieces ?? [];
  if (!Array.isArray(pieces) || pieces.length > 30) return err("description.pieces", "up to 30 pieces");
  pieces.forEach((p, i) => {
    const f = `description.pieces.${i}`;
    if (!isPlainObject(p) || typeof p.id !== "string") return err(f, "piece");
    if (!(typeof p.text === "string" && p.text.length <= TEXT_MAX)) err(`${f}.text`, `text up to ${TEXT_MAX} characters`);
    if (p.reveal !== undefined && !(typeof p.reveal === "string" && p.reveal.length <= TEXT_MAX)) err(`${f}.reveal`, `text up to ${TEXT_MAX} characters`);
    if (!PIECE_STATES.includes(p.discovery)) err(`${f}.discovery`, "revealed, locked, hidden or GM only");
    if (!JOINS.includes(p.join)) err(`${f}.join`, "space, directly or new line");
    return undefined;
  });
  return undefined;
}

export function validateDecorations(list, err) {
  if (list === undefined) return;
  if (!Array.isArray(list) || list.length > 20) return err("decorations", "up to 20 decorations");
  list.forEach((d, i) => {
    const f = `decorations.${i}`;
    if (!isPlainObject(d) || typeof d.id !== "string") return err(f, "decoration");
    if (!DECORATION_KINDS.includes(d.kind)) err(`${f}.kind`, "divider, symbols, text or spacer");
    if (!DECORATION_PLACES.includes(d.place)) err(`${f}.place`, "before dice, after dice or before the description");
    if (d.kind === "symbols") {
      if (!(typeof d.glyph === "string" && [...d.glyph].length >= 1 && [...d.glyph].length <= 2)) err(`${f}.glyph`, "one symbol");
      if (!(Number.isInteger(d.count) && d.count >= 1 && d.count <= 12)) err(`${f}.count`, "1 to 12");
    }
    if (d.kind === "text" && !(typeof d.text === "string" && d.text.length >= 1 && d.text.length <= TEXT_MAX)) err(`${f}.text`, "write the text");
    if (d.color !== undefined && !isColorStyle(d.color)) err(`${f}.color`, "neutral, item rarity, a rarity or a #rrggbb colour");
    // Board 118 A: an "unboxed" decoration sits anywhere on the card (x, y: its centre in % of the card).
    if (d.free !== undefined && d.free !== null && !(isPlainObject(d.free) && [d.free.x, d.free.y].every((v) => Number.isFinite(v) && v >= 0 && v <= 100))) err(`${f}.free`, "a place on the card (0 to 100 %)");
    return undefined;
  });
  return undefined;
}

// ---- reading -------------------------------------------------------------------------------

/** The description as stored, or the old flavor text as a Standard one (items made before M2d). */
export const descriptionOf = (rules) => (isPlainObject(rules.description)
  ? { mode: rules.description.mode, text: rules.description.text ?? "", pieces: rules.description.pieces ?? [], look: DESCRIPTION_LOOKS.includes(rules.description.look) ? rules.description.look : "plain" }
  : { mode: "standard", text: rules.flavor ?? "", pieces: [], look: "plain" });

/** Owner 2026-12-05: a description reads as plain text; the italic quote with the accent bar only when picked. */
export const descriptionLook = (rules) => descriptionOf(rules).look;

const JOIN_TEXT = { space: " ", direct: "", newline: "\n" };

/**
 * What one viewer reads. Players: revealed pieces show their after-reveal text (else the public text),
 * locked pieces their public text with a lock, hidden and GM-only pieces nothing. The GM sees every piece
 * as revealed, with GM-only ones marked. Returns parts [{ text, sep, locked, gmOnly }]; empty when off.
 */
export function readDescription(rules, isGM) {
  const d = descriptionOf(rules);
  if (d.mode === "off") return [];
  if (d.mode === "standard") return d.text.trim() ? [{ text: d.text, sep: "", locked: false, gmOnly: false }] : [];
  const parts = [];
  for (const p of d.pieces) {
    const revealedText = (p.reveal ?? "").trim() ? p.reveal : p.text;
    let part = null;
    if (isGM) part = { text: revealedText, locked: p.discovery === "locked", gmOnly: p.discovery === "gmOnly" };
    else if (p.discovery === "revealed") part = { text: revealedText, locked: false, gmOnly: false };
    else if (p.discovery === "locked") part = { text: p.text, locked: true, gmOnly: false };
    if (!part || !part.text.trim()) continue;
    parts.push({ ...part, sep: parts.length ? JOIN_TEXT[p.join] ?? " " : "" });
  }
  return parts;
}

/**
 * Look of a line for one viewer: label, icon, colour (css or null), and whether it is shown at all.
 * Revealed (or the GM): the after-reveal look where set, else the base look. Locked / hidden: label and
 * icon of the base look, never a colour (R89).
 */
export function lineLook(style, discovery, isGM) {
  const base = isPlainObject(style) ? style : {};
  const revealed = isGM || discovery === "revealed";
  const look = revealed && isPlainObject(base.reveal) ? { ...base, ...base.reveal } : base;
  return {
    show: base.show !== false,
    label: (look.label ?? "").trim() || null,
    icon: LINE_ICONS.includes(look.icon) ? look.icon : null,
    color: revealed ? colorCss(look.color) : null,
    // Board 88: power look (the world default when not set).
    form: POWER_FORMS.includes(base.form) ? base.form : null,
    glyph: typeof base.glyph === "string" && base.glyph.trim() ? base.glyph.trim() : null,
    title: typeof base.title === "string" && base.title.trim() ? base.title.trim() : null,
    // Board 102: dice look (null = the world default).
    paint: DICE_PAINTS.includes(base.paint) ? base.paint : null,
    size: DICE_SIZES.includes(base.size) ? base.size : null,
    glow: DICE_GLOWS.includes(base.glow) ? base.glow : null
  };
}

/** Decorations for one place, ready to draw: divider, symbols (glyph × count), text, spacer. */
export function decorationsAt(rules, place) {
  return (rules.decorations ?? []).filter((d) => (place === "free" ? isPlainObject(d.free) : d.place === place && !isPlainObject(d.free))).map((d) => ({
    id: d.id,
    kind: d.kind,
    text: d.kind === "symbols" ? Array.from({ length: d.count }, () => d.glyph).join(" ") : d.kind === "text" ? d.text : "",
    color: colorCss(d.color ?? "neutral"),
    // Board 88: a text decoration is written like a description (lines, lists, colours).
    blocks: d.kind === "text" ? richText(d.text) : null,
    // Board 118 A: an unboxed one is placed by its centre, in % of the card.
    free: isPlainObject(d.free) ? `left: ${d.free.x}%; top: ${d.free.y}%;` : ""
  })).filter((d) => d.kind === "divider" || d.text);
}

// ---- card layout (board 118 A: move the card's parts, or unbox one) -----------------------------------------

/** The card's movable parts, in their usual order (the header and the footer stay put). */
export const CARD_BLOCKS = Object.freeze(["dice", "bonuses", "powers", "charges", "teach", "effects", "description"]);
const isPlace = (v) => isPlainObject(v) && [v.x, v.y].every((n) => Number.isFinite(n) && n >= 0 && n <= 100);

/** layout: { order?: block[], free?: { [block]: { x, y } } } (x, y: the part's centre, in % of the card). */
export function validateLayout(layout, err) {
  if (layout === undefined || layout === null) return;
  if (!isPlainObject(layout)) { err("layout", "the card's layout"); return; }
  const { order, free } = layout;
  if (order !== undefined && !(Array.isArray(order) && order.every((k) => CARD_BLOCKS.includes(k)) && new Set(order).size === order.length)) err("layout.order", "the card's parts, each once");
  if (free !== undefined && !(isPlainObject(free) && Object.entries(free).every(([k, v]) => CARD_BLOCKS.includes(k) && isPlace(v)))) err("layout.free", "a place on the card (0 to 100 %)");
}

/** The parts in the item's order: its own first, the rest as usual. → block[] */
export function blockOrder(rules) {
  const own = (rules?.layout?.order ?? []).filter((k) => CARD_BLOCKS.includes(k));
  return [...own, ...CARD_BLOCKS.filter((k) => !own.includes(k))];
}

/** Where an unboxed part sits, or null. → { x, y } | null */
export const blockFree = (rules, key) => (isPlace(rules?.layout?.free?.[key]) ? rules.layout.free[key] : null);

/** The type label for the subtitle: empty when switched off; never the system's item type (R91). */
export const typeLabelOf = (rules) => (rules.typeLabelOn === false ? "" : (rules.typeLabel ?? "").trim());
