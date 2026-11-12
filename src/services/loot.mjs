import { AuthorityRejection } from "./authority.mjs";
import { readLoot, makeRecord, centerOf, distanceUnits, clampInside, quickDropPoint } from "../core/loot/records.mjs";

/**
 * Loot on the scene (spec scene-items R1-R14, R28, R33, R43, R50-R56; owner order: inventory + looting first).
 * Only the active GM writes scene loot (R3): players send requests through the authority channel and the GM
 * checks ownership, links and distance with the server-given sender (R6). Every transfer writes the
 * destination first, then removes the source; a failure rolls the destination back (R14).
 *
 * deps: { gateway, authority, inventory, getRules, foundry: { scene(id), actor(uuid), user(id), tokensOf(actor, scene),
 *         grid(scene) → { size, distance, rect }, createWorldItem(data)?, deleteWorldItem(item)?, canCreateItems(user)? },
 *         newId(), now(), events?, logger }
 */
export function createLoot({ gateway, authority, inventory, getRules, foundry: F, newId, now = () => Date.now(), events, logger }) {
  const flagOf = (scene) => scene._source?.flags?.buxaframework?.loot;
  const reject = (why) => { throw new AuthorityRejection(why); };

  function lootOf(scene) {
    const { loot, problem } = readLoot(flagOf(scene));
    if (problem && problem !== "unversioned" && problem !== "unknown-version") reject("scene-damaged");
    return loot;
  }

  async function writeLoot(scene, produce, action) {
    const rev = flagOf(scene)?.rev ?? 0;
    const res = await gateway.updateFlag(scene, "loot", (cur) => produce(readLoot(cur).loot), { expectedRev: rev, context: { action } });
    if (!res.ok) reject(res.reason === "stale" ? "busy" : "write-failed");
    events?.emit?.("loot:changed", { sceneId: scene.id, action });
    return res;
  }

  /** The requesting user's actor, checked: they own it, and (players) it has a token on this scene (R9, R50). */
  async function requester(payload, senderId, scene) {
    const user = F.user(senderId);
    if (!user) reject("not-allowed");
    const actor = await F.actor(payload.actorUuid);
    if (!actor || !actor.testUserPermission(user, "OWNER")) reject("not-allowed");
    const token = F.tokensOf(actor, scene)[0] ?? null;
    if (!user.isGM && !token) reject("no-token");
    return { user, actor, token };
  }

  const tokenCenter = (token, grid) => ({ x: token.x + (token.width * grid.size) / 2, y: token.y + (token.height * grid.size) / 2 });

  /** GM side: drop items from an actor onto the scene (R13, R14, R43, R52). */
  async function handleDrop({ payload, senderId }) {
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    const { user, actor, token } = await requester(payload, senderId, scene);
    const rules = getRules();
    const grid = F.grid(scene);
    const item = inventory.itemsOf(actor).find((i) => i.id === payload.itemId) ?? reject("missing");
    const quantity = payload.quantity ?? item.quantity;
    if (!(Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= item.quantity)) reject("bad-amount");
    let point = payload.point;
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
    const record = makeRecord({ id: newId(), data: out.data, quantity, point, size: grid.size, origin, at: now() });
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
    if (payload.expectQuantity !== undefined && payload.expectQuantity !== record.quantity) reject("changed");
    const quantity = payload.quantity ?? record.quantity;
    if (!(Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= record.quantity)) reject("bad-amount");
    const grid = F.grid(scene);
    if (!user.isGM && distanceUnits(tokenCenter(token, grid), centerOf(record), grid.size, grid.distance) > rules.lootDistance) reject("too-far");
    // A drag from the map onto the sheet names the cell it was released over (R40); anything else: first fit.
    const p = payload.prefer;
    const prefer = p && Number.isInteger(p.x) && Number.isInteger(p.y) && p.x >= 0 && p.y >= 0 && p.x < 100 && p.y < 100 ? { x: p.x, y: p.y } : null;
    const got = await inventory.receive(actor, { ...record.data, system: { ...record.data.system, quantity } }, { prefer });
    if (!got.ok) reject(got.reason);
    try {
      await writeLoot(scene, (l) => {
        const items = { ...l.items };
        const left = (items[record.id]?.quantity ?? 0) - quantity;
        if (left > 0) items[record.id] = { ...items[record.id], quantity: left, rev: (items[record.id].rev ?? 0) + 1 };
        else delete items[record.id];
        return { ...l, items };
      }, "loot-pickup");
    } catch (err) {
      await actor.deleteEmbeddedDocuments("Item", [got.id]).catch((e) => logger.error("loot pickup rollback failed", e));
      throw err;
    }
    return { itemId: got.id, name: record.name, quantity, actorName: actor.name, overflow: got.overflow };
  }

  /** GM side: a world item copied onto the scene (D1: the world item stays as a template). */
  async function handlePlace({ payload, senderId }) {
    const user = F.user(senderId);
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    const source = await F.actor(payload.itemUuid);
    if (!source || !user || !source.testUserPermission(user, "OBSERVER")) reject("not-allowed");
    const grid = F.grid(scene);
    const point = clampInside(payload.point, grid.size, grid.rect);
    const data = source.toObject();
    // Picked-up copies remember the world item they came from (items R63).
    data.flags = { ...(data.flags ?? {}), buxaframework: { ...(data.flags?.buxaframework ?? {}), origin: source.uuid } };
    const record = makeRecord({ id: newId(), data, quantity: data.system?.quantity ?? 1, point, size: grid.size, origin: source.uuid, at: now() });
    await writeLoot(scene, (l) => ({ ...l, items: { ...l.items, [record.id]: record } }), "loot-place");
    return { recordId: record.id };
  }

  /** GM side: move a ground item (GM only for now; player moves are a later setting, R20). */
  async function handleMove({ payload, senderId }) {
    const user = F.user(senderId);
    if (!user?.isGM) reject("not-allowed");
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    const grid = F.grid(scene);
    const point = clampInside(payload.point, grid.size, grid.rect);
    await writeLoot(scene, (l) => {
      const rec = l.items[payload.recordId] ?? reject("gone");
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
    const created = await F.createWorldItem({ ...record.data, system: { ...record.data.system, quantity: record.quantity } });
    if (!created) reject("write-failed");
    try {
      await writeLoot(scene, (l) => {
        const items = { ...l.items };
        delete items[record.id];
        return { ...l, items };
      }, "loot-to-world");
    } catch (err) {
      await F.deleteWorldItem(created).catch((e) => logger.error("loot to-world rollback failed", e));
      throw err;
    }
    return { name: record.name, quantity: record.quantity, itemId: created.id };
  }

  function register() {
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
    read: (scene) => readLoot(flagOf(scene)),
    handlers: { handleDrop, handlePickup, handlePlace, handleMove, handleToWorld },
    // Ground bags (bag-access.mjs) reuse the same checks and writes.
    internals: { lootOf, writeLoot, requester, tokenCenter, reject }
  };
}
