/**
 * Inventory plans (spec inventory R9-R20, R38, R40, R48; ADR 0008). Pure: each returns the change to
 * make (new placements, quantity changes) or a typed refusal. The service applies plans in one transaction.
 */
import { deepClone } from "../deep.mjs";
import { rarityRank } from "../rarity.mjs";
import { ROTATIONS, footprint, cellsFree, rotateShape, sizeOf, normalizeShape } from "./geometry.mjs";
import { slotFree } from "./board.mjs";

const clonePl = (p) => ({ ...deepClone(p), cells: { ...p.cells }, slots: { ...p.slots } });
const placedOf = (board, id) => board.placed.find((p) => p.id === id) ?? null;

/** Move an item to a cell position (Complex) or slot (Simple). Simple swaps with an occupant (R10). */
export function planMove(board, placements, item, target) {
  const out = clonePl(placements);
  item = { ...item, shape: normalizeShape(item.shape) };
  if (board.mode === "complex") {
    if (!ROTATIONS.includes(target.rot ?? 0)) return { ok: false, reason: "bad-rotation" };
    const cells = footprint(item.shape, target);
    const free = cellsFree(board, cells, item.id);
    if (!free.ok) return free;
    out.cells[item.id] = { x: target.x, y: target.y, rot: target.rot ?? 0 };
    return { ok: true, placements: out };
  }
  const slot = target.slot;
  if (!(Number.isInteger(slot) && slot >= 0 && slot < board.slots)) return { ok: false, reason: "outside" };
  if (slotFree(board, slot, item.id)) {
    out.slots[item.id] = slot;
    return { ok: true, placements: out };
  }
  const occupant = board.placed.find((p) => p.slot === slot);
  // Taken but by no item: a hole in a compartment's shape (storage compartmentBoard), never a place to drop.
  if (!occupant) return { ok: false, reason: "outside" };
  const from = placedOf(board, item.id);
  if (!from) return { ok: false, reason: "occupied", blocker: occupant?.id };
  out.slots[item.id] = slot;
  out.slots[occupant.id] = from.slot;
  return { ok: true, placements: out, swapped: occupant.id };
}

/**
 * Explicit stack identity only (R12, R13): same key, both valid, neither equipped, not the same item.
 * Never stacked (2026-11-22): what a skill tree or an item gave (a refund removes exactly it; merged, it would leave
 * copies behind or take the player's own), and a copy with evolution progress (its quests would be lost).
 */
export function canStack(a, b) {
  if (!a?.stackKey || a.stackKey !== b?.stackKey || a.id === b.id) return false;
  if (a.equipped || b.equipped || a.storage || b.storage) return false;
  if (a.given || b.given || a.evolving || b.evolving || a.own || b.own) return false;
  if (Boolean(a.broken) !== Boolean(b.broken)) return false; // a broken copy never merges into a working one
  return Number.isInteger(a.quantity) && a.quantity > 0 && Number.isInteger(b.quantity) && b.quantity >= 0;
}

/** Merge `source` into `target` up to the max stack; the rest stays in source (R14). */
export function planMerge(source, target, amount = source.quantity) {
  if (!canStack(source, target)) return { ok: false, reason: "not-stackable" };
  if (!(Number.isInteger(amount) && amount > 0)) return { ok: false, reason: "bad-amount" };
  const max = target.maxStack ?? 99;
  const room = Math.max(0, max - target.quantity);
  if (room <= 0) return { ok: false, reason: "stack-full" };
  const moved = Math.min(room, amount, source.quantity);
  return { ok: true, moved, targetQty: target.quantity + moved, sourceQty: source.quantity - moved };
}

/** Rotations to try: the item's own first, then the others (R48). */
const rotationsFrom = (rot) => [rot, ...ROTATIONS.filter((r) => r !== rot)];

/**
 * Free position nearest to `prefer` (R40), keeping rotation if possible; first-fit from the top-left
 * when no preference is given (R20). Null when nothing fits.
 */
