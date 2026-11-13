/**
 * Check a scene's ground items (spec scene-items R59; GM drawer → Scene). Pure.
 * loot: the flag as stored · rect: the scene's playable rectangle { x, y, width, height } · gridSize
 * → { total, problems: [{ id, name, kind }] } kinds: damaged | outside | no-image | empty | stacked
 */
import { readLoot } from "./records.mjs";

export function diagnoseLoot(stored, rect, gridSize) {
  const { loot, problem } = readLoot(stored);
  if (problem === "malformed") return { total: 0, problems: [{ id: null, name: "", kind: "damaged" }] };
  const out = [];
  const items = Object.values(loot.items);
  const at = new Map();
  for (const r of items) {
    const name = r.name || "?";
    const cx = r.x + r.size / 2;
    const cy = r.y + r.size / 2;
    if (rect && (cx < rect.x || cy < rect.y || cx > rect.x + rect.width || cy > rect.y + rect.height)) out.push({ id: r.id, name, kind: "outside" });
    if (!r.img && !r.data?.flags?.buxaframework?.item?.scene?.img) out.push({ id: r.id, name, kind: "no-image" });
    if (!(r.quantity > 0)) out.push({ id: r.id, name, kind: "empty" });
    // Several items on exactly the same spot are hard to tell apart (and to click).
    const key = `${Math.round(cx / (gridSize / 4))},${Math.round(cy / (gridSize / 4))}`;
    at.set(key, [...(at.get(key) ?? []), r]);
  }
  for (const group of at.values()) if (group.length > 1) for (const r of group) out.push({ id: r.id, name: r.name || "?", kind: "stacked" });
  return { total: items.length, problems: out };
}
