import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { TREE_LIMITS } from "../../core/trees/tree.mjs";
import { notices } from "../base/notices.mjs";

/**
 * A tree's Settings and Assign windows (board 59, owner 2026-11-14). GM only. Changes save at once.
 * Settings: where points come from (levels, the GM, an item), who can refund, the look. Assign: individual or shared
 * progress, which characters have it, and the GM's extra points for each (shared: one count for the tree).
 * deps: { env, trees (services/trees) }
 */
export function createTreeConfigClass({ api }, BuxaAppMixin, { env, trees }) {
  const { ApplicationV2, HandlebarsApplicationMixin } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);

  class TreeConfig extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-tree-config"],
      window: { icon: "fa-solid fa-diagram-project", resizable: true },
      position: { width: 480, height: "auto" }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/trees/config.hbs` } };

    static open(treeId, mode) {
      const id = `bxf-tree-${mode}-${treeId}`;
      const found = env.foundry.applications.instances.get(id);
      return (found ?? new TreeConfig({ id, treeId, mode })).render({ force: true });
    }

    get title() { return F(`BUXA.Tree.${this.options.mode === "assign" ? "AssignTitle" : "SettingsTitle"}`, { name: trees.get(this.options.treeId)?.tree.name ?? "" }); }

    async _prepareContext() {
      const t = trees.get(this.options.treeId);
      if (!t) return { gone: true };
      const tree = t.tree;
      const seg = (key, list, on) => list.map((id) => ({ id, key, label: L(`BUXA.Tree.${key}.${id}`), on: on === id }));
      const shared = tree.progress === "shared";
      const sharedGm = shared ? t.doc._source.flags?.buxaframework?.shared?.gm ?? 0 : 0;
      const characters = this.options.mode !== "assign" ? [] : env.game.actors.filter((a) => a.type === "character" || tree.assigned.includes(a.id)).map((a) => ({
        id: a.id, name: a.name, img: a.img, on: tree.assigned.includes(a.id),
        info: tree.assigned.includes(a.id) ? F("BUXA.Tree.AssignInfo", { left: trees.view(t.id, a)?.points.left ?? 0, n: Object.keys(trees.view(t.id, a)?.prog.ranks ?? {}).length }) : "",
        gm: shared ? null : trees.progressOf(t, a).gm
      }));
      return {
        assign: this.options.mode === "assign", name: tree.name, img: tree.img, color: tree.color,
        progress: seg("Progress", ["individual", "shared"], tree.progress),
        refunds: seg("Refunds", ["players", "gm"], tree.refunds),
        look: seg("Look", ["framed", "stars"], tree.look),
        levelsOn: tree.earn.levels.on, every: tree.earn.levels.every, points: tree.earn.levels.points,
        gmOn: tree.earn.gm, itemOn: tree.earn.item.on,
        items: tree.earn.item.uuids.map((u) => ({ uuid: u, name: env.foundry.utils.fromUuidSync?.(u)?.name ?? u })),
        characters, shared, sharedGm, max: TREE_LIMITS
      };
    }

    #edit(fn) { return trees.edit(this.options.treeId, fn, "tree-settings").then(() => this.render()); }

    // Delegated listeners are bound once: the window element survives re-renders.
    async _onFirstRender(context, options) {
      await super._onFirstRender?.(context, options);
      const root = this.element;
      const id = this.options.treeId;
      const edit = (fn) => this.#edit(fn);
      root.addEventListener("click", async (e) => {
        const b = e.target.closest("[data-tc]");
        if (!b) return;
        const v = b.dataset.value;
        switch (b.dataset.tc) {
          case "Progress": return edit((t) => ({ ...t, progress: v }));
          case "Refunds": return edit((t) => ({ ...t, refunds: v }));
          case "Look": return edit((t) => ({ ...t, look: v }));
          case "levels": return edit((t) => ({ ...t, earn: { ...t.earn, levels: { ...t.earn.levels, on: !t.earn.levels.on } } }));
          case "gm": return edit((t) => ({ ...t, earn: { ...t.earn, gm: !t.earn.gm } }));
          case "item": return edit((t) => ({ ...t, earn: { ...t.earn, item: { ...t.earn.item, on: !t.earn.item.on } } }));
          case "unitem": return edit((t) => ({ ...t, earn: { ...t.earn, item: { ...t.earn.item, uuids: t.earn.item.uuids.filter((u) => u !== v) } } }));
          case "who": return edit((t) => ({ ...t, assigned: t.assigned.includes(v) ? t.assigned.filter((a) => a !== v) : [...t.assigned, v] }));
          case "give": {
            const actor = env.game.actors.get(b.dataset.actor) ?? env.game.actors.get(trees.get(id)?.tree.assigned[0]);
            if (!actor) return notices.warn(L("BUXA.Tree.NoOne"));
            await trees.givePoints(id, actor, Number(v));
            return this.render();
          }
          case "img": {
            const FP = env.foundry.applications.apps.FilePicker.implementation;
            return new FP({ type: "image", callback: (path) => edit((t) => ({ ...t, img: path })) }).render(true);
          }
          default: return null;
        }
      });
      root.addEventListener("change", (e) => {
        const f = e.target.dataset.tcf;
        if (!f) return;
        const n = Math.round(Number(e.target.value));
        if (f === "every") edit((t) => ({ ...t, earn: { ...t.earn, levels: { ...t.earn.levels, every: Math.max(1, Math.min(TREE_LIMITS.every, n || 1)) } } }));
        if (f === "points") edit((t) => ({ ...t, earn: { ...t.earn, levels: { ...t.earn.levels, points: Math.max(1, Math.min(TREE_LIMITS.points, n || 1)) } } }));
        if (f === "name") edit((t) => ({ ...t, name: e.target.value.trim().slice(0, TREE_LIMITS.name) || t.name }));
        if (f === "color") edit((t) => ({ ...t, color: e.target.value }));
      });
    }

    _onRender(context, options) {
      super._onRender?.(context, options);
      const edit = (fn) => this.#edit(fn);
      // Drop an item to accept it as a point giver.
      const zone = this.element.querySelector("[data-tc-drop]");
      zone?.addEventListener("dragover", (e) => e.preventDefault());
      zone?.addEventListener("drop", (e) => {
        e.preventDefault();
        let data = null;
        try { data = JSON.parse(e.dataTransfer.getData("text/plain")); } catch { /* not ours */ }
        if (data?.type !== "Item" || !data.uuid) return notices.warn(L("BUXA.Tree.DropItem"));
        edit((t) => ({ ...t, earn: { ...t.earn, item: { on: true, uuids: [...new Set([...t.earn.item.uuids, data.uuid])] } } }));
      });
    }
  }
  return TreeConfig;
}
