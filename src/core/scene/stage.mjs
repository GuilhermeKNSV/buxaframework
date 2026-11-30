import { isPlainObject } from "../deep.mjs";

/**
 * Roleplay stage (board 103, owner 2026-11-30): visual-novel scenes inside a roleplay zone. Pure.
 *
 * Region flag `stage` = { schemaVersion, hideUi (players: the stage covers Foundry's interface, default on), open: { style, dur }, change: { style, dur }, enter: { dur, stagger },
 *   scenes: [{ id, name, bg: { mode: "map" | "image", img, dim }, change: { style, dur } | null, els: [element] }] }
 * element = { id, kind: "actor" | "image", actor (uuid, actors only), img ("" = the actor's own picture), name,
 *   showName, x (centre, % of stage width), y (bottom edge, % up from the bottom), h (% of stage height), flip, hidden,
 *   enter: "left" | "bottom" | "right" | "none" }. Array order is layer order: the last one is in front.
 *
 * Region flag `stageLive` = { schemaVersion, on, scene (id), seq, dir (1 | -1), hidden, voice, lit (element id | null),
 *   off: [element ids hidden live] }. Only the GM writes either flag; every client draws from them, so a player who
 *   reloads sees the current scene. Nothing here touches tokens or the map.
 */
export const STAGE_VERSION = 1;
export const STAGE_STYLES = Object.freeze(["fade", "crossfade", "slide", "none"]);
export const ENTER_FROM = Object.freeze(["left", "bottom", "right", "none"]);
export const BG_MODES = Object.freeze(["map", "image"]);
export const STAGE_LIMITS = Object.freeze({ scenes: 30, els: 24, name: 60, dur: [0, 5], dim: [0, 90], h: [5, 400], xy: [-300, 200] });

