import { MODULE_ID } from "../../data/module.mjs";
import { AREA_KINDS, AREA_COLORS, areaFlag } from "../../core/scene/areas.mjs";
import { readZone } from "../../core/scene/zones.mjs";
import { esc } from "../../core/html.mjs";
import { btn, cross, flip, seg } from "../base/kit.mjs";
import { namedFields, namedChange } from "../scene/named-zones.mjs";
import { teleportFields } from "../scene/teleport-editor.mjs";

/**
 * GM drawer, Zones (board 122 A; it replaces the Zones panel of board 104). Pick a kind and draw it on the map; every zone
 * here is one line that says what it is doing, and the picked one opens in place with only its kind's settings. While the
 * page shows, each zone has a small tag on the map; clicking it picks the zone. Picking a kind
 * here turns on the Zones tool, which has no button of its own in Foundry's toolbar.
 * deps: { env, gateway, L, F, kindOf, flagsOf, stage() → the roleplay stage or null, next: { get(), set(k) }, links }
 */
const SHAPES = ["rectangle", "ellipse", "polygon"];
// Owner 2026-12-05: draw zones on the grid corners or freely ("gridless"). Remembered in this browser.
const SNAP_KEY = "bxf-zone-snap";

export function createZonesPage({ env, gateway, L, F, kindOf, flagsOf, stage, next, links = null }) {
  const doc = env.document;
  const scene = () => env.canvas?.scene ?? null;
  const regions = () => [...(scene()?.regions ?? [])];
  const colorOf = (k) => (k ? AREA_COLORS[k] : "var(--bxf-ink-muted)");
  let drawer = null;
  let places = null; // city places (ui/scene/place-editor), set once the cities exist
  let tags = null;
  let picked = null;
  let shape = "rectangle";
  let armed = false; // Foundry's Zones tool is on: what is drawn becomes a zone
  let snapBefore = null;
  const toGrid = () => env.localStorage?.getItem?.(SNAP_KEY) !== "free";

  /**
   * Foundry V14: region drawing snaps through RegionLayer#getSnappedPoint (ShapesLayerMixin); canvas.forceSnapVertices
   * snaps to grid corners only. Free drawing shadows getSnappedPoint on the layer while the tool is on.
   */
  function applySnap() {
    const layer = env.canvas?.regions;
    if (!layer) return;
    if (snapBefore === null) snapBefore = env.canvas.forceSnapVertices === true;
    if (toGrid()) delete layer.getSnappedPoint; else layer.getSnappedPoint = (p) => ({ x: p.x, y: p.y });
    env.canvas.forceSnapVertices = toGrid();
  }
  function restoreSnap() {
    if (env.canvas?.regions) delete env.canvas.regions.getSnappedPoint;
    if (snapBefore !== null && env.canvas) env.canvas.forceSnapVertices = snapBefore;
    snapBefore = null;
  }
  const toolNow = () => env.ui?.controls?.tool?.name ?? shape;
  const useTool = (tool) => env.ui?.controls?.activate?.({ control: "buxaZones", tool });

  /** Foundry's Zones tool was turned on or off (scene-areas). */
  function setTool(on) {
    if (on === armed) return;
    armed = on;
    if (on) { applySnap(); drawer?.open("zones"); } else { restoreSnap(); links?.closePicker(); }
    if (drawer?.shows("zones")) drawer.refresh();
  }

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
      return t && !t.gone ? F("BUXA.Gmd.Zones.LeadsTo", { name: t.here ? t.name : t.map }) : L("BUXA.Area.NotLinked");
    }
    if (k === "place" && places) return places.status(r);
    return k ? L(`BUXA.Area.Kind.${k}`) : L("BUXA.Area.Plain");
  }

  /** What only this kind of zone has. The map editor's card shows the same fields. */
  function fields(r, k = kindOf(r)) {
    const s = stage();
    let own = "";
    if (k === "teleport" && links) own = teleportFields(links.target(r), readZone(flagsOf(r).zone), { L, esc });
    if (k === "named") own = namedFields(r, L);
    if (k === "place" && places) own = places.fields(r);
    if (k === "roleplay" && s) {
      const live = s.isLive(r.id);
      own = `<div class="bxf-gmd__btns">${btn("stage-open", L("BUXA.Stage.SetUp"))}${btn(live ? "stage-stop" : "stage-start", L(live ? "BUXA.Stage.Stop" : "BUXA.Stage.Start"), { kind: live ? "" : "is-go", disabled: !live && !s.count(r.id) })}</div>`;
    }
    return own;
  }

  /** The picked zone, open in place. */
  function editor(r, k) {
    const own = fields(r, k), lead = k === "teleport" && links?.target(r);
    return `<section class="bxf-gmd__ed" data-key="z-${r.id}" data-id="${r.id}" style="--z:${colorOf(k)}">
<div class="bxf-gmd__edhead"><input type="text" class="bxf-gmd__name" data-text="name" value="${esc(r.name)}" maxlength="80" aria-label="${esc(L("BUXA.Area.Name"))}">${btn("pan", L("BUXA.Gmd.ShowOnMap"))}${cross("open", L("BUXA.Area.Fold"))}</div>
<div class="bxf-gmd__line"><span>${esc(L("BUXA.Gmd.Kind"))}</span><select class="bxf-k-in" data-text="kind" aria-label="${esc(L("BUXA.Gmd.Kind"))}">${[...AREA_KINDS, ...(k && !AREA_KINDS.includes(k) ? [k] : []), ""].map((x) => `<option value="${x}"${x === (k ?? "") ? " selected" : ""}>${esc(x ? L(`BUXA.Area.Kind.${x}`) : L("BUXA.Area.Plain"))}</option>`).join("")}</select></div>
<p class="bxf-gmd__hint">${esc(L(`BUXA.Area.Does.${k ?? "none"}`))}</p>${own}
<div class="bxf-gmd__btns">${lead && !lead.gone ? btn("tp-go", L("BUXA.TpLink.GoThere"), { kind: "is-quiet" }) : ""}<span></span>${btn("remove", L("BUXA.Gmd.Remove"), { kind: "is-danger" })}</div></section>`;
  }

  function html() {
    if (!scene()) return `<p class="bxf-gmd__none">${esc(L("BUXA.Gm.Why.no-scene"))}</p>`;
    const list = regions();
    if (picked && !list.some((r) => r.id === picked)) picked = null;
    drawTags(list);
    const tool = toolNow();
    const moving = armed && tool === "select";
    if (armed && SHAPES.includes(tool)) shape = tool;
    const tile = (act, on, color, label, value = "") => `<button type="button" class="bxf-gmd__tile" data-act="${act}" data-value="${value}" aria-pressed="${on}"${color ? ` style="--z:${color}"` : ""}>${esc(label)}</button>`;
    const rows = list.map((r) => {
      const k = kindOf(r);
      return r.id === picked ? editor(r, k) : `<button type="button" class="bxf-gmd__row" data-key="z-${r.id}" data-id="${r.id}" data-act="open" aria-expanded="false" style="--z:${colorOf(k)}"><b>${esc(r.name)}</b><small>${esc(status(r, k))}</small></button>`;
    }).join("");
    return `<div class="bxf-gmd__new" data-key="new"><div class="bxf-gmd__line"><h4>${esc(L("BUXA.Gmd.Zones.New"))}</h4><small>${esc(L(moving ? "BUXA.Gmd.Zones.MoveHint" : armed ? "BUXA.Gmd.Zones.DrawHint" : "BUXA.Gmd.Zones.PickHint"))}</small></div>
<div class="bxf-gmd__tiles">${AREA_KINDS.map((k) => tile("kind", armed && !moving && next.get() === k, AREA_COLORS[k], L(`BUXA.Area.Kind.${k}`), k)).join("")}${tile("move", moving, "", L("BUXA.Area.Shape.select"))}</div>
${seg("shape", SHAPES.map((s) => [s, L(`BUXA.Gmd.Zones.Shape.${s}`)]), shape, { label: L("BUXA.Gmd.Zones.ShapeLabel") })}${flip("snap", toGrid(), L("BUXA.Area.Snap.grid"))}</div>
<div class="bxf-gmd__list" data-key="list"><div class="bxf-gmd__line is-head" data-key="head"><h4>${esc(L("BUXA.Gmd.OnThisMap"))}</h4><small>${list.length || ""}</small></div>${rows || `<p class="bxf-gmd__none" data-key="none">${esc(L("BUXA.Area.NoneYet"))}</p>`}</div>`;
  }

  // ── The tags on the map ─────────────────────────────────────────────────────────────────────
  function drawTags(list) {
    if (!tags) return;
    tags.innerHTML = list.map((r) => {
      const p = cornerOf(r);
      const k = kindOf(r);
      return p ? `<button type="button" class="bxf-gmd-tag" style="left:${p.x}px;top:${p.y}px;--z:${colorOf(k)}" data-tag="${r.id}" aria-pressed="${r.id === picked}">${esc(r.name)}</button>` : "";
    }).join("");
  }
  function cornerOf(r) {
    const b = r?.bounds ?? r?.object?.bounds;
    if (!b) return null;
    // The camera's own numbers: clientCoordinatesFromCanvas still answers for the last frame while canvasPan fires.
    const { pivot, position, scale } = env.canvas.stage, z = scale.x;
    return { x: Math.round(position.x + (b.x - pivot.x) * z), y: Math.round(position.y + (b.y - pivot.y) * z) };
  }
  // Owner 2026-12-15 (lag): panning only moves the tags; nothing is rebuilt. In the pan itself, not a frame later
  // (owner 2026-12-27: the names slid behind the map).
  function follow() {
    for (const tag of tags?.children ?? []) {
      const p = cornerOf(scene()?.regions?.get?.(tag.dataset.tag));
      if (p) { tag.style.left = `${p.x}px`; tag.style.top = `${p.y}px`; }
    }
  }

  /** Opens a zone's settings (a tag, a new zone, a search result). */
  function pick(id, { toggle = false } = {}) {
    picked = toggle && picked === id ? null : id;
    drawer?.refresh();
    doc.querySelector?.(`.bxf-gmd [data-key="z-${id}"]`)?.scrollIntoView?.({ block: "nearest" });
  }
  function pan(r) {
    const b = r?.bounds ?? r?.object?.bounds;
    if (b) env.canvas.animatePan({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
  }

  async function on({ kind, name, value, id }) {
    if (name === "kind" && kind === "act") {
      const off = armed && toolNow() !== "select" && next.get() === value;
      next.set(value);
      await (off ? env.ui?.controls?.activate?.({ control: "tokens" }) : useTool(shape));
      return true;
    }
    if (name === "move") { await useTool("select"); return true; }
    if (name === "shape") { shape = value; await useTool(value); return true; }
    if (name === "snap") { env.localStorage?.setItem?.(SNAP_KEY, value ? "grid" : "free"); if (armed) applySnap(); return true; }
    const r = scene()?.regions.get(id ?? "");
    if (!r) return false;
    if (name === "open") { picked = picked === id ? null : id; return true; }
    if (name === "pan") { pan(r); return false; }
    if (name === "name") { await gateway.update(r, { name: value.trim().slice(0, 80) || r.name }, { context: { action: "zone-name" } }); return true; }
    if (name === "kind") { await setKindOf(r, value); return true; }
    if (name.startsWith("named.")) { if (value !== null) await gateway.update(r, namedChange(r, name.slice(6), value), { context: { action: "zone-named" } }); return true; }
    if (/^place[.-]/.test(name) && places) return places.on(name, value, r);
    if (name.startsWith("stage-") && stage()) { await stage()[name.slice(6)]?.(id); return true; }
    if (name === "named-sound") {
      const FP = env.foundry.applications.apps.FilePicker.implementation;
      new FP({ type: "audio", current: namedChange(r, "once", false)[`flags.${MODULE_ID}.area.named`].sound, callback: (path) => on({ kind: "text", name: "named.sound", value: path, id }) }).render(true);
      return false;
    }
    if (name === "remove") return remove(r);
    if (!links) return false;
    if (name === "tp-link") { links.openPicker(r, () => drawer?.refresh()); return false; }
    if (name === "tp-unlink") await links.unlink(r);
    if (name === "tp-go") { await links.goThere(r); return false; }
    if (name === "tp-type") await links.setting(r, { type: value });
    if (name === "tp-fade") await links.setting(r, { fade: value });
    if (name === "tp-text" || name === "tp-button") await links.setting(r, { [name.slice(3)]: value.trim().slice(0, 120) });
    return true;
  }

  async function remove(r) {
    const ok = await env.foundry.applications.api.DialogV2.confirm({ classes: ["bxf", "bxf-dialog"], window: { title: L("BUXA.Area.Remove") }, content: `<p>${esc(F("BUXA.Area.RemoveAsk", { name: r.name }))}</p>` });
    if (!ok) return false;
    // A linked teleport frees its partner first, or the partner keeps asking players to jump to a zone that is gone.
    if (links && flagsOf(r).zone) await links.unlink(r);
    await r.delete();
    picked = null;
    return true;
  }

  const flagFor = (k) => areaFlag(k, k === "place" && places ? { place: places.fresh() } : {});
  async function setKindOf(r, k) {
    const del = () => new env.foundry.data.operators.ForcedDeletion();
    const changes = { [`flags.${MODULE_ID}.area`]: k ? flagFor(k) : del() };
    if (k) changes.color = AREA_COLORS[k];
    // A plain region or another kind is no longer a linked teleport; its partner is freed too.
    if (k !== "teleport" && flagsOf(r).zone) { if (links) await links.unlink(r); else changes[`flags.${MODULE_ID}.zone`] = del(); }
    await gateway.update(r, changes, { context: { action: "zone-kind" } });
  }

  const mine = (r) => r?.parent?.id === scene()?.id;
  return {
    id: "zones", html, on, flagFor, setPlaces: (p) => { places = p; }, fields: (r) => fields(r), kindOf, setTool, pick, follow, armed: () => armed,
    setDrawer: (d) => { drawer = d; },
    shown() {
      tags = doc.createElement("div");
      tags.className = "bxf bxf-gmd-tags";
      tags.addEventListener("click", (e) => { const t = e.target.closest?.("[data-tag]"); if (t) pick(t.dataset.tag, { toggle: true }); });
      doc.body.append(tags);
    },
    hidden() {
      tags?.remove();
      tags = null;
      links?.closePicker();
      if (armed) env.ui?.controls?.activate?.({ control: "tokens" });
    },
    find: () => regions().map((r) => ({ key: r.id, label: r.name, note: status(r, kindOf(r)), color: colorOf(kindOf(r)) })),
    go(id) { picked = id; pan(scene()?.regions.get(id)); },
    hooks: [["createRegion", mine], ["updateRegion", mine], ["deleteRegion", mine], ["canvasReady", () => { picked = null; }], ["renderSceneControls", () => armed]]
  };
}
