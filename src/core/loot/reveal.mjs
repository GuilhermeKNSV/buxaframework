/**
 * Right-click reveal of ground items (names and beams; scene-items spec, owner 2026-11-12). Pure.
 * state: { kind: "none" | "one" | "all", id: record id | null }   what a right-click is keeping on screen
 * target: the id of the ground item under the pointer, or null for the empty map.
 *
 * - Right-click an item: that item only. Right-click the empty map: every item.
 * - Right-click again on what is showing (the same item, or anywhere on the map while something shows and no other
 *   item is under the pointer): it closes. It never jumps from one item to "every item".
 * - Left-click anywhere but the shown item: it closes.
 */
export const NOTHING = Object.freeze({ kind: "none", id: null });

export function afterRightClick(state, target) {
  if (state.kind !== "none" && (target === null || (state.kind === "one" && state.id === target))) return NOTHING;
  return target === null ? { kind: "all", id: null } : { kind: "one", id: target };
}

export function afterLeftClick(state, target) {
  if (state.kind === "none") return state;
  if (state.kind === "one" && target === state.id) return state;
  return NOTHING;
}
