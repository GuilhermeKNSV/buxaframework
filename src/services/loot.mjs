import { maskData } from "../core/items/live.mjs";
import { AuthorityRejection } from "./authority.mjs";
import { readLoot, makeRecord, centerOf, distanceUnits, clampInside, quickDropPoint } from "../core/loot/records.mjs";
import { seesPast } from "../core/loot/sight.mjs";
import { floorOf, reachPoint, sameFloor, withLook } from "../core/loot/floor.mjs";
import { createLootEdit } from "./loot-edit.mjs";

/**
 * Loot on the scene (spec scene-items R1-R14, R28, R33, R43, R50-R56; owner order: inventory + looting first).
 * Only the active GM writes scene loot (R3): players send requests through the authority channel and the GM
 * checks ownership, links and distance with the server-given sender (R6). Every transfer writes the
 * destination first, then removes the source; a failure rolls the destination back (R14).
 *
 * deps: { gateway, authority, inventory, getRules, foundry: { scene(id), actor(uuid), user(id), tokensOf(actor, scene),
 *         grid(scene) → { size, distance, rect }, wallsOf(scene, token)? → [wall data] (null: the scene has no token vision), createWorldItem(data)?, deleteWorldItem(item)?, canCreateItems(user)? },
 *         newId(), now(), events?, logger }
 */
