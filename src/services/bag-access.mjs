import { MODULE_ID } from "../data/module.mjs";
import { readItemRules } from "../core/items/rules.mjs";
import { chargeState, spendOne } from "../core/items/uses.mjs";
import { centerOf, distanceUnits, makeRecord, clampInside } from "../core/loot/records.mjs";
import { openingOf, decideOpen, findKey, keyOutcome } from "../core/storage/opening.mjs";
import { planIntoCompartment, planFirstFit, contentsOf, readBags } from "../core/storage/storage.mjs";
import { readPlacements } from "../core/inventory/board.mjs";
import { OUTER, extractEntry, insertEntry, moveEntries, packedOf, withPacked } from "../core/storage/packed.mjs";
import { absorbInto, mergePacked } from "../core/storage/packed-stack.mjs";
import { readSceneButtons, storageButtonOf, buttonGap } from "../core/scene/buttons.mjs";

/**
 * Bags lying on the scene (M6; boards 26 and 27). Only the active GM changes a ground bag: players ask through the
 * authority channel. Opening checks the bag's rules (who, reach, key) and runs the key's rule once; then the user
 * may take things out and put things in for this session. Every transfer writes the destination first and undoes
 * it when the second write fails (scene-items R14).
 *
 * deps: { gateway, authority, inventory, loot (its internals), getRules() → loot rules,
 *         foundry: { doc(uuid), user(id), grid(scene), chat(text, actor)? }, newId(), logger }
 */
