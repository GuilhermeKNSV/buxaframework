/**
 * One list of places an item can be let go, for every kind of item drag (owner 2026-12-27: from any inventory to anywhere,
 * just by dragging). A sheet's inventory, a bag's window and an item on the map ask portAt(element); a new place adds itself
 * with addItemPort and works with all of them at once.
 *
 * port(element) → null | { el, actor }                 it lands on that actor (a name in a list, a row on the screen)
 *                      | { el, put(item, { x, y }) }   it goes where the port says; item is on a character by then
 */
const ports = [];
let lit = null;

export function addItemPort(fn) { ports.push(fn); return () => ports.splice(ports.indexOf(fn), 1); }
export function portAt(el) {
  if (!el?.closest) return null;
  for (const p of ports) { const got = p(el); if (got) return got; }
  return null;
}
/** Shows where a held item would land; null: nowhere. */
export const lightPort = (el) => lightUp(el ? portAt(el)?.el ?? null : null);
export function lightUp(next) {
  if (next === lit) return;
  lit?.classList.remove("is-item-over");
  next?.classList.add("is-item-over");
  lit = next;
}

/** Runs fn, then says which item of the actor grew, with how much it holds: { id } | null. */
export async function arrivedIn(actor, fn) {
  const count = () => new Map((actor.items?.contents ?? []).map((i) => [i.id, i.system?.quantity ?? 1]));
  const before = count();
  const res = await fn();
  let id = null;
  for (const [k, n] of count()) if (n > (before.get(k) ?? 0)) id = k;
  return { res, id };
}
