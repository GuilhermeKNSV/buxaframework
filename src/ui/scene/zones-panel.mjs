import { MODULE_ID } from "../../data/module.mjs";
import { AREA_KINDS, AREA_COLORS, areaFlag } from "../../core/scene/areas.mjs";
import { namedFields, namedChange } from "./named-zones.mjs";
import { teleportFields } from "./teleport-editor.mjs";
import { readZone } from "../../core/scene/zones.mjs";

/**
 * The Zones tool's panel (board 104 A, owner 2026-11-30: "setting up zones is ugly and bad"). GM only, while the tool
 * is on. Left: what the next zone is (each kind says what it does) and its shape, then every zone on this map; the
 * picked zone opens in place: its name as the title, its kind as coloured chips, only that kind's settings, Pan to it
 * and a quiet Remove… that asks. Each zone keeps a small tag on the map; clicking it picks the zone here.
 * Board 115 B: a teleport zone is linked here (Goes to card, map-preview picker), not in the GM drawer.
 * deps: { env, gateway, L, F, kindOf, flagsOf, stage() → the roleplay stage or null, next: { get(), set(k) }, links }
 */
// "select" is Foundry's own Select tool: click a zone on the map to move it or drag its handles to resize it.
const SHAPES = ["select", "rectangle", "ellipse", "polygon"];
// Owner 2026-12-05: draw zones on the grid corners or freely ("gridless"). Remembered in this browser.
const SNAPS = ["grid", "free"];
const SNAP_KEY = "bxf-zone-snap";

