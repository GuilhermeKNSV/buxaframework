import { flows, shareOf, sidesOf } from "../core/items/flows.mjs";
import { isDiceAmount } from "../core/items/charge-rules.mjs";

/**
 * Moves the resources a dice group steals, restores, takes away, gives or refunds (core/items/flows). What moved is
 * read back, so a steal gives the user only what the target really had, and nothing is made up when a write fails.
 * deps: { resources: { get, change }, roll(text) → { total }, equation(text, numbers, last) → { value },
 *         reach({ actor, item, group, row, delta }) → { ok, moved } (someone the user does not own: the GM's client), logger }
 */
export function createRollFlows({ resources, roll, equation, reach = null, random = Math.random, logger = null }) {
  let far = reach;
  const valueOf = (actor, id) => resources.get(actor, id)?.value ?? null;

  /** Changes one resource of an actor this client may write. → what really moved, or null when it could not */
  async function shift(actor, id, delta, own = false) {
    const was = valueOf(actor, id);
    if (was === null) return null;
    // What the user gives or burns of their own is a price: nobody was hit.
    const res = await resources.change(actor, id, delta, { price: own && delta < 0 });
    if (res?.ok === false) return null;
    return (valueOf(actor, id) ?? was) - was;
  }

  /**
   * o: { total, won, maxed, mined, paid: [{ resource, amount }], targets: [actor], numbers, last }
   * → { changes: [{ resource, label, delta, ok, name? }] } (delta 0: there was nothing to take)
   */
  async function run(item, group, o) {
    const out = { changes: [] };
    const user = item.actor;
    if (!user || !resources) return out;
    const labelOf = (actor, id) => resources.get(actor, id)?.label ?? id;
    const move = async (f, actor, id, delta) => {
      if (!delta) return 0;
      let moved = null;
      try {
        moved = actor === user || actor.isOwner ? await shift(actor, id, delta, actor === user) : (await far?.({ actor, item, group, row: f, resource: id, delta }))?.moved ?? null;
      } catch (error) { logger?.warn("a resource could not move", error); }
      if (moved || moved === null) out.changes.push({ resource: id, label: labelOf(actor, id), delta: moved ?? delta, ok: moved !== null, ...(actor === user ? {} : { name: actor.name }) });
      return moved ?? 0;
    };
    // What does not fit goes to the row's other resource, when it has one.
    const gain = async (f, actor, id, n) => { const got = await move(f, actor, id, n); if (f.over && f.over !== id && n - got > 0) await move(f, actor, f.over, n - got); };

    for (const f of group?.flows ?? []) {
      if (!flows(f, o, random() * 100)) continue;
      if (f.kind === "refund") {
        for (const p of o.paid ?? []) await move(f, user, p.resource, Math.floor((p.amount * f.amount) / 100));
        continue;
      }
      let fixed = null;
      if ((f.by ?? "flat") === "flat") fixed = isDiceAmount(f.amount) ? Math.max(0, (await roll(f.amount))?.total ?? 0) : Number(f.amount) || 0;
      else if (f.by === "eq") fixed = Math.max(0, equation(f.eq, o.numbers, o.last).value);
      const want = (actor) => fixed ?? shareOf(f, { total: o.total, max: resources.get(actor, f.resource)?.max ?? 0 });
      const side = sidesOf(f);
      const others = (o.targets ?? []).filter((a) => a && a !== user && a.uuid !== user.uuid);
      if (f.kind === "steal" || f.kind === "give") {
        for (const t of others) {
          const [loser, gainer] = f.kind === "steal" ? [t, user] : [user, t];
          const took = -(await move(f, loser, f.resource, -want(loser)));
          if (took > 0) await gain(f, gainer, f.into || f.resource, took);
          else if (f.kind === "steal" && out.changes.at(-1)?.ok !== false) out.changes.push({ resource: f.resource, label: labelOf(t, f.resource), delta: 0, ok: true, name: t.name });
        }
      } else {
        const who = (side.from ?? side.to) === "self" ? [user] : (o.targets ?? []).filter(Boolean);
        for (const a of who) await (side.from ? move(f, a, f.resource, -want(a)) : gain(f, a, f.resource, want(a)));
      }
    }
    return out;
  }

  return { run, shift, setReach: (fn) => { far = fn; } };
}
