import { MODULE_ID } from "../../data/module.mjs";
import { AREA_COLORS, readArea } from "../../core/scene/areas.mjs";
import { insideShape, placesInRange, rangeOf, samplesOf, topOf } from "../../core/scene/places.mjs";
import { isPicture } from "../../core/summons/summon.mjs";
import { createPlaceOutlines } from "./place-outlines.mjs";

/**
 * City places on the map (docs/CITY_PLAN.md, step 6). While Foundry's highlight key (Alt) is held, the places near your tokens
 * show their outline and name; the one under the mouse tells who is in it and what it makes, and a double click opens it, from
 * any distance. Nothing here takes the mouse: the map and its tokens keep every click.
 * Near: your controlled tokens, else a player's own tokens. A GM with nothing selected sees them all. A player never sees one
 * they have not discovered yet (fog), nor a group the GM hid.
 * Verified V14: Hooks "highlightObjects"(active) (client/canvas/board.mjs:1863), RegionDocument#polygons (documents/region.mjs:95),
 * CanvasDocument#viewed (abstract/canvas-document.mjs:85), FogManager#isPointExplored, CanvasVisibility#testVisibility,
 * Canvas#canvasCoordinatesFromClient (board.mjs:1981), PlaceablesLayer#hover.
 * deps: { env, registry, placeAt(link) → { group } | null, placeInfo(link) → HTML, openPlace(link), L }
 */
export function createPlacesOnMap({ env, registry, placeAt, placeInfo, openPlace, L }) {
  const doc = env.document;
  const isGM = () => env.game.user.isGM === true;
  const marks = createPlaceOutlines({ env });
  let card = null;
  let on = false;
  let shown = []; // [{ id, link, polygons, range, name, color, top }]
  let over = null;
  let mouse = null;
  let frame = 0;

  const centerOf = (t) => t.center ?? { x: t.x, y: t.y };
  function eyes() {
    const held = env.canvas.tokens.controlled.filter((t) => !isPicture(t.document));
    if (held.length) return held.map(centerOf);
    if (isGM()) return null;
    const mine = env.canvas.tokens.placeables.filter((t) => t.document.isOwner && !isPicture(t.document));
    const hero = mine.filter((t) => t.actor && t.actor === env.game.user.character);
    return (hero.length ? hero : mine).map(centerOf);
  }
  /** A player's fog keeps what they have not found: one seen or explored point of the building is enough. */
  function known(polygons) {
    const { fog, visibility } = env.canvas;
    if (isGM() || !visibility?.tokenVision) return true;
    return samplesOf(polygons).some((p) => fog?.isPointExplored?.(p) || visibility.testVisibility?.(p));
  }
  function places() {
    const { scene, grid } = env.canvas;
    const px = (grid?.size ?? scene.grid.size) / (scene.grid.distance || 1);
    const all = registry.get("placeRange")?.range;
    const out = [];
    for (const r of scene.regions) {
      const link = readArea(r._source?.flags?.[MODULE_ID]?.area)?.place;
      if (!link || r.viewed === false || (r.hidden && !isGM())) continue;
      const at = placeAt(link);
      if (!at && !isGM()) continue;
      const polygons = (r.polygons ?? []).map((p) => p.points ?? p).filter((p) => p.length > 5);
      if (!polygons.length) continue;
      out.push({ id: r.id, link: at ? link : null, polygons, range: rangeOf(link, all) * px, name: at ? at.group.name : r.name, note: at && !at.group.hidden ? "" : L(at ? "BUXA.City.HiddenGm" : "BUXA.City.Place.NoLink"), off: at?.group.off, color: at?.group.color || AREA_COLORS.place, top: topOf(polygons) });
    }
    return placesInRange(out, eyes()).filter((z) => known(z.polygons));
  }

  function draw() {
    if (!on || !env.canvas?.ready) return;
    shown = places();
    marks.draw(shown);
    const still = over;
    over = null;
    point(still);
  }

  // ── The one under the mouse ─────────────────────────────────────────────────────────────────
  /** Over the bare map, not over a window or a panel. */
  const onMap = (e) => e.target === env.canvas?.app?.canvas || e.target === env.canvas?.app?.view || e.target?.id === "board";
  function under() {
    if (!mouse) return null;
    const p = env.canvas.canvasCoordinatesFromClient(mouse);
    // A room inside a hall: the tighter outline is the one meant.
    const size = (z) => z.polygons.reduce((s, q) => { let a = 0; for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) a += q[j] * q[i + 1] - q[i] * q[j + 1]; return s + Math.abs(a); }, 0);
    return shown.filter((z) => insideShape(p, z.polygons)).sort((a, b) => size(a) - size(b))[0]?.id ?? null;
  }
  function point(id) {
    const z = shown.find((x) => x.id === id);
    if (id !== over || !z) {
      over = z ? id : null;
      marks.light(over);
      card?.remove();
      card = null;
      const html = z?.link ? placeInfo(z.link) : "";
      if (html) {
        card = doc.createElement("div");
        card.className = "bxf bxf-itip bxf-places__card";
        card.setAttribute("role", "tooltip");
        card.innerHTML = html;
        doc.body.append(card);
      }
    }
    if (card && mouse) {
      const { offsetWidth: w, offsetHeight: h } = card;
      const x = mouse.x + 22 + w > env.innerWidth - 8 ? mouse.x - 22 - w : mouse.x + 22;
      card.style.left = `${Math.max(8, Math.round(x))}px`;
      card.style.top = `${Math.max(8, Math.round(Math.min(mouse.y + 14, env.innerHeight - h - 8)))}px`;
    }
  }
  function onPointer(e) {
    mouse = onMap(e) ? { x: e.clientX, y: e.clientY } : null;
    look();
  }
  /** The mouse moved over the map, or the map moved under the mouse. */
  function look() {
    if (!on || frame) return;
    frame = env.requestAnimationFrame(() => { frame = 0; if (on) point(under()); });
  }
  function onDouble(e) {
    if (!on || e.button !== 0 || !onMap(e) || env.canvas.tokens?.hover) return;
    mouse = { x: e.clientX, y: e.clientY };
    const link = shown.find((z) => z.id === under())?.link;
    if (link) openPlace(link);
  }

  function set(active) {
    if (active === on) return;
    on = active;
    if (on) {
      marks.show();
      draw();
      point(under());
      return;
    }
    point(null);
    marks.hide();
  }

  let wait = 0;
  /** Several changes at once are one drawing. */
  const soon = () => { if (on && !wait) wait = env.requestAnimationFrame(() => { wait = 0; draw(); }); };

  function mount() {
    env.Hooks.on("highlightObjects", set);
    env.Hooks.on("canvasPan", look);
    env.Hooks.on("canvasTearDown", () => { point(null); on = false; marks.clear(); });
    for (const h of ["createRegion", "updateRegion", "deleteRegion", "controlToken", "updateToken", "updateActor", "createItem", "updateItem", "deleteItem"]) env.Hooks.on(h, soon);
    env.addEventListener("pointermove", onPointer, { passive: true });
    env.addEventListener("dblclick", onDouble, true);
  }
  return { mount, set, draw, shown: () => shown, marks };
}
