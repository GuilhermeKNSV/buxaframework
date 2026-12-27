import { AuthorityRejection } from "./authority.mjs";
import { readDrops, entryProblem, DROPS_VERSION, DROP_LIMITS, readKill, makeKill, killState, groundDrops, corpseLeft, carriedLoot } from "../core/combat/drops.mjs";
import { makeRecord, centerOf, clampInside, quickDropPoint, distanceUnits } from "../core/loot/records.mjs";
import { isDown } from "../core/combat/turns.mjs";

/**
 * KILL and corpse looting (M10-2; combat-death R14–R22, R37; I2, I3, I5, I7). Only the active GM writes.
 * Kill flow (R16): (1) roll the drop table and save the roll on the token before anything else, (2) mark its
 * combatants defeated, (3) publish ground drops (stable ids: publishing again skips them), (4) grey the token
 * (a corpse stays visible and lootable, R19). Every step is recorded when done, so a retry continues where it
 * stopped and never rolls again.
 * Corpse looting (R20, R21): a request names a corpse item by receipt; the GM checks the requester (their own
 * character, a visible token within the pickup distance), creates the item stamped with that receipt, then marks it
 * taken. A retry finds the stamped item and only finishes the bookkeeping: delivered exactly once.
 *
 * deps: { gateway, authority, inventory: { receive(actor, data) }, loot: { internals }, getRules() → { lootDistance },
 *         foundry: { scene(id), actor(uuid), user(id), tokensOf(actor, scene), grid(scene), combatantsOf(token) → Combatant[],
 *                    defeatedStatus }, rand(), now(), events?, logger, dropCarried() → boolean,
 *         marks: { wanted() → boolean, clear(actor, status) } (dnd5e / Foundry death marks, owner 2026-11-14) }
 */
export const CORPSE_TINT = "#6f6f6f";

