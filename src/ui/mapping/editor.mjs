import { planDeleteMap, planRenameMap } from "../../core/mapping/atlas.mjs";
import { planChanged, planOldStairs } from "../../core/mapping/areas.mjs";
import { readMapFlag } from "../../core/mapping/build.mjs";
import { lying } from "../../core/mapping/trapdoors.mjs";
import { createHistory } from "../../core/mapping/history.mjs";
import { levelsOf, planAddLevel, planDeleteLevel } from "../../core/mapping/levels.mjs";
import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { onEscape } from "../base/escape-stack.mjs";
import { floatAsk, floatPick } from "../base/float-ask.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { notices } from "../base/notices.mjs";
import { createMapCard } from "./card.mjs";
import { createPlacePanel } from "./place-panel.mjs";
import { createZoomOut } from "./zoom.mjs";
import { createSlabs } from "./slabs.mjs";
import { createMapTools, TOOLS } from "./tools.mjs";

/**
 * Buxa Mapping's editor (board 135 B): a thin layer over the scene itself, never a second drawing of it. The tower of floors on
 * the left, the map's settings on top. While it is open Foundry's own panels step aside.
 * deps: { env, edit (services/map-edit), atlas (services/map-atlas), start(o) (its first window), traps (services/map-traps), board (integrations/map-board), zones() (the Zones page) }
 */