export function createBagAccess({ gateway, authority, inventory, loot, getRules, foundry: F, newId, logger }) {
  const { lootOf, writeLoot, requester, tokenCenter, reject, saleCheck, unseen, otherFloor, reachPoint } = loot.internals;
  // Who opened which ground bag this session (GM memory: a page reload asks again, the key's rule doesn't run twice
  // when the bag stays unlocked).
  const granted = new Set();
  const grantKey = (userId, sceneId, recordId) => `${userId}|${sceneId}|${recordId}`;

  const rulesOfData = (data) => readItemRules(data?.flags?.[MODULE_ID]?.item);
  const fakeOf = (d, i) => ({ _source: d, id: i, name: d?.name, img: d?.img, type: d?.type, uuid: null });
  const entryModel = (c) => inventory.modelOf(fakeOf(c.data, c.id));
  const withQty = (data, quantity) => ({ ...data, system: { ...(data.system ?? {}), quantity } });
  /** Arriving item data: partial stacks in the bag fill first, the rest gets `place` (null when all joined). */
  const arrive = (packed, model, data, place) => {
    const a = absorbInto(packed, model, entryModel);
    return a.left > 0 ? insertEntry(a.packed, withQty(data, a.left), place, newId).packed : a.packed;
  };
  /** Where an arriving item goes when it does not all join a stack (null: it all joins). */
  const placeIfLeft = (record, model, target) => (absorbInto(packedOf(record.data), model, entryModel).left > 0 ? placeFor(record, model, target).bags.__new__ : null);

  async function ground(payload, senderId) {
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    // The GM may act without a character (opening, moving inside, dropping out); players always name theirs.
    const gm = F.user(senderId);
    const who = !payload.actorUuid && gm?.isGM ? { user: gm, actor: null, token: null } : await requester(payload, senderId, scene);
    const record = lootOf(scene).items[payload.recordId] ?? reject("gone");
    const rules = rulesOfData(record.data);
    if (!rules?.storage?.compartments?.length) reject("not-a-bag");
    return { scene, record, rules, ...who };
  }

  /** The opener's items as keys: name, where they came from, broken, charges left. */
  function keyModels(actor) {
    return [...(actor.items ?? [])].map((i) => {
      const f = i._source?.flags?.[MODULE_ID] ?? {};
      const rules = readItemRules(f.item);
      return { id: i.id, name: i.name, uuid: i.uuid, origin: f.origin ?? null, broken: f.broken === true, charges: rules ? chargeState(rules, f.usage) : { limited: false }, rules };
    });
  }

  /** Run the key's rule (board 27): spend a charge, break, turn into another item, or use it up. */
  async function useKey(actor, key, outcome) {
    const doc = actor.items.get(key.id);
    if (!doc || outcome.kind === "none") return;
    if (outcome.kind === "charge") {
      // A write a preUpdate hook cancelled spent nothing: the bag must not open for free.
      const res = await gateway.updateFlag(doc, "usage", (cur) => spendOne(key.rules, cur), { context: { action: "key-charge" } });
      if (!res.ok || res.cancelled) reject("write-failed");
    } else if (outcome.kind === "break") {
      const res = await gateway.update(doc, { flags: { [MODULE_ID]: { broken: true } } }, { context: { action: "key-break" } });
      if (!res.ok || res.cancelled) reject("write-failed");
    } else if (outcome.kind === "consume") {
      const res = await inventory.takeOut(actor, key.id, 1);
      if (!res.ok) reject(res.reason);
    } else if (outcome.kind === "turn") {
      const into = await F.doc(outcome.into?.uuid);
      if (!into) reject("write-failed");
      const out = await inventory.takeOut(actor, key.id, 1);
      if (!out.ok) reject(out.reason);
      const data = into.toObject();
      data.flags = { ...(data.flags ?? {}), [MODULE_ID]: { ...(data.flags?.[MODULE_ID] ?? {}), origin: into.uuid } };
      const got = await inventory.receive(actor, { ...data, system: { ...data.system, quantity: 1 } });
      if (!got.ok) { await out.restore?.(); reject(got.reason); }
    }
  }

  // Opens of one ground bag run one after another (GM side): a second quick open reads the bag after the first
  // unlocked it, so two opens never both pass the key check and use up two keys.
  const opens = new Map();
  const handleOpen = (req) => oneByOne(`${req?.payload?.sceneId}|${req?.payload?.recordId}`, () => openNow(req));
  const handleUnlock = (req) => oneByOne(`${req?.payload?.actorUuid}|${req?.payload?.bagId}`, () => unlockNow(req));
  function oneByOne(k, task) {
    const run = (opens.get(k) ?? Promise.resolve()).then(task);
    const tail = run.catch(() => {});
    opens.set(k, tail);
    tail.then(() => { if (opens.get(k) === tail) opens.delete(k); });
    return run;
  }

  /** GM side: may this user open the bag on the ground? Runs the key's rule. */
  async function openNow({ payload, senderId }) {
    const { scene, record, rules, user, actor, token } = await ground(payload, senderId);
    notShut(user, scene, record);
    const grid = F.grid(scene);
    const button = buttonFor(scene, record);
    if (!user.isGM && !button && otherFloor(scene, token, record)) reject("too-far");
    if (!user.isGM && !button && unseen(scene, token, record)) reject("not-seen");
    // Through a map button: its own reach, measured to the button like the click was. Else the pickup distance to the bag.
    const away = () => (button ? (buttonGap(button, tokenCenter(token, grid), grid.size) / grid.size) * grid.distance : distanceUnits(tokenCenter(token, grid), reachPoint(record, tokenCenter(token, grid)), grid.size, grid.distance));
    const opening = openingOf(rules.storage);
    const ownerOf = record.origin ? await F.doc(String(record.origin).split(".Item.")[0]) : null;
    const flags = record.data.flags?.[MODULE_ID] ?? {};
    const verdict = decideOpen(opening, {
      isGM: user.isGM, isHolder: false, userId: user.id, isOwner: Boolean(ownerOf?.testUserPermission?.(user, "OWNER")),
      inReach: user.isGM || (token && away() <= (button?.reach ?? getRules().lootDistance)),
      unlocked: flags.unlocked === true
    });
    if (!verdict.ok) reject(verdict.reason);
    let keyName = null;
    if (verdict.needKey) {
      const found = findKey(opening, keyModels(actor));
      if (!found.ok) reject(`${found.reason}|${opening.key.name}`);
      // Unlocked first, then the key's rule: a failed scene write (another loot write meanwhile) must not cost the key
      // (used up, broken, a charge) with the bag still shut; a failed key rule locks the bag again.
      const setUnlocked = (value) => writeLoot(scene, (l) => {
        const rec = l.items[record.id] ?? reject("gone");
        const data = { ...rec.data, flags: { ...(rec.data.flags ?? {}), [MODULE_ID]: { ...(rec.data.flags?.[MODULE_ID] ?? {}), unlocked: value } } };
        return { ...l, items: { ...l.items, [rec.id]: { ...rec, data, rev: (rec.rev ?? 0) + 1 } } };
      }, value ? "bag-unlock" : "bag-relock");
      if (opening.once) await setUnlocked(true);
      try { await useKey(actor, found.item, keyOutcome(opening, found.item)); } catch (err) {
        if (opening.once) await setUnlocked(false).catch((e) => logger.error("bag relock failed", e));
        throw err;
      }
      keyName = found.item.name;
      await F.chat?.({ actor, bag: record.name, key: keyName });
    }
    granted.add(grantKey(user.id, scene.id, record.id));
    return { name: record.name, keyName };
  }

  /**
   * GM side: unlock a bag somebody carries (owner 2026-12-22: a locked bag opened without its key once picked up).
   * The key is looked for on the same character (or the party), then on the player's own one; never inside the bag.
   */
  async function unlockNow({ payload, senderId }) {
    const user = F.user(senderId) ?? reject("not-allowed");
    const actor = await F.actor(payload.actorUuid);
    if (!actor?.testUserPermission?.(user, "OWNER")) reject("not-allowed");
    const bag = actor.items.get(payload.bagId) ?? reject("gone");
    const opening = openingOf(rulesOfData(bag._source)?.storage);
    if (!opening.key || (opening.once && bag._source?.flags?.[MODULE_ID]?.unlocked === true)) return { once: true };
    const own = payload.keyActorUuid && payload.keyActorUuid !== payload.actorUuid ? await F.actor(payload.keyActorUuid) : null;
    const inside = new Set(contentsOf(readBags(readPlacements(inventory.flagOf(actor)).bags), bag.id));
    const holders = [actor, own?.testUserPermission?.(user, "OWNER") ? own : null].filter(Boolean);
    let holder = null, found = null;
    for (const h of holders) {
      const r = findKey(opening, keyModels(h).filter((k) => h !== actor || !inside.has(k.id)));
      if (r.ok || !found) { found = r; holder = h; }
      if (r.ok) break;
    }
    if (!found.ok) reject(`${found.reason}|${opening.key.name}`);
    const setUnlocked = async (value) => {
      const res = await gateway.update(bag, { flags: { [MODULE_ID]: { unlocked: value } } }, { context: { action: value ? "bag-unlock" : "bag-relock" } });
      if (!res.ok || res.cancelled) reject("write-failed");
    };
    if (opening.once) await setUnlocked(true);
    try { await useKey(holder, found.item, keyOutcome(opening, found.item)); } catch (err) {
      if (opening.once) await setUnlocked(false).catch((e) => logger.error("bag relock failed", e));
      throw err;
    }
    await F.chat?.({ actor: holder, bag: bag.name, key: found.item.name });
    return { once: opening.once, keyName: found.item.name };
  }

  // The chest of a Storage map button is hidden and locked on purpose (board 105): players open it through the button.
  const buttonFor = (scene, record) => storageButtonOf(readSceneButtons(scene._source?.flags?.[MODULE_ID]?.buttons), record.id);
  // A bag the GM locked in place or made invisible stays shut for players: no opening, taking, putting, moving or
  // dropping out. Its Storage button, when it has one, is the way in.
  const notShut = (user, scene, record) => {
    if (user.isGM || !(record.locked || record.invisible) || buttonFor(scene, record)) return;
    reject(record.locked ? "locked" : "invisible");
  };
  const mustBeOpen = (user, scene, record) => { if (!user.isGM && !granted.has(grantKey(user.id, scene.id, record.id))) reject("not-open"); };

  /** Rewrite the ground bag's packed contents (checked against the record's revision). */
  function writePacked(scene, record, produce, action) {
    return writeLoot(scene, (l) => {
      const rec = l.items[record.id] ?? reject("gone");
      if ((rec.rev ?? 0) !== (record.rev ?? 0)) reject("busy");
      const next = produce(packedOf(rec.data));
      return { ...l, items: { ...l.items, [rec.id]: { ...rec, data: withPacked(rec.data, next), rev: (rec.rev ?? 0) + 1 } } };
    }, action);
  }

  /** GM side: take something out of the ground bag into the user's character. */
  async function handleTake({ payload, senderId }) {
    const { scene, record, user, actor } = await ground(payload, senderId);
    notShut(user, scene, record);
    mustBeOpen(user, scene, record);
    const out = extractEntry(packedOf(record.data), payload.entryId);
    if (!out.ok) reject(out.reason);
    const p = payload.prefer;
    const prefer = p && Number.isInteger(p.x) && Number.isInteger(p.y) && p.x >= 0 && p.y >= 0 && p.x < 100 && p.y < 100 ? { x: p.x, y: p.y } : null;
    const got = await inventory.receive(actor, out.data, { prefer, join: false });
    if (!got.ok) reject(got.reason);
    try {
      await writePacked(scene, record, () => out.rest, "bag-take");
    } catch (err) {
      await (got.undo?.() ?? actor.deleteEmbeddedDocuments("Item", [got.id])).catch((e) => logger.error("bag take rollback failed", e));
      throw err;
    }
    await got.join?.();
    return { name: out.data.name, itemId: got.id };
  }

  /** The place for an item in the ground bag: the compartment cell asked for, or the first that fits. */
  function placeFor(record, model, target) {
    const view = inventory.packedView(record.data, record.id);
    const board = target?.comp ? view.boards.find((b) => b.comp.id === target.comp) : null;
    const plan = board ? planIntoCompartment(board, view.bags, model, target.slot !== undefined ? { slot: target.slot } : { x: target.x, y: target.y, rot: target.rot ?? 0 }, OUTER)
      : planFirstFit(view.boards, view.bags, model, OUTER);
    if (!plan.ok) reject(plan.reason === "bag-full" ? "bag-full" : plan.reason);
    return plan;
  }

  /** GM side: put one of the user's items into the ground bag. */
  async function handlePut({ payload, senderId }) {
    const { scene, record, user, actor } = await ground(payload, senderId);
    notShut(user, scene, record);
    mustBeOpen(user, scene, record);
    const model = inventory.itemsOf(actor).find((i) => i.id === payload.itemId) ?? reject("missing");
    const joins = absorbInto(packedOf(record.data), model, entryModel).left === 0;
    const plan = joins ? null : placeFor(record, { ...model, id: "__new__" }, payload.target);
    const place = plan?.bags.__new__ ?? null;
    const out = await inventory.takeOut(actor, model.id, model.quantity);
    if (!out.ok) reject(out.reason);
    try {
      await writePacked(scene, record, (packed) => {
        const swapped = plan?.swapped && plan.swapped !== "__new__" ? { [plan.swapped]: plan.bags[plan.swapped] } : {};
        return arrive(moveEntries(packed, swapped), model, out.data, place);
      }, "bag-put");
    } catch (err) {
      await out.restore?.().catch((e) => logger.error("bag put rollback failed", e));
      throw err;
    }
    return { name: model.name };
  }

  /** GM side: move something inside the ground bag. */
  async function handleShift({ payload, senderId }) {
    const { scene, record, user } = await ground(payload, senderId);
    notShut(user, scene, record);
    mustBeOpen(user, scene, record);
    const view = inventory.packedView(record.data, record.id);
    const model = view.items.find((i) => i.id === payload.entryId) ?? reject("gone");
    const plan = placeFor(record, model, payload.target);
    const places = { [model.id]: plan.bags[model.id], ...(plan.swapped ? { [plan.swapped]: plan.bags[plan.swapped] } : {}) };
    await writePacked(scene, record, (packed) => moveEntries(packed, places), "bag-shift");
    return { ok: true };
  }

  /** GM side: inside the ground bag, one stack dragged onto another of the same kind (as many as fit move over). */
  async function handleMerge({ payload, senderId }) {
    const { scene, record, user } = await ground(payload, senderId);
    notShut(user, scene, record);
    mustBeOpen(user, scene, record);
    const first = mergePacked(packedOf(record.data), payload.entryId, payload.targetId, entryModel);
    if (!first.ok) reject(first.reason);
    await writePacked(scene, record, (packed) => {
      const r = mergePacked(packed, payload.entryId, payload.targetId, entryModel);
      return r.ok ? r.packed : reject(r.reason);
    }, "bag-merge");
    return { ok: true };
  }

  /** One write of the scene's loot: the ground bag's contents and other records change together (never lost). */
  function writeBoth(scene, record, produce, action) {
    return writeLoot(scene, (l) => {
      const rec = l.items[record.id] ?? reject("gone");
      if ((rec.rev ?? 0) !== (record.rev ?? 0)) reject("busy");
      const { packed, items } = produce(packedOf(rec.data), { ...l.items });
      items[rec.id] = { ...rec, data: withPacked(rec.data, packed), rev: (rec.rev ?? 0) + 1 };
      return { ...l, items };
    }, action);
  }

  /** GM side: an item lying on the map put into a bag lying on the map (drag one onto the other's window). */
  async function handleStow({ payload, senderId }) {
    const { scene, record, user, token } = await ground(payload, senderId);
    notShut(user, scene, record);
    mustBeOpen(user, scene, record);
    const item = lootOf(scene).items[payload.itemRecordId] ?? reject("gone");
    if (item.id === record.id) reject("bag-cycle");
    // Same rules as picking it up (loot handlePickup): a locked or for-sale item stays on the map for players.
    if (item.pinned) reject("pinned");
    if (item.locked && !user.isGM) reject("locked");
    if (!user.isGM && otherFloor(scene, token, item)) reject("too-far");
    if (item.invisible && !user.isGM) reject("invisible");
    if (!user.isGM && unseen(scene, token, item)) reject("not-seen");
    if (!user.isGM && saleCheck?.(scene, item)) reject("for-sale");
    const grid = F.grid(scene);
    if (!user.isGM && distanceUnits(tokenCenter(token, grid), centerOf(item), grid.size, grid.distance) > getRules().lootDistance) reject("too-far");
    const model = { ...inventory.modelOf(fakeOf(item.data, "__new__")), quantity: item.quantity };
    const place = placeIfLeft(record, model, payload.target);
    await writeBoth(scene, record, (packed, items) => {
      // Picked up or changed meanwhile: storing the old copy would duplicate it.
      if (!items[item.id] || (items[item.id].rev ?? 0) !== (item.rev ?? 0)) reject("changed");
      delete items[item.id];
      return { packed: arrive(packed, model, item.data, place), items };
    }, "bag-stow");
    return { name: item.name };
  }

  /** GM side: something in a bag on the map dropped out onto the map. */
  async function handleDropOut({ payload, senderId }) {
    const { scene, record, user } = await ground(payload, senderId);
    notShut(user, scene, record);
    mustBeOpen(user, scene, record);
    const out = extractEntry(packedOf(record.data), payload.entryId);
    if (!out.ok) reject(out.reason);
    const grid = F.grid(scene);
    const p = payload.point;
    // A map point from a request: two finite numbers (NaN saved in the scene would damage all its loot).
    if (p != null && !(Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)))) reject("bad-point");
    const point = clampInside(p != null ? { x: Number(p.x), y: Number(p.y) } : centerOf(record), grid.size, grid.rect);
    const rec = makeRecord({ id: newId(), data: out.data, quantity: out.data.system?.quantity ?? 1, point, size: grid.size, origin: null, at: Date.now(), level: record.level });
    await writeBoth(scene, record, (_packed, items) => ({ packed: out.rest, items: { ...items, [rec.id]: rec } }), "bag-drop-out");
    return { recordId: rec.id, name: rec.name };
  }

  /** GM side: a world or compendium item copied into a bag on the map (drag from the Items sidebar). */
  async function handlePlaceWorld({ payload, senderId }) {
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    const user = F.user(senderId) ?? reject("not-allowed");
    // A copy of a world or compendium item is the GM's tool (like loot.place): a player could otherwise copy
    // anything they can see into the bag and take it out, again and again.
    if (!user.isGM) reject("not-allowed");
    const record = lootOf(scene).items[payload.recordId] ?? reject("gone");
    if (!rulesOfData(record.data)?.storage?.compartments?.length) reject("not-a-bag");
    mustBeOpen(user, scene, record);
    const source = await F.doc(payload.itemUuid);
    if (!source || !source.testUserPermission?.(user, "OBSERVER")) reject("not-allowed");
    const data = source.toObject();
    data.flags = { ...(data.flags ?? {}), [MODULE_ID]: { ...(data.flags?.[MODULE_ID] ?? {}), origin: source.uuid } };
    const model = inventory.modelOf(fakeOf(data, "__new__"));
    const place = placeIfLeft(record, model, payload.target);
    await writeBoth(scene, record, (packed, items) => ({ packed: arrive(packed, model, data, place), items }), "bag-place-world");
    return { name: data.name };
  }

  function register() {
    authority.register("bag.stow", handleStow);
    authority.register("bag.dropOut", handleDropOut);
    authority.register("bag.placeWorld", handlePlaceWorld);
    authority.register("bag.open", handleOpen);
    authority.register("bag.unlock", handleUnlock);
    authority.register("bag.take", handleTake);
    authority.register("bag.put", handlePut);
    authority.register("bag.shift", handleShift);
    authority.register("bag.merge", handleMerge);
  }

  async function ask(op, payload) {
    const res = await authority.request(op, payload);
    if (res.ok) return { ok: true, ...res.result };
    return { ok: false, reason: res.error === "rejected" ? res.message : res.error };
  }

  return {
    register,
    open: (p) => ask("bag.open", p),
    unlock: (p) => ask("bag.unlock", p),
    take: (p) => ask("bag.take", p),
    put: (p) => ask("bag.put", p),
    shift: (p) => ask("bag.shift", p),
    merge: (p) => ask("bag.merge", p),
    stow: (p) => ask("bag.stow", p),
    dropOut: (p) => ask("bag.dropOut", p),
    placeWorld: (p) => ask("bag.placeWorld", p),
    handlers: { handleOpen, handleUnlock, handleTake, handlePut, handleShift, handleMerge, handleStow, handleDropOut, handlePlaceWorld }
  };
}