export function createKill({ gateway, authority, inventory, loot, getRules, foundry: F, rand = Math.random, now = () => Date.now(), events, logger, dropCarried = () => false, marks = { wanted: () => true, clear: async () => {} } }) {
  const reject = (why) => { throw new AuthorityRejection(why); };
  const killOf = (token) => readKill(token._source?.flags?.buxaframework?.kill);
  const dropsOf = (actor) => readDrops(actor?._source?.flags?.buxaframework?.drops ?? actor?.flags?.buxaframework?.drops);

  async function save(token, produce, action) {
    const res = await gateway.updateFlag(token, "kill", produce, { context: { action } });
    // A write a preUpdate hook cancelled saved nothing: a failure (a step left undone, a take not recorded).
    if (!res.ok || res.cancelled) reject("write-failed");
    events?.emit?.("kill:changed", { sceneId: token.parent?.id, tokenId: token.id, action });
    return readKill(res.value);
  }
  const mark = (token, step) => save(token, (k) => ({ ...k, done: { ...k.done, [step]: true } }), `kill-${step}`);

  function tokenOf(payload) {
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    const token = scene.tokens.get(payload.tokenId) ?? reject("gone");
    return { scene, token };
  }

  /** GM side: the kill flow, resumable (R14, R16). */
  async function handleKill({ payload, senderId }) {
    if (!F.user(senderId)?.isGM) reject("not-allowed");
    const { scene, token } = tokenOf(payload);
    const actor = token.actor ?? reject("gone");
    if (actor.type !== "npc") reject("not-npc");
    let kill = killOf(token);
    if (!kill) {
      // R37: unknown HP is never 0; a GM may still kill an NPC whose HP is above 0 only by saying so.
      if (!isDown(actor.system?.attributes?.hp) && payload.force !== true) reject("not-down");
      const { entries, problems } = dropsOf(actor);
      if (problems.length) logger.warn(`drop table of ${actor.name}: ${problems.join("; ")}`);
      // Owner 2026-11-14 (setting npcInventoryDrops): what the NPC carries goes on the corpse too, as copies (the NPC keeps
      // its own). Bags stay (their contents are not copied).
      // Only things (dnd5e physical items have a quantity; features and spells do not).
      const carried = dropCarried() ? carriedLoot((inventory.itemsOf?.(actor) ?? []).filter((m) => !m.storage)
        .map((m) => actor.items.get(m.id)).filter((it) => it && "quantity" in (it._source?.system ?? {}))
        .map((it) => ({ id: it.id, data: it.toObject(), qty: Number(it._source.system.quantity) }))) : [];
      // The scene is part of the receipt: a duplicated scene keeps its token ids, and an item stamped from the first
      // scene's corpse must not pass for the second corpse's item (the second would be marked taken, never given).
      const fresh = makeKill(entries, { rand, at: now(), by: senderId, receipt: (i) => `${scene.id}_${token.id}r${i}`, carried });
      // If another kill of this token got there first, its roll stands (I2: never rolled twice).
      kill = await save(token, (cur) => readKill(cur) ?? fresh, "kill-roll");
    }
    if (!kill.done.defeated) {
      // Killed by the GM: defeated for good (no longer "marked by Buxa at 0 HP", so healing never revives it).
      for (const c of F.combatantsOf(token)) await c.update({ defeated: true, "flags.buxaframework.autoDefeated": false });
      // Foundry's skull and dnd5e's Bloodied / Dead only when the world wants them; Buxa's corpse shows death.
      if (marks.wanted()) await actor.toggleStatusEffect?.(F.defeatedStatus, { overlay: true, active: true });
      else await marks.clear(actor, F.defeatedStatus);
      kill = await mark(token, "defeated");
    }
    if (!kill.done.ground) {
      const drops = groundDrops(kill, token.id);
      if (drops.length) {
        const grid = F.grid(scene);
        const at = loot.internals.tokenCenter(token, grid);
        await loot.internals.writeLoot(scene, (l) => {
          const items = { ...l.items };
          // Ids published once are remembered in the same write: if marking "ground done" fails, a retry must not
          // put back a drop a player already picked up (it would be duplicated).
          const published = { ...(l.killPublished ?? {}) };
          const taken = Object.values(items).map(centerOf);
          for (const d of drops) {
            if (items[d.id] || published[d.id]) continue;
            const point = clampInside(quickDropPoint(at, grid.size, grid.rect, taken), grid.size, grid.rect);
            taken.push(point);
            items[d.id] = makeRecord({ id: d.id, data: d.item, quantity: d.qty, point, size: grid.size, origin: null, at: now() });
            published[d.id] = true;
          }
          return { ...l, items, killPublished: published };
        }, "kill-ground");
      }
      kill = await mark(token, "ground");
    }
    if (!kill.done.look) {
      const res = await gateway.update(token, { texture: { tint: CORPSE_TINT } }, { context: { action: "kill-look" } });
      if (res.ok === false || res.cancelled) reject("write-failed");
      kill = await mark(token, "look");
    }
    return { state: killState(kill), corpse: corpseLeft(kill).length, ground: groundDrops(kill, token.id).length };
  }

  /** GM side: one corpse item to a character, exactly once (R20, R21, I3). */
  async function handleTake({ payload, senderId }) {
    const { scene, token } = tokenOf(payload);
    const kill = killOf(token) ?? reject("not-dead");
    const viewer = F.user(senderId);
    if (!viewer?.isGM && token.hidden) reject("gone");
    const entry = kill.corpse[payload.receipt] ?? reject("gone");
    const user = F.user(senderId) ?? reject("not-allowed");
    const actor = await F.actor(payload.actorUuid);
    if (actor?.documentName !== "Actor" || !actor.testUserPermission(user, "OWNER")) reject("not-allowed");
    if (actor === token.actor) reject("not-your-character");
    if (!user.isGM) {
      // Their own character: the assigned one, one linked to them on its sheet (sheets R8), or (2026-12-05) any
      // player character they own (a GM who only gave Owner and never assigned it would otherwise block all looting).
      const linked = actor._source?.flags?.buxaframework?.linkedUsers ?? [];
      if (user.character?.id !== actor.id && !linked.includes(user.id) && actor.type !== "character") reject("not-your-character");
      const mine = F.tokensOf(actor, scene).find((t) => !t.hidden) ?? reject("no-token");
      const grid = F.grid(scene);
      const far = distanceUnits(loot.internals.tokenCenter(mine, grid), loot.internals.tokenCenter(token, grid), grid.size, grid.distance);
      if (far > getRules().lootDistance) reject("too-far");
    }
    const stamped = actor.items.find((i) => i._source?.flags?.buxaframework?.receipt === payload.receipt);
    if (entry.takenBy && !stamped) reject("taken");
    let itemId = stamped?.id ?? null;
    let got = null;
    if (!stamped) {
      const data = structuredClone(entry.item);
      data.system = { ...(data.system ?? {}), quantity: entry.qty };
      data.flags = { ...(data.flags ?? {}), buxaframework: { ...(data.flags?.buxaframework ?? {}), receipt: payload.receipt } };
      // Not joined yet: the receipt stamp must stay findable until the corpse records who took it (multiplayer audit
      // 2026-11-27: joining first could hide the stamp, and a retry after a failed save would hand it out twice).
      got = await inventory.receive(actor, data, { join: false });
      if (!got.ok) reject(got.reason);
      itemId = got.id;
    }
    if (!entry.takenBy) {
      await save(token, (k) => ({ ...k, corpse: { ...k.corpse, [payload.receipt]: { ...k.corpse[payload.receipt], takenBy: actor.uuid } } }), "corpse-take");
    }
    await got?.join?.();
    return { itemId, name: entry.item.name, quantity: entry.qty, actorName: actor.name };
  }

  /**
   * Saves an NPC's drop table (R23, R25): GM or owner; the gateway queues writes per actor, so edits never cross.
   * A bad entry is refused with its id, so the editor can show the error next to it. capacity: entries allowed.
   */
  async function setDrops(actor, entries, { isGM = false, capacity = DROP_LIMITS.defaultCapacity } = {}) {
    if (!isGM && actor.isOwner !== true) return { ok: false, reason: "not-allowed" };
    const cap = Math.max(1, Math.min(DROP_LIMITS.capacity, Math.round(capacity) || DROP_LIMITS.defaultCapacity));
    if (entries.length > cap) return { ok: false, reason: "full" };
    for (const e of entries) {
      const why = entryProblem(e);
      if (why) return { ok: false, reason: "bad-entry", entryId: e?.id ?? null, why };
    }
    const res = await gateway.updateFlag(actor, "drops", () => ({ schemaVersion: DROPS_VERSION, entries }), { context: { action: "drops-edit" } });
    return res.ok && !res.cancelled ? { ok: true } : { ok: false, reason: res.reason ?? "failed" };
  }

  // One kill or corpse request per token at a time: a double KILL, auto-kill racing a click, or two players taking
  // the same item are handled one after another, each seeing what the previous one wrote (I2, I3).
  const locks = new Map();
  function locked(payload, task) {
    const key = `${payload?.sceneId}.${payload?.tokenId}`;
    const run = (locks.get(key) ?? Promise.resolve()).then(task, task);
    const tail = run.catch(() => {});
    locks.set(key, tail);
    tail.then(() => { if (locks.get(key) === tail) locks.delete(key); });
    return run;
  }

  function register() {
    authority.register("kill.run", (req) => locked(req.payload, () => handleKill(req)));
    authority.register("kill.take", (req) => locked(req.payload, () => handleTake(req)));
  }

  async function ask(op, payload) {
    const res = await authority.request(op, payload);
    if (res.ok) return { ok: true, ...res.result };
    return { ok: false, reason: res.error === "rejected" ? res.message : res.error };
  }

  return {
    register,
    kill: (p) => ask("kill.run", p),
    take: (p) => ask("kill.take", p),
    state: (token) => killState(killOf(token)),
    corpse: (token) => corpseLeft(killOf(token)),
    drops: dropsOf,
    setDrops,
    handlers: { handleKill, handleTake }
  };
}
