import { MODULE_ID } from "../../data/module.mjs";
import { AREA_KINDS, AREA_COLORS, areaFlag, kindOfRegion, samplePath, firstForbidden } from "../../core/scene/areas.mjs";
import { namedFields, namedChange, createNamedZones } from "./named-zones.mjs";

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
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const scene = () => env.canvas?.scene ?? null;
  const flagsOf = (r) => r._source?.flags?.[MODULE_ID] ?? {};
  const kindOf = (r) => kindOfRegion(flagsOf(r));
  let nextKind = "roleplay";
  let ui = null; // the Zones tool overlay (GM, while the tool is on)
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
    const zones = [...(sc?.regions ?? [])].filter((r) => kindOf(r) === "forbidden");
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
  function addControl(controls) {
    if (!env.game.user.isGM) return;
    const base = controls.regions?.tools ?? {};
    const pick = ["select", "rectangle", "polygon", "ellipse"].filter((k) => base[k]);
    const tools = Object.fromEntries(pick.map((k, i) => [k, { ...base[k], order: i + 1 }]));
    controls.buxaZones = {
      name: "buxaZones", order: (controls.regions?.order ?? 7) + 0.5, title: "BUXA.Area.Tool", icon: "fa-solid fa-vector-square", layer: "regions",
      visible: true, activeTool: "rectangle", tools,
      onChange: (_e, active) => { if (active) env.canvas?.regions?.activate(); toggleUi(active); }
    };
  }

  function toggleUi(on) {
    if (ui?.away) doc.removeEventListener("pointerdown", ui.away, true);
    ui?.el.remove();
    ui = null;
    if (!on) return;
    const el = doc.createElement("div");
    el.className = "bxf bxf-zonesui";
    doc.body.append(el);
    ui = { el, open: null };
    el.addEventListener("click", onUiClick);
    el.addEventListener("change", onUiChange);
    ui.away = (e) => { if (ui?.open && !e.target.closest?.(".bxf-zonesui__label")) { ui.open = null; draw(); } };
    doc.addEventListener("pointerdown", ui.away, true);
    draw();
  }

  /** The bar's X leaves the Zones tool (back to Tokens), which also removes the bar. */
  function closeTool() {
    toggleUi(false);
    env.ui?.controls?.activate?.({ control: "tokens" });
  }

  function draw() {
    if (!ui) return;
    const sc = scene();
    const chips = AREA_KINDS.map((k) => `<button type="button" class="bxf-zonesui__kind${k === nextKind ? " is-on" : ""}" style="--z: ${AREA_COLORS[k]}" data-area-kind="${k}">${esc(L(`BUXA.Area.Kind.${k}`))}</button>`).join("");
    const labels = [...(sc?.regions ?? [])].map((r) => {
      const k = kindOf(r);
      const b = r.bounds ?? r.object?.bounds;
      if (!b) return "";
      const p = env.canvas.clientCoordinatesFromCanvas({ x: b.x, y: b.y });
      const color = k ? AREA_COLORS[k] : "var(--bxf-ink-muted)";
      const open = ui.open === r.id ? panel(r, k) : "";
      return `<div class="bxf-zonesui__label" style="left:${Math.round(p.x)}px;top:${Math.round(p.y)}px;--z:${color}"><button type="button" data-area-open="${r.id}">${esc(k ? L(`BUXA.Area.Kind.${k}`) : L("BUXA.Area.Plain"))} · ${esc(r.name)}</button>${open}</div>`;
    }).join("");
    const x = `<button type="button" class="bxf-zonesui__x" data-area-close aria-label="${esc(L("BUXA.Common.Close"))}">✕</button>`;
    ui.el.innerHTML = `<div class="bxf-zonesui__bar"><span class="bxf-zonesui__hint">${esc(L("BUXA.Area.NewKind"))}</span>${chips}${x}</div>${labels}`;
  }

  function panel(r, k) {
    const opts = [["", L("BUXA.Area.Plain")], ...AREA_KINDS.map((x) => [x, L(`BUXA.Area.Kind.${x}`)])].map(([v, t]) => `<option value="${v}"${v === (k ?? "") ? " selected" : ""}>${esc(t)}</option>`).join("");
    const linked = k === "teleport" && flagsOf(r).zone ? "" : k === "teleport" ? `<p>${esc(L("BUXA.Area.LinkHint"))}</p>` : "";
    return `<div class="bxf-zonesui__box" data-area-id="${r.id}"><button type="button" class="bxf-zonesui__x" data-area-shut aria-label="${esc(L("BUXA.Common.Close"))}">✕</button><input type="text" data-area-field="name" value="${esc(r.name)}" aria-label="${esc(L("BUXA.Area.Name"))}">
<select data-area-field="kind" aria-label="${esc(L("BUXA.Area.Type"))}">${opts}</select><p>${esc(k ? L(`BUXA.Area.Does.${k}`) : L("BUXA.Area.Does.none"))}</p>${linked}${k === "named" ? namedFields(r, L) : ""}
${k === "roleplay" ? stageButtons(r) : ""}<button type="button" class="is-danger" data-area-remove="${r.id}">${esc(L("BUXA.Area.Remove"))}</button></div>`;
  }

  /** Board 103: Set up scenes and Start / Stop roleplay, in a roleplay zone's box. */
  function stageButtons(r) {
    if (!stage) return "";
    const n = stage.count(r.id);
    const on = stage.isLive(r.id);
    return `<div class="bxf-zonesui__stage"><button type="button" data-area-stage="open" data-id="${r.id}">${esc(L("BUXA.Stage.SetUp"))}</button>`
      + `<button type="button" class="is-primary" data-area-stage="${on ? "stop" : "start"}" data-id="${r.id}"${!n && !on ? " disabled" : ""}>${esc(L(on ? "BUXA.Stage.Stop" : "BUXA.Stage.Start"))}</button></div>`
      + `<p>${esc(n ? (n === 1 ? L("BUXA.Stage.NScenesOne") : F("BUXA.Stage.NScenes", { n })) : L("BUXA.Stage.NoScenes"))}</p>`;
  }

  async function onUiClick(e) {
    const sb = e.target.closest?.("[data-area-stage]");
    if (sb && stage) { await stage[sb.dataset.areaStage]?.(sb.dataset.id); return draw(); }
    if (e.target.closest?.("[data-area-close]")) return closeTool();
    if (e.target.closest?.("[data-area-shut]")) { ui.open = null; return draw(); }
    const kind = e.target.closest?.("[data-area-kind]");
    if (kind) { nextKind = kind.dataset.areaKind; return draw(); }
    const open = e.target.closest?.("[data-area-open]");
    if (open) { ui.open = ui.open === open.dataset.areaOpen ? null : open.dataset.areaOpen; return draw(); }
    const rm = e.target.closest?.("[data-area-remove]");
    if (rm) {
      const r = scene()?.regions.get(rm.dataset.areaRemove);
      const ok = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.Area.Remove") }, content: `<p>${esc(F("BUXA.Area.RemoveAsk", { name: r?.name ?? "?" }))}</p>` });
      if (ok && r) { await r.delete(); ui.open = null; draw(); }
    }
  }

  async function onUiChange(e) {
    // Board 99: a Named zone's own fields.
    const nf = e.target.closest?.("[data-area-named]");
    const nr = nf && scene()?.regions.get(nf.closest("[data-area-id]")?.dataset.areaId);
    if (nr) { await gateway.update(nr, namedChange(nr, nf.dataset.areaNamed, nf), { context: { action: "zone-named" } }); return draw(); }
    const box = e.target.closest?.("[data-area-field]");
    const r = scene()?.regions.get(box?.closest("[data-area-id]")?.dataset.areaId);
    if (!box || !r) return;
    if (box.dataset.areaField === "name") await gateway.update(r, { name: box.value.trim().slice(0, 80) || r.name }, { context: { action: "zone-name" } });
    else {
      const k = box.value;
      const del = () => new env.foundry.data.operators.ForcedDeletion();
      const changes = { [`flags.${MODULE_ID}.area`]: k ? areaFlag(k) : del() };
      if (k) changes.color = AREA_COLORS[k];
      // A plain region or another kind is no longer a linked teleport.
      if (k !== "teleport" && flagsOf(r).zone) changes[`flags.${MODULE_ID}.zone`] = del();
      await gateway.update(r, changes, { context: { action: "zone-kind" } });
    }
    draw();
  }

  /** A region drawn while the Zones tool is on gets the chosen kind, its colour and a name. */
  // Owner 2026-11-30: drawn zones came out as plain "Region". The Zones tool is "on" while its bar is open (ui), not
  // when Foundry's active control has our name (drawing can run under the Regions control).
  const zonesOn = () => ui !== null;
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
    if (!zonesOn() || userId !== env.game.user.id || kindOf(region)) return;
    gateway.update(region, zoneData(region, { name: region.name }), { context: { action: "zone-new" } });
  }

  function mount() {
    createNamedZones({ env }).mount();
    env.Hooks.on("getSceneControlButtons", addControl);
    env.Hooks.on("preCreateRegion", onPreCreate);
    env.Hooks.on("createRegion", onCreate);
    env.Hooks.on("preMoveToken", onPreMove);
    for (const h of ["createRegion", "updateRegion", "deleteRegion", "canvasPan", "canvasReady"]) env.Hooks.on(h, () => draw());
    env.Hooks.on("canvasTearDown", () => toggleUi(false));
    // Stepping into or out of a roleplay zone opens or closes the inventory on the open sheet.
    env.Hooks.on("moveToken", (tokenDoc) => { const a = tokenDoc.actor; if (a?.sheet?.rendered) a.sheet.render(); });
    // Roleplay zones: dnd5e's own uses and attack / damage rolls (Buxa's uses go through the item-use gate).
    env.Hooks.on("dnd5e.preUseActivity", (activity) => (roleplayLocked(activity?.actor) ? refuse() : true));
    for (const h of ["dnd5e.preRollAttackV2", "dnd5e.preRollDamageV2"]) env.Hooks.on(h, (config) => (roleplayLocked(config?.subject?.actor) ? refuse() : true));
  }

  return { mount, roleplayLocked, gate, kindOf, setStage: (s) => { stage = s; } };
}