const WATCH = ["Level", "Tile"], OBJECTS = ["Wall", "AmbientLight", "Region", "Token"], DOES = ["create", "update", "delete"];
const TONES = ["wall", "door", "window", "light", "guide", "on"];
export function createMapEditor({ env, edit, atlas, start, traps, board, zones }) {
  const L = (k) => env.game.i18n.localize(`BUXA.Mapping.Edit.${k}`);
  const F = (k, d) => env.game.i18n.format(`BUXA.Mapping.Edit.${k}`, d);
  let cur = null; // { scene, mapId, root, main, off: [fn], slabs, history, tools, card, floor }

  const map = () => { const all = edit.read(cur.scene); return all.find((m) => m.id === cur.mapId) ?? all[0]; };
  const names = { floor: (n) => F("Floor", { n }), under: (n) => (n > 1 ? F("UnderN", { n }) : L("Under")) };
  const fail = (error) => { if (error?.message === "tokens-there") { notices.warn(F("MapTokensThere", error)); return; } console.error("Buxa | map editor", error); notices.warn(L("Failed")); };

  function context() {
    const { scene } = cur, m = map(), levels = levelsOf(scene._source, m), s = scene._source;
    return {
      scene: scene.name, maps: edit.read(scene).map((x) => ({ id: x.id, name: x.name, on: x.id === m.id })),
      levels: levels.map((l) => ({ id: l.id, name: l.name, on: l.id === env.canvas.level?.id })).reverse(),
      dark: s.environment.darknessLevel, grid: s.grid.type !== 0, size: s.grid.size, vision: s.tokenVision,
      fog: [[1, "FogEach"], [2, "FogShared"], [0, "FogOff"]].map(([id, k]) => ({ id, label: L(k), on: s.fog.mode === id })),
      color: levels.find((l) => l.role === "ground")?.source.background.color ?? "#000000",
      undo: cur.history.canUndo, redo: cur.history.canRedo,
      tools: TOOLS.map((t, i) => ({ ...t, key: t.key ?? (i + 1) % 10, label: L(`Tool.${t.id}`), on: cur.tools.tool === t.id }))
    };
  }

  let drawing = 0;
  async function draw() {
    if (!cur) return;
    // Never pulls a slider or an open colour picker out from under the pointer.
    if (cur.root.querySelector("input[type=range]:active") || env.document.querySelector("[data-bxf-colpick]")) { soon(200); return; }
    const mine = cur, run = (drawing += 1);
    const html = await env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/mapping/editor.hbs`, { e: context() });
    if (cur !== mine || run !== drawing) return;
    const held = env.document.activeElement?.closest?.(".bxf-med") ? env.document.activeElement.dataset.keep : null;
    const LISTS = [".bxf-med__maplist", ".bxf-med__floors"], tops = LISTS.map((q) => mine.root.querySelector(q)?.scrollTop ?? 0);
    mine.main.innerHTML = html;
    const slabs = mine.slabs.update(mine.scene, map());
    for (const b of mine.root.querySelectorAll("[data-level] .bxf-med__slab")) b.append(slabs.get(b.closest("[data-level]").dataset.level));
    LISTS.forEach((q, i) => { mine.root.querySelector(q).scrollTop = tops[i]; });
    if (held) mine.root.querySelector(`[data-keep="${held}"]`)?.focus();
  }
  /** What an edit of walls or lights changes here: two buttons and the small picture of a hand-made floor. */
  function touched() {
    if (!cur) return;
    for (const [k, can] of [["undo", cur.history.canUndo], ["redo", cur.history.canRedo]]) { const b = cur.main.querySelector(`[data-act=${k}]`); if (b) b.disabled = !can; }
  }
  let calm = null;
  function objects() {
    env.clearTimeout(calm);
    calm = env.setTimeout(() => { if (!cur || env.canvas.loading) return; cur.tools.refresh(); cur.slabs.update(cur.scene, map()); }, 40);
  }
  let wait = null;
  const soon = (ms = 60) => { env.clearTimeout(wait); wait = env.setTimeout(draw, ms); };

  /** Foundry ignores a view while it draws, so this waits its turn; the last floor asked for wins. */
  let want = null;
  const far = createZoomOut({ env });
  let asked = null;
  async function goto(levelId) {
    if (!levelId) return;
    want = levelId;
    const mine = cur, end = Date.now() + 8000;
    while (cur === mine && want === levelId && Date.now() < end && (env.canvas.loading || env.canvas.level?.id !== levelId)) {
      if (!env.canvas.loading) await mine.scene.view({ level: levelId });
      if (env.canvas.loading || env.canvas.level?.id !== levelId) await new Promise((done) => env.setTimeout(done, 30));
    }
  }

  /** Runs an edit and remembers how to take it back. */
  async function commit(wanted) {
    const { scene, history } = cur, plan = await traps.fitted(scene, wanted);
    const leave = (steps) => { const gone = steps.flatMap((s) => s.ops ?? []).filter((o) => o.action === "delete" && o.documentName === "Level").flatMap((o) => o.ids); return gone.includes(env.canvas.level?.id) ? goto([map(), ...edit.read(scene)].find((m) => !gone.includes(m.ground))?.ground) : null; };
    const go = async (steps) => { await leave(steps); await edit.run(scene, steps); };
    await go(plan.steps);
    history.push({ undo: () => go(plan.back), redo: () => go(plan.steps) });
  }

  // Areas ---------------------------------------------------------------------------------------------------------------
  const mapsNow = () => edit.read(cur.scene);
  /** Every floor a stair or fall can lead to; with several maps in the scene, by map. */
  function places() {
    const all = mapsNow(), here = map().id;
    return [...all].sort((a, b) => (b.id === here) - (a.id === here)).flatMap((m) => levelsOf(cur.scene._source, m).reverse().map((l) => ({ id: l.id, bottom: l.bottom, label: m.id === here ? l.name : `${m.name} · ${l.name}` })));
  }
  function tag(a) {
    if (a.kind === "trapdoor") return L(a.open ? "Opened" : "Closed");
    if (a.kind !== "stairs" && a.kind !== "fall") return a.name;
    const list = places(), to = a.kind === "stairs" ? a.other?.level : a.zone.level, at = list.find((p) => p.id === to), here = list.find((p) => p.id === env.canvas.level?.id);
    if (!at) return a.kind === "fall" ? "↓" : L("Nowhere");
    return `${at.bottom > (here?.bottom ?? 0) ? "↑" : "↓"} ${at.label}`;
  }
  const kindName = (kind) => kind === "trapdoor" ? L("Tool.trap") : `${env.game.i18n.localize(`BUXA.Area.Kind.${kind}`)} ${cur.scene.regions.filter((r) => zones()?.kindOf(r) === kind).length + 1}`;
  /** To the other end of stairs: that floor, with the end picked, and the camera on it when it is somewhere else. */
  async function gotoEnd(level, id) {
    await goto(level);
    const mine = cur, r = mine?.scene.regions.get(id);
    if (!r || env.canvas.level?.id !== level) return;
    mine.tools.set("select");
    mine.tools.pick([id]);
    const b = r.bounds, p = env.canvas.clientCoordinatesFromCanvas({ x: b.x + b.width / 2, y: b.y + b.height / 2 }), w = env.document.defaultView;
    if (p.x < 330 || p.x > w.innerWidth - 330 || p.y < 90 || p.y > w.innerHeight - 100) env.canvas.animatePan({ x: b.x + b.width / 2, y: b.y + b.height / 2, duration: 250 });
  }
  /** What the Zones page writes, as one undo. */
  const outside = (fn) => cur.tools.act(async () => {
    const mine = cur, before = structuredClone(mine.scene._source.regions);
    await fn();
    const plan = planChanged(before, mine.scene._source);
    if (plan) mine.history.push({ undo: () => edit.run(mine.scene, plan.back), redo: () => edit.run(mine.scene, plan.steps) });
    return null;
  });

  /** A setting of the scene, or of the map's levels. */
  async function setting(changes, before) {
    const { scene, history } = cur;
    await edit.setScene(scene, changes);
    history.push({ undo: () => edit.setScene(scene, before), redo: () => edit.setScene(scene, changes) });
  }
  function background(color) {
    const list = levelsOf(cur.scene._source, map());
    const step = (of) => [{ ops: [{ action: "update", documentName: "Level", updates: list.map((l) => ({ _id: l.id, background: { color: of(l) } })) }] }];
    return commit({ steps: step(() => color), back: step((l) => l.source.background.color) });
  }
  const preview = (config) => env.canvas.environment.initialize(config);

  async function addLevel(anchor) {
    const where = await openItemMenu({ anchor, title: L("AddLevel"), entries: [{ key: "top", label: L("AddTop"), icon: "" }, { key: "under", label: L("AddUnder"), icon: "" }] });
    if (!where || !cur) return;
    const plan = planAddLevel(cur.scene._source, map(), where, { newId: () => env.foundry.utils.randomID(), names: { ...names, ceiling: L("Ceiling") } });
    await commit(plan);
    await goto(plan.level);
  }

  async function levelMenu(id, anchor) {
    const m = map(), level = cur.scene.levels.get(id);
    const fixed = id === m.ground || id === m.ceiling;
    const key = await openItemMenu({ anchor, title: level.name, entries: [{ key: "rename", label: L("Rename"), icon: "" }, fixed ? null : { key: "delete", label: L("Delete"), icon: "", danger: true }] });
    if (!cur || !key) return;
    if (key === "rename") {
      const was = level.name;
      const step = (name) => [{ ops: [{ action: "update", documentName: "Level", updates: [{ _id: id, name }] }] }];
      floatAsk({ env, at: anchor.getBoundingClientRect(), title: L("Rename"), value: was, save: L("Save"), close: L("Close"), max: 40, done: (name) => { if (cur && name && name !== was) commit({ steps: step(name), back: step(was) }).catch(fail); } });
      return;
    }
    const plan = planDeleteLevel(cur.scene._source, m, id);
    if (plan.stop === "tokens") { notices.warn(F("TokensThere", { n: plan.n, name: level.name })); return; }
    if (!plan.stop) await commit(plan);
  }

  // ── The maps of the atlas ────────────────────────────────────────────────────────
  async function showMap(id) {
    if (!cur || id === map().id || !edit.read(cur.scene).some((m) => m.id === id)) return;
    cur.mapId = id;
    await goto(map().ground);
    if (!cur) return;
    frame();
    soon();
  }
  /** plan(): an edit that brings a map in. The scene may be drawn again first, so this takes its turn. */
  let bringing = false;
  async function bring(plan) {
    if (bringing) return;
    bringing = true;
    try {
      const made = await plan();
      if (!cur) return;
      await commit(made);
      await showMap(made.mapId);
    } finally { bringing = false; }
  }
  async function addMap(anchor) {
    const { scene } = cur, others = env.game.scenes.filter((s) => s !== scene).sort((a, b) => a.name.localeCompare(b.name, env.game.i18n.lang));
    const how = await openItemMenu({ anchor, title: L("AddMap"), entries: [{ key: "blank", label: L("MapBlank"), icon: "" }, { key: "file", label: L("MapFile"), icon: "" }, others.length ? { key: "scene", label: L("MapScene"), icon: "" } : null] });
    if (!how || !cur) return;
    if (how !== "scene") { start({ step: how === "blank" ? "blank" : "start", where: "add" }); return; }
    floatPick({
      env, at: anchor.getBoundingClientRect(), title: L("MapScene"), find: L("Search"), close: L("Close"), empty: L("NoneFound"),
      items: others.map((s) => ({ id: s.id, name: s.name, img: s.thumb || undefined, icon: "fa-solid fa-map", sub: s.folder?.name ?? "" })),
      pick: (id) => { const s = env.game.scenes.get(id); if (s && cur) bring(() => atlas.bring(cur.scene, [s])).catch(fail); }
    });
  }
  async function mapMenu(id, anchor) {
    const all = edit.read(cur.scene), m = all.find((x) => x.id === id);
    const key = await openItemMenu({ anchor, title: m.name, entries: [{ key: "rename", label: L("Rename"), icon: "" }, all.length > 1 ? { key: "delete", label: L("Delete"), icon: "", danger: true } : null] });
    if (!cur || !key) return;
    if (key === "rename") {
      floatAsk({ env, at: anchor.getBoundingClientRect(), title: L("Rename"), value: m.name, save: L("Save"), close: L("Close"), max: 80, done: (name) => { if (cur && name && name !== m.name) commit(planRenameMap(m, name)).catch(fail); } });
      return;
    }
    const plan = planDeleteMap(cur.scene._source, m);
    if (plan.stop === "tokens") { notices.warn(F("MapTokensThere", { n: plan.n, name: m.name })); return; }
    if (!plan.stop) await commit(plan);
  }
  /** The camera on the whole map, in the part of the screen the tower and the bar leave free. */
  function frame() {
    const m = map(), d = env.canvas.dimensions, pics = cur.scene._source.tiles.filter((t) => { const f = readMapFlag(t); return f?.kind === "picture" && f.levelId === m.ground; }).map((t) => ({ ...t, ...lying(t) }));
    // The drawn part: a map file can have a wide empty margin.
    const x0 = pics.length ? Math.min(...pics.map((t) => t.x)) : d.sceneX, y0 = pics.length ? Math.min(...pics.map((t) => t.y)) : d.sceneY;
    const W = pics.length ? Math.max(...pics.map((t) => t.x + t.width)) - x0 : m.width, H = pics.length ? Math.max(...pics.map((t) => t.y + t.height)) - y0 : m.height;
    const box = (q) => cur.root.querySelector(q).getBoundingClientRect();
    const left = box(".bxf-med__tower").right, top = box(".bxf-med__bar").bottom, win = env.document.defaultView, w = win.innerWidth - left, low = win.innerHeight - box(".bxf-med__dock").top, h = win.innerHeight - top - low;
    const scale = Math.min(w / W, h / H) * 0.92;
    env.canvas.animatePan({ x: x0 + W / 2 - left / 2 / scale, y: y0 + H / 2 - (top - low) / 2 / scale, scale, duration: 250 });
  }

  const ACT = {
    done: () => close(), map: (el) => showMap(el.dataset.map), addMap: (el) => addMap(el), undo: () => cur.history.undo(), redo: () => cur.history.redo(), addLevel: (el) => addLevel(el),
    level: (el) => goto(el.dataset.level),
    tool: (el) => cur.tools.set(el.dataset.tool),
    fog: (el) => { const mode = Number(el.dataset.value), was = cur.scene._source.fog.mode; return mode === was ? null : setting({ fog: { mode } }, { fog: { mode: was } }); }
  };
  const SET = {
    dark: (el) => { const v = Number(el.value), was = cur.scene._source.environment.darknessLevel; return v === was ? null : setting({ environment: { darknessLevel: v } }, { environment: { darknessLevel: was } }); },
    grid: (el) => setting({ grid: { type: el.checked ? 1 : 0 } }, { grid: { type: cur.scene._source.grid.type } }),
    size: (el) => { const was = cur.scene._source.grid.size, v = Math.min(1000, Math.max(50, Math.round(Number(el.value) || was))); return v === was ? soon() : setting({ grid: { size: v } }, { grid: { size: was } }); },
    vision: (el) => setting({ tokenVision: el.checked }, { tokenVision: !el.checked }),
    color: (el) => background(el.value)
  };
  const LIVE = {
    dark: (el) => preview({ environment: { darknessLevel: Number(el.value) } }),
    color: (el) => preview({ backgroundColor: el.value })
  };

  function wire(root) {
    const act = (fn) => { Promise.resolve().then(fn).catch(fail); };
    root.addEventListener("click", (e) => { const el = e.target.closest("[data-act]"); if (el && !el.disabled) act(() => ACT[el.dataset.act](el)); });
    root.addEventListener("contextmenu", (e) => { e.preventDefault(); const el = e.target.closest("[data-level], [data-map]"); if (el) act(() => (el.dataset.map ? mapMenu(el.dataset.map, el) : levelMenu(el.dataset.level, el))); });
    root.addEventListener("change", (e) => { const fn = SET[e.target.name]; if (fn) act(() => fn(e.target)); });
    let tick = 0;
    root.addEventListener("input", (e) => { const fn = LIVE[e.target.name]; if (!fn) return; env.cancelAnimationFrame(tick); tick = env.requestAnimationFrame(() => cur && fn(e.target)); });
  }

  const typing = (e) => e.target?.closest?.("input:not([type=range], [type=checkbox]), textarea, select, [contenteditable]");
  /** Before Foundry's own keys: its Delete would remove tokens, its numbers would run macros. */
  function keys(e) {
    if (!cur || typing(e) || e.altKey) return;
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (!ctrl && (k === "delete" || k === "backspace")) { stop(); if (!e.repeat) cur.tools.remove(); return; }
    if (!ctrl && k === "enter" && cur.tools.finish()) { stop(); return; }
    if (!ctrl && /^[0-9p]$/.test(k)) { stop(); const t = k === "p" ? TOOLS.find((x) => x.id === "place") : TOOLS[(Number(k) + 9) % 10]; if (t) cur.tools.set(t.id); return; }
    const step = { "[": ["size", -1], "]": ["size", 1], q: ["turn", -1], e: ["turn", 1] }[k];
    if (!ctrl && step) { stop(); cur.tools[step[0]](step[1]); return; }
    if (!ctrl || (k !== "z" && k !== "y")) return;
    stop();
    (k === "y" || e.shiftKey ? cur.history.redo() : cur.history.undo()).catch(fail);
  }

  /** then: { mapId } to show · { blank: { name, width, height } } to add */
  async function open(scene, then = {}) {
    if (!env.game.user?.isGM || !scene) return;
    // Foundry shows one scene at a time: asked while another is still loading, the editor waits its turn. The last one asked for wins.
    asked = scene;
    for (const end = Date.now() + 15000; env.canvas.loading && Date.now() < end;) await new Promise((done) => env.setTimeout(done, 50));
    if (asked !== scene || env.canvas.loading || cur?.scene === scene) { if (cur?.scene === scene) await next(then); return; }
    close();
    const maps = await edit.maps(scene), old = planOldStairs(scene._source, () => env.foundry.utils.randomID());
    if (old) await edit.run(scene, old.steps);
    // A map opened from the list shows whole; one already on screen stays where the GM was looking.
    const fresh = env.canvas.scene !== scene;
    if (fresh) await scene.view();
    const root = env.document.createElement("section");
    root.className = "bxf bxf-med";
    root.setAttribute("aria-label", L("Title"));
    const here = maps.find((m) => m.levels.includes(env.canvas.level?.id)) ?? maps[0];
    cur = { scene, mapId: here.id, root, off: [], slabs: createSlabs({ env }), history: createHistory({ onChange: touched }), main: env.document.createElement("div"), floor: env.canvas.level?.id };
    cur.main.className = "bxf-med__main";
    const aside = env.document.createElement("aside");
    aside.className = "bxf-med__card";
    aside.hidden = true;
    const list = env.document.createElement("aside");
    list.className = "bxf-med__card bxf-med__place";
    list.hidden = true;
    root.append(cur.main, aside, list);
    wire(cur.main);
    env.document.body.append(root);
    const style = env.getComputedStyle(root), colors = Object.fromEntries(TONES.map((k) => [k, Number(env.foundry.utils.Color.from(style.getPropertyValue(`--med-${k}`).trim()))]));
    cur.tools = createMapTools({
      env, board, colors, commit, fail, tag, name: kindName, warn: (k) => notices.warn(L(k)), scene: () => scene, level: () => env.canvas.level?.id, mapId: () => map().id, newId: () => env.foundry.utils.randomID(),
      onSelect: () => cur?.card?.draw(), onPlace: () => cur?.place?.mark(),
      onTool: (id) => { for (const b of cur?.main.querySelectorAll("[data-tool]") ?? []) { b.classList.toggle("is-on", b.dataset.tool === id); b.setAttribute("aria-pressed", String(b.dataset.tool === id)); } cur?.card?.draw(); if (id === "place") cur?.place?.open(); else cur?.place?.close(); }
    });
    cur.place = createPlacePanel({ env, el: list, place: cur.tools.place });
    cur.card = createMapCard({ env, el: aside, tools: cur.tools, fail, scene, places, goto: gotoEnd, page: zones, outside });
    const on = (name, fn) => { env.Hooks.on(name, fn); cur.off.push(() => env.Hooks.off(name, fn)); };
    on("canvasReady", () => { if (env.canvas.scene !== scene) close(); else { const m = edit.read(scene).find((x) => x.levels.includes(env.canvas.level?.id)); if (m) cur.mapId = m.id; const id = env.canvas.level?.id; if (id === cur.floor) cur.tools.refresh(); else { cur.floor = id; cur.tools.reset(); } soon(); } });
    on("updateScene", (s, ch) => {
      if (s !== scene) return;
      // Ground items live on the scene too: they change the marks on the map, not the tower or the bar.
      const { flags, ...rest } = ch, { loot, ...own } = flags?.buxaframework ?? {};
      if (loot !== undefined) objects();
      if (loot === undefined || Object.keys(own).length || Object.keys(rest).some((k) => k !== "_id" && k !== "_stats")) soon();
    });
    on("deleteScene", (s) => { if (s === scene) close(); });
    for (const [list, fn] of [[WATCH, () => soon()], [OBJECTS, objects]]) for (const n of list) for (const a of DOES) on(`${a}${n}`, (d) => { if (d.parent === scene) fn(); });
    env.addEventListener("keydown", keys, true);
    cur.off.push(() => env.removeEventListener("keydown", keys, true), onEscape(() => { cur?.tools.escape(); return true; }));
    env.document.body.classList.add("bxf-mapping");
    board.ghost.set(true);
    await draw();
    cur?.tools.refresh();
    if (!cur) return;
    far.on();
    if (fresh) frame();
    await next(then);
  }
  const next = (then) => (then.blank ? bring(() => atlas.blank(cur.scene, then.blank)) : then.mapId ? showMap(then.mapId) : null);

  function close() {
    if (!cur) return;
    const was = cur;
    cur = null;
    for (const fn of was.off) fn();
    env.clearTimeout(wait);
    env.clearTimeout(calm);
    board.stop();
    was.root.remove();
    was.slabs.clear();
    env.document.body.classList.remove("bxf-mapping");
    board.ghost.set(false);
    far.off();
  }
  return { open: (scene, then) => open(scene, then).catch(fail), close, get scene() { return cur?.scene ?? null; } };
}
