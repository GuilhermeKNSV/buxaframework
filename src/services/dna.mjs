import { isEquippedSource } from "../core/equipment/equip-mark.mjs";
import { readDna, isDnaKind, DNA_VERSION } from "../core/dna/dna.mjs";
import { readForms, activeFormIds } from "../core/forms/forms.mjs";
import { useGrants, addSource, endSources, tickTurns, wantedHeld, heldNow, evolveIn, takeOut } from "../core/dna/grants.mjs";
import { readLoadout, slottedSkillIds, skillFacts } from "../core/skills/skills.mjs";
import { readItemRules } from "../core/items/rules.mjs";
import { settleClash, mutates, mutations } from "../core/dna/special.mjs";
import { ownedDna } from "./dna-live.mjs";

/**
 * DNA grants at play time (ADR 0017 phase 2). Items and skills give, evolve and lend DNA:
 * - use(item, rules): "for good" and "for N turns" grants, and evolutions, when the item is used.
 * - sync(actor): "while worn" / "while carried" grants follow the actor's items (run by the client that changed them).
 * - tick(actor): one of the actor's turns ended; timed DNA counts down and ends (active GM, from the combat turn).
 * One DNA item per world DNA on the actor (matched by its `origin`); sources say who holds it. A DNA whose last
 * temporary source ends is deleted; a field a temporary DNA took goes back to what was there before.
 * Every change is one actor at a time (queue), flag first then documents; nothing is written for other actors.
 *
 * Special rules (owner 2026-12-22): a DNA another active one rejects is owned but stays out of its field; a DNA with a
 * random evolution evolves into one of its own list.
 *
 * deps: { gateway, moduleId, getFieldIds() → [fieldId], resolve(uuid) → Promise<doc|null>, docs: { create(actor, data[]), remove(actor, ids) }, logger }
 * → results carry { gained: [name], ended: [name], restored: [{ field, name }] } for the caller's notices.
 */
