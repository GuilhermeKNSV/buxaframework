import { MODULE_ID } from "../data/module.mjs";
import { TREE_VERSION, defaultTree, readTree } from "../core/trees/tree.mjs";
import { PROGRESS_VERSION, readProgress, pointsOf, currencyPoints, capstonesReady, capstonesLost, nodeState, withRank, canRefund, withoutRank, withLog } from "../core/trees/progress.mjs";
import { statIncreases } from "../core/trees/rewards.mjs";
import { maySpend, receiversOf } from "../core/party/party.mjs";

/**
 * Skill trees (board 59, owner 2026-11-14). Trees live on JournalEntry documents (flag `tree`) in a Buxa folder, so
 * they export, go into compendiums and keep Foundry's permissions. Progress: individual trees on the character (actor
 * flag `trees` = { schemaVersion, by: { treeId: progress } }), shared trees on the tree (flag `shared`).
 * Every write goes through the gateway. Rewards (phase 4) plug in through `rewards.apply/undo`; each learned rank keeps
 * what it did in the ledger so a refund undoes exactly that.
 *
 * Board 60 B: a character also has the trees it unlocked (actor flag `trees.unlocked`: by a "tree" reward or an item).
 *
 * Party trees (board 64): the Party Sheet assigns trees to the party. Their rules (who spends, who gets the rewards,
 * whether players refund) live in one place, the party flag `trees` (core/party); the Party Sheet hands this service a
 * reader with setPartyRules(treeId → rules | null), so the service never depends on the party. With rules:
 *   learning (and builds) only by characters who may spend (the GM always may), refunds only when players may refund;
 *   shared progress: each rank's items, skills and effects go to every receiver, each record keeps who got it (`to`) and
 *   the ledger entry keeps the receivers (`to`), so refunds, resets and build swaps undo exactly on that character and
 *   stat rewards count for exactly those characters. Entries without `to` (before party rules) count for everyone.
 *
 * deps: { gateway, docs: { all() → JournalEntry[], create(data) → doc, remove(doc), actor(id) }, levelOf(actor),
 *         hasItem(actor, uuid), attrOf(actor, key) → score, hasClass(actor, identifier), isGM(),
 *         hasDna(actor, uuid, how), questDone(uuid) (board 101), questsDone(uuids) → how many finished quests count,
 *         chargeRefund(actor, refundCost) → an undo function once paid, or null when it cannot be paid (board 134),
 *         rewards?: { apply(actor, reward, ctx) → record, undo(actor, record) } }
 */
