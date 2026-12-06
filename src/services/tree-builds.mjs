import { BUILDS_MAX, buildNodes } from "../core/trees/progress.mjs";

/**
 * Builds (board 60 C, owner 2026-11-15): up to 3 saved builds per tree and character (shared trees: per tree). A build
 * is the list of ranks in the order they were learned. Swapping saves the current one into its slot, resets the tree
 * (every reward undone exactly, every point back) and learns the other build again in order; it stops at the first
 * rank it cannot learn and says why (a need no longer met, a node the GM removed).
 * The GM sets the price per tree: free, out of combat only, or an item used up.
 *
 * deps: { trees (services/trees), inCombat(actor), takeItem(actor, uuids) → falsy, or truthy when one was used up
 *   (an async undo function to give it back when the swap then fails) }
 */
export function createTreeBuilds({ trees, inCombat = () => false, takeItem = async () => false }) {
  const busy = new Map();
  const once = (key, task) => {
    if (busy.has(key)) return Promise.resolve({ ok: false, reason: "busy" });
    const run = task().finally(() => busy.delete(key));
    busy.set(key, run);
    return run;
  };

  /** The builds of a tree for a character. → { on, swap, items, list: [{ name, size, active }], active } | null */
  function of(id, actor) {
    const v = trees.view(id, actor);
    if (!v) return null;
    const b = v.tree.builds;
    return { on: b.on, swap: b.swap, items: b.items, active: v.prog.active, canAdd: v.prog.builds.length < BUILDS_MAX, list: v.prog.builds.map((x, i) => ({ name: x.name, size: x.nodes.length, active: i === v.prog.active })) };
  }

  /** Save what is learned now: into a slot (index), or as a new build (index = -1). */
  function save(id, actor, index = -1, name = "") {
    const t = trees.get(id);
    if (!t?.tree.builds.on) return Promise.resolve({ ok: false, reason: "builds-off" });
    return trees.updateProgress(id, actor, (p) => {
      const builds = [...p.builds];
      const at = index >= 0 && index < builds.length ? index : builds.length;
      if (at >= BUILDS_MAX) return p;
      builds[at] = { name: (name || builds[at]?.name || `Build ${at + 1}`).slice(0, 40), nodes: buildNodes(p) };
      return { ...p, builds, active: at };
    }, "tree-build-save");
  }

  const rename = (id, actor, index, name) => trees.updateProgress(id, actor, (p) => ({ ...p, builds: p.builds.map((b, i) => (i === index ? { ...b, name: String(name).trim().slice(0, 40) || b.name } : b)) }), "tree-build-rename");
  const remove = (id, actor, index) => trees.updateProgress(id, actor, (p) => ({
    ...p, builds: p.builds.filter((_, i) => i !== index), active: p.active === index ? -1 : p.active > index ? p.active - 1 : p.active
  }), "tree-build-delete");

  /** Swap to another build. → { ok, learned, of } | { ok: false, reason } (stopped: { ok: true, stopped: reason, ... }) */
  const swap = (id, actor, index, { byGM = false } = {}) => once(trees.queueKey?.(id, actor) ?? `${id}:${actor?.uuid}`, async () => {
    const t = trees.get(id);
    const v = trees.view(id, actor);
    if (!t || !v) return { ok: false, reason: "missing" };
    // Party trees (board 64): only those who may spend points swap builds.
    const block = trees.spendBlockOf?.(id, actor, byGM);
    if (block) return { ok: false, reason: block };
    const b = t.tree.builds;
    if (!b.on) return { ok: false, reason: "builds-off" };
    const target = v.prog.builds[index];
    if (!target) return { ok: false, reason: "missing" };
    if (index === v.prog.active) return { ok: false, reason: "same-build" };
    if (!byGM && b.swap === "peace" && inCombat(actor)) return { ok: false, reason: "in-combat" };
    const price = !byGM && b.swap === "item";
    // The price is taken only once the build being left is safely saved.
    // Keep the build being left as it is now (if that fails, nothing else happens: it would be lost).
    if (v.prog.active >= 0) {
      const s = await save(id, actor, v.prog.active);
      if (s?.ok === false) return s;
    }
    const taken = price ? await takeItem(actor, b.items) : null;
    if (price && !taken) return { ok: false, reason: "swap-item" };
    // One write forgets every rank and makes the other build active (a half swap would save over the wrong slot).
    // If it fails, the price comes back (takeItem may return an undo function).
    let r;
    try { r = await trees.reset(id, actor, { viaBuild: true, build: { index, name: target.name } }); } catch (err) { console.error("Buxa | build swap reset failed", err); r = { ok: false, reason: "failed" }; }
    if (r?.ok === false) {
      if (typeof taken === "function") await Promise.resolve().then(taken).catch((err) => console.error("Buxa | build swap refund failed", err));
      return r;
    }
    let learned = 0;
    for (const node of target.nodes) {
      const x = await trees.learn(id, actor, node, { quiet: true, byGM: true });
      if (x?.ok === false) return { ok: true, learned, of: target.nodes.length, stopped: x.reason, at: node };
      learned += 1;
    }
    return { ok: true, learned, of: target.nodes.length };
  });

  return { of, save, rename, remove, swap };
}
