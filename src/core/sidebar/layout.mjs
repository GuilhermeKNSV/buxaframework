/**
 * Sidebar button layout (M11b; directories R24, R25, R42; board 41 A, lean first version). Pure.
 * layout = { schemaVersion, order: [tabId], hidden: [tabId] }
 * - World layout (GM, "Save for everyone"): the default order, and buttons hidden for everyone (players cannot show
 *   them again, R25).
 * - Personal layout: overrides the world order and can hide more buttons; never shows a world-hidden one (players).
 * Unknown ids are ignored; tabs missing from a stored order keep their native place after the known ones.
 */
export const LAYOUT_VERSION = 1;
export const emptyLayout = () => ({ schemaVersion: LAYOUT_VERSION, order: [], hidden: [] });

const ids = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(x)))] : []);

/** A stored layout, or the empty one (ADR 0001: never misread). */
export function readLayout(v) {
  if (!v || typeof v !== "object" || v.schemaVersion !== LAYOUT_VERSION) return emptyLayout();
  return { schemaVersion: LAYOUT_VERSION, order: ids(v.order).slice(0, 60), hidden: ids(v.hidden).slice(0, 60) };
}

/** Order the native tabs by a stored order; tabs it does not know keep their native place after the known ones. */
export function orderTabs(tabs, order) {
  const known = order.filter((id) => tabs.includes(id));
  return [...known, ...tabs.filter((id) => !known.includes(id))];
}

/**
 * What this user sees. tabs: native tab ids in native order · world, personal: layouts · isGM.
 * → { order: [tabId], hidden: Set, locked: Set (hidden by the GM for everyone; players cannot show them) }
 */
export function effectiveLayout(tabs, world, personal, isGM) {
  const w = readLayout(world);
  const p = readLayout(personal);
  const order = orderTabs(tabs, p.order.length ? p.order : w.order);
  const locked = new Set(isGM ? [] : w.hidden.filter((id) => tabs.includes(id)));
  const hidden = new Set([...(p.order.length || p.hidden.length ? p.hidden : w.hidden), ...locked].filter((id) => tabs.includes(id)));
  return { order, hidden, locked };
}

/** Move one tab to a new index (drag) or by a step (ArrowUp / ArrowDown, R42). */
export function moveTab(order, id, to) {
  const from = order.indexOf(id);
  if (from < 0) return order;
  const rest = order.filter((x) => x !== id);
  rest.splice(Math.max(0, Math.min(rest.length, to)), 0, id);
  return rest;
}
export const stepTab = (order, id, dir) => moveTab(order, id, order.indexOf(id) + dir);

/** The layout to store from an edit session. */
export const layoutOf = (order, hidden) => ({ schemaVersion: LAYOUT_VERSION, order: [...order], hidden: [...hidden] });