const clamp = (n, [lo, hi], d) => (Number.isFinite(Number(n)) ? Math.min(hi, Math.max(lo, Number(n))) : d);
const text = (v, max = STAGE_LIMITS.name) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const ID = /^[A-Za-z0-9_-]{1,24}$/;
/** A picture path: a Foundry data path or an https link; nothing that could run. */
const pic = (p) => (typeof p === "string" && p.length <= 500 && !/[<>"]|^\s|^(javascript|data):/i.test(p) ? p.trim() : "");
const one = (v, list, d) => (list.includes(v) ? v : d);

export const newId = (rand = Math.random) => Array.from({ length: 10 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(rand() * 36)]).join("");

function readMove(m, dStyle, dDur) {
  const o = isPlainObject(m) ? m : {};
  return { style: one(o.style, STAGE_STYLES, dStyle), dur: clamp(o.dur, STAGE_LIMITS.dur, dDur) };
}

function readEl(e) {
  if (!isPlainObject(e) || !ID.test(e.id ?? "") || !["actor", "image"].includes(e.kind)) return null;
  const actor = e.kind === "actor" && typeof e.actor === "string" && e.actor.length <= 200 ? e.actor : null;
  if (e.kind === "actor" && !actor) return null;
  const img = pic(e.img);
  if (e.kind === "image" && !img) return null;
  return {
    id: e.id, kind: e.kind, actor, img, name: text(e.name), showName: e.kind === "actor" ? e.showName !== false : e.showName === true,
    x: clamp(e.x, STAGE_LIMITS.xy, 50), y: clamp(e.y, STAGE_LIMITS.xy, 0), h: clamp(e.h, STAGE_LIMITS.h, 60),
    flip: e.flip === true, hidden: e.hidden === true, enter: one(e.enter, ENTER_FROM, e.kind === "actor" ? "bottom" : "none")
  };
}

function readScene(s, i) {
  if (!isPlainObject(s) || !ID.test(s.id ?? "")) return null;
  const bg = isPlainObject(s.bg) ? s.bg : {};
  const seen = new Set();
  const els = (Array.isArray(s.els) ? s.els : []).map(readEl).filter((e) => e && !seen.has(e.id) && seen.add(e.id)).slice(0, STAGE_LIMITS.els);
  return {
    id: s.id, name: text(s.name) || `Scene ${i + 1}`,
    bg: { mode: one(bg.mode, BG_MODES, "map"), img: pic(bg.img), dim: clamp(bg.dim, STAGE_LIMITS.dim, 35) },
    change: isPlainObject(s.change) ? readMove(s.change, "crossfade", 0.6) : null,
    els
  };
}

/** The `stage` flag, read safely (no flag or an unknown version: no scenes, the defaults). */
export function readStage(flag) {
  const f = isPlainObject(flag) && flag.schemaVersion === STAGE_VERSION ? flag : {};
  const seen = new Set();
  const scenes = (Array.isArray(f.scenes) ? f.scenes : []).map(readScene).filter((s) => s && !seen.has(s.id) && seen.add(s.id)).slice(0, STAGE_LIMITS.scenes);
  const enter = isPlainObject(f.enter) ? f.enter : {};
  return {
    schemaVersion: STAGE_VERSION, scenes, hideUi: f.hideUi !== false,
    open: readMove(f.open, "fade", 0.8), change: readMove(f.change, "crossfade", 0.6),
    enter: { dur: clamp(enter.dur, STAGE_LIMITS.dur, 0.7), stagger: clamp(enter.stagger, [0, 2], 0.15) }
  };
}

// ── Editing (each returns the next stage; the editor saves it when the GM clicks Save) ─────────
const withScenes = (st, scenes) => ({ ...st, scenes });
const mapScene = (st, id, fn) => withScenes(st, st.scenes.map((s) => (s.id === id ? fn(s) : s)));

export function addScene(st, name, id = newId()) {
  if (st.scenes.length >= STAGE_LIMITS.scenes) return st;
  return withScenes(st, [...st.scenes, readScene({ id, name: text(name) || `Scene ${st.scenes.length + 1}`, els: [] }, st.scenes.length)]);
}
export const renameScene = (st, id, name) => mapScene(st, id, (s) => ({ ...s, name: text(name) || s.name }));
export function moveScene(st, id, delta) {
  const i = st.scenes.findIndex((s) => s.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= st.scenes.length) return st;
  const scenes = [...st.scenes];
  [scenes[i], scenes[j]] = [scenes[j], scenes[i]];
  return withScenes(st, scenes);
}
export function duplicateScene(st, id, ids = () => newId()) {
  const i = st.scenes.findIndex((s) => s.id === id);
  if (i < 0 || st.scenes.length >= STAGE_LIMITS.scenes) return st;
  const src = st.scenes[i];
  const copy = { ...structuredClone(src), id: ids(), name: text(`${src.name} (2)`), els: src.els.map((e) => ({ ...e, id: ids() })) };
  return withScenes(st, [...st.scenes.slice(0, i + 1), copy, ...st.scenes.slice(i + 1)]);
}
export const removeScene = (st, id) => withScenes(st, st.scenes.filter((s) => s.id !== id));
export const editScene = (st, id, patch) => mapScene(st, id, (s) => readScene({ ...s, ...patch, bg: { ...s.bg, ...(patch.bg ?? {}) } }, 0));

/**
 * Places an actor or an image. An actor can be placed once per scene: Voice priority lights one character, and two
 * copies of the same actor would make "who is speaking" unclear. → { stage, id } or { error: "duplicate" | "full" }
 */
export function addElement(st, sceneId, el, id = newId()) {
  const s = st.scenes.find((x) => x.id === sceneId);
  if (!s) return { error: "no-scene" };
  if (s.els.length >= STAGE_LIMITS.els) return { error: "full" };
  if (el.kind === "actor" && s.els.some((e) => e.kind === "actor" && e.actor === el.actor)) return { error: "duplicate" };
  const made = readEl({ x: 50, y: 0, h: el.kind === "actor" ? 70 : 30, ...el, id });
  if (!made) return { error: "bad" };
  return { stage: mapScene(st, sceneId, (x) => ({ ...x, els: [...x.els, made] })), id };
}
export const editElement = (st, sceneId, id, patch) => mapScene(st, sceneId, (s) => ({ ...s, els: s.els.map((e) => (e.id === id ? readEl({ ...e, ...patch, id, kind: e.kind, actor: e.actor }) ?? e : e)) }));
export const removeElement = (st, sceneId, id) => mapScene(st, sceneId, (s) => ({ ...s, els: s.els.filter((e) => e.id !== id) }));
/** delta +1 = one layer to the front, -1 = one to the back. */
export function moveLayer(st, sceneId, id, delta) {
  return mapScene(st, sceneId, (s) => {
    const i = s.els.findIndex((e) => e.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= s.els.length) return s;
    const els = [...s.els];
    [els[i], els[j]] = [els[j], els[i]];
    return { ...s, els };
  });
}

/** The scene change a move to `sceneId` plays: the scene's own, else the zone's. */
export const changeOf = (st, sceneId) => st.scenes.find((s) => s.id === sceneId)?.change ?? st.change;

// ── Live state ────────────────────────────────────────────────────────────────────────────────
export function readLive(flag, st) {
  const f = isPlainObject(flag) && flag.schemaVersion === STAGE_VERSION ? flag : {};
  const scene = st.scenes.find((s) => s.id === f.scene) ? f.scene : st.scenes[0]?.id ?? null;
  const ids = new Set(st.scenes.find((s) => s.id === scene)?.els.map((e) => e.id) ?? []);
  return {
    schemaVersion: STAGE_VERSION, on: f.on === true && scene !== null, scene, seq: Number.isInteger(f.seq) ? f.seq : 0,
    dir: f.dir === -1 ? -1 : 1, hidden: f.hidden === true, voice: f.voice === true,
    lit: ids.has(f.lit) ? f.lit : null, off: (Array.isArray(f.off) ? f.off : []).filter((x) => ids.has(x))
  };
}

const bump = (lv, patch) => ({ ...lv, ...patch, seq: lv.seq + 1 });
/** Start on the first scene (or `sceneId`). */
export const liveStart = (lv, st, sceneId = null) => (st.scenes.length ? bump(lv, { on: true, scene: sceneId && st.scenes.some((s) => s.id === sceneId) ? sceneId : st.scenes[0].id, dir: 1, hidden: false, lit: null, off: [] }) : lv);
export const liveStop = (lv) => ({ ...lv, on: false, hidden: false, lit: null, off: [] });
/** Go to a scene by id; the direction follows the scene order (so Slide goes the right way back and forth). */
export function liveGo(lv, st, sceneId) {
  const to = st.scenes.findIndex((s) => s.id === sceneId);
  const from = st.scenes.findIndex((s) => s.id === lv.scene);
  if (to < 0 || to === from) return lv;
  return bump(lv, { scene: sceneId, dir: to < from ? -1 : 1, lit: null, off: [] });
}
/** Next / previous scene (stays put at either end). */
export function liveStep(lv, st, delta) {
  const i = st.scenes.findIndex((s) => s.id === lv.scene);
  const next = st.scenes[i + delta];
  return next ? liveGo(lv, st, next.id) : lv;
}
export const liveHide = (lv, hidden) => ({ ...lv, hidden });
export const liveVoice = (lv, voice) => ({ ...lv, voice, lit: null });
/** Voice priority: light this character; lighting the lit one again turns the light off. */
export const liveLight = (lv, id) => ({ ...lv, lit: lv.lit === id ? null : id });
/** Hide or show one character live (the saved scene keeps it). */
export const liveToggleEl = (lv, id) => ({ ...lv, off: lv.off.includes(id) ? lv.off.filter((x) => x !== id) : [...lv.off, id] });

/** The picture of an actor on the stage: the element's own, else its showcase, full body, then token. */
export const actorPicture = (el, { showcase = "", art = "", token = "" } = {}) => el.img || showcase || art || token || "";