export function createLoot({ gateway, authority, inventory, getRules, foundry: F, newId, now = () => Date.now(), events, logger }) {
  const flagOf = (scene) => scene._source?.flags?.buxaframework?.loot;
  const reject = (why) => { throw new AuthorityRejection(why); };
  let saleCheck = null;

  /** A map point from a request: two finite numbers, never NaN saved into the scene (that would damage it). */
  function validPoint(p) {
    if (!p || !Number.isFinite(Number(p.x)) || !Number.isFinite(Number(p.y))) reject("bad-point");
    return { x: Number(p.x), y: Number(p.y) };
  }

  function lootOf(scene) {
    const { loot, problem } = readLoot(flagOf(scene));
    if (problem && problem !== "unversioned" && problem !== "unknown-version") reject("scene-damaged");
    return loot;
  }

  async function writeLoot(scene, produce, action) {
    const rev = flagOf(scene)?.rev ?? 0;
    // A refusal raised while producing (record gone or changed at write time) keeps its own reason.
    let refused = null;
    const res = await gateway.updateFlag(scene, "loot", (cur) => {
      try { return produce(readLoot(cur).loot); } catch (err) { if (err instanceof AuthorityRejection) refused = err; throw err; }
    }, { expectedRev: rev, context: { action } });
    if (refused) throw refused;
    // A preUpdate hook that cancelled the write saved nothing: the item move must roll back, not go on.
    if (!res.ok || res.cancelled) reject(res.reason === "stale" ? "busy" : "write-failed");
    events?.emit?.("loot:changed", { sceneId: scene.id, action });
    return res;
  }

  /** The requesting user's actor, checked: they own it, and (players) it has a token on this scene (R9, R50). */
  async function requester(payload, senderId, scene) {
    const user = F.user(senderId);
    if (!user) reject("not-allowed");
    const actor = await F.actor(payload.actorUuid);
    if (!actor || !actor.testUserPermission(user, "OWNER")) reject("not-allowed");
    // An actor with no token of its own (the party's storage) acts from the player's own character on this scene
    // (multiplayer audit 2026-11-27: players could not drop to or pick up into the party storage).
    const own = F.tokensOf(actor, scene)[0] ?? null;
    const mine = !own && user.character && user.character.id !== actor.id ? F.tokensOf(user.character, scene)[0] ?? null : null;
    const token = own ?? mine;
    if (!user.isGM && !token) reject("no-token");
    return { user, actor, token };
  }

  const tokenCenter = (token, grid) => ({ x: token.x + (token.width * grid.size) / 2, y: token.y + (token.height * grid.size) / 2 });

  /** Owner 2026-12-22: a wall stands between the player's token and the item (the player cannot see it). */
  const unseen = (scene, token, record) => {
    const walls = F.wallsOf?.(scene, token);
    return Boolean(token && walls?.length) && !seesPast(tokenCenter(token, F.grid(scene)), record, walls);
  };

  /** The item lies on another floor of the map than this token. */
  const otherFloor = (scene, token, record) => Boolean(token) && !sameFloor(token.level, floorOf(record, scene.levels));
  /** The floor something put down lands on: the token's; the GM's own drops, the floor the GM is looking at. */
  const landsOn = (scene, user, token, asked) => { const id = user.isGM && scene.levels?.has?.(asked) ? asked : token?.level; return scene.levels?.has?.(id) ? id : null; };

  /** GM side: drop items from an actor onto the scene (R13, R14, R43, R52). */
  async function handleDrop({ payload, senderId }) {
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    const { user, actor, token } = await requester(payload, senderId, scene);
    const rules = getRules();
    const grid = F.grid(scene);
    const item = inventory.itemsOf(actor).find((i) => i.id === payload.itemId) ?? reject("missing");
    const quantity = payload.quantity ?? item.quantity;
    if (!(Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= item.quantity)) reject("bad-amount");
    // A named point is checked like every other one (NaN in the scene flag would damage all its loot).
    let point = payload.point == null ? null : validPoint(payload.point);
    const loot = lootOf(scene);
    if (!point) {
      if (!token) reject("no-token");
      point = quickDropPoint(tokenCenter(token, grid), grid.size, grid.rect, Object.values(loot.items).map(centerOf));
    }
    point = clampInside(point, grid.size, grid.rect);
    if (!user.isGM && rules.dropRange.enabled && distanceUnits(tokenCenter(token, grid), point, grid.size, grid.distance) > rules.dropRange.distance) reject("too-far");
    const origin = actor.items.get(item.id).uuid;
    // Out of the character first: a bag packs everything inside it into its own data (storage R17), so the record
    // carries the contents. If the scene write fails, the item (and its contents) go back.
    const out = await inventory.takeOut(actor, item.id, quantity);
    if (!out.ok) reject(out.reason);
    const record = makeRecord({ id: newId(), data: out.data, quantity, point, size: grid.size, origin, at: now(), level: landsOn(scene, user, token, payload.level) });
    try {
      await writeLoot(scene, (l) => ({ ...l, items: { ...l.items, [record.id]: record } }), "loot-drop");
    } catch (err) {
      await out.restore?.().catch((e) => logger.error("loot drop rollback failed", e));
      throw err;
    }
    return { recordId: record.id, point };
  }

  /** GM side: pick up from the ground into an actor (R10, R13, R14, R53). */
  async function handlePickup({ payload, senderId }) {
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    const { user, actor, token } = await requester(payload, senderId, scene);
    const rules = getRules();
    if (!user.isGM && !rules.looting) reject("looting-off");
    const loot = lootOf(scene);
    const record = loot.items[payload.recordId] ?? reject("gone");
    // Owner 2026-11-29: a locked item stays on the map for players.
    if (record.pinned) reject("pinned");
    if (record.locked && !user.isGM) reject("locked");
    if (record.invisible && !user.isGM) reject("invisible");
    if (!user.isGM && otherFloor(scene, token, record)) reject("too-far");
    if (!user.isGM && unseen(scene, token, record)) reject("not-seen");
    if (!user.isGM && saleCheck?.(scene, record)) reject("for-sale");
    if (payload.expectQuantity !== undefined && payload.expectQuantity !== record.quantity) reject("changed");
    const quantity = payload.quantity ?? record.quantity;
    if (!(Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= record.quantity)) reject("bad-amount");
    const grid = F.grid(scene);
    if (!user.isGM && distanceUnits(tokenCenter(token, grid), centerOf(record), grid.size, grid.distance) > rules.lootDistance) reject("too-far");
    // A drag from the map onto the sheet names the cell it was released over (R40); anything else: first fit.
    const p = payload.prefer;
    const prefer = p && Number.isInteger(p.x) && Number.isInteger(p.y) && p.x >= 0 && p.y >= 0 && p.x < 100 && p.y < 100 ? { x: p.x, y: p.y } : null;
    const got = await inventory.receive(actor, { ...record.data, system: { ...record.data.system, quantity } }, { prefer, join: false });
    if (!got.ok) reject(got.reason);
    try {
      await writeLoot(scene, (l) => {
        const items = { ...l.items };
        // Checked again at write time: a second pickup of the same record (double click, two players, a ground bag
        // changed meanwhile) must not take what already left; the item that arrived is removed again below.
        if (!items[record.id] || (items[record.id].rev ?? 0) !== (record.rev ?? 0) || items[record.id].quantity < quantity) reject("changed");
        const left = items[record.id].quantity - quantity;
        if (left > 0) items[record.id] = { ...items[record.id], quantity: left, rev: (items[record.id].rev ?? 0) + 1 };
        else delete items[record.id];
        return { ...l, items };
      }, "loot-pickup");
    } catch (err) {
      await (got.undo?.() ?? actor.deleteEmbeddedDocuments("Item", [got.id])).catch((e) => logger.error("loot pickup rollback failed", e));
      throw err;
    }
    await got.join?.();
    return { itemId: got.id, name: record.name, quantity, actorName: actor.name, overflow: got.overflow };
  }

  /** What lies on the map of a world item: under its made-up name while unidentified, and remembering it (items R63). */
  function dataOf(source) {
    const data = maskData(source.toObject());
    return { ...data, flags: { ...(data.flags ?? {}), buxaframework: { ...(data.flags?.buxaframework ?? {}), origin: source.uuid } } };
  }

  /** GM side: a world item copied onto the scene (D1: the world item stays as a template). */
  async function handlePlace({ payload, senderId }) {
    const user = F.user(senderId);
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    // A copy of a world item on the map is the GM's tool: a player could otherwise make endless copies to pick up.
    if (!user?.isGM) reject("not-allowed");
    const source = await F.actor(payload.itemUuid);
    if (!source || !source.testUserPermission(user, "OBSERVER")) reject("not-allowed");
    lootOf(scene);
    const grid = F.grid(scene);
    const point = clampInside(validPoint(payload.point), grid.size, grid.rect);
    const data = dataOf(source);
    const record = makeRecord({ id: newId(), data, quantity: data.system?.quantity ?? 1, point, size: grid.size, origin: source.uuid, at: now(), level: landsOn(scene, user, null, payload.level) });
    await writeLoot(scene, (l) => ({ ...l, items: { ...l.items, [record.id]: record } }), "loot-place");
    return { recordId: record.id };
  }

  /** GM side: move a ground item (GM only for now; player moves are a later setting, R20). */
  async function handleMove({ payload, senderId }) {
    const user = F.user(senderId);
    if (!user?.isGM) reject("not-allowed");
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    lootOf(scene);
    const grid = F.grid(scene);
    const point = clampInside(validPoint(payload.point), grid.size, grid.rect);
    await writeLoot(scene, (l) => {
      const rec = l.items[payload.recordId] ?? reject("gone");
      if (rec.pinned) reject("pinned");
      return { ...l, items: { ...l.items, [rec.id]: { ...rec, x: point.x - rec.size / 2, y: point.y - rec.size / 2, rev: (rec.rev ?? 0) + 1 } } };
    }, "loot-move");
    return { ok: true };
  }

  /**
   * Ground item → Items sidebar (owner request): a world item is created first, then the record leaves the
   * scene; a failure deletes the new world item. Needs permission to create items (GMs by default).
   */
  async function handleToWorld({ payload, senderId }) {
    const user = F.user(senderId) ?? reject("not-allowed");
    if (!F.createWorldItem || !F.canCreateItems?.(user)) reject("not-allowed");
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    const record = lootOf(scene).items[payload.recordId] ?? reject("gone");
    if (record.pinned) reject("pinned");
    if (record.locked && !user.isGM) reject("locked");
    if (record.invisible && !user.isGM) reject("invisible");
    if (!user.isGM && saleCheck?.(scene, record)) reject("for-sale");
    const created = await F.createWorldItem({ ...record.data, system: { ...record.data.system, quantity: record.quantity } });
    if (!created) reject("write-failed");
    try {
      await writeLoot(scene, (l) => {
        const items = { ...l.items };
        // Already gone or changed (a double click): the new world item is deleted again below.
        if (!items[record.id] || (items[record.id].rev ?? 0) !== (record.rev ?? 0)) reject("changed");
        delete items[record.id];
        return { ...l, items };
      }, "loot-to-world");
    } catch (err) {
      // The rollback never hides the real error (no deleteWorldItem, or one that throws or returns no promise).
      const failed = (e) => logger.error(`loot to-world rollback failed: world item ${created.id ?? "?"} stays`, e);
      if (typeof F.deleteWorldItem !== "function") failed("no deleteWorldItem");
      else {
        try { await F.deleteWorldItem(created); } catch (e) { failed(e); }
      }
      throw err;
    }
    return { name: record.name, quantity: record.quantity, itemId: created.id };
  }

  // ---- GM drawer tools (board 35) ----------------------------------------------------------------------
  const gmOnly = (senderId) => { if (!F.user(senderId)?.isGM) reject("not-allowed"); };
  const ids = (list) => (Array.isArray(list) ? list.filter((x) => typeof x === "string").slice(0, 500) : []);

  /** Hide or show the shadow and beam of ground items (they look like part of the scene until picked up). */
  async function handleQuiet({ payload, senderId }) {
    gmOnly(senderId);
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    lootOf(scene);
    const pick = ids(payload.recordIds);
    await writeLoot(scene, (l) => {
      const items = { ...l.items };
      for (const id of pick) if (items[id]) items[id] = { ...items[id], quiet: payload.quiet === true, rev: (items[id].rev ?? 0) + 1 };
      return { ...l, items };
    }, "loot-quiet");
    return { n: pick.length };
  }

  /** Owner 2026-11-29: make ground items invisible to players / visible again, or lock / unlock them against drags. */
  async function handleMark({ payload, senderId }) {
    gmOnly(senderId);
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    lootOf(scene);
    if (!["invisible", "locked"].includes(payload.field)) reject("bad-look");
    const pick = ids(payload.recordIds);
    await writeLoot(scene, (l) => {
      const items = { ...l.items };
      for (const id of pick) if (items[id]) items[id] = { ...items[id], [payload.field]: payload.value === true, rev: (items[id].rev ?? 0) + 1 };
      return { ...l, items };
    }, `loot-${payload.field}`);
    return { n: pick.length };
  }

  /** A ground item's map size and turn, written into its own rules so it keeps them when picked up and dropped. */
  async function handleMapLook({ payload, senderId }) {
    gmOnly(senderId);
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    lootOf(scene);
    const scale = Math.round(Number(payload.scale));
    const rot = Math.round(Number(payload.rot));
    const x = Math.round(Number(payload.x ?? 0));
    const y = Math.round(Number(payload.y ?? 0));
    if (!(scale >= 20 && scale <= 400) || !(rot >= -180 && rot <= 180) || !(x >= -100 && x <= 100) || !(y >= -100 && y <= 100)) reject("bad-look");
    await writeLoot(scene, (l) => {
      const rec = l.items[payload.recordId] ?? reject("gone");
      const data = withLook(rec.data, { scale, rot, x, y }) ?? reject("not-buxa");
      return { ...l, items: { ...l.items, [rec.id]: { ...rec, data, rev: (rec.rev ?? 0) + 1 } } };
    }, "loot-map-look");
    return { ok: true };
  }

  /** Remove picked ground items from the map. */
  async function handleClear({ payload, senderId }) {
    gmOnly(senderId);
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    // A damaged scene flag reads as empty: writing that back would delete every ground item (lootOf refuses it).
    lootOf(scene);
    const pick = new Set(ids(payload.recordIds));
    await writeLoot(scene, (l) => ({ ...l, items: Object.fromEntries(Object.entries(l.items).filter(([id]) => !pick.has(id))) }), "loot-clear");
    return { n: pick.size };
  }

  const handleEdit = createLootEdit({ lootOf, writeLoot, reject, F, now, dataOf });

  function register() {
    authority.register("loot.edit", handleEdit);
    authority.register("loot.quiet", handleQuiet);
    authority.register("loot.mark", handleMark);
    authority.register("loot.mapLook", handleMapLook);
    authority.register("loot.clear", handleClear);
    authority.register("loot.drop", handleDrop);
    authority.register("loot.pickup", handlePickup);
    authority.register("loot.place", handlePlace);
    authority.register("loot.move", handleMove);
    authority.register("loot.toWorld", handleToWorld);
  }

  /** Client side: send a request and turn the answer into { ok, reason, ... }. */
  async function ask(op, payload) {
    const res = await authority.request(op, payload);
    if (res.ok) return { ok: true, ...res.result };
    return { ok: false, reason: res.error === "rejected" ? res.message : res.error };
  }

  return {
    register,
    drop: (p) => ask("loot.drop", p),
    pickup: (p) => ask("loot.pickup", p),
    place: (p) => ask("loot.place", p),
    move: (p) => ask("loot.move", p),
    toWorld: (p) => ask("loot.toWorld", p),
    quiet: (p) => ask("loot.quiet", p),
    mark: (p) => ask("loot.mark", p),
    mapLook: (p) => ask("loot.mapLook", p),
    clear: (p) => ask("loot.clear", p),
    edit: (p) => ask("loot.edit", p),
    read: (scene) => readLoot(flagOf(scene)),
    handlers: { handleDrop, handlePickup, handlePlace, handleMove, handleToWorld, handleQuiet, handleMark, handleMapLook, handleClear, handleEdit },
    // Ground bags (bag-access.mjs) reuse the same checks and writes.
    internals: { lootOf, writeLoot, requester, tokenCenter, reject, unseen, otherFloor, reachPoint, F, saleCheck: (s, r) => Boolean(saleCheck?.(s, r)) },
    // Board 98: a shop item (inside a Shop zone) can't be picked up by players; services/shop sets the check.
    setSaleCheck: (fn) => { saleCheck = fn; }
  };
}
