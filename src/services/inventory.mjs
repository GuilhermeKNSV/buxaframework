import { cleanRarity } from "../core/rarity.mjs";
import { hasLive } from "../core/items/live.mjs";
import { isEquippedSource, notWorn } from "../core/equipment/equip-mark.mjs";
import { MODULE_ID } from "../data/module.mjs";
import { isSkillKind } from "../core/skills/skills.mjs";
import { isOwnAction } from "../core/items/actions.mjs";
import { isDnaKind } from "../core/dna/dna.mjs";
import { readItemRules } from "../core/items/rules.mjs";
import { readPlacements } from "../core/inventory/board.mjs";
import { compartmentsOf, readBags, modeOf, compartmentBoard, planIntoCompartment, planFirstFit, contentsOf, canHold } from "../core/storage/storage.mjs";
import { keyedShut } from "../core/storage/opening.mjs";
import { planMove, planMerge, planReceive, planSplit, planJoin, planAutoPack, findSpot } from "../core/inventory/plans.mjs";
import { runTransaction } from "./transactions.mjs";
import { equipModelOf } from "../core/equipment/item-rules.mjs";
import { evaluate } from "../core/equipment/plans.mjs";
import { defaultEquipmentLayout } from "../core/equipment/layout.mjs";
import { summonLayout } from "../core/summons/summon.mjs";

/**
 * Inventory on actors (spec inventory, ADR 0008). Placements live in the actor flag `inventory`
 * (revisioned, R26); quantities on the items. Multi-document changes are one transaction with
 * rollback (R27). Reading never writes (R19).
 *
 * deps: { gateway, getConfig() → normalized inventory config, getLayout?() → equipment layout, levelOf?(actor), docs: { create(actor, data[]) → docs[],
 *         remove(actor, ids[]) }, journal?, events?, logger }
 */
