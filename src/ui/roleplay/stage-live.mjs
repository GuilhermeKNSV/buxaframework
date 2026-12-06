import { MODULE_ID } from "../../data/module.mjs";
import { readStage, readLive, liveStart, liveStop, liveGo, liveStep, liveHide, liveVoice, liveLight, liveToggleEl, changeOf, actorPicture } from "../../core/scene/stage.mjs";
import { readActorShowcase } from "../../core/looks/looks.mjs";
import { sceneHtml, playChange, playEntrances, finishAll } from "./stage-view.mjs";
import { reducedMotion } from "../hud/prefs-setup.mjs";
import { openItemMenu } from "../base/item-menu.mjs";

/**
 * Roleplay stage, live (board 103 A). Every client draws the stage from the zone's flags (`stage`, `stageLive`); only
 * the GM writes them, through the gateway, so a reload shows the current scene and nothing else needs sending.
 * Who sees it: the GM always; a player while one of their tokens on the viewed scene is inside the zone (the roleplay
 * lock's rule), checked again whenever tokens move. Skip is the one message sent over the socket (it changes nothing
 * saved). The stage sits over the map (z 20) and under Foundry's windows and sidebar; players' clicks pass through it.
 * Starting, changing or stopping never moves a token, changes the map, or edits the saved scenes.
 * deps: { env, gateway, L, notify }
 */