export function createDnaService({ gateway, moduleId, getFieldIds, resolve, docs, logger, random = Math.random }) {
  const flagOf = (actor) => readDna(actor._source?.flags?.[moduleId]?.dna ?? { schemaVersion: DNA_VERSION });
  const rulesOf = (doc) => readItemRules(doc?._source?.flags?.[moduleId]?.item);
  const originOf = (actor) => (id) => actor.items.get(id)?._source?.flags?.[moduleId]?.origin ?? null;
  const dnaItems = (actor) => [...(actor.items ?? [])].filter((i) => isDnaKind(rulesOf(i)?.kind));
  const findOwned = (actor, uuid) => dnaItems(actor).find((i) => i._source?.flags?.[moduleId]?.origin === uuid) ?? null;

  const queues = new Map();
  const serial = (key, task) => {
    const run = (queues.get(key) ?? Promise.resolve()).then(task, task);
    const tail = run.catch(() => {});
    queues.set(key, tail);
    tail.then(() => { if (queues.get(key) === tail) queues.delete(key); });
    return run;
  };

  const write = (actor, produce, action) => gateway.updateFlag(actor, "dna", (cur) => ({ ...produce(readDna(cur ?? { schemaVersion: DNA_VERSION })), schemaVersion: DNA_VERSION }), { context: { action } });

  /** The actor's own copy of a world DNA, made when missing. → { item, made } | null */
  async function ensureOwned(actor, uuid) {
    const have = findOwned(actor, uuid);
    if (have) return { item: have, made: false };
    const doc = await resolve(uuid);
    if (!doc || !isDnaKind(rulesOf(doc)?.kind)) { logger?.warn(`DNA grant: "${uuid}" is not a DNA`); return null; }
    const data = doc.toObject();
    delete data._id;
    data.flags = { ...(data.flags ?? {}), [moduleId]: { ...(data.flags?.[moduleId] ?? {}), origin: doc.uuid } };
    try {
      const [item] = await docs.create(actor, [data]);
      return item ? { item, made: true } : null;
    } catch (error) { logger?.error("DNA could not be given", error); return null; }
  }

  /** Delete DNA items no source holds any more (after their flag entry is gone). */
  async function removeItems(actor, ids) {
    const real = ids.filter((id) => actor.items.get(id));
    if (!real.length) return;
    try { await docs.remove(actor, real); } catch (error) { logger?.error("DNA could not be removed", error); }
  }

  /** Give one DNA with one source; undo the made item if the flag write fails. */
  async function giveOne(actor, grant, source) {
    const own = await ensureOwned(actor, grant.dna);
    if (!own) return { ok: false };
    const dnaRules = rulesOf(own.item);
    let activated = null;
    let clash = null;
    const id = own.item.id;
    const res = await write(actor, (d) => {
      // Owned before with no source recorded (owned for good): seed a permanent source, so this new (maybe
      // temporary) source ending later never takes away a DNA the character already had (same idea as evolveIn).
      const base = !own.made && !d.sources[id]?.length ? { ...d, sources: { ...d.sources, [id]: [{ id: `own${id}`, kind: "permanent" }] } } : d;
      const r = addSource(base, id, source, { dnaRules, fieldIds: getFieldIds(), grant });
      const fit = r.activated ? settleClash(r.dna, id, ownedDna(actor, moduleId)) : null;
      clash = fit?.clash ?? null;
      if (clash) return addSource(base, id, source, { dnaRules, fieldIds: getFieldIds(), grant: { ...grant, activate: "no" } }).dna;
      activated = r.activated; return r.dna;
    }, "dna-grant");
    if (!res.ok) { if (own.made) await removeItems(actor, [own.item.id]); return { ok: false }; }
    return { ok: true, name: own.item.name, made: own.made, activated, clash };
  }

  /**
   * The DNA from `from` becomes the one from `to` (same fields, same sources), or one its own rules pick at random
   * (exact: never; an undo goes back to a certain one). → { from, to } names | null
   */
  async function evolveOne(actor, from, target, { exact = false } = {}) {
    const rolled = exact ? null : mutates(rulesOf(findOwned(actor, from)), random);
    const to = rolled ?? target;
    // Into itself: nothing to do (it used to be deleted).
    if (from === to) return null;
    const ids = dnaItems(actor).map((i) => i.id);
    if (!ids.some((id) => originOf(actor)(id) === from)) return null;
    const own = await ensureOwned(actor, to);
    if (!own) return null;
    let old = null;
    const res = await write(actor, (d) => { const r = evolveIn(d, ids, originOf(actor), from, own.item.id, { owned: !own.made }); old = r?.oldId ?? null; return r ? settleClash(r.dna, own.item.id, ownedDna(actor, moduleId).filter((x) => x.id !== old)).dna : d; }, "dna-evolve");
    if (!res.ok) { if (own.made) await removeItems(actor, [own.item.id]); return null; }
    const oldName = old ? actor.items.get(old)?.name : null;
    if (old) await removeItems(actor, [old]);
    return { from: oldName, to: own.item.name };
  }

  /**
   * Board 101: a skill tree node or a quest gives a DNA. grant: { dna, mode: "give" | "evolve", from?, activate, field? }
   * sourceId: who holds it (a tree rank: its refund calls release with the same id). → { ok, gained, evolved }
   */
  function grant(actor, g, sourceId) {
    if (!actor) return Promise.resolve({ ok: false });
    return serial(actor.uuid, async () => {
      if (g.mode === "evolve") {
        const r = await evolveOne(actor, g.from, g.dna);
        return r ? { ok: true, gained: [], evolved: [r] } : { ok: false };
      }
      const r = await giveOne(actor, g, { id: sourceId, kind: "permanent", from: sourceId });
      return r.ok ? { ok: true, gained: [{ name: r.name, field: r.activated, clash: r.clash }], evolved: [] } : { ok: false };
    });
  }

  /** Undo of grant: a given DNA loses that source (gone when nothing else holds it); an evolution goes back. */
  function release(actor, g, sourceId) {
    if (!actor) return Promise.resolve({ ended: [], restored: [] });
    return serial(actor.uuid, async () => {
      if (g.mode === "evolve") {
        // It may have become another one than the grant names (a random evolution).
        const into = mutations(rulesOf(await resolve(g.from))).find((u) => findOwned(actor, u));
        const r = await evolveOne(actor, into ?? g.dna, g.from, { exact: true }); return { ended: [], restored: [], evolved: r ? [r] : [] };
      }
      return endIds(actor, [sourceId]);
    });
  }

  /** When an item or skill is used: its "for good" / "for N turns" grants and evolutions. */
  function use(item, rules) {
    const actor = item?.actor;
    const list = useGrants(rules);
    if (!actor || !list.length) return Promise.resolve({ ok: true, gained: [], evolved: [] });
    return serial(actor.uuid, async () => {
      const gained = [];
      const evolved = [];
      const ended = [];
      const restored = [];
      for (const g of list) {
        if (g.mode === "take") {
          // 2026-12-12: a cure takes the DNA away for good, whatever holds it.
          for (const own of dnaItems(actor).filter((i) => i._source?.flags?.[moduleId]?.origin === g.dna)) {
            let plan = null;
            const res = await write(actor, (d) => { plan = takeOut(d, own.id, [...actor.items].map((i) => i.id)); return plan.dna; }, "dna-take");
            if (!res.ok || !plan) continue;
            ended.push(own.name);
            restored.push(...plan.restored.map((r) => ({ field: r.field, name: r.itemId ? actor.items.get(r.itemId)?.name ?? null : null })));
            await removeItems(actor, [own.id]);
          }
          continue;
        }
        if (g.mode === "evolve") {
          const r = await evolveOne(actor, g.from, g.dna);
          if (r) evolved.push(r);
          continue;
        }
        const stamp = `${item.id}:${g.id}:${Date.now().toString(36)}`;
        const source = g.lasts === "turns" ? { id: `t:${stamp}`, kind: "timed", left: g.turns, from: item.uuid } : { id: `p:${stamp}`, kind: "permanent", from: item.uuid };
        const r = await giveOne(actor, g, source);
        if (r.ok) gained.push({ name: r.name, turns: g.lasts === "turns" ? g.turns : null, field: r.activated, clash: r.clash });
      }
      return { ok: true, gained, evolved, ended, restored };
    });
  }

  /** "While worn / carried" grants follow the actor's items now. */
  function sync(actor) {
    if (!actor || !["character", "npc"].includes(actor.type)) return Promise.resolve({ ok: true, gained: [], ended: [] });
    return serial(actor.uuid, async () => {
      const slotted = slottedSkillIds(readLoadout(actor._source?.flags?.[moduleId]?.skills), [...actor.items].map((i) => skillFacts(i.id, i._source?.flags?.[moduleId])));
      // Board 95: a form's "while the form is on" DNA follows the forms flag.
      const formsOn = activeFormIds(readForms(actor._source?.flags?.[moduleId]?.forms));
      const items = [...actor.items].filter((i) => !isDnaKind(rulesOf(i)?.kind)).map((i) => ({
        id: i.id, rules: rulesOf(i), quantity: i._source?.system?.quantity ?? 1, equipped: isEquippedSource(i._source) || slotted.has(i.id), formOn: formsOn.has(i.id)
      })).filter((i) => i.rules);
      const want = wantedHeld(items);
      const have = heldNow(flagOf(actor));
      const gained = [];
      for (const w of want) {
        if (have.has(w.sourceId)) continue;
        const r = await giveOne(actor, w.grant, { id: w.sourceId, kind: "item", from: w.sourceId });
        if (r.ok) gained.push({ name: r.name, field: r.activated, clash: r.clash });
      }
      const extra = [...have.keys()].filter((id) => !want.some((w) => w.sourceId === id));
      const ended = extra.length ? await endIds(actor, extra) : { ended: [], restored: [] };
      return { ok: true, gained, ...ended };
    });
  }

  /** End sources by id; delete DNA no longer held. → { ended: [name], restored: [{ field, name }] } */
  async function endIds(actor, ids) {
    let plan = null;
    const res = await write(actor, (d) => {
      plan = endSources(d, ids, [...actor.items].map((i) => i.id));
      // What comes back may be rejected by one that was made active meanwhile.
      for (const back of plan.restored) if (back.itemId) { const s = settleClash(plan.dna, back.itemId, ownedDna(actor, moduleId)); if (s.clash) { plan.dna = s.dna; back.itemId = null; } }
      return plan.dna;
    }, "dna-end");
    if (!res.ok || !plan) return { ended: [], restored: [] };
    const ended = plan.removeIds.map((id) => actor.items.get(id)?.name).filter(Boolean);
    const restored = plan.restored.map((r) => ({ field: r.field, name: r.itemId ? actor.items.get(r.itemId)?.name ?? null : null }));
    await removeItems(actor, plan.removeIds);
    return { ended, restored };
  }

  /** One of the actor's turns ended (active GM): timed DNA counts down. */
  function tick(actor) {
    if (!actor) return Promise.resolve({ ended: [], restored: [] });
    return serial(actor.uuid, async () => {
      const t = tickTurns(flagOf(actor));
      const anyTimed = Object.values(flagOf(actor).sources).some((l) => l.some((s) => s.kind === "timed"));
      if (!anyTimed) return { ended: [], restored: [] };
      const res = await write(actor, (d) => tickTurns(d).dna, "dna-tick");
      if (!res.ok || !t.ended.length) return { ended: [], restored: [] };
      return endIds(actor, t.ended);
    });
  }

  return { use, sync, tick, ensureOwned, grant, release };
}