export function findSpot(board, item, { prefer = null, rot = 0 } = {}) {
  item = { ...item, shape: normalizeShape(item.shape) };
  if (board.mode !== "complex") {
    const order = [...Array(board.slots).keys()];
    if (prefer) order.sort((a, b) => dist2(a % board.cols, Math.floor(a / board.cols), prefer) - dist2(b % board.cols, Math.floor(b / board.cols), prefer));
    const slot = order.find((s) => slotFree(board, s, item.id));
    return slot === undefined ? null : { slot };
  }
  for (const r of rotationsFrom(rot)) {
    const { w, h } = sizeOf(rotateShape(item.shape, r));
    const spots = [];
    for (let y = 0; y + h <= board.rows; y++) for (let x = 0; x + w <= board.cols; x++) spots.push({ x, y });
    if (prefer) spots.sort((a, b) => dist2(a.x, a.y, prefer) - dist2(b.x, b.y, prefer) || a.y - b.y || a.x - b.x);
    for (const s of spots) {
      if (cellsFree(board, footprint(item.shape, { ...s, rot: r }), item.id).ok) return { ...s, rot: r };
    }
  }
  return null;
}
const dist2 = (x, y, p) => (x - p.x) ** 2 + (y - p.y) ** 2;

/** Place an arriving item (R20, R40): nearest free spot, else it waits in overflow. */
export function planReceive(board, placements, item, opts) {
  const spot = findSpot(board, item, opts);
  const out = clonePl(placements);
  if (!spot) return { ok: true, placements: out, overflow: true };
  if (board.mode === "complex") out.cells[item.id] = { x: spot.x, y: spot.y, rot: spot.rot };
  else out.slots[item.id] = spot.slot;
  return { ok: true, placements: out, overflow: false, spot };
}

/** Split (R15): 1..quantity-1, needs a free spot for the new stack. */
export function planSplit(board, item, amount) {
  if (!(Number.isInteger(item.quantity) && item.quantity >= 2)) return { ok: false, reason: "too-few" };
  if (!(Number.isInteger(amount) && amount >= 1 && amount <= item.quantity - 1)) return { ok: false, reason: "bad-amount" };
  const spot = findSpot(board, { ...item, id: "__new__" }, { rot: placedOf(board, item.id)?.rot ?? 0 });
  if (!spot) return { ok: false, reason: "no-room" };
  return { ok: true, newQty: amount, oldQty: item.quantity - amount, spot };
}

/**
 * After a move or receive, fill partial stacks of the same item (R38). Returns merges to apply, in order.
 */
export function planJoin(items, movedId) {
  const moved = items.find((i) => i.id === movedId);
  if (!moved?.stackKey) return [];
  const merges = [];
  let left = moved.quantity;
  for (const other of items) {
    if (left <= 0) break;
    if (!canStack(moved, other)) continue;
    const room = (other.maxStack ?? 99) - other.quantity;
    if (room <= 0) continue;
    const take = Math.min(room, left);
    merges.push({ from: moved.id, to: other.id, amount: take });
    left -= take;
  }
  return merges;
}

const SORTS = {
  name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }),
  quantity: (a, b) => b.quantity - a.quantity,
  rarity: (a, b) => rarityRank(b.rarity ?? "common") - rarityRank(a.rarity ?? "common")
};

/** Sort order (R17): ties by name, then id. */
export function sortItems(items, by = "name") {
  const cmp = SORTS[by] ?? SORTS.name;
  return [...items].sort((a, b) => cmp(a, b) || SORTS.name(a, b) || String(a.id).localeCompare(String(b.id)));
}

/** Auto-pack (R18, only when asked): place items in sort order, first fit; what does not fit goes to overflow. */
export function planAutoPack(board, items, by = "name") {
  const empty = { ...board, occupancy: new Map(), placed: [] };
  const out = { cells: {}, slots: {} };
  const overflow = [];
  for (const raw of sortItems(items, by)) {
    const item = { ...raw, shape: normalizeShape(raw.shape) };
    const spot = findSpot(empty, item, { rot: 0 });
    if (!spot) { overflow.push(item.id); continue; }
    if (board.mode === "complex") {
      out.cells[item.id] = { x: spot.x, y: spot.y, rot: spot.rot };
      for (const [x, y] of footprint(item.shape, spot)) empty.occupancy.set(`${x},${y}`, item.id);
    } else {
      out.slots[item.id] = spot.slot;
      empty.occupancy.set(`${spot.slot % board.cols},${Math.floor(spot.slot / board.cols)}`, item.id);
    }
  }
  return { placements: out, overflow };
}
