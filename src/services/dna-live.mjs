import { readItemRules } from "../core/items/rules.mjs";
import { readDna, activeIds, isDnaKind } from "../core/dna/dna.mjs";
import { clashOf, dnaBonuses, dnaLevel, awakens, awakeLeft, wakeCost } from "../core/dna/special.mjs";
import { hasPlus } from "../core/options/plus.mjs";

/**
 * Special rules of DNA, acting (owner 2026-12-22): experience, rejection and awakening. Only a DNA that is active in a
 * field grows, awakens or gives anything.
 * deps: { gateway, moduleId, fightOf(actor) → { id } | null, resources: { get(actor, id), change(actor, id, delta) },
 *         hpId() → the resource that is health, say(actor, key, data) }
 */
export function ownedDna(actor, moduleId) {
  return [...(actor?.items ?? [])].flatMap((i) => {
    const flags = i._source?.flags?.[moduleId] ?? {};
    if (!isDnaKind(flags.item?.kind)) return [];
    return [{ id: i.id, uuid: i.uuid, name: i.name, img: i.img, item: i, rules: readItemRules(flags.item), flags, uuids: [flags.origin, i._stats?.compendiumSource, i._stats?.duplicateSource, i.uuid].filter(Boolean) }];
  }).filter((d) => d.rules);
}
export function activeDna(actor, moduleId, dna = readDna(actor?._source?.flags?.[moduleId]?.dna)) {
  const all = ownedDna(actor, moduleId);
  if (!all.length) return all;
  const on = activeIds(dna, all.map((d) => d.id));
  return all.filter((d) => on.has(d.id));
}
/** The active DNA that keeps this one out of a field (what is in that field now does not count). → name | null */
export function clashIn(actor, moduleId, field, itemId) {
  const dna = readDna(actor?._source?.flags?.[moduleId]?.dna);
  const d = ownedDna(actor, moduleId).find((o) => o.id === itemId);
  return d ? clashOf(d, activeDna(actor, moduleId, dna).filter((o) => o.id !== dna.active[field]))?.name ?? null : null;
}

export function createDnaLive({ gateway, moduleId, fightOf, resources, hpId, say }) {
  const active = (actor) => activeDna(actor, moduleId).filter((d) => hasPlus(d.rules));
  const setLive = (d, change, action) => gateway.update(d.item, { flags: { [moduleId]: { live: { ...(d.flags.live ?? {}), ...change } } } }, { context: { action } });

  // One change at a time per character: two updates close together never awaken it twice.
  const queues = new Map();
  const serial = (actor, task) => {
    const run = (queues.get(actor.uuid) ?? Promise.resolve()).then(task, task);
    const tail = run.catch(() => {});
    queues.set(actor.uuid, tail);
    tail.then(() => { if (queues.get(actor.uuid) === tail) queues.delete(actor.uuid); });
    return run;
  };

  /** why: "use" (a skill or item was used) or "turn" (one of its turns ended). */
  async function grow(actor, why) {
    for (const d of active(actor)) {
      const was = dnaLevel(d.rules, d.flags);
      const n = was?.rule[why] ?? 0;
      if (!n || was.level >= was.max) continue;
      const xp = (d.flags.live?.xp ?? 0) + n;
      await setLive(d, { xp }, "dna-xp");
      const is = dnaLevel(d.rules, { live: { xp } });
      if (is.level > was.level) say(actor, "mastered", { name: actor.name, item: d.name, n: is.level });
    }
  }
  async function wake(actor) {
    const fight = fightOf(actor)?.id ?? null;
    if (!fight) return;
    const hp = actor.system?.attributes?.hp;
    const now = { fight, hp: { value: hp?.value ?? 0, max: hp?.effectiveMax ?? hp?.max ?? 0 }, res: (id) => resources.get(actor, id) };
    for (const d of active(actor)) {
      if (!awakens(d, now)) continue;
      await setLive(d, { awake: { fight, left: d.rules.plus.awaken.turns ?? 3 } }, "dna-awaken");
      say(actor, "awakened", { name: actor.name, item: d.name });
    }
  }
  async function sleep(actor, d, awake) {
    await setLive(d, { awake }, "dna-asleep");
    say(actor, "asleep", { name: actor.name, item: d.name });
    const cost = wakeCost(d, (id) => resources.get(actor, id), d.rules.plus.awaken.after === hpId() ? 1 : 0);
    if (cost?.amount > 0) await resources.change(actor, cost.resource, -cost.amount, { price: true });
  }

  return {
    // All of them: a partner needs no special rule of its own.
    source: (actor) => dnaBonuses(activeDna(actor, moduleId)),
    used: (actor) => serial(actor, () => grow(actor, "use")),
    check: (actor) => (active(actor).some((d) => d.rules.plus.awaken) ? serial(actor, () => wake(actor)) : Promise.resolve()),
    turnEnded: (actor) => serial(actor, async () => {
      await grow(actor, "turn");
      for (const d of active(actor)) {
        const left = awakeLeft(d);
        if (left > 1) await setLive(d, { awake: { ...d.flags.live.awake, left: left - 1 } }, "dna-awake");
        else if (left) await sleep(actor, d, { ...d.flags.live.awake, left: 0 });
      }
    }),
    /** The fight is over: awakened DNA settles, and may awaken in the next one. */
    fightOver: (actor) => serial(actor, async () => {
      for (const d of ownedDna(actor, moduleId)) if (awakeLeft(d)) await sleep(actor, d, { fight: null, left: 0 });
    })
  };
}
