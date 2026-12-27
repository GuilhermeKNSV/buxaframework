/**
 * "Around the character" (board 136 A; owner 2026-12-26): one click stands a tab's slots in two columns with the
 * character between them, and what is left in rows below. Pure; ids, looks and loadouts stay, so nothing is unequipped.
 */
import { deepClone } from "../deep.mjs";
import { SLOT_SIZES, LAYOUT_LIMITS } from "./layout.mjs";

const GAP = 0.15;
const COLS = 10;
/** The columns stop here; later slots go below, so the panel keeps the shape of a standing person. */
const COLUMN = 8.6;
const LEFT = ["weapon"];
const RIGHT = ["offhand"];
const BODY = ["helmet", "chestplate", "necklace", "mask", "ring", "gloves", "boots", "belt", "pants", "cape"];

const step = (v) => Math.round(v * 20) / 20;
const sizeOf = (s) => SLOT_SIZES[s.size] ?? [1, 1];

/** Lines of slots: a wide one alone, narrow ones side by side up to `width`. */
function lines(slots, width) {
  const out = [];
  for (const s of slots) {
    const [w, h] = sizeOf(s);
    const last = out.at(-1);
    if (last && last.w + w <= width + 1e-6) { last.slots.push(s); last.w += w + (width > 2 ? GAP : 0); last.h = Math.max(last.h, h); } else out.push({ slots: [s], w: w + (width > 2 ? GAP : 0), h });
  }
  return out;
}

export function aroundCharacter(layout, tabId) {
  const next = deepClone(layout);
  const tab = next.tabs.find((t) => t.id === tabId);
  const mine = next.slots.filter((s) => s.tab === tabId);
  if (!tab || !mine.length) return layout;
  const cols = Math.max(COLS, ...mine.map((s) => sizeOf(s)[0] + 1));
  const rank = (s) => { const i = BODY.indexOf(s.type); return i < 0 ? BODY.length : i; };
  const sides = { left: mine.filter((s) => LEFT.includes(s.type)), right: mine.filter((s) => RIGHT.includes(s.type)) };
  const height = (list) => lines(list, 2).reduce((n, l) => n + l.h + GAP, GAP);
  const below = [];
  for (const s of mine.filter((v) => !LEFT.includes(v.type) && !RIGHT.includes(v.type)).sort((a, b) => rank(a) - rank(b))) {
    const fits = ["left", "right"].filter((k) => sizeOf(s)[0] <= 2 && rank(s) < BODY.length && height([...sides[k], s]) <= COLUMN);
    if (!fits.length) { below.push(s); continue; }
    fits.sort((a, b) => height([...sides[a], s]) - height([...sides[b], s]));
    sides[fits[0]].push(s);
  }
  // Hands at the bottom of each column, the helmet beside the head.
  for (const k of ["left", "right"]) sides[k] = [...sides[k].filter((s) => BODY.includes(s.type)), ...sides[k].filter((s) => !BODY.includes(s.type))];
  for (const [k, list] of Object.entries(sides)) {
    let y = GAP;
    for (const line of lines(list, 2)) {
      let x = k === "left" ? GAP : cols - GAP - line.slots.reduce((n, s) => n + sizeOf(s)[0], 0);
      for (const s of line.slots) { s.x = step(x); s.y = step(y); x += sizeOf(s)[0]; }
      y += line.h + GAP;
    }
  }
  let y = Math.max(height(sides.left), height(sides.right));
  for (const line of lines(below.sort((a, b) => sizeOf(b)[1] - sizeOf(a)[1]), cols - GAP)) {
    let x = (cols - (line.w - GAP)) / 2;
    for (const s of line.slots) { s.x = step(x); s.y = step(y); x += sizeOf(s)[0] + GAP; }
    y += line.h + GAP;
  }
  const rows = Math.ceil(y - 1e-6);
  if (rows > LAYOUT_LIMITS.rows[1] || cols > LAYOUT_LIMITS.cols[1]) return layout;
  tab.cols = cols;
  tab.rows = rows;
  return next;
}
