/**
 * How applied effects are shown (M5-7; spec effects R28, R29, R38, R40; design m5/EffectCards). Pure.
 * Used by the cards beside the sheet, the chips strip and the effect sheet, so all three always agree.
 */

/** Card sizes of board 15, in px. A column needs its width plus the gap to the sheet. */
export const CARDS = Object.freeze({ full: 188, compact: 48, gap: 8, between: 6, fullHeight: 58, compactHeight: 54 });
export const CARD_SIDES = Object.freeze(["auto", "left", "right"]);
export const CARD_SIZES = Object.freeze(["auto", "full", "compact"]);

/**
 * What this viewer may see of an effect (R29). The GM sees everything (with a tag for anything not revealed).
 * → "full" | "locked" (name, picture, time; not what it does) | "hidden" (a nameless placeholder) | "none"
 */
export function seenAs(discovery, isGM) {
  if (isGM === true || discovery === "revealed" || discovery === undefined) return "full";
  if (discovery === "locked") return "locked";
  if (discovery === "hidden") return "hidden";
  return "none";
}

/**
 * Time left of an applied effect (R28).
 * → { kind: "turns" | "last" | "equipped" | "passive" | "permanent", n?, fraction? }   fraction = bar fill, 0..1
 */
export function timeState(instance) {
  const e = instance.effect;
  if (instance.via === "equipped") return { kind: "equipped" };
  if (e.mode !== "timed") return { kind: e.mode === "permanent" ? "permanent" : "passive" };
  const n = Number.isInteger(instance.remaining) ? Math.max(0, instance.remaining) : e.turns;
  return { kind: n <= 1 ? "last" : "turns", n, fraction: Math.min(1, Math.max(0, n / e.turns)) };
}

const perColumn = (available, cardHeight) => Math.max(0, Math.floor((available + CARDS.between) / (cardHeight + CARDS.between)));

/**
 * Where the cards go (R40): beside the sheet, under its header, on the side with room.
 * sheet: { left, top, width, height } · viewport: { width } · header: px from the sheet's top to where cards start
 * side / size: the user's pins ("auto" = decide from the free room).
 * → { show: false } when there is no room (the strip shows the effects instead), or
 *   { show: true, side: "left" | "right", compact, columns, rows, scroll, left, top, width, height }
 */
export function placeCards({ sheet, viewport, header = 0, count, side = "auto", size = "auto" }) {
  if (!(count > 0)) return { show: false };
  const room = { right: viewport.width - (sheet.left + sheet.width), left: sheet.left };
  const fullNeed = CARDS.full + CARDS.gap;
  const compactNeed = CARDS.compact + CARDS.gap;

  let where = side === "left" || side === "right" ? side : null;
  if (!where) {
    if (size !== "compact" && room.right >= fullNeed) where = "right";
    else if (size !== "compact" && room.left >= fullNeed) where = "left";
    else where = room.left > room.right ? "left" : "right";
  }
  if (room[where] < compactNeed) return { show: false };

  const available = sheet.height - header;
  const fullRows = perColumn(available, CARDS.fullHeight);
  let compact = size === "compact" || room[where] < fullNeed || (size === "auto" && count > fullRows);
  if (!compact && fullRows < 1) compact = true;
  const rows = perColumn(available, compact ? CARDS.compactHeight : CARDS.fullHeight);
  if (rows < 1) return { show: false };

  const cardWidth = compact ? CARDS.compact : CARDS.full;
  const maxColumns = compact ? Math.max(1, Math.floor((room[where] - CARDS.gap + CARDS.between) / (cardWidth + CARDS.between))) : 1;
  const columns = Math.min(maxColumns, Math.ceil(count / rows));
  const width = columns * cardWidth + (columns - 1) * CARDS.between;
  return {
    show: true, side: where, compact, columns, rows,
    // More effects than fit even so: the column scrolls.
    scroll: count > columns * rows,
    left: where === "right" ? sheet.left + sheet.width + CARDS.gap : sheet.left - CARDS.gap - width,
    top: sheet.top + header, width, height: available
  };
}
