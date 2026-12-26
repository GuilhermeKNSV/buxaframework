import { isEquippedSource } from "../core/equipment/equip-mark.mjs";
import { wantedThings, thingsDiff, thingKey } from "../core/items/things.mjs";
import { readLoadout, slottedSkillIds, skillFacts, isSkillKind } from "../core/skills/skills.mjs";
import { readDna, activeIds, dnaGate } from "../core/dna/dna.mjs";
import { readForms, activeFormIds, isFormKind } from "../core/forms/forms.mjs";

/**
 * Items that give other items, skills and effects (board 65, owner 2026-11-21). sync(actor) makes what the actor's
 * worn (or carried) items give and takes back what they no longer give. Runs one at a time per actor, so a burst of
 * changes (equip, then a hook from what was just made) never gives twice. Made documents carry the "granted" mark
 * { item, thing }: players cannot drop, give or delete them; only this sync (and the GM) removes them.
 * deps: { moduleId, readRules(moduleFlags) → the played rules | null (board 70: unlocked evolutions give things too),
 *   docs: { resolve(uuid), create(actor, [data]) → [doc], removeItems(actor, ids), removeEffects(actor, ids),
 *           markEffect(actor, id, flags) },
 *   skills: { teach(actor, uuid, { extra }) → { ok, reason? } }, effects: { dropCondition(actor, uuid) → { ok, id, action } },
 *   logger }
 */
export function createItemThings({ moduleId, readRules, docs, skills, effects, logger }) {
  const queues = new Map();
  const mark = (w) => ({ granted: { schemaVersion: 1, item: w.item, thing: w.thing.id, ...(w.thing.ready ? { ready: true } : {}) } });
  const givenKey = (flags) => {
    const g = flags?.[moduleId]?.granted;
    return g?.item && g?.thing ? thingKey(g.item, g.thing) : null;
  };

  /** The actor's state, read from document sources (what is saved, not what is shown). */
  function read(actor) {
    const items = [];
    const have = [];
    // A skill in the Skills panel counts as worn (board 57 A), as for its bonuses.
    const slotted = slottedSkillIds(readLoadout(actor._source?.flags?.[moduleId]?.skills),
      [...(actor.items ?? [])].map((it) => skillFacts(it.id, it._source?.flags?.[moduleId])));
    const dnaActive = activeIds(readDna(actor._source?.flags?.[moduleId]?.dna), [...(actor.items ?? [])].map((i) => i.id));
    // Board 95: a form gives while it is on (slotted or not) and nothing while off, as for its bonuses (progression).
    const formsOn = activeFormIds(readForms(actor._source?.flags?.[moduleId]?.forms));
    for (const it of actor.items ?? []) {
      const src = it._source ?? {};
      const key = givenKey(src.flags);
      if (key) have.push({ key, docId: it.id, type: "Item", move: Boolean(src.flags?.[moduleId]?.skill?.branchOf), ...(src.flags?.[moduleId]?.skill ? { ready: src.flags[moduleId].granted?.ready === true } : {}) });
      const rules = readRules(src.flags?.[moduleId]);
      // DNA (ADR 0017): what it gives counts only while it is active in a header field.
      const gate = dnaGate(rules?.kind, it.id, dnaActive);
      const form = isFormKind(rules?.kind);
      const off = gate.skip || (form && !formsOn.has(it.id));
      items.push({
        id: it.id, given: Boolean(src.flags?.[moduleId]?.granted), quantity: off ? 0 : src.system?.quantity ?? 1,
        equipped: gate.equipped || form || isEquippedSource(src) || (isSkillKind(rules?.kind) && slotted.has(it.id)), things: rules?.things ?? null
      });
    }
    for (const ae of actor.effects ?? []) {
      const key = givenKey(ae._source?.flags);
      if (key) have.push({ key, docId: ae.id, type: "ActiveEffect" });
    }
    return { items, have };
  }

  async function give(actor, w) {
    const t = w.thing;
    if (t.kind === "skill") {
      const r = await skills.teach(actor, t.uuid, { extra: mark(w) });
      return r?.ok || r?.reason === "known";
    }
    if (t.kind === "effect") {
      // The character already has this effect (another item gives it, or it was put on by hand): nothing more to
      // do, or every sync would stack it again. Once that one ends, a later sync gives (and marks) a fresh one.
      if ([...(actor.effects ?? [])].some((ae) => ae._source?.flags?.[moduleId]?.effect?.template === t.uuid)) return true;
      const r = await effects.dropCondition(actor, t.uuid);
      if (!r?.ok) return false;
      // Only a freshly made effect is ours: one the character already had (stacked or kept) is never marked, so
      // taking this item off later never removes an effect it did not make.
      if (r.action === "create") await docs.markEffect(actor, r.id, mark(w));
      return true;
    }
    const src = await docs.resolve(t.uuid);
    if (!src) return false;
    const data = src.toObject();
    delete data._id;
    if (data.system && "equipped" in data.system) data.system.equipped = false;
    data.flags = { ...(data.flags ?? {}), [moduleId]: { ...(data.flags?.[moduleId] ?? {}), ...mark(w), ...(src.parent ? {} : { origin: t.uuid }) } };
    const [made] = await docs.create(actor, [data]);
    return Boolean(made);
  }

  async function syncNow(actor) {
    const { items, have } = read(actor);
    const { add, remove } = thingsDiff(wantedThings(items), have);
    const ids = (type) => remove.filter((r) => r.type === type).map((r) => r.docId);
    if (ids("Item").length) await docs.removeItems(actor, ids("Item"));
    if (ids("ActiveEffect").length) await docs.removeEffects(actor, ids("ActiveEffect"));
    let missing = 0;
    for (const w of add) {
      try { if (!(await give(actor, w))) missing++; } catch (err) { missing++; logger?.error?.(`item gift failed (${w.thing.kind} ${w.thing.uuid})`, err); }
    }
    return { ok: true, added: add.length - missing, removed: remove.length, missing };
  }

  /** One sync at a time per actor; a sync asked for while one runs runs once after it. */
  function sync(actor) {
    const id = actor?.uuid;
    if (!id) return Promise.resolve({ ok: false });
    const q = queues.get(id) ?? { running: null, again: false };
    queues.set(id, q);
    if (q.running) { q.again = true; return q.running; }
    const run = async () => {
      try {
        let res;
        do { q.again = false; res = await syncNow(actor); } while (q.again);
        return res;
      } finally { q.running = null; queues.delete(id); }
    };
    q.running = run();
    return q.running;
  }

  /** Does this actor have anything to do with item gifts (a giving item or something given)? Cheap check for hooks. */
  function involved(actor) {
    for (const it of actor?.items ?? []) {
      const f = it._source?.flags?.[moduleId];
      // A DNA that levels up can unlock skills.
      if (f?.granted?.item || f?.item?.plus?.xp || (Array.isArray(f?.item?.things) && f.item.things.length)) return true;
    }
    for (const ae of actor?.effects ?? []) if (ae._source?.flags?.[moduleId]?.granted?.item) return true;
    return false;
  }

  return { sync, involved };
}
