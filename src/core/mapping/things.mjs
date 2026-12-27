import { boxCorners, drawnBox, floorOf, inBox, isStorage, turned } from "../loot/floor.mjs";

/**
 * What stands on a floor: tokens and ground items, seen alike by the map editor (plan decisions 18 and 19). Pure.
 * thing: { id, type: "token" | "item", name, img, x, y (its middle), w, h (map pixels), rot, scale (squares | %), hidden?, pinned?, storage? }
 * A plan's item steps are { loot: { create?, update?, remove?, box } }: `box` keeps what the edit made and took, for its undo.
 */
const SQUARES = [0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 16, 20], PCT = 5, TURN = 5;
const copy = (v) => structuredClone(v);

export function thingsOf(source, level) {
  const size = source.grid.size, levels = new Set((source.levels ?? []).map((l) => l._id)), out = [];
  for (const [id, r] of Object.entries(source.flags?.buxaframework?.loot?.items ?? {})) {
    const at = floorOf(r, levels);
    if (at && at !== level) continue;
    const b = drawnBox(r), item = r.data?.flags?.buxaframework?.item;
    out.push({ id, type: "item", name: r.name, img: item?.scene?.img || r.img, x: b.x, y: b.y, w: b.w, h: b.h, rot: b.rot, scale: item?.scene?.scale ?? 100, own: r.x + r.size / 2 - b.x, down: r.y + r.size / 2 - b.y, pinned: r.pinned === true, storage: isStorage(r.data), fixedLook: !item });
  }
  for (const t of source.tokens ?? []) {
    if (t.level !== level) continue;
    const w = t.width * size, h = t.height * size;
    out.push({ id: t._id, type: "token", name: t.name, img: t.texture?.src, x: t.x + w / 2, y: t.y + h / 2, w, h, rot: t.lockRotation ? 0 : turned(t.rotation ?? 0), scale: Math.max(t.width, t.height), hidden: t.hidden === true });
  }
  return out;
}
export const outlineOfThing = (t) => boxCorners(t);
/** The one on top under a point: tokens stand on items, and what came last lies on what came first. */
export const thingAt = (things, p) => things.findLast((t) => inBox(t, p)) ?? null;

/** The next size up or down: squares for a token, % for an item. */
export function sized(t, dir) {
  if (t.fixedLook) return t;
  const scale = t.type === "token" ? (dir > 0 ? SQUARES.find((s) => s > t.scale + 0.01) : SQUARES.findLast((s) => s < t.scale - 0.01)) ?? t.scale : Math.max(20, Math.min(400, Math.round(t.scale / PCT) * PCT + dir * PCT));
  return { ...t, scale, w: (t.w * scale) / t.scale, h: (t.h * scale) / t.scale };
}
export const spun = (t, dir) => (t.fixedLook ? t : { ...t, rot: turned(Math.round(t.rot / TURN) * TURN + dir * TURN) });

/** next: things as they should be (from thingsOf, changed) → the plan that makes them so. */
export function planThings(source, next) {
  const size = source.grid.size, now = new Map(), tokens = new Map((source.tokens ?? []).map((t) => [t._id, t])), items = source.flags?.buxaframework?.loot?.items ?? {};
  for (const l of source.levels ?? []) for (const t of thingsOf(source, l._id)) now.set(t.type + t.id, t);
  const go = [], back = [], lootGo = [], lootBack = [];
  for (const t of next) {
    const was = now.get(t.type + t.id);
    if (!was) continue;
    if (t.type === "item") {
      const change = {}, old = {};
      if (Math.round(t.x) !== Math.round(was.x) || Math.round(t.y) !== Math.round(was.y)) { Object.assign(change, { x: Math.round(t.x + was.own), y: Math.round(t.y + was.down) }); Object.assign(old, { x: was.x + was.own, y: was.y + was.down }); }
      for (const k of ["scale", "rot", "pinned"]) if (t[k] !== was[k]) { change[k] = t[k]; old[k] = was[k]; }
      if (!Object.keys(change).length || !items[t.id]) continue;
      lootGo.push({ id: t.id, ...change });
      lootBack.push({ id: t.id, ...old });
      continue;
    }
    const d = tokens.get(t.id), k = t.scale / was.scale, u = {};
    if (k !== 1) Object.assign(u, { width: d.width * k, height: d.height * k });
    const x = Math.round(t.x - ((u.width ?? d.width) * size) / 2), y = Math.round(t.y - ((u.height ?? d.height) * size) / 2);
    if (x !== Math.round(d.x) || y !== Math.round(d.y)) Object.assign(u, { x, y });
    // A token whose picture never turns is let loose only when it is turned by hand here.
    if (t.rot !== was.rot) { u.rotation = (t.rot + 360) % 360; if (d.lockRotation) u.lockRotation = false; }
    if (t.hidden !== was.hidden) u.hidden = t.hidden;
    if (!Object.keys(u).length) continue;
    go.push({ _id: t.id, ...u });
    back.push({ _id: t.id, ...Object.fromEntries(Object.keys(u).map((key) => [key, copy(d[key])])), ...("x" in u ? { level: d.level, elevation: d.elevation } : {}) });
  }
  const steps = (updates, loot) => [...(updates.length ? [{ ops: [{ action: "update", documentName: "Token", updates }] }] : []), ...(loot.length ? [{ loot: { update: loot } }] : [])];
  return { steps: steps(go, lootGo), back: steps(back, lootBack) };
}

export function planEraseThings(source, things) {
  const ids = (type) => things.filter((t) => t.type === type).map((t) => t.id), tokens = ids("token"), items = ids("item"), box = {};
  const data = copy((source.tokens ?? []).filter((t) => tokens.includes(t._id)));
  return {
    steps: [...(tokens.length ? [{ ops: [{ action: "delete", documentName: "Token", ids: tokens }] }] : []), ...(items.length ? [{ loot: { remove: items, box } }] : [])],
    back: [...(tokens.length ? [{ ops: [{ action: "create", documentName: "Token", data }] }] : []), ...(items.length ? [{ loot: { create: items.map((id) => ({ id })), box } }] : [])]
  };
}
export function planToken(data) {
  return { ids: [data._id], steps: [{ ops: [{ action: "create", documentName: "Token", data: [data] }] }], back: [{ ops: [{ action: "delete", documentName: "Token", ids: [data._id] }] }] };
}
/** make: { id, itemUuid, x, y, level, pinned, scale, rot }. Its undo leaves it when players have changed what is inside. */
export function planItem(make) {
  const box = {};
  return { ids: [make.id], steps: [{ loot: { create: [make], box } }], back: [{ loot: { remove: [make.id], box, own: true } }] };
}
