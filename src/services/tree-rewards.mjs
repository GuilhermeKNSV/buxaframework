import { matchItem } from "../core/trees/rewards.mjs";

/**
 * What a skill tree rank does to a character (board 59, phase 4), and its exact undo for a refund.
 * apply(actor, reward, { treeId, nodeId, rank }) → record | null (nothing to undo) | { ok: false, reason }
 * undo(actor, record)
 * - item: a copy of the item, marked granted (only the GM or a refund removes it).
 * - skill: taught (with its moves), marked granted; `branch` puts it inside the character's branch from that source.
 *   Already known → nothing happens.
 * - effect: applied as a lasting condition, marked granted.
 * - stat: nothing written (stats count live from the learned ranks; core/trees/rewards statIncreases).
 * - remove: the character's matching item goes (its data is kept for the refund).
 * - exchange / upgrade: the matching item goes and the new one comes, granted (the old one comes back on refund).
 * - journal (board 100): the character's players may read that journal (their old access comes back on refund).
 * - money (board 100): a currency balance goes up (and down again on refund).
 * - dna (board 101): the DNA is given (held by this rank) or evolved, maybe into a field; a refund lets it go again.
 * deps: { moduleId, docs: { resolve(uuid), items(actor) → [{ id, uuid, flags, stats }], data(actor, id) → object,
 *   create(actor, [data]) → [doc], remove(actor, ids), markEffect(actor, id, flags), removeEffect(actor, id) },
 *   skills: { teach(actor, uuid, { extra, intoBranch }) }, effects: { dropCondition(actor, uuid) } }
 */
export function createTreeRewards({ moduleId, docs, skills, effects, journals = null, wallet = null, dna = null }) {
  const granted = (ctx) => ({ granted: { schemaVersion: 1, tree: ctx.treeId, node: ctx.nodeId, rank: ctx.rank } });

  async function give(actor, uuid, ctx) {
    const src = await docs.resolve(uuid);
    if (!src) return { ok: false, reason: "reward-missing" };
    // ADR 0017: a DNA is never owned twice (the character already has it: nothing new to give).
    if (src._source?.flags?.[moduleId]?.item?.kind === "dna" && docs.items(actor).some((i) => i.flags?.[moduleId]?.origin === uuid)) return { ok: true, id: null };
    const data = src.toObject();
    delete data._id;
    data.flags = { ...(data.flags ?? {}), [moduleId]: { ...(data.flags?.[moduleId] ?? {}), ...granted(ctx), ...(src.parent ? {} : { origin: uuid }) } };
    const [made] = await docs.create(actor, [data]);
    return made ? { ok: true, id: made.id } : { ok: false, reason: "failed" };
  }

  async function take(actor, uuid) {
    const id = matchItem(docs.items(actor), uuid, moduleId);
    if (!id) return null;
    const data = docs.data(actor, id);
    await docs.remove(actor, [id]);
    return data;
  }

  async function apply(actor, reward, ctx) {
    switch (reward.kind) {
      case "stat": return null;
      case "item": { const r = await give(actor, reward.uuid, ctx); return r.ok ? { kind: "item", ids: r.id ? [r.id] : [] } : r; }
      case "skill": {
        const r = await skills.teach(actor, reward.uuid, { extra: granted(ctx), intoBranch: reward.branch ?? null });
        if (r.ok) return { kind: "item", ids: r.ids ?? [] };
        return r.reason === "known" ? null : { ok: false, reason: r.reason === "no-branch" ? "no-branch" : "reward-failed" };
      }
      case "effect": {
        const r = await effects.dropCondition(actor, reward.uuid);
        if (!r?.ok) return { ok: false, reason: "reward-failed" };
        // Only an effect made now is the rank's: one the character already had is never marked or taken on refund.
        if (r.action !== "create") return null;
        await docs.markEffect(actor, r.id, granted(ctx));
        return { kind: "effect", id: r.id };
      }
      case "journal": { const prev = await journals?.reveal(actor, reward.uuid); return prev ? { kind: "journal", uuid: reward.uuid, prev } : null; }
      case "money": { await wallet?.add(actor, reward.cur, reward.amount); return wallet ? { kind: "money", cur: reward.cur, amount: reward.amount } : null; }
      case "dna": {
        if (!dna) return null;
        const g = { dna: reward.uuid, mode: reward.mode ?? "give", from: reward.from, activate: reward.activate ?? "no" };
        const source = `tree:${ctx.treeId}:${ctx.nodeId}:${ctx.rank}`;
        const r = await dna.grant(actor, g, source);
        return r?.ok ? { kind: "dna", grant: g, source } : { ok: false, reason: "reward-failed" };
      }
      case "remove": { const data = await take(actor, reward.uuid); return data ? { kind: "removed", data } : null; }
      case "exchange":
      case "upgrade": {
        if (!matchItem(docs.items(actor), reward.uuid, moduleId)) return { ok: false, reason: "needs-item" };
        const target = reward.to ?? reward.uuid;
        const data = await take(actor, reward.uuid);
        const r = await give(actor, target, ctx);
        if (!r.ok) { if (data) await docs.create(actor, [data]); return r; }
        return { kind: "exchange", removed: data, ids: [r.id] };
      }
      default: return null;
    }
  }

  async function undo(actor, rec) {
    if (!rec) return;
    if (rec.ids?.length) {
      const ids = rec.ids.filter((id) => docs.items(actor).some((i) => i.id === id));
      if (ids.length) await docs.remove(actor, ids);
    }
    if (rec.kind === "effect") await docs.removeEffect(actor, rec.id);
    if (rec.kind === "journal") await journals?.restore(rec.uuid, rec.prev);
    if (rec.kind === "money") await wallet?.add(actor, rec.cur, -rec.amount);
    if (rec.kind === "dna") await dna?.release(actor, rec.grant, rec.source);
    if (rec.kind === "removed" || (rec.kind === "exchange" && rec.removed)) {
      const data = rec.kind === "removed" ? rec.data : rec.removed;
      const { _id, ...rest } = data;
      await docs.create(actor, [rest]);
    }
  }

  return { apply, undo };
}

/** Is this document something a tree gave (only the GM or a refund removes it)? */
export const isGranted = (doc, moduleId = "buxaframework") => Boolean(doc?._source?.flags?.[moduleId]?.granted ?? doc?.flags?.[moduleId]?.granted);
