import { MODULE_ID } from "../../data/module.mjs";
import { AREA_COLORS, areaFlag, kindOfRegion, samplePath, firstForbidden } from "../../core/scene/areas.mjs";
import { createNamedZones } from "./named-zones.mjs";
import { createZonesPage } from "../gm/page-zones.mjs";
import { createTeleportLinks } from "./teleport-link.mjs";
import { esc } from "../../core/html.mjs";

/**
 * Zones of a scene (board 98): the Zones tool in the scene's left toolbar (GM), roleplay zones (only moving inside),
 * forbidden zones (walking in is refused). Shop zones are read by services/shop and the loot canvas.
 * Verified V14 (build 369): Hooks "getSceneControlButtons" (controls record, client/applications/ui/scene-controls.mjs
 * :392), RegionLayer.prepareSceneControls (tools copied from controls.regions), "preMoveToken" (client/documents/
 * token.mjs:1991, return false to refuse the whole move; waypoints of `passed` / `pending`, `origin`),
 * RegionDocument#testPoint, TokenDocument#getCenterPoint, TokenDocument#regions. dnd5e 6: "dnd5e.preUseActivity",
 * "dnd5e.preRollAttackV2", "dnd5e.preRollDamageV2" (return false stops them).
 * deps: { env, gateway, L, F, notify }
 */
