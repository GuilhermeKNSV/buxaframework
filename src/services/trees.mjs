import { MODULE_ID } from "../data/module.mjs";
import { TREE_VERSION, defaultTree, readTree } from "../core/trees/tree.mjs";
import { PROGRESS_VERSION, readProgress, pointsOf, nodeState, withRank, canRefund, withoutRank } from "../core/trees/progress.mjs";
import { statIncreases } from "../core/trees/rewards.mjs";

/**
 * Skill trees (board 59, owner 2026-11-14). Trees live on JournalEntry documents (flag `tree`) in a Buxa folder, so
 * they export, go into compendiums and keep Foundry's permissions. Progress: individual trees on the character (actor
 * flag `trees` = { schemaVersion, by: { treeId: progress } }), shared trees on the tree (flag `shared`).
 * Every write goes through the gateway. Rewards (phase 4) plug in through `rewards.apply/undo`; each learned rank keeps
 * what it did in the ledger so a refund undoes exactly that.
 *
 * deps: { gateway, docs: { all() → JournalEntry[], create(data) → doc, remove(doc), actor(id) }, levelOf(actor),
 *         hasItem(actor, uuid), isGM(), rewards?: { apply(actor, reward, ctx) → record, undo(actor, record) } }
 */
export function createTrees({ gateway, docs, levelOf = () => 0, hasItem = () => false, isGM = () => false, rewards = null }) {
  const treeOf = (doc) => readTree(doc?._source?.flags?.[MODULE_ID]?.tree);
  // One learn / refund at a time per tree and character (two quick clicks cannot learn twice).
  const queues = new Map();
  const queued = (key, task) => {
    const run = (queues.get(key) ?? Promise.resolve()).then(task, task);
    const tail = run.catch(() => {});
    queues.set(key, tail);
    tail.then(() => { if (queues.get(key) === tail) queues.delete(key); });
    return run;
  };
  const list = () => docs.all().map((doc) => ({ doc, id: doc.id, tree: treeOf(doc) })).filter((t) => t.tree);
  const get = (id) => list().find((t) => t.id === id) ?? null;

  async function create(name) {
    if (!isGM()) return { ok: false, reason: "not-allowed" };
    const tree = defaultTree(name);
    const doc = await docs.create({ name: tree.name, flags: { [MODULE_ID]: { tree } } });
    return doc ? { ok: true, id: doc.id } : { ok: false, reason: "failed" };
  }

  /** Change a tree (GM). produce(tree) → new tree. */
  function edit(id, produce, action = "tree-edit") {
    const t = get(id);
    if (!t || !isGM()) return Promise.resolve({ ok: false, reason: t ? "not-allowed" : "missing" });
    return gateway.updateFlag(t.doc, "tree", (cur) => {
      const next = produce(readTree(cur) ?? defaultTree());
      return { ...next, schemaVersion: TREE_VERSION };
    }, { context: { action } });
  }

  async function duplicate(id) {
    const t = get(id);
    if (!t || !isGM()) return { ok: false, reason: "not-allowed" };
    const tree = { ...t.tree, name: `${t.tree.name} (2)`, assigned: [] };
    const doc = await docs.create({ name: tree.name, flags: { [MODULE_ID]: { tree } } });
    return doc ? { ok: true, id: doc.id } : { ok: false, reason: "failed" };
  }

  async function remove(id) {
    const t = get(id);
    if (!t || !isGM()) return { ok: false, reason: "not-allowed" };
    await docs.remove(t.doc);
    return { ok: true };
  }

  /** The trees a character has. */
  const treesOf = (actor) => list().filter((t) => t.tree.assigned.includes(actor?.id));

  // --- progress -------------------------------------------------------------------------------------------------
  const sharedOf = (t) => readProgress(t.doc._source?.flags?.[MODULE_ID]?.shared);
  const ownOf = (actor, id) => readProgress(actor?._source?.flags?.[MODULE_ID]?.trees?.by?.[id]);
  const progressOf = (t, actor) => (t.tree.progress === "shared" ? sharedOf(t) : ownOf(actor, t.id));

  /** The level that earns points: the character's, or for a shared tree the lowest among its characters. */
  function levelFor(t, actor) {
    if (t.tree.progress !== "shared") return levelOf(actor) ?? 0;
    const levels = t.tree.assigned.map((a) => docs.actor(a)).filter((a) => a && a.type !== "npc").map((a) => levelOf(a) ?? 0);
    return levels.length ? Math.min(...levels) : 0;
  }

  function writeProgress(t, actor, produce, action) {
    if (t.tree.progress === "shared") {
      return gateway.updateFlag(t.doc, "shared", (cur) => ({ ...produce(readProgress(cur)), schemaVersion: PROGRESS_VERSION }), { context: { action } });
    }
    return gateway.updateFlag(actor, "trees", (cur) => {
      const by = { ...(cur?.schemaVersion === 1 ? cur.by ?? {} : {}) };
      by[t.id] = { ...produce(readProgress(by[t.id])), schemaVersion: PROGRESS_VERSION };
      return { schemaVersion: 1, by };
    }, { context: { action } });
  }

  /** Everything a character sees about one tree: points and every node's state. */
  function view(id, actor) {
    const t = get(id);
    if (!t) return null;
    const prog = progressOf(t, actor);
    const level = levelFor(t, actor);
    const points = pointsOf(t.tree, prog, level);
    const ctx = { level: levelOf(actor) ?? 0, hasItem: (u) => hasItem(actor, u), learnedTree: (tid) => learnedAny(tid, actor), pointsLeft: points.left };
    const states = {};
    for (const nid of Object.keys(t.tree.nodes)) states[nid] = nodeState(t.tree, prog, nid, ctx);
    return { id, tree: t.tree, prog, points, states, level, nextAt: nextLevelPoint(t.tree, level) };
  }

  const nextLevelPoint = (tree, level) => (tree.earn.levels.on ? (Math.floor(level / tree.earn.levels.every) + 1) * tree.earn.levels.every : null);

  function learnedAny(treeId, actor) {
    const t = get(treeId);
    if (!t) return false;
    return Object.keys(progressOf(t, actor).ranks).length > 0;
  }

  /** The GM gives (or takes) points. */
  function givePoints(id, actor, n) {
    const t = get(id);
    if (!t || !isGM()) return Promise.resolve({ ok: false, reason: "not-allowed" });
    return writeProgress(t, actor, (p) => ({ ...p, gm: p.gm + n }), "tree-give");
  }

  /** A point from an item (the item's use calls this after the player picked the tree). */
  function itemPoint(id, actor, itemUuid, n = 1) {
    const t = get(id);
    if (t && !t.tree.assigned.includes(actor?.id)) return Promise.resolve({ ok: false, reason: "not-assigned" });
    if (!t?.tree.earn.item.on || (t.tree.earn.item.uuids.length && !t.tree.earn.item.uuids.includes(itemUuid))) return Promise.resolve({ ok: false, reason: "not-accepted" });
    return writeProgress(t, actor, (p) => ({ ...p, item: p.item + n }), "tree-item-point");
  }

  /** The trees an item can give a point to (for "which tree gets the point?"). */
  const treesForItem = (actor, itemUuid, sourceUuid = null) => treesOf(actor).filter((t) => t.tree.earn.item.on && (!t.tree.earn.item.uuids.length || t.tree.earn.item.uuids.includes(itemUuid) || (sourceUuid && t.tree.earn.item.uuids.includes(sourceUuid))));

  /** Learn the next rank of a node: rewards first, then the rank with what they did (nothing half done). */
  const learn = (id, actor, nodeId) => queued(`${id}:${actor?.uuid}`, () => learnNow(id, actor, nodeId));
  const refund = (id, actor, nodeId, o) => queued(`${id}:${actor?.uuid}`, () => refundNow(id, actor, nodeId, o));

  async function learnNow(id, actor, nodeId) {
    const v = view(id, actor);
    if (!v) return { ok: false, reason: "missing" };
    if (!v.tree.assigned.includes(actor?.id)) return { ok: false, reason: "not-assigned" };
    const s = v.states[nodeId];
    if (!s?.canLearn) return { ok: false, reason: s?.reason ?? "missing" };
    const rank = v.prog.ranks[nodeId] ?? 0;
    const did = [];
    if (rewards) {
      for (const reward of v.tree.nodes[nodeId].ranks[rank].rewards) {
        const rec = await rewards.apply(actor, reward, { treeId: id, nodeId, rank: rank + 1 });
        if (rec?.ok === false) { for (const r of did.reverse()) await rewards.undo(actor, r); return { ok: false, reason: rec.reason ?? "reward-failed" }; }
        if (rec) did.push(rec);
      }
    }
    // The entry keeps who learned it (shared trees: rewards went to that character) and what it cost.
    const cost = v.tree.nodes[nodeId].ranks[rank].cost;
    const res = await writeProgress(get(id), actor, (p) => withRank(p, nodeId, did, { actor: actor.id, cost }), "tree-learn");
    if (res?.ok === false && rewards) for (const r of did.reverse()) await rewards.undo(actor, r);
    return res?.ok === false ? res : { ok: true, rank: rank + 1 };
  }

  /** Refund the last rank of a node: forget the rank first, then undo what it did (on the character who got it). */
  async function refundNow(id, actor, nodeId, { byGM = isGM() } = {}) {
    const t = get(id);
    if (!t) return { ok: false, reason: "missing" };
    if (t.tree.refunds === "gm" && !byGM) return { ok: false, reason: "gm-only" };
    const prog = progressOf(t, actor);
    const r = canRefund(t.tree, prog, nodeId);
    if (!r.ok) return r;
    const res = await writeProgress(t, actor, (p) => withoutRank(p, nodeId), "tree-refund");
    if (res?.ok === false) return res;
    const owner = (r.entry?.actor && docs.actor(r.entry.actor)) || actor;
    if (rewards) for (const rec of [...(r.entry?.did ?? [])].reverse()) await rewards.undo(owner, rec);
    return { ok: true };
  }

  /** Every progress of a tree: the shared one, or each assigned character's. → [{ actor | null, prog }] */
  function progressesOf(t) {
    if (t.tree.progress === "shared") return [{ actor: null, prog: sharedOf(t) }];
    return t.tree.assigned.map((a) => docs.actor(a)).filter(Boolean).map((actor) => ({ actor, prog: ownOf(actor, t.id) }));
  }

  /** Who learned nodes that `next` (an edited tree) no longer has. → [{ name, nodes: n }] */
  function orphans(id, next) {
    const t = get(id);
    if (!t) return [];
    return progressesOf(t).map(({ actor, prog }) => ({ name: actor?.name ?? t.tree.name, nodes: Object.keys(prog.ranks).filter((n) => !next.nodes[n]).length })).filter((x) => x.nodes);
  }

  /** Refund every learned rank of nodes the tree no longer has (their rewards undone, their points back). */
  async function refundRemoved(id) {
    const t = get(id);
    if (!t || !isGM()) return { ok: false, reason: "not-allowed" };
    for (const { actor, prog } of progressesOf(t)) {
      const gone = prog.ledger.filter((e) => !t.tree.nodes[e.node]);
      if (!gone.length && Object.keys(prog.ranks).every((n) => t.tree.nodes[n])) continue;
      const target = actor ?? docs.actor(t.tree.assigned[0]);
      await writeProgress(t, target, (p) => ({ ...p, ranks: Object.fromEntries(Object.entries(p.ranks).filter(([n]) => t.tree.nodes[n])), ledger: p.ledger.filter((e) => t.tree.nodes[e.node]) }), "tree-refund-removed");
      if (rewards) for (const e of [...gone].reverse()) { const owner = (e.actor && docs.actor(e.actor)) || target; for (const rec of [...(e.did ?? [])].reverse()) await rewards.undo(owner, rec); }
    }
    return { ok: true };
  }

  /** Stat rewards of every tree a character has (they count live, like item increases). → [{ inc, treeId, tree, label }] */
  const increasesOf = (actor) => treesOf(actor).flatMap((t) => statIncreases(t.tree, progressOf(t, actor)).map((x) => ({ ...x, treeId: t.id, tree: t.tree })));

  return { list, get, create, edit, duplicate, remove, treesOf, view, givePoints, itemPoint, treesForItem, learn, refund, progressOf, treeOf, increasesOf, orphans, refundRemoved };
}
