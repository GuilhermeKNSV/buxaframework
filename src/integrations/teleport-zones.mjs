import { MODULE_ID } from "../data/module.mjs";
import { readZone, zoneFromForm, enteredZones, leftZones, relativeOffset, zoneRows, zoneRef, parseRegionUuid, linkPlanAcross, zoneTargets, usersToPull } from "../core/scene/zones.mjs";

export const ZONE_OP = "zone.teleport";

/**
 * Teleport zones (owner 2026-11-29, board 93 A, "just a simple tp, no need to go wild"): Regions the GM drew in this
 * scene, linked in pairs from the GM drawer. Only the client of the user who moved the token reacts: when the token
 * stops inside a zone it asks (custom text) or shows a button over the token; yes moves it to the linked zone in
 * the same scene (Foundry's RegionDocument#teleportToken, "relative" placement), optionally behind a black screen.
 * Leaving and entering again works again. Verified V14 APIs: docs/foundry-api-notes.md (Scene Levels and Regions).
 * Owner 2026-12-05: a zone may lead to a zone in another scene. Moving a token between scenes needs the right to create
 * and delete tokens, so a player's jump is done by the active GM (authority channel), who checks the link, moves the
 * token and pulls the player (and players who were only watching it) to the other scene, like Foundry's Teleport.
 *
 * deps: { env, gateway, authority?, L, F, notify }
 */