export function createStageLive({ env, gateway, L, notify }) {
  const doc = env.document;
  const channel = `module.${MODULE_ID}`;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const isGM = () => env.game.user.isGM;
  const flags = (r) => r?._source?.flags?.[MODULE_ID] ?? {};
  const stageOf = (r) => readStage(flags(r).stage);
  const liveOf = (r, st = stageOf(r)) => readLive(flags(r).stageLive, st);
  const reduced = () => reducedMotion(env) || env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
  let view = null; // { root, stageEl, layer, regionId, scene, seq, hidden, bar }
  let firstSync = true;
  let gmFront = false; // GM, this screen only: the stage covers the interface too

  // ── Writing (GM) ──────────────────────────────────────────────────────────────────────────
  const writeLive = (r, lv, action) => gateway.update(r, { [`flags.${MODULE_ID}.stageLive`]: lv }, { context: { action } });
  async function start(r) {
    const st = stageOf(r);
    if (!st.scenes.length) return notify.warn(L("BUXA.Stage.NoScenes"));
    // One roleplay at a time on a scene: starting this one stops the others.
    for (const o of r.parent?.regions ?? []) if (o.id !== r.id && liveOf(o).on) await writeLive(o, liveStop(liveOf(o)), "stage-stop");
    return writeLive(r, liveStart(liveOf(r, st), st), "stage-start");
  }
  const change = (r, fn, action) => { const st = stageOf(r); return writeLive(r, fn(liveOf(r, st), st), action); };
  const stop = (r) => change(r, (lv) => liveStop(lv), "stage-stop");

  // ── Who sees what ─────────────────────────────────────────────────────────────────────────
  const inside = (r) => [...(env.canvas?.scene?.tokens ?? [])].some((t) => t.isOwner && [...(t.regions ?? [])].some((x) => x.id === r.id));
  function target() {
    for (const r of env.canvas?.scene?.regions ?? []) {
      const lv = liveOf(r);
      if (lv.on && (isGM() || inside(r))) return { r, st: stageOf(r), lv };
    }
    return null;
  }

  const pictureOf = (el) => {
    if (el.kind !== "actor") return el.img;
    const a = env.fromUuidSync?.(el.actor) ?? null;
    return actorPicture(el, { showcase: readActorShowcase(a?._source?.flags?.[MODULE_ID]?.showcase).img, art: a?.img, token: a?.prototypeToken?.texture?.src });
  };
  const nameOf = (el) => el.name || (el.kind === "actor" ? env.fromUuidSync?.(el.actor)?.name ?? "?" : "");

  function layerFor(st, lv) {
    const scene = st.scenes.find((s) => s.id === lv.scene);
    const wrap = doc.createElement("div");
    wrap.innerHTML = sceneHtml(scene, { pictureOf, nameOf, live: lv, showOff: isGM() });
    return wrap.firstElementChild;
  }

  // ── Drawing ───────────────────────────────────────────────────────────────────────────────
  function mountView(r) {
    const root = doc.createElement("div");
    root.className = `bxf bxf-stage-live${isGM() ? " is-gm" : ""}`;
    root.innerHTML = '<div class="bxf-stage bxf-stage--live"></div>';
    doc.body.append(root);
    view = { root, stageEl: root.firstElementChild, layer: null, regionId: r.id, scene: null, seq: -1, hidden: false, bar: null };
    root.addEventListener("click", onStageClick);
    root.addEventListener("contextmenu", onStageMenu);
    return view;
  }

  function unmount(animate) {
    if (!view) return;
    const { root, bar } = view;
    view = null;
    bar?.remove();
    if (!animate || reduced()) return root.remove();
    root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: "forwards" }).finished.then(() => root.remove(), () => root.remove());
  }

  function sync() {
    const t = target();
    const quiet = firstSync;
    firstSync = false;
    if (!t) return unmount(true);
    if (view && view.regionId !== t.r.id) unmount(false);
    const fresh = !view;
    const v = view ?? mountView(t.r);
    const { st, lv } = t;
    const playersHidden = lv.hidden;
    v.root.classList.toggle("is-hidden", playersHidden && !isGM());
    v.root.classList.toggle("is-held", playersHidden && isGM());
    // The stage covers Foundry's interface (chat, sidebar, toolbars): for players when the zone says so, for the GM on request.
    v.root.classList.toggle("is-front", isGM() ? gmFront : st.hideUi);
    if (fresh || lv.scene !== v.scene) {
      const layer = layerFor(st, lv);
      v.stageEl.append(layer);
      const old = v.layer;
      v.layer = layer;
      const opening = fresh;
      if (!quiet) {
        const move = opening ? st.open : changeOf(st, lv.scene);
        if (opening) v.root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: Math.round((reduced() ? 0.2 : move.dur) * 1000) });
        playChange(opening ? null : old, layer, opening ? { style: move.style === "crossfade" ? "fade" : move.style, dur: move.dur } : move, lv.dir, reduced());
        playEntrances(layer, st.enter, move.style === "none" ? 0 : move.dur * 0.5, reduced());
      } else old?.remove();
    } else {
      // Same scene: voice priority or a character hidden live. Redraw in place, no motion.
      const layer = layerFor(st, lv);
      v.layer.replaceWith(layer);
      v.layer = layer;
    }
    v.scene = lv.scene;
    v.seq = lv.seq;
    if (isGM()) drawBar(t);
  }

  // ── GM bar ────────────────────────────────────────────────────────────────────────────────
  function drawBar({ r, st, lv }) {
    if (!view.bar) {
      view.bar = doc.createElement("div");
      view.bar.className = "bxf bxf-stage-bar";
      view.bar.addEventListener("click", onBar);
      view.bar.addEventListener("change", onBar);
      doc.body.append(view.bar);
    }
    const i = st.scenes.findIndex((s) => s.id === lv.scene);
    const opts = st.scenes.map((s, k) => `<option value="${s.id}"${s.id === lv.scene ? " selected" : ""}>${k + 1} / ${st.scenes.length} · ${esc(s.name)}</option>`).join("");
    const b = (k, t, on = false, dis = false) => `<button type="button" data-stage-bar="${k}"${on ? ' class="is-on" aria-pressed="true"' : ""}${dis ? " disabled" : ""}>${t}</button>`;
    view.bar.dataset.region = r.id;
    view.bar.innerHTML = `<span class="bxf-stage-bar__live" aria-hidden="true"></span><b class="bxf-stage-bar__zone">${esc(r.name)}</b>`
      + `${b("prev", "◀", false, i <= 0)}<select data-stage-bar="go" aria-label="${esc(L("BUXA.Stage.Scene"))}">${opts}</select>${b("next", "▶", false, i >= st.scenes.length - 1)}`
      + `${b("skip", L("BUXA.Stage.Skip"))}${b("voice", L("BUXA.Stage.Voice"), lv.voice)}${b("hide", L(lv.hidden ? "BUXA.Stage.Show" : "BUXA.Stage.Hide"), lv.hidden)}${b("front", L("BUXA.Stage.CoverUi"), gmFront)}${b("stop", L("BUXA.Stage.Stop"))}`;
  }

  function regionOfBar() { return env.canvas?.scene?.regions?.get(view?.bar?.dataset.region ?? "") ?? null; }

  function onBar(e) {
    const el = e.target.closest?.("[data-stage-bar]");
    const r = regionOfBar();
    if (!el || !r || !isGM()) return;
    const k = el.dataset.stageBar;
    if (k === "go" && e.type === "change") return change(r, (lv, st) => liveGo(lv, st, el.value), "stage-go");
    if (e.type !== "click" || k === "go") return;
    if (k === "prev" || k === "next") return change(r, (lv, st) => liveStep(lv, st, k === "next" ? 1 : -1), "stage-go");
    if (k === "front") { gmFront = !gmFront; return sync(); }
    if (k === "skip") { finishAll(view?.root); env.game.socket.emit(channel, { kind: "stage-skip", region: r.id }); return; }
    if (k === "voice") return change(r, (lv) => liveVoice(lv, !lv.voice), "stage-voice");
    if (k === "hide") return change(r, (lv) => liveHide(lv, !lv.hidden), "stage-hide");
    if (k === "stop") return stop(r);
  }

  /** GM, Voice priority on: click a character to light it (again: off). */
  function onStageClick(e) {
    if (!isGM() || !view) return;
    const el = e.target.closest?.(".bxf-stage__el.is-actor");
    const r = env.canvas?.scene?.regions?.get(view.regionId);
    if (!el || !r || !liveOf(r).voice) return;
    change(r, (lv) => liveLight(lv, el.dataset.stageEl), "stage-light");
  }
  /** GM: right-click a character or picture for a small menu (owner 2026-11-30: never hide it without asking). */
  async function onStageMenu(e) {
    if (!isGM() || !view) return;
    const el = e.target.closest?.("[data-stage-el]");
    const r = env.canvas?.scene?.regions?.get(view.regionId);
    if (!el || !r) return;
    e.preventDefault();
    const id = el.dataset.stageEl;
    const st = stageOf(r);
    const lv = liveOf(r, st);
    const item = st.scenes.find((s) => s.id === lv.scene)?.els.find((x) => x.id === id);
    if (!item) return;
    const entries = [
      lv.voice && item.kind === "actor" ? { key: "light", label: L(lv.lit === id ? "BUXA.Stage.Menu.unlight" : "BUXA.Stage.Menu.light") } : null,
      lv.off.includes(id) ? { key: "hide", label: L("BUXA.Stage.Menu.show") } : { key: "hide", label: L("BUXA.Stage.Menu.hide"), detail: L("BUXA.Stage.Menu.hideHint") }
    ];
    const pick = await openItemMenu({ doc, anchor: { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }, title: nameOf(item) || L("BUXA.Stage.Kind.image"), entries });
    if (pick === "light") change(r, (x) => liveLight(x, id), "stage-light");
    if (pick === "hide") change(r, (x) => liveToggleEl(x, id), "stage-toggle");
  }

  let timer = null;
  const later = (ms = 250) => { clearTimeout(timer); timer = setTimeout(sync, ms); };

  function mount() {
    env.Hooks.on("canvasReady", () => { firstSync = true; unmount(false); sync(); });
    env.Hooks.on("canvasTearDown", () => { clearTimeout(timer); timer = null; unmount(false); });
    for (const h of ["updateRegion", "deleteRegion", "createRegion"]) env.Hooks.on(h, () => later(0));
    // A token walking in or out (its regions update when the move ends).
    for (const h of ["moveToken", "updateToken", "createToken", "deleteToken"]) env.Hooks.on(h, () => later(400));
    env.game.socket.on(channel, (msg) => { if (msg?.kind === "stage-skip" && view && msg.region === view.regionId) finishAll(view.root); });
  }

  return { mount, start, stop, isLive: (r) => liveOf(r).on, sync };
}