export function createZonesPanel({ env, gateway, L, F, kindOf, flagsOf, stage, next, links = null }) {
  const doc = env.document;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const scene = () => env.canvas?.scene ?? null;
  const colorOf = (k) => (k ? AREA_COLORS[k] : "var(--bxf-ink-muted)");
  let el = null;
  let picked = null;
  let snapBefore = null;
  const snapMode = () => (SNAPS.includes(env.localStorage?.getItem?.(SNAP_KEY)) ? env.localStorage.getItem(SNAP_KEY) : "grid");
  /**
   * Foundry V14: region drawing snaps through RegionLayer#getSnappedPoint (ShapesLayerMixin); canvas.forceSnapVertices
   * snaps to grid corners only. Free drawing shadows getSnappedPoint on the layer while the panel is open.
   */
  function applySnap() {
    const layer = env.canvas?.regions;
    if (!layer) return;
    if (snapBefore === null) snapBefore = env.canvas.forceSnapVertices === true;
    const free = snapMode() === "free";
    if (free) layer.getSnappedPoint = (p) => ({ x: p.x, y: p.y });
    else delete layer.getSnappedPoint;
    env.canvas.forceSnapVertices = !free;
  }
  function restoreSnap() {
    const layer = env.canvas?.regions;
    if (layer) delete layer.getSnappedPoint;
    if (snapBefore !== null && env.canvas) env.canvas.forceSnapVertices = snapBefore;
    snapBefore = null;
  }

  function open() {
    close();
    el = doc.createElement("div");
    el.className = "bxf bxf-zonesui";
    doc.body.append(el);
    el.addEventListener("click", onClick);
    el.addEventListener("change", onChange);
    applySnap();
    draw();
  }
  function close() { if (el) restoreSnap(); links?.closePicker(); el?.remove(); el = null; }

  /** One row's second line: what this zone is doing now. */
  function status(r, k) {
    const s = stage();
    if (k === "roleplay" && s) {
      if (s.isLive(r.id)) return L("BUXA.Stage.LiveNow");
      const n = s.count(r.id);
      return n ? (n === 1 ? L("BUXA.Stage.NScenesOne") : F("BUXA.Stage.NScenes", { n })) : L("BUXA.Stage.NoScenes");
    }
    if (k === "teleport") {
      const t = links?.target(r);
      return t && !t.gone ? `→ ${t.here ? t.name : `${t.map} · ${t.name}`}` : L("BUXA.Area.NotLinked");
    }
    return k ? L(`BUXA.Area.Kind.${k}`) : L("BUXA.Area.Plain");
  }

  /** The picked zone's own settings. */
  function editor(r, k) {
    const chips = [...AREA_KINDS, ""].map((x) => `<button type="button" class="bxf-zp__chip${x === (k ?? "") ? " is-on" : ""}" style="--z:${colorOf(x)}" data-zp-set-kind="${x}">${esc(x ? L(`BUXA.Area.Kind.${x}`) : L("BUXA.Area.None"))}</button>`).join("");
    let own = "";
    if (k === "teleport" && links) own = `<div class="bxf-zp__tp">${teleportFields(links.target(r), readZone(flagsOf(r).zone), { L, esc })}</div>`;
    if (k === "named") own = `<div class="bxf-zp__named">${namedFields(r, L)}</div>`;
    const s = stage();
    if (k === "roleplay" && s) {
      const n = s.count(r.id);
      const on = s.isLive(r.id);
      own = `<div class="bxf-zp__btns"><button type="button" data-zp-stage="open">${esc(L("BUXA.Stage.SetUp"))}</button>`
        + `<button type="button" class="is-primary" data-zp-stage="${on ? "stop" : "start"}"${!n && !on ? " disabled" : ""}>${esc(L(on ? "BUXA.Stage.Stop" : "BUXA.Stage.Start"))}</button></div>`;
    }
    return `<div class="bxf-zp__ed" style="--z:${colorOf(k)}" data-area-id="${r.id}">`
      + `<div class="bxf-zp__edhd"><input type="text" class="bxf-zp__title" data-zp-name value="${esc(r.name)}" maxlength="80" aria-label="${esc(L("BUXA.Area.Name"))}"><button type="button" class="bxf-zonesui__x" data-zp-zone="${r.id}" aria-label="${esc(L("BUXA.Area.Fold"))}">▴</button></div>`
      + `<div class="bxf-zp__chips">${chips}</div><p class="bxf-zp__hint">${esc(L(`BUXA.Area.Does.${k ?? "none"}`))}</p>${own}`
      + `<div class="bxf-zp__more"><button type="button" data-zp-pan>${esc(L("BUXA.Area.PanTo"))}</button>${k === "teleport" && links?.target(r) && !links.target(r).gone ? `<button type="button" data-zp-go>${esc(L("BUXA.TpLink.GoThere"))}</button>` : ""}<button type="button" data-zp-remove>${esc(L("BUXA.Area.RemoveDots"))}</button></div></div>`;
  }

  function draw() {
    if (!el) return;
    const regions = [...(scene()?.regions ?? [])];
    if (picked && !regions.some((r) => r.id === picked)) picked = null;
    const nk = next.get();
    const tool = env.ui?.controls?.tool?.name ?? "rectangle";
    const kinds = AREA_KINDS.map((k) => `<button type="button" class="bxf-zp__kind${k === nk ? " is-on" : ""}" style="--z:${AREA_COLORS[k]}" data-zp-kind="${k}" aria-pressed="${k === nk}"><b>${esc(L(`BUXA.Area.Kind.${k}`))}</b><small>${esc(L(`BUXA.Area.Short.${k}`))}</small></button>`).join("");
    const sm = snapMode();
    const snaps = SNAPS.map((s) => `<button type="button" class="bxf-seg__opt${s === sm ? " is-on" : ""}" data-zp-snap="${s}" aria-pressed="${s === sm}">${esc(L(`BUXA.Area.Snap.${s}`))}</button>`).join("");
    const shapes = SHAPES.map((s) => `<button type="button" class="bxf-seg__opt${s === tool ? " is-on" : ""}" data-zp-shape="${s}">${esc(L(`BUXA.Area.Shape.${s}`))}</button>`).join("");
    const rows = regions.map((r) => {
      const k = kindOf(r);
      const on = r.id === picked;
      // The open zone is its editor (its name is the editor's title); the others are one line each.
      return on ? editor(r, k) : `<button type="button" class="bxf-zp__row" style="--z:${colorOf(k)}" data-zp-zone="${r.id}" aria-expanded="false"><b>${esc(r.name)}</b><small>${esc(status(r, k))}</small></button>`;
    }).join("");
    const tags = regions.map((r) => {
      const b = r.bounds ?? r.object?.bounds;
      if (!b) return "";
      const k = kindOf(r);
      const p = env.canvas.clientCoordinatesFromCanvas({ x: b.x, y: b.y });
      return `<button type="button" class="bxf-zp__tag${r.id === picked ? " is-on" : ""}" style="left:${Math.round(p.x)}px;top:${Math.round(p.y)}px;--z:${colorOf(k)}" data-zp-zone="${r.id}">${esc(k ? L(`BUXA.Area.Kind.${k}`) : L("BUXA.Area.Plain"))} · ${esc(r.name)}</button>`;
    }).join("");
    // The panel sits right of Foundry's scene controls (the rendered app, not the empty <template id="scene-controls">
    // that game.hbs keeps in the page: measuring that one put the panel over the toolbar).
    const bar = env.ui?.controls?.element ?? doc.querySelector?.("aside#scene-controls");
    const left = Math.round((bar?.getBoundingClientRect?.().right ?? 0) + 8);
    el.innerHTML = `${tags}<aside class="bxf-zp" style="left:${left}px" aria-label="${esc(L("BUXA.Area.Tool"))}">`
      + `<header class="bxf-zp__hd"><b>${esc(L("BUXA.Area.Tool"))}</b><button type="button" class="bxf-zonesui__x" data-area-close aria-label="${esc(L("BUXA.Common.Close"))}">✕</button></header>`
      + `<section class="bxf-zp__sec"><span class="bxf-zp__cap">${esc(L("BUXA.Area.NewHint"))}</span><div class="bxf-zp__kinds">${kinds}</div><div class="bxf-seg bxf-seg--sm bxf-zp__shapes">${shapes}</div><div class="bxf-seg bxf-seg--sm bxf-zp__snap">${snaps}</div></section>`
      + `<span class="bxf-zp__cap bxf-zp__cap--list">${esc(F("BUXA.Area.OnMap", { n: regions.length }))}</span>`
      + `<div class="bxf-zp__list">${rows || `<p class="bxf-zp__none">${esc(L("BUXA.Area.NoneYet"))}</p>`}</div></aside>`;
  }

  async function onClick(e) {
    const t = e.target;
    const z = t.closest?.("[data-zp-zone]");
    if (z) { picked = picked === z.dataset.zpZone ? null : z.dataset.zpZone; return draw(); }
    const kind = t.closest?.("[data-zp-kind]");
    if (kind) { next.set(kind.dataset.zpKind); return draw(); }
    const shape = t.closest?.("[data-zp-shape]");
    if (shape) { await env.ui?.controls?.activate?.({ tool: shape.dataset.zpShape }); return draw(); }
    const snap = t.closest?.("[data-zp-snap]");
    if (snap) { env.localStorage?.setItem?.(SNAP_KEY, snap.dataset.zpSnap); applySnap(); return draw(); }
    const r = scene()?.regions.get(t.closest?.("[data-area-id]")?.dataset.areaId ?? "");
    if (!r) return undefined;
    const setKind = t.closest?.("[data-zp-set-kind]");
    if (setKind) return setKindOf(r, setKind.dataset.zpSetKind);
    if (links && t.closest?.("[data-zp-link]")) return links.openPicker(r, draw);
    if (links && t.closest?.("[data-zp-unlink]")) { await links.unlink(r); return draw(); }
    if (links && t.closest?.("[data-zp-go]")) return links.goThere(r);
    const tpType = t.closest?.("[data-zp-tptype]");
    if (links && tpType) { await links.setting(r, { type: tpType.dataset.zpTptype }); return draw(); }
    if (links && t.closest?.("[data-zp-tpfade]")) { await links.setting(r, { fade: readZone(flagsOf(r).zone)?.fade !== true }); return draw(); }
    const st = t.closest?.("[data-zp-stage]");
    if (st && stage()) { await stage()[st.dataset.zpStage]?.(r.id); return draw(); }
    if (t.closest?.("[data-zp-pan]")) {
      const b = r.bounds ?? r.object?.bounds;
      if (b) env.canvas.animatePan({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
      return undefined;
    }
    if (t.closest?.("[data-zp-remove]")) {
      const ok = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.Area.Remove") }, content: `<p>${esc(F("BUXA.Area.RemoveAsk", { name: r.name }))}</p>` });
      // A linked teleport frees its partner first, or the partner keeps asking players to jump to a zone that is gone.
      if (ok) { if (links && flagsOf(r).zone) await links.unlink(r); await r.delete(); picked = null; draw(); }
    }
    return undefined;
  }

  async function setKindOf(r, k) {
    const del = () => new env.foundry.data.operators.ForcedDeletion();
    const changes = { [`flags.${MODULE_ID}.area`]: k ? areaFlag(k) : del() };
    if (k) changes.color = AREA_COLORS[k];
    // A plain region or another kind is no longer a linked teleport; its partner is freed too.
    if (k !== "teleport" && flagsOf(r).zone) { if (links) await links.unlink(r); else changes[`flags.${MODULE_ID}.zone`] = del(); }
    await gateway.update(r, changes, { context: { action: "zone-kind" } });
    draw();
  }

  async function onChange(e) {
    const r = scene()?.regions.get(e.target.closest?.("[data-area-id]")?.dataset.areaId ?? "");
    if (!r) return;
    // Board 99: a Named zone's own fields.
    const nf = e.target.closest?.("[data-area-named]");
    if (nf) { await gateway.update(r, namedChange(r, nf.dataset.areaNamed, nf), { context: { action: "zone-named" } }); return draw(); }
    const tx = e.target.closest?.("[data-zp-tptext]");
    if (tx && links) { await links.setting(r, { [tx.dataset.zpTptext]: tx.value.trim().slice(0, 120) }); return draw(); }
    if (e.target.matches?.("[data-zp-name]")) { await gateway.update(r, { name: e.target.value.trim().slice(0, 80) || r.name }, { context: { action: "zone-name" } }); draw(); }
  }

  /** A newly drawn zone opens in the panel. */
  const pick = (id) => { picked = id; draw(); };
  /**
   * Owner 2026-12-15 (lag): panning the map moved the zone tags by rebuilding the whole panel many times a second.
   * Now a pan only moves the tags, once per frame.
   */
  let frame = 0;
  function follow() {
    if (!el || frame) return;
    frame = env.requestAnimationFrame(() => {
      frame = 0;
      for (const tag of el?.querySelectorAll?.(".bxf-zp__tag") ?? []) {
        const r = scene()?.regions?.get?.(tag.dataset.zpZone);
        const b = r?.bounds ?? r?.object?.bounds;
        if (!b) continue;
        const p = env.canvas.clientCoordinatesFromCanvas({ x: b.x, y: b.y });
        tag.style.left = `${Math.round(p.x)}px`;
        tag.style.top = `${Math.round(p.y)}px`;
      }
    });
  }

  return { open, close, draw, follow, pick, isOpen: () => el !== null };
}