export function createTrees({ gateway, docs, levelOf = () => 0, hasItem = () => false, attrOf = () => 0, hasClass = () => false, hasDna = () => false, questDone = () => false, questsDone = () => 0, chargeRefund = async () => null, isGM = () => false, playersRefund = () => true, rewards = null, now = () => Date.now() }) {
  // History (board 60 D): every change writes a line with the progress it changes.
  const log = (p, k, extra = {}) => withLog(p, { t: now(), k, ...extra });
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
  // A shared tree has one progress: every character waits in the same line for it.
  const queueKey = (id, actor) => (get(id)?.tree.progress === "shared" ? `${id}:shared` : `${id}:${actor?.uuid}`);
  // --- party trees (board 64) ----------------------------------------------------------------------------------
  let partyRules = () => null;
  const setPartyRules = (fn) => { partyRules = typeof fn === "function" ? fn : () => null; };
  const rulesOf = (t) => { try { return t ? partyRules(t.id) ?? null : null; } catch (err) { console.error(err); return null; } };
  /** Why this character may not spend points in this tree, or null. */
  function spendBlock(t, actor, byGM) {
    const r = rulesOf(t);
    if (!r || byGM || maySpend(r, actor?.id)) return null;
    return r.spend === "gm" ? "gm-spends" : "not-spender";
  }
  /** Who gets a rank's rewards: the party's rules (shared progress), else the learner. → actors */
  function receiversFor(t, actor) {
    const r = rulesOf(t);
    if (!r || t.tree.progress !== "shared") return [actor];
    return receiversOf(r, t.tree.assigned, actor.id).map((id) => (id === actor.id ? actor : docs.actor(id))).filter(Boolean);
  }
  /** The character a reward record belongs to: the one it went to (party trees), else the entry's learner. */
  const ownerOf = (rec, entry, fallback) => (rec?.to ? docs.actor(rec.to) : (entry?.actor && docs.actor(entry.actor)) || fallback);
  const undoRecords = async (entry, fallback) => {
    for (const rec of [...(entry?.did ?? [])].reverse()) { const who = ownerOf(rec, entry, fallback); if (who) await undoReward(who, rec); }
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

  /**
   * Delete a tree (GM). Everything its ranks gave is taken back first (items, skills, effects; stats stop counting
   * with the tree), newest first, so nothing it granted stays behind. A failure stops before the tree is deleted.
   */
  async function remove(id) {
    const t = get(id);
    if (!t || !isGM()) return { ok: false, reason: "not-allowed" };
    for (const { actor } of progressesOf(t)) {
      // A shared tree resets with no one assigned too: each ledger entry names the character its rewards went to.
      const who = actor ?? docs.actor(t.tree.assigned[0]) ?? null;
      if (!who && t.tree.progress !== "shared") continue;
      const r = await reset(id, who, { byGM: true });
      if (r?.ok === false && r.reason !== "none") return r;
    }
    await docs.remove(get(id)?.doc ?? t.doc);
    return { ok: true };
  }

  /** The trees a character has: assigned by the GM, or unlocked (board 60 B). */
  const unlockedOf = (actor) => { const f = actor?._source?.flags?.[MODULE_ID]?.trees; return f?.schemaVersion === 1 && Array.isArray(f.unlocked) ? f.unlocked : []; };
  const isMember = (t, actor) => Boolean(actor) && (t.tree.assigned.includes(actor.id) || unlockedOf(actor).includes(t.id));
  const treesOf = (actor) => list().filter((t) => isMember(t, actor));
  // A write a preUpdate hook cancelled saved nothing: a failure, or points and rewards would drift from the ranks.
  const saved = (w) => Promise.resolve(w).then((r) => (r?.cancelled ? { ok: false, reason: "failed" } : r));
  const setUnlocked = (actor, treeId, on) => saved(gateway.updateFlag(actor, "trees", (cur) => {
    const base = cur?.schemaVersion === 1 ? cur : { schemaVersion: 1, by: {} };
    const now = (Array.isArray(base.unlocked) ? base.unlocked : []).filter((x) => x !== treeId);
    return { ...base, unlocked: on ? [...now, treeId] : now };
  }, { context: { action: on ? "tree-unlock" : "tree-lock" } }));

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
      return saved(gateway.updateFlag(t.doc, "shared", (cur) => ({ ...produce(readProgress(cur)), schemaVersion: PROGRESS_VERSION }), { context: { action } }));
    }
    return saved(gateway.updateFlag(actor, "trees", (cur) => {
      const base = cur?.schemaVersion === 1 ? cur : {};
      const by = { ...(base.by ?? {}) };
      by[t.id] = { ...produce(readProgress(by[t.id])), schemaVersion: PROGRESS_VERSION };
      return { ...base, schemaVersion: 1, by };
    }, { context: { action } }));
  }

  /** Everything a character sees about one tree: points and every node's state. tree: draw another version of it
   * (the editor's draft, board 60 D: preview as a character). asGM: may spend whatever the party rules say (board 64). */
  function view(id, actor, tree = null, { asGM = isGM() } = {}) {
    const saved = get(id);
    if (!saved) return null;
    const t = tree ? { ...saved, tree } : saved;
    const prog = progressOf(t, actor);
    const level = levelFor(t, actor);
    const points = pointsOf(t.tree, prog, level, t.tree.earn.quests?.on ? questsDone(t.tree.earn.quests.uuids) : 0);
    const currencies = currencyPoints(t.tree, prog, level);
    const ctx = {
      level: levelOf(actor) ?? 0, hasItem: (u) => hasItem(actor, u), learnedTree: (tid) => learnedAny(tid, actor), pointsLeft: points.left,
      curLeft: Object.fromEntries(Object.entries(currencies).map(([k, v]) => [k, v.left])),
      attr: (key) => attrOf(actor, key), hasClass: (c) => hasClass(actor, c), hasDna: (u, how) => hasDna(actor, u, how), questDone: (u) => questDone(u),
      nodeRank: (tid, nid) => { const o = get(tid); return o ? progressOf(o, actor).ranks[nid] ?? 0 : 0; }
    };
    const states = {};
    for (const nid of Object.keys(t.tree.nodes)) states[nid] = nodeState(t.tree, prog, nid, ctx);
    // Party trees (board 64): a character who may not spend still sees what could be learned, and why it cannot.
    const block = spendBlock(t, actor, asGM);
    if (block) for (const s of Object.values(states)) if (s.canLearn) { s.canLearn = false; s.reason = block; }
    const rules = rulesOf(t);
    // Owner 2026-12-05: the world setting playersRemove off makes every refund the GM's.
    const mayRefund = asGM || (playersRefund() && (rules ? rules.refunds && !block : t.tree.refunds === "players"));
    return { id, tree: t.tree, prog, points, currencies, states, level, nextAt: t.tree.earn.max && points.earned - (t.tree.earn.gm ? prog.gm : 0) >= t.tree.earn.max ? null : nextLevelPoint(t.tree, level), mayRefund, party: rules };
  }

  const nextLevelPoint = (tree, level) => (tree.earn.levels.on ? (Math.floor(level / tree.earn.levels.every) + 1) * tree.earn.levels.every : null);

  function learnedAny(treeId, actor) {
    const t = get(treeId);
    if (!t) return false;
    return Object.keys(progressOf(t, actor).ranks).length > 0;
  }

  const addCur = (p, cur, key, n) => ({ ...p, cur: { ...p.cur, [cur]: { gm: 0, item: 0, ...p.cur?.[cur], [key]: (p.cur?.[cur]?.[key] ?? 0) + n } } });

  /** The GM gives (or takes) points, or a currency of the tree (cur: its id). */
  function givePoints(id, actor, n, cur = "", kind = "give") {
    const t = get(id);
    if (!t || !isGM()) return Promise.resolve({ ok: false, reason: "not-allowed" });
    if (!Number.isInteger(n) || n === 0 || Math.abs(n) > 9999) return Promise.resolve({ ok: false, reason: "failed" });
    if (cur && !t.tree.currencies.some((c) => c.id === cur)) return Promise.resolve({ ok: false, reason: "missing" });
    return writeProgress(t, actor, (p) => log(cur ? addCur(p, cur, "gm", n) : { ...p, gm: p.gm + n }, kind, { a: actor?.id, n, cur }), "tree-give");
  }

  /** Which pool an item feeds in a tree: a currency that lists it, else the tree's points (when it takes items). */
  function poolFor(t, itemUuid) {
    const c = t.tree.currencies.find((x) => x.items.includes(itemUuid));
    if (c) return c.id;
    return t.tree.earn.item.on && (!t.tree.earn.item.uuids.length || t.tree.earn.item.uuids.includes(itemUuid)) ? "" : null;
  }

  /** A point from an item (the item's use calls this after the player picked the tree). */
  function itemPoint(id, actor, itemUuid, n = 1) {
    const t = get(id);
    if (t && !isMember(t, actor)) return Promise.resolve({ ok: false, reason: "not-assigned" });
    if (!Number.isInteger(n) || n < 1 || n > 9999) return Promise.resolve({ ok: false, reason: "failed" });
    const pool = t ? poolFor(t, itemUuid) : null;
    if (pool === null) return Promise.resolve({ ok: false, reason: "not-accepted" });
    return writeProgress(t, actor, (p) => log(pool ? addCur(p, pool, "item", n) : { ...p, item: p.item + n }, "item", { a: actor?.id, n, cur: pool }), "tree-item-point");
  }

  /** The trees an item can give a point (or a currency) to (for "which tree gets the point?"). */
  const treesForItem = (actor, itemUuid, sourceUuid = null) => treesOf(actor).filter((t) => poolFor(t, itemUuid) !== null || (sourceUuid && poolFor(t, sourceUuid) !== null));

  /** What an item does to trees (board 60 B): unlock trees the character lacks, reset trees it has. */
  const treesToUnlock = (actor, uuids) => list().filter((t) => !isMember(t, actor) && t.tree.unlockItems.some((u) => uuids.includes(u)));
  const treesToReset = (actor, uuids) => treesOf(actor).filter((t) => t.tree.resetItems.some((u) => uuids.includes(u)));

  /** Unlock a tree for a character (an item, or the GM). */
  async function unlock(id, actor) {
    const t = get(id);
    if (!t || !actor) return { ok: false, reason: "missing" };
    if (isMember(t, actor)) return { ok: false, reason: "has-tree" };
    const r = await setUnlocked(actor, id, true);
    return r?.ok === false ? r : { ok: true };
  }

  // A "tree" reward unlocks a tree; its undo locks it again only if nothing in it was learned (board 60 B).
  async function applyReward(actor, reward, ctx) {
    if (reward.kind !== "tree") return rewards ? rewards.apply(actor, reward, ctx) : null;
    const t = get(reward.treeId);
    if (!t) return { ok: false, reason: "reward-missing" };
    if (isMember(t, actor)) return { kind: "tree", treeId: reward.treeId, added: false };
    const r = await setUnlocked(actor, reward.treeId, true);
    return r?.ok === false ? { ok: false, reason: "reward-failed" } : { kind: "tree", treeId: reward.treeId, added: true };
  }
  async function undoReward(actor, rec) {
    if (rec?.kind !== "tree") return rewards?.undo(actor, rec);
    const t = get(rec.treeId);
    if (!rec.added || !t || Object.keys(progressOf(t, actor).ranks).length) return null;
    return setUnlocked(actor, rec.treeId, false);
  }

  /** Learn the next rank of a node: rewards first, then the rank with what they did (nothing half done). */
  const learn = (id, actor, nodeId, o) => queued(queueKey(id, actor), () => learnNow(id, actor, nodeId, o));
  const refund = (id, actor, nodeId, o) => queued(queueKey(id, actor), () => refundNow(id, actor, nodeId, o));
  const reset = (id, actor, o) => queued(queueKey(id, actor), () => resetNow(id, actor, o));

  async function learnNow(id, actor, nodeId, { quiet = false, byGM = isGM() } = {}) {
    const v = view(id, actor, null, { asGM: byGM });
    if (!v) return { ok: false, reason: "missing" };
    if (!isMember(v, actor)) return { ok: false, reason: "not-assigned" };
    const block = spendBlock(v, actor, byGM);
    if (block) return { ok: false, reason: block };
    const s = v.states[nodeId];
    if (!s?.canLearn) return { ok: false, reason: s?.reason ?? "missing" };
    const res = await grant(id, actor, nodeId, v.prog.ranks[nodeId] ?? 0, false, quiet ? null : "learn");
    if (res?.ok === false) return res;
    return { ok: true, rank: (v.prog.ranks[nodeId] ?? 0) + 1, free: await capstones(id, actor, quiet) };
  }

  /** Capstones (board 60 B): a group just completed gives its capstone for free (and that may complete another). */
  async function capstones(id, actor, quiet = false) {
    const free = [];
    for (let guard = 0; guard < 20; guard++) {
      const t = get(id);
      const ready = capstonesReady(t.tree, progressOf(t, actor));
      if (!ready.length) break;
      const r = await grant(id, actor, ready[0], 0, true, quiet ? null : "capstone");
      if (r?.ok === false) break;
      free.push(ready[0]);
    }
    return free;
  }

  /**
   * The GM gives or takes one rank (board 60 D: the overview table), with its rewards, whatever the path, needs and
   * points say. A given rank costs nothing and is not part of builds.
   */
  const gmRank = (id, actor, nodeId, give) => queued(queueKey(id, actor), async () => {
    const t = get(id);
    if (!t || !isGM()) return { ok: false, reason: "not-allowed" };
    const node = t.tree.nodes[nodeId];
    const rank = progressOf(t, actor).ranks[nodeId] ?? 0;
    if (!node) return { ok: false, reason: "missing" };
    if (give) {
      if (rank >= node.ranks.length) return { ok: false, reason: "max" };
      const r = await grant(id, actor, nodeId, rank, true, "gmrank");
      return r?.ok === false ? r : { ok: true, free: await capstones(id, actor) };
    }
    if (rank === 0) return { ok: false, reason: "none" };
    // Taking a group's node out takes its capstone back too (every rank), or the next learn would give it again.
    if (rank === 1) {
      for (const c of capstonesLost(t.tree, progressOf(t, actor), nodeId)) {
        while ((progressOf(get(id), actor).ranks[c] ?? 0) > 0) {
          const res = await dropRank(get(id), actor, c, "gmtake");
          if (res?.ok === false) return res;
        }
      }
    }
    return dropRank(get(id), actor, nodeId, "gmtake");
  });

  /** Give one rank: rewards first, then the rank with what they did (nothing half done). free: costs nothing. */
  async function grant(id, actor, nodeId, rank, free, kind = "learn") {
    const t = get(id);
    const r0 = t.tree.nodes[nodeId].ranks[rank];
    const did = [];
    // Party trees (board 64): every receiver gets the rewards; each record says whom it went to.
    const party = Boolean(rulesOf(t)) && t.tree.progress === "shared";
    const to = receiversFor(t, actor);
    const undoAll = async () => { for (const r of [...did].reverse()) { try { const who = ownerOf(r, null, actor); if (who) await undoReward(who, r); } catch (err) { console.error(err); } } };
    for (const who of to) {
      for (const reward of r0.rewards) {
        let rec;
        try { rec = await applyReward(who, reward, { treeId: id, nodeId, rank: rank + 1 }); } catch (err) { console.error(err); rec = { ok: false, reason: "reward-failed" }; }
        if (rec?.ok === false) { await undoAll(); return { ok: false, reason: rec.reason ?? "reward-failed" }; }
        if (rec) did.push(party && typeof rec === "object" ? { ...rec, to: who.id } : rec);
      }
    }
    // The entry keeps who learned it (shared trees: rewards went to that character), what it cost and in what.
    let res;
    try {
      res = await writeProgress(get(id), actor, (p) => {
      const next = withRank(p, nodeId, did, { actor: actor.id, cost: free ? 0 : r0.cost, cur: free ? "" : r0.cur, ...(free ? { free: true } : {}), ...(party ? { to: to.map((a) => a.id) } : {}) });
      // Learned: its suggestions are done (board 60 D).
      const votes = { ...next.votes };
      delete votes[nodeId];
      return kind ? log({ ...next, votes }, kind, { a: actor.id, node: nodeId, rank: rank + 1 }) : { ...next, votes };
    }, free ? "tree-capstone" : "tree-learn");
    } catch (err) { console.error(err); res = { ok: false, reason: "failed" }; }
    if (res?.ok === false) await undoAll();
    return res?.ok === false ? res : { ok: true };
  }

  /** Refund the last rank of a node: forget the rank first, then undo what it did (on the character who got it). */
  async function refundNow(id, actor, nodeId, { byGM = isGM() } = {}) {
    const t = get(id);
    if (!t) return { ok: false, reason: "missing" };
    const rules = rulesOf(t);
    if (!byGM && (!playersRefund() || (rules ? !rules.refunds : t.tree.refunds === "gm"))) return { ok: false, reason: "gm-only" };
    if (!byGM && !isMember(t, actor)) return { ok: false, reason: "not-assigned" };
    const block = spendBlock(t, actor, byGM);
    if (block) return { ok: false, reason: block };
    const prog = progressOf(t, actor);
    const r = canRefund(t.tree, prog, nodeId);
    if (!r.ok) return r;
    // Board 134: taking a point back may cost a player money or an item (never the GM, never a rank given for free).
    const cost = t.tree.refundCost;
    const unpay = !byGM && cost?.kind && cost.kind !== "none" && r.entry?.free !== true ? await chargeRefund(actor, cost) : () => {};
    if (!unpay) return { ok: false, reason: "refund-cost" };
    // Taking a node out of a completed group takes its capstone back first, every rank of it (board 60 B).
    let took = false;
    for (const c of r.capstones) {
      while ((progressOf(get(id), actor).ranks[c] ?? 0) > 0) {
        const res = await dropRank(get(id), actor, c, null);
        if (res?.ok === false) { if (took) await capstones(id, actor, true); await unpay(); return res; }
        took = true;
      }
    }
    const res = await dropRank(get(id), actor, nodeId);
    // The node stays: its group is still complete, so its capstone comes back.
    if (res?.ok === false && took) await capstones(id, actor, true);
    if (res?.ok === false) await unpay();
    return res;
  }

  /** Forget the last rank of a node, then undo what it did on the character who got it. */
  async function dropRank(t, actor, nodeId, kind = "refund") {
    const prog = progressOf(t, actor);
    const rank = prog.ranks[nodeId] ?? 0;
    const entry = [...prog.ledger].reverse().find((e) => e.node === nodeId && e.rank === rank) ?? null;
    const res = await writeProgress(t, actor, (p) => (kind ? log(withoutRank(p, nodeId), kind, { a: actor.id, node: nodeId, rank }) : withoutRank(p, nodeId)), "tree-refund");
    if (res?.ok === false) return res;
    await undoRecords(entry, actor);
    return { ok: true };
  }

  /**
   * Reset a tree (board 60 B: the GM, or an item): every learned rank is forgotten in one write and every point comes
   * back; then what the ranks did is undone, newest first. Points given by the GM or by items stay.
   */
  async function resetNow(id, actor, { byGM = isGM(), viaItem = false, viaBuild = false, build = null } = {}) {
    const t = get(id);
    if (!t) return { ok: false, reason: "missing" };
    if (!byGM && !viaItem && !viaBuild) return { ok: false, reason: "not-allowed" };
    const prog = progressOf(t, actor);
    if (!Object.keys(prog.ranks).length && !build) return { ok: false, reason: "none" };
    // A build swap (build: { index, name }) makes the other build active in the same write.
    const res = await writeProgress(t, actor, (p) => (build ? log({ ...p, ranks: {}, ledger: [], active: build.index }, "swap", { a: actor?.id, name: build.name })
      : viaBuild ? { ...p, ranks: {}, ledger: [] } : log({ ...p, ranks: {}, ledger: [] }, "reset", { a: actor?.id })), "tree-reset");
    if (res?.ok === false) return res;
    for (const e of [...prog.ledger].reverse()) await undoRecords(e, actor);
    return { ok: true, count: prog.ledger.length };
  }

  /** Every progress of a tree: the shared one, or each assigned character's. → [{ actor | null, prog }] */
  function progressesOf(t) {
    if (t.tree.progress === "shared") return [{ actor: null, prog: sharedOf(t) }];
    // The assigned characters, and those who unlocked it (a "tree" reward, an item) when docs can list characters.
    const actors = t.tree.assigned.map((a) => docs.actor(a)).filter(Boolean);
    for (const a of docs.actors?.() ?? []) if (!actors.some((x) => x.id === a.id) && unlockedOf(a).includes(t.id)) actors.push(a);
    return actors.map((actor) => ({ actor, prog: ownOf(actor, t.id) }));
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
    const has = (n) => Object.hasOwn(t.tree.nodes, n);
    for (const { actor } of progressesOf(t)) {
      const target = actor ?? docs.actor(t.tree.assigned[0]);
      // In the line with learn / refund, reading the progress as it is then (what it undoes is what it removes).
      const res = await queued(queueKey(id, target), async () => {
        const prog = progressOf(get(id) ?? t, target);
        const gone = prog.ledger.filter((e) => !has(e.node));
        if (!gone.length && Object.keys(prog.ranks).every(has)) return { ok: true };
        const w = await writeProgress(t, target, (p) => ({ ...p, ranks: Object.fromEntries(Object.entries(p.ranks).filter(([n]) => has(n))), ledger: p.ledger.filter((e) => has(e.node)) }), "tree-refund-removed");
        if (w?.ok === false) return w;
        for (const e of [...gone].reverse()) await undoRecords(e, target);
        return { ok: true };
      });
      if (res?.ok === false) return res;
    }
    return { ok: true };
  }

  /** Stat rewards of every tree a character has (they count live, like item increases). → [{ inc, treeId, tree, label }] */
  const increasesOf = (actor) => treesOf(actor).flatMap((t) => {
    const prog = progressOf(t, actor);
    // Shared progress: a rank whose entry lists its receivers (party trees, board 64) counts only for them.
    const to = new Map(t.tree.progress === "shared" ? prog.ledger.filter((e) => Array.isArray(e.to)).map((e) => [`${e.node} ${e.rank}`, e.to]) : []);
    const only = to.size ? (nodeId, rank) => to.get(`${nodeId} ${rank}`)?.includes(actor.id) ?? true : null;
    return statIncreases(t.tree, prog, only).map((x) => ({ ...x, treeId: t.id, tree: t.tree }));
  });

  /** Shared trees (board 60 D): a character suggests a node to the party, or takes the suggestion back. */
  function suggest(id, actor, nodeId) {
    const t = get(id);
    if (!t || t.tree.progress !== "shared" || !t.tree.nodes[nodeId] || !isMember(t, actor)) return Promise.resolve({ ok: false, reason: "missing" });
    return writeProgress(t, actor, (p) => {
      const now = p.votes?.[nodeId] ?? [];
      const next = now.includes(actor.id) ? now.filter((x) => x !== actor.id) : [...now, actor.id];
      const votes = { ...p.votes, [nodeId]: next };
      if (!next.length) delete votes[nodeId];
      return { ...p, votes };
    }, "tree-suggest");
  }

  /** History of a tree, newest first, from every progress (individual: each character's). → [{ ...entry, actor }] */
  const historyOf = (id) => { const t = get(id); return t ? progressesOf(t).flatMap(({ prog }) => prog.log).sort((a, b) => b.t - a.t) : []; };

  /** Change a character's progress in a tree (builds, board 60 C). produce(progress) → progress. */
  function updateProgress(id, actor, produce, action = "tree-progress") {
    const t = get(id);
    return t ? writeProgress(t, actor, produce, action) : Promise.resolve({ ok: false, reason: "missing" });
  }

  /** Why this character may not spend points in a tree (party rules, board 64), or null. */
  const spendBlockOf = (id, actor, byGM = isGM()) => spendBlock(get(id), actor, byGM);

  return { setPartyRules, spendBlockOf, queueKey, list, get, create, edit, duplicate, remove, treesOf, isMember, view, updateProgress, gmRank, suggest, historyOf, log, progressesOf, givePoints, itemPoint, treesForItem, treesToUnlock, treesToReset, unlock, learn, refund, reset, progressOf, treeOf, increasesOf, orphans, refundRemoved };
}