export function createSceneAreas({ env, gateway, L, F, notify }) {
  const doc = env.document;
  const scene = () => env.canvas?.scene ?? null;
  const flagsOf = (r) => r._source?.flags?.[MODULE_ID] ?? {};
  const kindOf = (r) => kindOfRegion(flagsOf(r));
  let nextKind = "roleplay";
  let stage = null; // board 103: the roleplay stage (set by sheet-classes)

  // ── Roleplay zones ──────────────────────────────────────────────────────────────────────────
  /** Whether this actor stands in a roleplay zone on the viewed scene (the GM is never held). */
  function roleplayLocked(actor) {
    if (!actor || env.game.user.isGM) return false;
    const sc = scene();
    const tokens = (actor.getActiveTokens?.(false, true) ?? []).filter((t) => t.parent === sc);
    return tokens.some((t) => [...(t.regions ?? [])].some((r) => kindOf(r) === "roleplay"));
  }
  const refuse = () => { notify.warn(L("BUXA.Area.RoleplayNo")); return false; };
  /** For item use: → result | null */
  const gate = (item) => (roleplayLocked(item?.actor) ? (refuse(), { ok: false, reason: "roleplay-zone" }) : null);

  // ── Forbidden zones ─────────────────────────────────────────────────────────────────────────
  function onPreMove(tokenDoc, move) {
    if (env.game.user.isGM) return true;
    const sc = tokenDoc.parent;
    const zones = [...(sc?.regions ?? [])].filter((r) => kindOf(r) === "forbidden" && (r.includedInLevel?.(tokenDoc._source?.level) ?? true));
    if (!zones.length) return true;
    const points = [move.origin, ...(move.passed?.waypoints ?? []), ...(move.pending?.waypoints ?? [])].filter(Boolean).map((w) => {
      const c = tokenDoc.getCenterPoint(w);
      return { x: c.x, y: c.y, elevation: w.elevation ?? 0, displace: w.action === "displace" };
    });
    const inNow = tokenDoc.regions ?? new Set();
    const hit = firstForbidden(samplePath(points, (sc.grid?.size ?? 100) / 2), zones.map((z) => ({ id: z.id, inside: inNow.has(z), test: (p) => z.testPoint(p) })));
    if (!hit) return true;
    stopped(tokenDoc, sc.regions.get(hit));
    return false;
  }
  function stopped(tokenDoc, zone) {
    let el = doc.querySelector(".bxf-tpfade");
    if (!el) { el = doc.createElement("div"); el.className = "bxf bxf-tpfade"; doc.body.append(el); }
    el.getBoundingClientRect();
    el.classList.add("is-on");
    env.setTimeout(() => { el.classList.remove("is-on"); env.setTimeout(() => el.remove(), 520); }, 520);
    notify.warn(L("BUXA.Area.ForbiddenNo"));
    const gms = env.game.users.filter((u) => u.isGM).map((u) => u.id);
    env.ChatMessage?.create?.({ content: `<div class="bxf-area-chat">${esc(F("BUXA.Area.ForbiddenGm", { who: tokenDoc.name, zone: zone?.name ?? "?" }))}</div>`, whisper: gms, speaker: { alias: env.game.user.name } }).catch(() => {});
  }

  // ── Zones tool (GM) ─────────────────────────────────────────────────────────────────────────
  /**
   * Turn a canvas layer on for our own toolbar entry. A layer that wakes up switches the toolbar to the entry named after it
   * (InteractionLayer.activate reads layerOptions.name once), which threw the Zones tool out to Regions > Select: the drawn
   * shape and the kind were lost. That one read gets our name.
   */
  function activateAs(layer, control) {
    if (!layer?.activate) return;
    const cls = layer.constructor;
    const own = Object.getOwnPropertyDescriptor(cls, "layerOptions");
    if (!own?.get || !own.configurable) { layer.activate(); return; }
    const restore = () => Object.defineProperty(cls, "layerOptions", own);
    Object.defineProperty(cls, "layerOptions", { configurable: true, get() { restore(); return { ...own.get.call(this), name: control }; } });
    try { layer.activate(); } finally { restore(); }
  }

  /** Its button in the toolbar is hidden (gm-drawer.css): the drawer's Zones page turns it on and off (owner 2026-12-26). */
  function addControl(controls) {
    if (!env.game.user.isGM) return;
    const base = controls.regions?.tools ?? {};
    const pick = ["select", "rectangle", "polygon", "ellipse"].filter((k) => base[k]);
    const tools = Object.fromEntries(pick.map((k, i) => [k, { ...base[k], order: i + 1 }]));
    controls.buxaZones = {
      name: "buxaZones", order: (controls.regions?.order ?? 7) + 0.5, title: "BUXA.Area.Tool", icon: "fa-solid fa-vector-square", layer: "regions",
      visible: true, activeTool: "rectangle", tools,
      onChange: (_e, active) => { if (active) activateAs(env.canvas?.regions, "buxaZones"); page.setTool(active); }
    };
  }

  // Board 122 A: zones are set up in the GM drawer's Zones page. Board 115 B: links are made there too.
  const links = createTeleportLinks({ env, gateway, L, F, notify: (type, text) => (type === "warn" ? notify?.warn?.(text) : notify?.info?.(text)) });
  const page = createZonesPage({ env, gateway, L, F, kindOf, flagsOf, stage: () => stage, links, next: { get: () => nextKind, set: (k) => { nextKind = k; } } });

  /** A region drawn while the Zones tool is on gets the chosen kind, its colour and a name. */
  const zonesOn = () => page.armed();
  const zoneData = (region, data) => {
    const n = [...(region.parent?.regions ?? [])].filter((r) => kindOf(r) === nextKind).length + 1;
    return { name: data.name && !/^Region/i.test(data.name) ? data.name : `${L(`BUXA.Area.Kind.${nextKind}`)} ${n}`, color: AREA_COLORS[nextKind], [`flags.${MODULE_ID}.area`]: areaFlag(nextKind) };
  };
  function onPreCreate(region, data) {
    if (!zonesOn() || flagsOf(region).area || flagsOf(region).zone) return;
    region.updateSource(zoneData(region, data));
  }
  /** Fallback: a region this GM drew while the Zones tool was on that still has no kind gets it now. */
  function onCreate(region, _options, userId) {
    if (!zonesOn() || userId !== env.game.user.id) return;
    // The new zone opens in the drawer, ready to name.
    page.pick(region.id);
    if (!kindOf(region)) gateway.update(region, zoneData(region, { name: region.name }), { context: { action: "zone-new" } });
  }

  function mount() {
    createNamedZones({ env }).mount();
    env.Hooks.on("getSceneControlButtons", addControl);
    env.Hooks.on("preCreateRegion", onPreCreate);
    env.Hooks.on("createRegion", onCreate);
    env.Hooks.on("deleteRegion", (region) => { links.forgetDeleted(region).catch(() => {}); });
    env.Hooks.on("preMoveToken", onPreMove);
    env.Hooks.on("canvasPan", () => page.follow());
    env.Hooks.on("canvasTearDown", () => page.setTool(false));
    // Stepping into or out of a roleplay zone opens or closes the inventory on the open sheet.
    const resheet = (tokenDoc) => { const a = tokenDoc?.actor; if (a?.sheet?.rendered) a.sheet.render(); };
    env.Hooks.on("moveToken", resheet);
    // A zone deleted, drawn or reshaped under a standing token changes its regions without a move.
    env.Hooks.on("updateToken", (tokenDoc, changes) => { if (changes && "_regions" in changes && !("x" in changes || "y" in changes || "elevation" in changes)) resheet(tokenDoc); });
    // Roleplay zones: dnd5e's own uses and attack / damage rolls (Buxa's uses go through the item-use gate).
    env.Hooks.on("dnd5e.preUseActivity", (activity) => (roleplayLocked(activity?.actor) ? refuse() : true));
    for (const h of ["dnd5e.preRollAttackV2", "dnd5e.preRollDamageV2"]) env.Hooks.on(h, (config) => (roleplayLocked(config?.subject?.actor) ? refuse() : true));
  }

  return { mount, roleplayLocked, gate, kindOf, setStage: (s) => { stage = s; }, page };
}
