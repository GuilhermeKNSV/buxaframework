/**
 * Stacks inside a packed bag (a bag lying on the map; owner 2026-12-13 "stacking items also don't work inside a
 * storage on the scene"). Same rules as an inventory (canStack / planMerge, R12–R14). Pure.
 * modelOf(entry) → the inventory model of a packed entry ({ id, quantity, stackKey, maxStack, … }).
 */
import { OUTER } from "./packed.mjs";
import { planMerge } from "../inventory/plans.mjs";

/** The list with one entry's quantity changed. */
export const setQty = (packed, id, quantity) =>
  packed.map((c) => (c.id === id ? { ...c, data: { ...c.data, system: { ...(c.data?.system ?? {}), quantity } } } : c));

/**
 * Something arriving (model, not yet in the list) fills the partial stacks lying directly in the bag first.
 * → { packed, left } (left: how many still need a place of their own; 0: all joined).
 */
export function absorbInto(packed, model, modelOf, bag = OUTER) {
  let left = model.quantity;
  let list = packed;
  for (const c of packed) {
    if (left <= 0) break;
    if (c.place?.bag !== bag) continue;
    const p = planMerge({ ...model, id: "__new__", quantity: left }, modelOf(c));
    if (!p.ok) continue;
    list = setQty(list, c.id, p.targetQty);
    left = p.sourceQty;
  }
  return { packed: list, left };
}

/** One entry dragged onto another: as many as fit move over; an emptied entry is gone. → { ok, packed } | { ok: false, reason } */
export function mergePacked(packed, sourceId, targetId, modelOf) {
  const a = packed.find((c) => c.id === sourceId);
  const b = packed.find((c) => c.id === targetId);
  if (!a || !b) return { ok: false, reason: "gone" };
  const p = planMerge(modelOf(a), modelOf(b));
  if (!p.ok) return p;
  const next = setQty(packed, targetId, p.targetQty);
  return { ok: true, packed: p.sourceQty > 0 ? setQty(next, sourceId, p.sourceQty) : next.filter((c) => c.id !== sourceId) };
}