export function createInventory({ gateway, getConfig, getLayout = defaultEquipmentLayout, levelOf = () => null, docs, journal, events, logger, authority = null, isShared = () => false, resolveActor = null, userOf = () => null }) {
  const flagOf = (actor) => actor._source?.flags?.[MODULE_ID]?.inventory;
  const revOf = (actor) => flagOf(actor)?.rev ?? 0;

  /** Inventory model of one item document. */
  function modelOf(item) {
    const rules = readItemRules(item._source?.flags?.[MODULE_ID]?.item);
    const sys = item._source?.system ?? {};
    const weight = typeof sys.weight === "object" ? sys.weight?.value : sys.weight;
    return {
      id: item.id, name: item.name, img: item.img,
      quantity: Number.isInteger(sys.quantity) ? sys.quantity : 1,
      weight: Number(weight) || 0,
      rarity: cleanRarity(rules?.rarity, "common"),
      shape: rules?.shape ?? null,
      art: rules?.art ?? null,
      plainIcon: rules?.display?.plainIcon,
      stackArt: rules?.stackArt ?? null,
      equipArt: rules?.equipArt ?? null,
      // Drawn diagonally like Foundry's weapon icons (the world "diagonal" picture style applies to these).
      weaponLike: item.type === "weapon" || ["rod", "wand"].includes(sys.type?.value),
      stackKey: rules?.stack?.key ?? null,
      given: Boolean(item._source?.flags?.[MODULE_ID]?.granted),
      // Worn out, upgraded, with gems…: this copy is its own, it never joins a stack.
      own: hasLive(item._source?.flags?.[MODULE_ID]),
      evolving: Object.keys(item._source?.flags?.[MODULE_ID]?.evolution?.evolutions ?? {}).length > 0,
      maxStack: rules?.stack?.max ?? null,
      equipped: isEquippedSource(item._source),
      nativeEquipped: isEquippedSource(item._source),
      // A bag (M6): it never stacks (R20).
      storage: compartmentsOf(rules).length > 0,
      compartments: compartmentsOf(rules),
      keyed: compartmentsOf(rules).length > 0 && keyedShut(rules.storage, item._source?.flags?.[MODULE_ID]?.unlocked),
      keyName: rules?.storage?.opening?.key?.name ?? "",
      uuid: item.uuid,
      // Broken (board 27, Q3): greyed on the grid, can't be used or open anything until repaired.
      broken: item._source?.flags?.[MODULE_ID]?.broken === true,
      // Equipment (M5): where it can be worn, what it grants, its level requirement.
      ...equipModelOf(rules, { type: item.type, subtype: sys.type?.value })
    };
  }

  /**
   * Items shown in the inventory (R34): everything except conditions, and skills (owner 2026-11-14, board 57 A: skills,
   * passives and branches live in the Skills panel, not in the grid). Board 110 A: an NPC's own actions live in its
   * Actions tab (never in the grid, so never dropped, given, looted or put on the corpse).
   */
  const itemsOf = (actor) => [...(actor.items ?? [])]
    .filter((i) => i._source?.flags?.[MODULE_ID]?.condition !== true && !isOwnAction(i._source?.flags?.[MODULE_ID]) && (actor.type === "npc" || !isSkillKind(i._source?.flags?.[MODULE_ID]?.item?.kind)) && !isDnaKind(i._source?.flags?.[MODULE_ID]?.item?.kind))
    .map(modelOf);

  /**
   * The inventory settings for this actor. NPCs (NPC, Boss, Mob) always use the simple grid, one item per square
   * (owner 2026-11-14: only the GM manages them, several at a time; no shapes to fit).
   */
  // Board 64: one actor may use its own settings (the party storage's columns × rows), set by the party service.
  let actorConfig = null;
  // Board 81: one actor may use its own equipment layout (the party's), set by the party service.
  let actorLayout = null;
  const cfgFor = (actor) => {
    const base = actor?.type === "npc" ? { ...getConfig(), mode: "simple", autoFill: true } : getConfig();
    return actorConfig?.(actor, base) ?? base;
  };

  /** Everything the equipment plans need for this actor (spec equipment; core/equipment/plans). */
  function context(actor, placements = readPlacements(flagOf(actor))) {
    // The actor's level is only needed when an item has a level requirement: read once, on first use.
    let level;
    const own = (actor?.isToken ? actor.baseActor : null) ?? actor;
    const layout = actorLayout?.(actor) ?? summonLayout(own?._source?.flags?.[MODULE_ID], getLayout());
    return { layout, cfg: cfgFor(actor), items: itemsOf(actor), placements, get level() { return (level ??= levelOf(actor)); } };
  }

  /** The grid: worn items are off it, equipped items' bonus cells are on it (equipment R10, D5). */
  function board(actor) {
    return evaluate(context(actor), readPlacements(flagOf(actor))).board;
  }

  /** Equipment state (who sits where, what counts as equipped, recovery). Pure read. */
  function equipment(actor) {
    return evaluate(context(actor), readPlacements(flagOf(actor))).state;
  }

  /** Write new placements, pruned to existing items; one retry on a stale read (R26). */
  async function writePlacements(actor, compute, action) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const rev = revOf(actor);
      const current = readPlacements(flagOf(actor));
      const result = compute(board(actor), current);
      if (!result.ok) return result;
      const ids = new Set(itemsOf(actor).map((i) => i.id));
      const keep = (m) => Object.fromEntries(Object.entries(m).filter(([id]) => ids.has(id)));
      const next = { ...result.placements, cells: keep(result.placements.cells), slots: keep(result.placements.slots), equip: keep(result.placements.equip ?? {}), bags: keep(result.placements.bags ?? {}) };
      const res = await gateway.updateFlag(actor, "inventory", () => next, { expectedRev: rev, context: { action } });
      if (res.ok && !res.cancelled) {
        events?.emit?.("inventory:changed", { actor, action });
        return { ...result, ok: true };
      }
      if (res.reason !== "stale") return { ok: false, reason: "write-failed" };
    }
    return { ok: false, reason: "busy" };
  }

  const find = (actor, id) => itemsOf(actor).find((i) => i.id === id) ?? null;
  const docOf = (actor, id) => actor.items.get(id);

  /** A write the next step depends on: { ok: false } becomes an error (runTransaction undoes only on errors). */
  async function must(promise) {
    const r = await promise;
    if (r && r.ok === false) throw new Error(`write failed: ${r.reason ?? "unknown"}`);
    return r;
  }

  async function setQty(actor, id, qty) {
    return gateway.update(docOf(actor, id), { system: { quantity: qty } }, { context: { action: "inventory-qty" } });
  }

  /**
   * Owner 2026-11-27 ("no more than one player moving an item at a time"): on an actor several players own (the party),
   * every placement write (move, bag, equip) goes to the active GM and runs there one at a time per actor, so its
   * revision check is real and two players can never land two items in the same cells or move one item twice.
   */
  const sharedOps = new Map();
  const placeKey = (actor) => `place:${actor.uuid ?? actor.id}`;
  // A locked bag keeps its contents (carried-lock): nothing goes in, comes out or moves inside until it is unlocked.
  let bagLock = null;
  const lockedIn = (actor, ...ids) => ids.some((id) => id && bagLock?.inside(actor, id));
  const LOCKED = Object.freeze({ ok: false, reason: "bag-locked" });
  function routed(op, actor, payload, local) {
    return sharedViaGm(actor) ? askGm(op, { actorUuid: actor.uuid, ...payload }) : local();
  }
  /** Another service's placement work on shared actors (equipment): fn(actor, payload) runs on the GM, in the queue. */
  function onShared(op, fn) { sharedOps.set(op, fn); }
  // An arrival's place, one at a time per actor (on the GM for the party): several items sent at once from the Items
  // sidebar would otherwise plan against the same placements and the later write would drop the earlier item's place.
  const placeNew = (actor, p) => writePlacements(actor, (b, pl) => {
    const it = find(actor, p.itemId);
    return it ? planReceive(b, pl, it, { prefer: p.prefer ?? null, rot: p.rot ?? 0 }) : { ok: false, reason: "missing" };
  }, "inventory-receive");
  sharedOps.set("inventory.receivePlace", placeNew);

  /** Move (or swap) within the board, then join partial stacks (R10, R38). */
  async function move(actor, itemId, target) {
    if (lockedIn(actor, itemId)) return LOCKED;
    return routed("inventory.move", actor, { itemId, target }, () => moveNow(actor, itemId, target));
  }
  async function moveNow(actor, itemId, target) {
    const item = find(actor, itemId);
    if (!item) return { ok: false, reason: "missing" };
    const res = await writePlacements(actor, (b, p) => {
      const r = planMove(b, p, { ...item, shape: b.placed.find((x) => x.id === itemId)?.shape ?? item.shape ?? [[0, 0]] }, target);
      // Out of its bag, onto the grid (M6): one place at a time.
      if (r.ok && r.placements.bags?.[itemId]) { r.placements.bags = { ...r.placements.bags }; delete r.placements.bags[itemId]; }
      return r;
    }, "inventory-move");
    if (res.ok) await join(actor, itemId);
    return res;
  }

  // Merges on one actor run one at a time and read the stacks inside the queue: two arrivals joining the same
  // partial stack at once (two gives, a give and a pickup) would otherwise both write "5 + 3" and lose items.
  const merging = new Map();
  function serial(key, task) {
    const run = (merging.get(key) ?? Promise.resolve()).then(task, task);
    const tail = run.catch(() => {});
    merging.set(key, tail);
    tail.then(() => { if (merging.get(key) === tail) merging.delete(key); });
    return run;
  }

  /** Merge one stack into another (R11-R14). */
  /**
   * One queue per actor for everything that changes a stack's size (take out, merge, split): two of them must never
   * read the same quantity (a double click, a give while the stack merges), or items would be duplicated.
   * Nothing run in it waits for the same actor's queue (receive and join run outside it), so it cannot stall.
   */
  const stackKey = (actor) => `stack:${actor.uuid ?? actor.id}`;
  async function merge(actor, sourceId, targetId) {
    if (lockedIn(actor, sourceId, targetId)) return LOCKED;
    if (sharedViaGm(actor)) return askGm("inventory.merge", { actorUuid: actor.uuid, sourceId, targetId });
    return serial(stackKey(actor), () => mergeNow(actor, sourceId, targetId));
  }

  /**
   * An actor several players own (the party's storage): each of them changes it from their own computer, where this
   * queue cannot see the others. Its splits and merges go to the active GM, into the same queue as everything that
   * takes from it (gives, drops), so two players can never split or take the same stack twice.
   */
  const sharedViaGm = (actor) => Boolean(authority && resolveActor && actor?.uuid && isShared(actor));
  async function askGm(op, payload) {
    const res = await authority.request(op, payload);
    return res.ok ? res.result : { ok: false, reason: res.error === "rejected" ? res.message : (res.error ?? "failed") };
  }
  function register() {
    if (!authority || !resolveActor) return;
    const own = (payload, senderId) => {
      const actor = resolveActor(payload.actorUuid);
      const user = userOf(senderId);
      if (!actor || !user || actor.documentName !== "Actor" || !actor.testUserPermission?.(user, "OWNER")) return null;
      return actor;
    };
    authority.register("inventory.split", ({ payload, senderId }) => {
      const actor = own(payload, senderId);
      return actor ? serial(stackKey(actor), () => splitNow(actor, payload.itemId, payload.amount)) : { ok: false, reason: "not-allowed" };
    });
    authority.register("inventory.consume", ({ payload, senderId }) => {
      const actor = own(payload, senderId);
      return actor ? consumeNow(actor, payload.itemId, payload.quantity) : { ok: false, reason: "not-allowed" };
    });
    authority.register("inventory.merge", ({ payload, senderId }) => {
      const actor = own(payload, senderId);
      return actor ? serial(stackKey(actor), () => mergeNow(actor, payload.sourceId, payload.targetId)) : { ok: false, reason: "not-allowed" };
    });
    onShared("inventory.move", (actor, p) => moveNow(actor, p.itemId, p.target));
    onShared("inventory.bag", (actor, p) => moveToBagNow(actor, p.itemId, p.bagId, p.compId, p.target));
    for (const [op, fn] of sharedOps) {
      authority.register(op, ({ payload, senderId }) => {
        const actor = own(payload, senderId);
        return actor ? serial(placeKey(actor), () => fn(actor, payload)) : { ok: false, reason: "not-allowed" };
      });
    }
  }

  async function mergeNow(actor, sourceId, targetId) {
    const source = find(actor, sourceId);
    const target = find(actor, targetId);
    if (!source || !target) return { ok: false, reason: "missing" };
    const plan = planMerge(source, target);
    if (!plan.ok) return plan;
    const tx = await runTransaction("inventory-merge", [
      // The gateway answers { ok: false } instead of throwing: a failed write must stop the transaction (and undo).
      { name: "grow target", run: () => must(setQty(actor, targetId, plan.targetQty)), undo: () => must(setQty(actor, targetId, target.quantity)) },
      plan.sourceQty > 0
        ? { name: "shrink source", run: () => must(setQty(actor, sourceId, plan.sourceQty)) }
        : { name: "remove source", run: () => docs.remove(actor, [sourceId]) }
    ], { journal, logger });
    if (tx.ok) events?.emit?.("inventory:changed", { actor, action: "inventory-merge" });
    return tx.ok ? { ok: true, ...plan } : { ok: false, reason: "write-failed" };
  }

  async function join(actor, movedId) {
    for (const m of planJoin(itemsOf(actor), movedId)) {
      const r = await merge(actor, m.from, m.to);
      if (!r.ok) break;
    }
  }

  /** Split a stack (R15): the new stack is created first, then the original reduced; failure removes the new one. */
  async function split(actor, itemId, amount) {
    if (lockedIn(actor, itemId)) return LOCKED;
    if (sharedViaGm(actor)) return askGm("inventory.split", { actorUuid: actor.uuid, itemId, amount });
    return serial(stackKey(actor), () => splitNow(actor, itemId, amount));
  }
  async function splitNow(actor, itemId, amount) {
    const item = find(actor, itemId);
    if (!item) return { ok: false, reason: "missing" };
    // Its evolution progress would be on both halves (each could unlock the reward): it moves only whole.
    if (item.evolving) return { ok: false, reason: "evolving" };
    const plan = planSplit(board(actor), item, amount);
    if (!plan.ok) return plan;
    const data = notWorn(docOf(actor, itemId).toObject(), { quantity: plan.newQty });
    delete data._id;
    let created = null;
    const tx = await runTransaction("inventory-split", [
      { name: "create new stack", run: async () => { [created] = await docs.create(actor, [data]); return created; }, undo: () => created && docs.remove(actor, [created.id]) },
      // Checked: an unreduced original next to the new stack would be duplicated items.
      { name: "reduce original", run: () => must(setQty(actor, itemId, plan.oldQty)) }
    ], { journal, logger });
    if (!tx.ok) return { ok: false, reason: "write-failed" };
    await writePlacements(actor, (b, p) => planMove(b, p, find(actor, created.id) ?? { id: created.id, shape: item.shape ?? [[0, 0]] }, plan.spot), "inventory-split");
    return { ok: true, id: created.id };
  }

  /**
   * An item arrives (drop on sheet, pickup, give, sidebar copy; R20, R40): created, placed nearest
   * `prefer` (else first fit, else overflow), then joined with partial stacks.
   */
  async function receive(actor, data, { prefer = null, rot = 0, join: joinNow = true } = {}) {
    const clean = notWorn(data);
    delete clean._id;
    // A bag arrives with its contents (R15, R17): created after it, back in the same compartments and cells.
    const packed = clean.flags?.[MODULE_ID]?.bagContents;
    if (packed) { clean.flags = { ...clean.flags, [MODULE_ID]: { ...clean.flags[MODULE_ID] } }; delete clean.flags[MODULE_ID].bagContents; }
    const [created] = await docs.create(actor, [clean]);
    if (!created) return { ok: false, reason: "create-failed" };
    if (Array.isArray(packed) && packed.length) {
      // Half a bag never stays behind: the caller's rollback puts the whole bag back at its source (else a copy).
      try { await unpack(actor, created.id, packed); } catch (error) {
        logger.warn("receive: the bag's contents could not be unpacked", error);
        const ids = [created.id, ...contentsOf(readBags(readPlacements(flagOf(actor)).bags), created.id)].filter((id) => actor.items.get(id));
        await docs.remove(actor, ids).catch((e) => logger.error("receive: cleanup failed", e));
        return { ok: false, reason: "create-failed" };
      }
    }
    const place = { itemId: created.id, prefer, rot };
    const res = await routed("inventory.receivePlace", actor, place, () => serial(placeKey(actor), () => placeNew(actor, place)));
    // join: false (loot, ground bags): the caller joins after its own write succeeded, so a rollback can still
    // remove exactly what arrived (a merged stack could not be taken back apart).
    if (joinNow) await join(actor, created.id);
    const undo = async () => {
      const inside = contentsOf(readBags(readPlacements(flagOf(actor)).bags), created.id);
      const ids = [...inside, created.id].filter((id) => actor.items.get(id));
      if (ids.length) await docs.remove(actor, ids);
    };
    return { ok: true, id: created.id, overflow: res.overflow === true, undo, join: () => join(actor, created.id) };
  }

  let hold = null; // fn(item document) → why it may not leave its owner | null
  /** Take `quantity` out of an item (drop, give): reduce the stack or delete it. Returns the item data that left. */
  // One at a time per actor, each reading the stack fresh: two quick drops of the same stack must not both shrink
  // it from the same old quantity (the second would be a free copy).
  function takeOut(actor, itemId, quantity, { use = false } = {}) {
    return serial(stackKey(actor), () => takeOutNow(actor, itemId, quantity, use));
  }

  /**
   * Use up `quantity` of an item for good (a recharge material): nothing travels anywhere. On a shared actor (the
   * party) it runs on the GM, in the same queue as gives and drops, so two players never shrink the same stack twice.
   */
  function consume(actor, itemId, quantity) {
    if (sharedViaGm(actor)) return askGm("inventory.consume", { actorUuid: actor.uuid, itemId, quantity });
    return consumeNow(actor, itemId, quantity);
  }
  const consumeNow = async (actor, itemId, quantity) => {
    const out = await takeOut(actor, itemId, quantity, { use: true });
    return out.ok ? { ok: true } : { ok: false, reason: out.reason };
  };

  async function takeOutNow(actor, itemId, quantity, use = false) {
    const item = find(actor, itemId);
    if (!item) return { ok: false, reason: "missing" };
    // Board 59: what a skill tree gave stays (only the GM or a refund removes it).
    if (docOf(actor, itemId)?._source?.flags?.[MODULE_ID]?.granted) return { ok: false, reason: "granted" };
    // DNA (ADR 0017) is never dropped, given or looted: it is managed in the DNA tab.
    if (isDnaKind(docOf(actor, itemId)?._source?.flags?.[MODULE_ID]?.item?.kind)) return { ok: false, reason: "dna" };
    // Bound to its owner, or cursed and put on (services/item-live). Using it up is still fine.
    const held = use ? null : hold?.(docOf(actor, itemId));
    if (held) return { ok: false, reason: held };
    if (!(Number.isInteger(quantity) && quantity >= 1 && quantity <= item.quantity)) return { ok: false, reason: "bad-amount" };
    if (item.evolving && quantity < item.quantity) return { ok: false, reason: "evolving" };
    const data = notWorn(docOf(actor, itemId).toObject(), { quantity });
    // Rollback of a partial take: add the amount back to the stack as it is now, in the same queue (multiplayer audit
    // 2026-11-27: writing back the old total could undo another drop made meanwhile and duplicate what it took).
    const addBackNow = async () => {
      const cur = find(actor, itemId);
      return cur ? setQty(actor, itemId, cur.quantity + quantity) : docs.create(actor, [{ ...data, system: { ...data.system, quantity } }]);
    };
    // Queued when a caller rolls back later; inside this task it runs at once (queueing would wait on itself forever).
    const addBack = () => serial(stackKey(actor), addBackNow);
    // A bag never leaves without what is in it (R17): the contents travel inside the bag's data, in place.
    const bags = readBags(readPlacements(flagOf(actor)).bags);
    const inside = item.storage ? contentsOf(bags, itemId).filter((id) => actor.items.get(id)) : [];
    if (inside.length) {
      data.flags = { ...(data.flags ?? {}), [MODULE_ID]: { ...(data.flags?.[MODULE_ID] ?? {}), bagContents: inside.map((id) => ({ id, place: { ...bags[id], bag: bags[id].bag === itemId ? "__outer__" : bags[id].bag }, data: docOf(actor, id).toObject() })) } };
      const contents = inside.map((id) => docOf(actor, id).toObject());
      const restoreContents = () => docs.create(actor, contents);
      if (quantity < item.quantity) {
        const r = await setQty(actor, itemId, item.quantity - quantity);
        // The stack did not shrink: nothing may leave (else the receiver gets a copy).
        if (r?.ok === false) return { ok: false, reason: "write-failed" };
        try { await docs.remove(actor, inside); } catch (error) {
          logger.warn("take out: the bag's contents could not leave", error);
          await addBackNow();
          return { ok: false, reason: "write-failed" };
        }
      } else {
        // The bag and everything in it in one deletion: a failure leaves all of it in place (never contents lost).
        try { await docs.remove(actor, [...inside, itemId]); } catch (error) {
          logger.warn("take out: the bag could not leave", error);
          return { ok: false, reason: "write-failed" };
        }
      }
      events?.emit?.("inventory:changed", { actor, action: "inventory-take" });
      // Rollback: the bag comes back with its contents inside it (receive unpacks them into their places). Only when
      // there is no room does it come back as loose items, and then without its packed copy (no ghost contents later).
      const restore = async () => {
        if (quantity < item.quantity) { await addBack(); await restoreContents(); return; }
        const back = { ...data, system: { ...data.system, quantity: item.quantity } };
        const r = await receive(actor, back).catch(() => null);
        if (r?.ok) return;
        const flat = structuredClone(back);
        delete flat.flags?.[MODULE_ID]?.bagContents;
        await docs.create(actor, [flat]);
        await restoreContents();
      };
      return { ok: true, data, restore };
    }
    // An empty bag never carries an old packed list (it would come back as copies when received).
    if (data.flags?.[MODULE_ID]?.bagContents) delete data.flags[MODULE_ID].bagContents;
    if (quantity < item.quantity) {
      const r = await setQty(actor, itemId, item.quantity - quantity);
      if (r?.ok === false) return { ok: false, reason: "write-failed" };
    } else {
      try { await docs.remove(actor, [itemId]); } catch (error) { logger.warn("take out: the item could not leave", error); return { ok: false, reason: "write-failed" }; }
    }
    events?.emit?.("inventory:changed", { actor, action: "inventory-take" });
    return { ok: true, data, restore: () => (quantity < item.quantity ? addBack() : docs.create(actor, [{ ...data, system: { ...data.system, quantity: item.quantity } }])) };
  }

  /** Recreate a bag's contents on this actor and put each back where it was (new ids, same places). */
  async function unpack(actor, bagId, packed) {
    const datas = packed.map((c) => { const d = notWorn(c.data); delete d._id; return d; });
    const made = await docs.create(actor, datas);
    const idMap = new Map(packed.map((c, i) => [c.id, made[i]?.id]));
    await writePlacements(actor, (_b, p) => {
      const bags = { ...(p.bags ?? {}) };
      for (const c of packed) {
        const newId = idMap.get(c.id);
        const parent = c.place?.bag === "__outer__" ? bagId : idMap.get(c.place?.bag);
        // Anything that cannot be put back where it was lands on the grid (never lost).
        if (newId && parent) bags[newId] = { ...c.place, bag: parent };
      }
      return { ok: true, placements: { ...p, bags } };
    }, "bag-unpack");
  }

  /** Auto-pack in sort order (R17, R18): only when asked. */
  async function autoPack(actor, by = "name") {
    return writePlacements(actor, (b, p) => {
      // Only what is on the grid (placed or waiting): worn and bagged items keep their place and take no cells.
      const onGrid = new Set([...b.placed, ...b.overflow].map((i) => i.id));
      const { placements, overflow } = planAutoPack(b, itemsOf(actor).filter((i) => onGrid.has(i.id)), by);
      return { ok: true, placements: { ...p, ...placements }, overflow };
    }, "inventory-sort");
  }

  // ---- Bags (M6; storage R12–R24) --------------------------------------------------------------------------

  /** The boards of a bag's compartments (each shaped like the inventory board). */
  function bagBoards(actor, bagId) {
    const bag = find(actor, bagId);
    if (!bag?.storage) return [];
    const bags = readBags(readPlacements(flagOf(actor)).bags);
    const items = itemsOf(actor);
    return bag.compartments.map((comp) => compartmentBoard(comp, modeOf(comp, cfgFor(actor).mode), items.filter((i) => bags[i.id]?.bag === bagId && bags[i.id]?.comp === comp.id), bags));
  }

  /** Every bag on the actor and what is in it (sheet). */
  function bagsOf(actor) {
    return itemsOf(actor).filter((i) => i.storage).map((bag) => ({ bag, boards: bagBoards(actor, bag.id) }));
  }

  /** Put an item in a compartment at a target ({ x, y, rot } or { slot }), or the first one it fits (R23, R24). */
  async function moveToBag(actor, itemId, bagId, compId = null, target = null) {
    if (lockedIn(actor, itemId, bagId) || bagLock?.shut(actor, bagId)) return LOCKED;
    return routed("inventory.bag", actor, { itemId, bagId, compId, target }, () => moveToBagNow(actor, itemId, bagId, compId, target));
  }
  async function moveToBagNow(actor, itemId, bagId, compId = null, target = null) {
    const item = find(actor, itemId);
    const bag = find(actor, bagId);
    if (!item || !bag?.storage) return { ok: false, reason: "missing" };
    // A worn item is taken off first (its native equipped flag would stay on inside the bag).
    if (equipment(actor).worn.has(itemId)) return { ok: false, reason: "worn" };
    return writePlacements(actor, (_b, p) => {
      const bags = readBags(p.bags);
      if (!canHold(bags, bagId, itemId)) return { ok: false, reason: "bag-cycle" };
      const boards = bagBoards(actor, bagId);
      const r = compId && target ? planIntoCompartment(boards.find((b) => b.comp.id === compId) ?? boards[0], bags, item, target, bagId) : planFirstFit(boards, bags, item, bagId);
      if (!r.ok) return r;
      // In a bag means off the grid and out of any slot.
      const out = { ...p, bags: r.bags, cells: { ...p.cells }, slots: { ...p.slots }, equip: { ...(p.equip ?? {}) } };
      for (const id of [itemId, r.swapped].filter(Boolean)) { delete out.cells[id]; delete out.slots[id]; delete out.equip[id]; }
      return { ok: true, placements: out };
    }, "bag-move");
  }

  /**
   * A bag that is not on an actor (on the ground): its compartments from its own data, and what is packed in it
   * (top level only; a bag in the bag shows as one item). id: the record id, so the window can name it.
   */
  function packedView(data, id) {
    const fake = (d, i) => ({ _source: d, id: i, name: d?.name ?? "", img: d?.img ?? "", type: d?.type, uuid: null });
    const bag = modelOf(fake(data, id));
    const packed = Array.isArray(data?.flags?.[MODULE_ID]?.bagContents) ? data.flags[MODULE_ID].bagContents : [];
    const top = packed.filter((c) => c?.place?.bag === "__outer__");
    const bags = readBags(Object.fromEntries(top.map((c) => [c.id, c.place])));
    const items = top.filter((c) => bags[c.id]).map((c) => modelOf(fake(c.data, c.id)));
    const boards = bag.compartments.map((comp) => compartmentBoard(comp, modeOf(comp, getConfig().mode), items.filter((i) => bags[i.id].comp === comp.id), bags));
    return { bag, boards, bags, items, packed };
  }

  /** Where an item of this size would land near a cell (sheet preview while dragging in). */
  const previewSpot = (actor, model, prefer) => findSpot(board(actor), model, { prefer, rot: 0 });

  if (!logger) throw new Error("inventory service needs a logger");
  return { setHold: (fn) => { hold = fn; }, setBagLock: (l) => { bagLock = l; }, get bagLock() { return bagLock; }, register, routed, onShared, isShared: (a) => Boolean(a && isShared(a)), setActorConfig: (fn) => { actorConfig = fn; }, setActorLayout: (fn) => { actorLayout = typeof fn === "function" ? fn : null; }, board, equipment, context, flagOf, revOf, itemsOf, modelOf, move, merge, split, receive, takeOut, consume, autoPack, previewSpot, bagBoards, bagsOf, moveToBag, packedView };
}
