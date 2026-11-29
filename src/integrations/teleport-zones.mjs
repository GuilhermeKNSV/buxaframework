import { MODULE_ID } from "../data/module.mjs";
import { readZone, zoneFromForm, linkPlan, enteredZones, leftZones, relativeOffset, zoneRows } from "../core/scene/zones.mjs";

/**
 * Teleport zones (owner 2026-11-29, board 93 A, "just a simple tp, no need to go wild"): Regions the GM drew in this
 * scene, linked in pairs from the GM drawer. Only the client of the user who moved the token reacts: when the token
 * stops inside a zone it asks (custom text) or shows a button over the token; yes moves it to the linked zone in
 * the same scene (Foundry's RegionDocument#teleportToken, "relative" placement), optionally behind a black screen.
 * Leaving and entering again works again. Verified V14 APIs: docs/foundry-api-notes.md (Scene Levels and Regions).
 *
 * deps: { env, gateway, L, F, notify }
 */
export function createTeleportZones({ env, gateway, L, F, notify }) {
  const doc = env.document;
  const inside = new Map(); // tokenId → Set of zone region ids the token stands in
  let ui = null; // { el, tokenId, zoneId }
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  const scene = () => env.canvas?.scene ?? null;
  function zonesOf(sc = scene()) {
    const out = new Map();
    for (const r of sc?.regions ?? []) out.set(r.id, { doc: r, zone: readZone(r._source?.flags?.[MODULE_ID]?.zone) });
    return out;
  }
  const zoneIdsOf = (token) => new Set([...(token.regions ?? [])].filter((r) => readZone(r._source?.flags?.[MODULE_ID]?.zone)).map((r) => r.id));

  function close() { ui?.el.remove(); ui = null; }

  function place() {
    if (!ui) return;
    const t = scene()?.tokens.get(ui.tokenId)?.object;
    if (!t) return close();
    const p = env.canvas.clientCoordinatesFromCanvas({ x: t.center.x, y: t.y });
    ui.el.style.left = `${Math.round(p.x)}px`;
    ui.el.style.top = `${Math.round(p.y)}px`;
  }

  function show(token, zoneId, zone) {
    close();
    const el = doc.createElement("div");
    el.className = "bxf bxf-tpz";
    el.innerHTML = zone.type === "button"
      ? `<button type="button" class="bxf-tpz__go" data-tpz="go">${esc(zone.button || L("BUXA.Zone.Go"))}</button>`
      : `<b class="bxf-tpz__q">${esc(zone.text || L("BUXA.Zone.Ask"))}</b><span class="bxf-tpz__row"><button type="button" class="bxf-tpz__go" data-tpz="go">${L("BUXA.Zone.Go")}</button><button type="button" data-tpz="stay">${L("BUXA.Zone.Stay")}</button></span>`;
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-tpz]");
      if (!b) return;
      if (b.dataset.tpz === "stay") return close();
      go(token, zoneId, zone);
    });
    doc.body.append(el);
    ui = { el, tokenId: token.id, zoneId };
    place();
  }

  const wait = (ms) => new Promise((r) => env.setTimeout(r, ms));
  async function fade(on) {
    let el = doc.querySelector(".bxf-tpfade");
    if (!el) { el = doc.createElement("div"); el.className = "bxf bxf-tpfade"; doc.body.append(el); }
    el.getBoundingClientRect();
    el.classList.toggle("is-on", on);
    await wait(on ? 420 : 520);
    if (!on) el.remove();
  }

  async function go(token, fromId, zone) {
    close();
    const zones = zonesOf(token.parent);
    const from = zones.get(fromId)?.doc;
    const dest = zones.get(zone.to)?.doc;
    if (!from || !dest) return notify("warn", L("BUXA.Zone.Gone"));
    const t = token.object;
    const center = t?.center ?? { x: token.x, y: token.y };
    const b = from.bounds;
    const offset = relativeOffset(center, { x: b.x ?? b.left, y: b.y ?? b.top, width: b.width, height: b.height });
    // The landing zone counts as already entered: arriving must not ask again.
    inside.set(token.id, new Set([dest.id]));
    if (zone.fade) await fade(true);
    try {
      await dest.teleportToken(token, { placement: "relative", offset, snap: true, pan: zone.fade ? { duration: 0, force: true } : true });
    } catch (err) {
      notify("warn", L("BUXA.Zone.Failed"));
      env.console?.warn?.("Buxa | teleport failed", err);
    }
    if (zone.fade) { await wait(150); await fade(false); }
  }

  async function onMove(token, movement, _op, user) {
    if (!user?.isSelf || token.parent !== scene()) return;
    // Teleports and other displacements only record where the token is.
    const displaced = movement?.passed?.waypoints?.at?.(-1)?.action === "displace";
    const anim = token.object?.movementAnimationPromise;
    if (anim) await anim;
    if (token.movement?.id && movement?.id && token.movement.id !== movement.id) return; // a newer move follows
    const before = inside.get(token.id) ?? new Set();
    const now = zoneIdsOf(token);
    inside.set(token.id, now);
    if (ui?.tokenId === token.id && leftZones(before, now).includes(ui.zoneId)) close();
    if (displaced) return;
    const id = enteredZones(before, now)[0];
    const z = id ? zonesOf(token.parent).get(id)?.zone : null;
    if (z) show(token, id, z);
  }

  function mount() {
    env.Hooks.on("moveToken", (...a) => { onMove(...a).catch((e) => env.console?.warn?.("Buxa | zone", e)); });
    env.Hooks.on("canvasPan", place);
    env.Hooks.on("refreshToken", (t) => { if (ui && t.document?.id === ui.tokenId) place(); });
    // A token that already stands in a zone is not asked when it shuffles inside it.
    env.Hooks.on("canvasReady", () => { close(); inside.clear(); for (const t of scene()?.tokens ?? []) if (t.isOwner) inside.set(t.id, zoneIdsOf(t)); });
    env.Hooks.on("deleteToken", (t) => { inside.delete(t.id); if (ui?.tokenId === t.id) close(); });
  }

  /* GM drawer: list, link and configure. */
  const rows = () => {
    const zones = zonesOf();
    return zoneRows(zones, (id) => zones.get(id)?.doc.name || L("BUXA.Zone.Unnamed"));
  };
  async function save(id, input) {
    const zones = zonesOf();
    const r = zones.get(id);
    if (!r) return notify("warn", L("BUXA.Zone.Gone"));
    const name = typeof input.name === "string" ? input.name.trim().slice(0, 80) : "";
    if (name && name !== r.doc.name) await gateway.update(r.doc, { name }, { context: { action: "zone-name" } });
    const next = zoneFromForm(input);
    const writes = linkPlan(zones, id, next);
    for (const [rid, flag] of Object.entries(writes)) {
      const d = zones.get(rid)?.doc;
      if (d) await gateway.updateFlag(d, "zone", () => flag, { context: { action: "zone-link" } });
    }
    notify("info", next ? F("BUXA.Zone.Linked", { a: name || r.doc.name, b: zones.get(next.to)?.doc.name ?? "" }) : L("BUXA.Zone.Off"));
  }

  return { mount, rows, save, close };
}
