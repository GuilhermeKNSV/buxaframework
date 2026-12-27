import { mapFlag, readMapFlag } from "./build.mjs";
import { wallKind } from "./parse.mjs";

/**
 * Walls and lights of one floor in the editor. Pure: source data and an edit in, { steps, back } out (see levels.mjs). What
 * "back" remembers is copied: Foundry changes a scene's source in place.
 */
export const DOCS = Object.freeze({ walls: "Wall", lights: "AmbientLight", regions: "Region" });
const LOOK = ["move", "light", "sight", "sound", "door", "ds", "dir"];
const copy = (v) => structuredClone(v);
const step = (ops) => [{ ops: ops.filter((o) => (o.data ?? o.updates ?? o.ids).length) }];
const on = (d, level) => !d.levels?.length || d.levels.includes(level);

/** What the wall engine and the canvas work with. The closed edge of a small map in a big scene is left alone. */
export const wallsOf = (source, level) => (source.walls ?? []).filter((w) => on(w, level) && readMapFlag(w)?.kind !== "edge")
  .map((w) => ({ id: w._id, c: [...w.c], kind: wallKind(w), ...Object.fromEntries(LOOK.map((k) => [k, w[k]])) }));
export const lightsOf = (source, level) => (source.lights ?? []).filter((l) => on(l, level))
  .map((l) => ({ id: l._id, x: l.x, y: l.y, hidden: l.hidden, config: l.config }));

/** An edit of the wall engine. New pieces keep the floors of the wall they were cut from (`from`: its id). */
export function planWalls(source, edit, { newId, mapId, level, from = null }) {
  const of = new Map((source.walls ?? []).map((w) => [w._id, w]));
  const levels = of.get(from)?.levels ?? [level];
  const data = edit.create.map(({ kind, c, ...look }) => ({ _id: newId(), c: [...c], levels: [...levels], ...look, flags: mapFlag(kind, { mapId, levelId: level, source: "hand" }) }));
  const gone = edit.remove.map((id) => copy(of.get(id)));
  return {
    ids: data.map((d) => d._id),
    steps: step([{ action: "delete", documentName: "Wall", ids: [...edit.remove] }, { action: "update", documentName: "Wall", updates: edit.update.map((u) => ({ _id: u.id, c: [...u.c] })) }, { action: "create", documentName: "Wall", data }]),
    back: step([{ action: "delete", documentName: "Wall", ids: data.map((d) => d._id) }, { action: "update", documentName: "Wall", updates: edit.update.map((u) => ({ _id: u.id, c: [...of.get(u.id).c] })) }, { action: "create", documentName: "Wall", data: gone }])
  };
}

/** changes: { walls: [{ _id, ... }], lights: [...] }. Only first-level fields. */
export function planUpdate(source, changes) {
  const go = [], back = [];
  for (const [name, documentName] of Object.entries(DOCS)) {
    const list = changes[name] ?? [];
    const of = new Map((source[name] ?? []).map((d) => [d._id, d]));
    go.push({ action: "update", documentName, updates: copy(list) });
    back.push({ action: "update", documentName, updates: list.map((u) => Object.fromEntries(Object.keys(u).map((k) => [k, copy(of.get(u._id)[k])]))) });
  }
  return { steps: step(go), back: step(back) };
}

export function planRemove(source, gone) {
  const go = [], back = [];
  for (const [name, documentName] of Object.entries(DOCS)) {
    const ids = [...(gone[name] ?? [])];
    go.push({ action: "delete", documentName, ids });
    back.push({ action: "create", documentName, data: (source[name] ?? []).filter((d) => ids.includes(d._id)).map(copy) });
  }
  return { steps: step(go), back: step(back) };
}

/** Light presets: feet of bright and dim light, colour and movement. */
const fire = (type, bright, dim, color, speed, intensity) => ({ bright, dim, color, alpha: 0.4, animation: { type, speed, intensity } });
export const LIGHTS = Object.freeze({
  candle: fire("flame", 5, 10, "#ffb765", 2, 2),
  torch: fire("torch", 20, 40, "#ff9d45", 3, 4),
  lantern: fire("torch", 30, 60, "#ffc67a", 1, 1),
  campfire: fire("flame", 25, 50, "#ff7a2e", 4, 6),
  sunlight: { bright: 30, dim: 60, color: "#fff0cf", alpha: 0.25, animation: { type: null } },
  moonlight: { bright: 0, dim: 40, color: "#8fb2ff", alpha: 0.35, animation: { type: null } },
  arcane: { bright: 10, dim: 25, color: "#6f7dff", alpha: 0.5, animation: { type: "pulse", speed: 2, intensity: 4 } }
});
/** The preset a light still is, by its colour and movement; sizes may differ. */
export const presetOf = (config) => Object.keys(LIGHTS).find((k) => LIGHTS[k].color === String(config.color ?? "").toLowerCase() && (LIGHTS[k].animation.type ?? null) === (config.animation?.type ?? null)) ?? null;

export function planLight({ x, y, preset, scale = 1, elevation }, { newId, mapId, level }) {
  const p = LIGHTS[preset], id = newId();
  const data = { _id: id, x: Math.round(x), y: Math.round(y), elevation, levels: [level], walls: true, vision: false, config: { ...copy(p), bright: Math.round(p.bright * scale), dim: Math.round(p.dim * scale) }, flags: mapFlag("light", { mapId, levelId: level, source: "hand" }) };
  return { ids: [id], steps: step([{ action: "create", documentName: "AmbientLight", data: [data] }]), back: step([{ action: "delete", documentName: "AmbientLight", ids: [id] }]) };
}
