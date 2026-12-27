import { MODULE_ID } from "../data/module.mjs";
import { readZone, enteredZones, leftZones, relativeOffset, zoneRef, parseRegionUuid, usersToPull, crossScene } from "../core/scene/zones.mjs";
import { firstDrop } from "../core/scene/areas.mjs";
import { fallLevel } from "../core/mapping/areas.mjs";
import { esc } from "../core/html.mjs";
import { isPicture } from "../core/summons/summon.mjs";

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
 * Buxa Mapping (2026-12-26): an "instant" zone goes at once (stairs between floors), and a zone with a `level` is a fall:
 * one way, straight down on the same spot. A walk that would cross a fall stops there and drops; flying and jumping pass over it.
 *
 * Linking is made in the Zones panel (board 115 B, ui/scene/teleport-link.mjs).
 * deps: { env, authority?, L, notify }
 */
export function createTeleportZones({ env, authority = null, L, notify }) {
  const doc = env.document;
  const inside = new Map(); // tokenId → Set of zone region ids the token stands in
  let ui = null; // { el, tokenId, zoneId }

  const scene = () => env.canvas?.scene ?? null;
  function zonesOf(sc = scene()) {
    const out = new Map();
    for (const r of sc?.regions ?? []) out.set(r.id, { doc: r, zone: readZone(r._source?.flags?.[MODULE_ID]?.zone) });
    return out;
  }
  const zoneIdsOf = (token) => new Set([...(token.regions ?? [])].filter((r) => readZone(r._source?.flags?.[MODULE_ID]?.zone)).map((r) => r.id));

  // Several of the user's tokens entering zones together: each asks in turn (bug hunt 2026-12-06). next=false drops
  // the waiting asks too (a scene change, a jump to another map).
  const queue = []; // { token, zoneId, zone }
  function close(next = true) {
    ui?.el.remove(); ui = null;
    if (!next) { queue.length = 0; return; }
    while (queue.length) {
      const q = queue.shift();
      if (inside.get(q.token.id)?.has(q.zoneId) && scene()?.tokens.get(q.token.id)) return show(q.token, q.zoneId, q.zone);
    }
  }

  function place() {
    if (!ui) return;
    const t = scene()?.tokens.get(ui.tokenId)?.object;
    if (!t) return close();
    const p = env.canvas.clientCoordinatesFromCanvas({ x: t.center.x, y: t.y });
    ui.el.style.left = `${Math.round(p.x)}px`;
    ui.el.style.top = `${Math.round(p.y)}px`;
  }

  /**
   * Owner 2026-12-15: big maps took so long to load that players sat on a loading screen. While the ask is up, the
   * other map's pictures load in the background, so going there is quick.
   */
  function preload(token, zone) {
    const sceneId = parseRegionUuid(zoneRef(zone.to, token.parent?.id))?.sceneId;
    if (sceneId && sceneId !== token.parent?.id) env.game.scenes?.preload?.(sceneId)?.catch?.(() => {});
  }

  /**
   * Opens a map on this client, waiting for a map still loading first (Foundry refuses to switch then, which used to
   * leave a player on a map where their token no longer was: all black). → true when that map is shown.
   */
  async function viewSafely(sc, options = {}) {
    if (!sc) return false;
    for (let i = 0; i < 240 && env.canvas?.loading; i++) await wait(250);
    if (env.canvas?.scene?.id === sc.id) return true;
    try { await sc.view(options); } catch (err) { env.console?.warn?.("Buxa | teleport view failed", err); }
    return env.canvas?.scene?.id === sc.id;
  }

  function show(token, zoneId, zone) {
    preload(token, zone);
    const waiting = queue.findIndex((q) => q.token.id === token.id);
    if (waiting >= 0) queue.splice(waiting, 1);
    if (ui && ui.tokenId !== token.id) { queue.push({ token, zoneId, zone }); return; }
    ui?.el.remove();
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
    // This client opens the other map itself (with the moved token picked), however long a load before it takes.
    if (!env.game.user.isGM) {
      const sc = env.game.scenes?.get(parseRegionUuid(destUuid)?.sceneId);
      const shown = await viewSafely(sc, out.tokenId ? { controlledTokens: [out.tokenId] } : {});
      if (!shown) notify("warn", L("BUXA.Zone.Failed"));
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
    // 0 is a real edge of the zone, not "missing" (was `|| 0.5`, which sent left/top-edge arrivals to the middle).
    const unit = (v) => { const n = Number(v); return Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0.5)); };
    const safe = { x: unit(offset?.x), y: unit(offset?.y) };
    let moved;
    try {
      moved = await dest.teleportToken(token, { placement: "relative", offset: safe, snap: true, pan: false });
    } catch (err) {
      env.console?.warn?.("Buxa | teleport across scenes failed", err);
      return { ok: false, reason: "failed" };
    }
    const view = { controlledTokens: [moved.id] };
    if (pull.length) dest.parent.pullUsers(pull, view);
    if (senderId === env.game.user.id && origin.isView) await viewSafely(dest.parent, view);
    return { ok: true, tokenId: moved.id };
  }

  async function go(token, fromId, zone) {
    close(!crossScene(zone, token.parent.id));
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
    // To another floor: Foundry's own teleport would keep the token's old height.
    const level = dest.levels?.size === 1 ? [...dest.levels][0] : null;
    try {
      if (level && level !== token._source.level) {
        const c = token.getCenterPoint(token._source), b = dest.bounds, { x, y } = token._source;
        const at = { x: b.x + offset.x * b.width - (c.x - x), y: b.y + offset.y * b.height - (c.y - y) };
        await toFloor(token, { x: Math.round(at.x), y: Math.round(at.y), level });
      } else await dest.teleportToken(token, { placement: "relative", offset, snap: zone.type !== "instant", pan: zone.fade ? { duration: 0, force: true } : true });
    } catch (err) {
      notify("warn", L("BUXA.Zone.Failed"));
      env.console?.warn?.("Buxa | teleport failed", err);
    }
    if (zone.fade) { await wait(150); await fade(false); }
  }

  // ── Falls ─────────────────────────────────────────────────────────────────────────────────
  const OVER = new Set(["fly", "jump", "blink", "displace"]);
  const floor = (sc, id) => { const l = sc.levels?.get(id); return l?.elevation?.base ?? l?.elevation?.bottom ?? 0; };
  const falls = (token) => [...zonesOf(token.parent).values()].filter((z) => z.zone?.level && (z.doc.includedInLevel?.(token._source.level) ?? true));

  /** Before a walk: one that crosses a fall ends at its edge instead. */
  function onPreMove(token, move) {
    if (isPicture(token)) return true;
    const list = falls(token).filter((z) => !token.regions?.has?.(z.doc));
    if (!list.length) return true;
    const path = [move.origin, ...(move.passed?.waypoints ?? []), ...(move.pending?.waypoints ?? [])].filter(Boolean);
    const base = floor(token.parent, token._source.level);
    const points = path.map((w) => { const c = token.getCenterPoint(w); return { x: c.x, y: c.y, elevation: w.elevation ?? 0, over: OVER.has(w.action) || (w.elevation ?? 0) > base }; });
    const hit = firstDrop(points, (token.parent.grid?.size ?? 100) / 8, (p) => list.some((z) => z.doc.testPoint(p)));
    // The last step of the walk is in it: nothing to cut short.
    if (!hit || (hit.i === path.length - 1 && hit.t === 1)) return true;
    const a = path[hit.i - 1], b = path[hit.i], at = (k) => a[k] + (b[k] - a[k]) * hit.t;
    const way = [...path.slice(1, hit.i), { ...b, x: at("x"), y: at("y") }].map(({ x, y, elevation, action }) => ({ x, y, elevation, action, explicit: true, snapped: false }));
    env.setTimeout(() => token.move(way).catch((err) => env.console?.warn?.("Buxa | fall", err)), 0);
    return false;
  }

  /** Another floor. Players' screens follow by themselves; the GM's only does here, when it was on the token. */
  async function toFloor(token, at) {
    const sc = token.parent, follow = env.game.user.isGM && sc.isView && token.object?.controlled && env.canvas.level?.id === token._source.level;
    await token.move({ ...at, elevation: floor(sc, at.level), action: "displace" });
    if (follow && token._source.level === at.level) await sc.view({ level: at.level, controlledTokens: [token.id] });
  }

  /** Down it goes, and on if there is another fall right below. */
  async function drop(token) {
    for (let i = 0; i < 12; i++) {
      const z = falls(token).find((f) => token.regions?.has?.(f.doc));
      const level = z && fallLevel(token.parent._source, token._source.level, z.zone.level);
      if (!level) return;
      const { x, y } = token._source;
      await toFloor(token, { x, y, level });
      if (token._source.level !== level) return;
      inside.set(token.id, zoneIdsOf(token));
    }
  }

  async function onMove(token, movement, _op, user) {
    if (!user?.isSelf || token.parent !== scene() || isPicture(token)) return;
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
    if (z?.level) { if (movement?.passed?.waypoints?.at?.(-1)?.action !== "fly" && token._source.elevation <= floor(token.parent, token._source.level)) await drop(token); } else if (z?.type === "instant") await go(token, id, z);
    else if (z) show(token, id, z);
  }

  function mount() {
    authority?.register(ZONE_OP, ({ payload, senderId }) => crossNow(payload ?? {}, senderId));
    env.Hooks.on("canvasReady", () => { if (fadeAfterArrival) { fadeAfterArrival = false; env.setTimeout(() => fade(false), 150); } });
    env.Hooks.on("preMoveToken", onPreMove);
    env.Hooks.on("moveToken", (...a) => { onMove(...a).catch((e) => env.console?.warn?.("Buxa | zone", e)); });
    env.Hooks.on("canvasPan", place);
    env.Hooks.on("refreshToken", (t) => { if (ui && t.document?.id === ui.tokenId) place(); });
    // A token that already stands in a zone is not asked when it shuffles inside it.
    env.Hooks.on("canvasReady", () => { close(false); inside.clear(); for (const t of scene()?.tokens ?? []) if (t.isOwner) inside.set(t.id, zoneIdsOf(t)); });
    // A trapdoor opens under whoever stands on it. The GM's client wrote it, and may move every token.
    env.Hooks.on("updateRegion", async (region, changed, _options, userId) => {
      if (userId !== env.game.user.id || changed.flags?.[MODULE_ID]?.mapping?.state !== "open" || !readZone(region._source.flags?.[MODULE_ID]?.zone)?.level) return;
      const base = floor(region.parent, region._source.levels[0]);
      for (const t of [...region.parent.tokens]) if (region._source.levels.includes(t._source.level) && t._source.elevation <= base && t.regions?.has?.(region) && !isPicture(t)) await drop(t).catch((e) => env.console?.warn?.("Buxa | trapdoor", e));
    });
    env.Hooks.on("deleteToken", (t) => { inside.delete(t.id); if (ui?.tokenId === t.id) close(); });
  }

  return { mount, close, crossNow };
}