export function createTeleportZones({ env, gateway, authority = null, L, F, notify }) {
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
  // Owner 2026-12-05: "it breaks and the player or me gets stuck and needs F5". The black screen never blocks the
  // mouse, and it lifts by itself after FADE_MAX even when no scene change or answer ever comes.
  const FADE_MAX = 8000;
  let fadeGuard = null;
  async function fade(on) {
    let el = doc.querySelector(".bxf-tpfade");
    if (!el) { el = doc.createElement("div"); el.className = "bxf bxf-tpfade"; doc.body.append(el); }
    el.getBoundingClientRect();
    el.classList.toggle("is-on", on);
    env.clearTimeout(fadeGuard);
    fadeGuard = on ? env.setTimeout(() => { fadeAfterArrival = false; fade(false); }, FADE_MAX) : null;
    await wait(on ? 420 : 520);
    if (!on && !el.classList.contains("is-on")) el.remove();
  }

  const offsetIn = (token, from) => {
    const center = token.object?.center ?? { x: token.x, y: token.y };
    const b = from.bounds;
    return relativeOffset(center, { x: b.x ?? b.left, y: b.y ?? b.top, width: b.width, height: b.height });
  };
  const regionAt = (uuid) => { const p = parseRegionUuid(uuid); return p ? env.game.scenes?.get(p.sceneId)?.regions?.get(p.regionId) ?? null : null; };
  let fadeAfterArrival = false;

  /** To another scene: the GM moves it (players may not create tokens), then the canvas changes with the pull. */
  async function goAcross(token, from, destUuid, zone) {
    const payload = { token: token.uuid, from: from.uuid, to: destUuid, offset: offsetIn(token, from) };
    if (zone.fade) await fade(true);
    fadeAfterArrival = zone.fade;
    const res = env.game.user.isGM ? await crossNow(payload, env.game.user.id) : authority ? await authority.request(ZONE_OP, payload) : { ok: false, error: "no-gm" };
    const out = env.game.user.isGM ? res : res.ok ? res.result : { ok: false, reason: res.error };
    if (!out?.ok) {
      fadeAfterArrival = false;
      notify("warn", out?.reason === "no-gm" ? L("BUXA.Zone.NoGm") : L("BUXA.Zone.Failed"));
      if (zone.fade) await fade(false);
      return;
    }
    // No scene change came (the GM moved a token nobody follows): lift the black screen anyway.
    env.setTimeout(() => { if (fadeAfterArrival) { fadeAfterArrival = false; fade(false); } }, 4000);
  }

  /**
   * GM: move a token through a zone to another scene. Only along a real link, only for the token's owner. → { ok, reason? }
   */
  async function crossNow({ token: tokenUuid, from: fromUuid, to: destUuid, offset }, senderId) {
    const sender = env.game.users.get(senderId);
    const token = env.foundry.utils.fromUuidSync(tokenUuid);
    const from = env.foundry.utils.fromUuidSync(fromUuid);
    const dest = regionAt(destUuid);
    if (!token || !from || !dest || token.parent !== from.parent) return { ok: false, reason: "gone" };
    if (!sender || !token.testUserPermission(sender, "OWNER")) return { ok: false, reason: "not-owner" };
    const zone = readZone(from._source?.flags?.[MODULE_ID]?.zone);
    if (!zone || zoneRef(zone.to, from.parent.id) !== destUuid) return { ok: false, reason: "no-link" };
    const origin = token.parent;
    const pull = usersToPull([...env.game.users], {
      sceneId: origin.id, mover: senderId,
      observes: (u) => !token.hidden && token.testUserPermission(u, "OBSERVER"),
      ownsOtherHere: (u) => origin.tokens.some((t) => t !== token && !t.hidden && t.testUserPermission(u, "OWNER"))
    });
    const safe = { x: Math.min(1, Math.max(0, Number(offset?.x) || 0.5)), y: Math.min(1, Math.max(0, Number(offset?.y) || 0.5)) };
    let moved;
    try {
      moved = await dest.teleportToken(token, { placement: "relative", offset: safe, snap: true, pan: false });
    } catch (err) {
      env.console?.warn?.("Buxa | teleport across scenes failed", err);
      return { ok: false, reason: "failed" };
    }
    const view = { controlledTokens: [moved.id] };
    if (pull.length) dest.parent.pullUsers(pull, view);
    if (senderId === env.game.user.id && origin.isView) await dest.parent.view(view);
    return { ok: true };
  }

  async function go(token, fromId, zone) {
    close();
    const zones = zonesOf(token.parent);
    const from = zones.get(fromId)?.doc;
    const destUuid = zoneRef(zone.to, token.parent.id);
    if (from && parseRegionUuid(destUuid)?.sceneId !== token.parent.id) {
      if (!regionAt(destUuid)) return notify("warn", L("BUXA.Zone.Gone"));
      return goAcross(token, from, destUuid, zone);
    }
    const dest = zones.get(zone.to)?.doc;
    if (!from || !dest) return notify("warn", L("BUXA.Zone.Gone"));
    const offset = offsetIn(token, from);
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
    authority?.register(ZONE_OP, ({ payload, senderId }) => crossNow(payload ?? {}, senderId));
    env.Hooks.on("canvasReady", () => { if (fadeAfterArrival) { fadeAfterArrival = false; env.setTimeout(() => fade(false), 150); } });
    env.Hooks.on("moveToken", (...a) => { onMove(...a).catch((e) => env.console?.warn?.("Buxa | zone", e)); });
    env.Hooks.on("canvasPan", place);
    env.Hooks.on("refreshToken", (t) => { if (ui && t.document?.id === ui.tokenId) place(); });
    // A token that already stands in a zone is not asked when it shuffles inside it.
    env.Hooks.on("canvasReady", () => { close(); inside.clear(); for (const t of scene()?.tokens ?? []) if (t.isOwner) inside.set(t.id, zoneIdsOf(t)); });
    env.Hooks.on("deleteToken", (t) => { inside.delete(t.id); if (ui?.tokenId === t.id) close(); });
  }

  /* GM drawer: list, link and configure. */
  // The scene the GM is looking at (set as soon as a view starts, before the canvas is ready), not the active one.
  const viewed = () => env.game.scenes?.viewed ?? scene();
  const nameOfRegion = (r) => r?.name || L("BUXA.Zone.Unnamed");
  /** A link's name in the drawer: the region, with its scene when it is another one. */
  const linkName = (to, here) => {
    const r = here ? regionAt(zoneRef(to, here.id)) : null;
    if (!r) return L("BUXA.Zone.Gone");
    return r.parent?.id === here.id ? nameOfRegion(r) : `${r.parent.navName || r.parent.name} · ${nameOfRegion(r)}`;
  };
  const rows = () => {
    const here = viewed();
    if (!here) return [];
    const zones = zonesOf(here);
    return zoneRows(zones, (id) => nameOfRegion(zones.get(id)?.doc)).map((row) => (row.zone ? { ...row, toName: linkName(row.zone.to, here) } : row));
  };
  /** "Goes to": this scene's regions, then every other scene's (owner 2026-12-05). */
  const targets = (selfId) => {
    const here = viewed();
    const scenes = [...(env.game.scenes ?? [])].map((s) => ({ id: s.id, name: s.navName || s.name, regions: [...(s.regions ?? [])].map((r) => ({ id: r.id, name: nameOfRegion(r) })) }));
    return zoneTargets(scenes, here?.id, selfId, L("BUXA.Zone.ThisScene"));
  };
  async function save(id, input) {
    const here = viewed();
    const r = here?.regions?.get(id);
    if (!r) return notify("warn", L("BUXA.Zone.Gone"));
    const name = typeof input.name === "string" ? input.name.trim().slice(0, 80) : "";
    if (name && name !== r.name) await gateway.update(r, { name }, { context: { action: "zone-name" } });
    const next = zoneFromForm(input);
    // Every region of every scene, so a link to another scene is set on both ends.
    const all = new Map();
    for (const s of env.game.scenes ?? []) for (const reg of s.regions ?? []) all.set(reg.uuid, { sceneId: s.id, zone: readZone(reg._source?.flags?.[MODULE_ID]?.zone), doc: reg });
    const writes = linkPlanAcross(all, r.uuid, next);
    for (const [uuid, flag] of Object.entries(writes)) {
      const d = all.get(uuid)?.doc;
      if (d) await gateway.updateFlag(d, "zone", () => flag, { context: { action: "zone-link" } });
    }
    notify("info", next ? F("BUXA.Zone.Linked", { a: name || r.name, b: linkName(next.to, here) }) : L("BUXA.Zone.Off"));
  }

  return { mount, rows, targets, save, close, crossNow };
}
