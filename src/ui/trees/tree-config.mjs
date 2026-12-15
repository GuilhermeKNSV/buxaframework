import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { TREE_LIMITS, defaultCur } from "../../core/trees/tree.mjs";
import { notices } from "../base/notices.mjs";
import { pickedBuxaItem } from "../base/buxa-items.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { esc } from "./tree-html.mjs";

/**
 * A tree's Settings and Assign windows (board 59, owner 2026-11-14). GM only. Changes save at once.
 * Settings: where points come from (levels, the GM, an item), who can refund, the look. Assign: individual or shared
 * progress, which characters have it, and the GM's extra points for each (shared: one count for the tree).
 * Board 60 B: point types (currencies) and the items that unlock or reset the tree (Settings); per character the GM's
 * extra of each point type and Reset (Assign).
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
      const nameOf = (u) => env.foundry.utils.fromUuidSync?.(u)?.name ?? u;
      const curGm = (p) => tree.currencies.map((c) => ({ id: c.id, name: c.name, gm: p.cur?.[c.id]?.gm ?? 0 }));
      const characters = this.options.mode !== "assign" ? [] : env.game.actors.filter((a) => a.type === "character" || tree.assigned.includes(a.id) || trees.isMember(t, a)).map((a) => {
        const on = tree.assigned.includes(a.id);
        const member = trees.isMember(t, a);
        const p = trees.progressOf(t, a);
        return {
          id: a.id, name: a.name, img: a.img, on, unlocked: member && !on,
          info: member ? F("BUXA.Tree.AssignInfo", { left: trees.view(t.id, a)?.points.left ?? 0, n: Object.keys(p.ranks).length }) : "",
          gm: shared ? null : p.gm, cur: shared ? [] : curGm(p), canReset: !shared && member && Object.keys(p.ranks).length > 0
        };
      });
      const sharedProg = shared ? trees.progressOf(t, null) : null;
      // Board 117 A: point types fold; one point type alone starts open.
      const keys = [...(tree.earn.on ? ["base"] : []), ...tree.currencies.map((c) => c.id)];
      this.folds ??= new Set(keys.length === 1 ? keys : []);
      const sum = (levels, gm, items) => [
        levels.on ? { text: F(levels.every === 1 ? "BUXA.Tree.SumLevel1" : "BUXA.Tree.SumLevels", { n: levels.points, every: levels.every }), on: true } : null,
        gm ? { text: L("BUXA.Tree.SumGm") } : null, items ? { text: F("BUXA.Tree.SumItems", { n: items }) } : null
      ].filter(Boolean);
      const none = [{ text: L("BUXA.Tree.SumNone") }];
      return {
        assign: this.options.mode === "assign", name: tree.name, img: tree.img, color: tree.color,
        progress: seg("Progress", ["individual", "shared"], tree.progress),
        refunds: seg("Refunds", ["players", "gm"], tree.refunds),
        look: seg("Look", ["framed", "stars"], tree.look),
        // Owner 2026-12-12: the tree's own points are the first point type, renamable and removable.
        baseOn: tree.earn.on, baseName: tree.earn.name || L("BUXA.TreeEd.Points"), baseImg: tree.earn.img, baseColor: tree.earn.color || tree.color,
        basePlaceholder: L("BUXA.TreeEd.Points"), canDelBase: tree.currencies.length > 0,
        levelsOn: tree.earn.levels.on, every: tree.earn.levels.every, points: tree.earn.levels.points,
        gmOn: tree.earn.gm, itemOn: tree.earn.item.on, baseOpen: this.folds.has("base"),
        baseSum: (() => { const s = sum(tree.earn.levels, tree.earn.gm, tree.earn.item.on ? tree.earn.item.uuids.length : 0); return s.length ? s : none; })(),
        items: tree.earn.item.uuids.map((u) => ({ uuid: u, name: env.foundry.utils.fromUuidSync?.(u)?.name ?? u })),
        characters, shared, sharedGm, max: TREE_LIMITS,
        sharedCur: sharedProg ? curGm(sharedProg) : [], sharedReset: Boolean(sharedProg && Object.keys(sharedProg.ranks).length),
        currencies: tree.currencies.map((c) => { const s = sum(c.levels, c.gm, c.items.length); return { ...c, items: c.items.map((u) => ({ uuid: u, name: nameOf(u) })), open: this.folds.has(c.id), sum: s.length ? s : none }; }),
        canAddCurrency: tree.currencies.length < TREE_LIMITS.currencies,
        buildsOn: tree.builds.on, swap: seg("Swap", ["free", "peace", "item"], tree.builds.swap), swapItem: tree.builds.swap === "item",
        swapItems: tree.builds.items.map((u) => ({ uuid: u, name: nameOf(u) })),
        unlockItems: tree.unlockItems.map((u) => ({ uuid: u, name: nameOf(u) })), resetItems: tree.resetItems.map((u) => ({ uuid: u, name: nameOf(u) }))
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
          case "fold": { this.folds ??= new Set(); if (this.folds.has(v)) this.folds.delete(v); else this.folds.add(v); return this.render(); }
          case "Progress": return edit((t) => ({ ...t, progress: v }));
          case "Refunds": return edit((t) => ({ ...t, refunds: v }));
          case "Look": return edit((t) => ({ ...t, look: v }));
          case "Swap": return edit((t) => ({ ...t, builds: { ...t.builds, swap: v } }));
          case "builds": return edit((t) => ({ ...t, builds: { ...t.builds, on: !t.builds.on } }));
          case "levels": return edit((t) => ({ ...t, earn: { ...t.earn, levels: { ...t.earn.levels, on: !t.earn.levels.on } } }));
          case "gm": return edit((t) => ({ ...t, earn: { ...t.earn, gm: !t.earn.gm } }));
          case "item": return edit((t) => ({ ...t, earn: { ...t.earn, item: { ...t.earn.item, on: !t.earn.item.on } } }));
          case "unitem": return edit((t) => dropFrom(t, b.dataset.list ?? "earn", v));
          case "addCur": return edit((t) => { const c = { id: env.foundry.utils.randomID(8) }; (this.folds ??= new Set()).add(c.id); return { ...t, currencies: [...t.currencies, { id: env.foundry.utils.randomID(8), name: L("BUXA.Tree.NewCurrency"), img: "", color: "#e07a7a", levels: { on: false, every: 1, points: 1 }, gm: true, items: [], ...c }] }; });
          case "delCur": {
            // Ranks priced in it go back to the tree's points (the tree reader does that); ask first.
            const t0 = trees.get(id)?.tree;
            const used = Object.values(t0?.nodes ?? {}).reduce((n, x) => n + x.ranks.filter((r) => r.cur === v).length, 0);
            const name = t0?.currencies.find((c) => c.id === v)?.name ?? "";
            const sure = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.Tree.DelCurTitle") }, classes: ["bxf", "bxf-dialog"], content: `<p>${F(used ? "BUXA.Tree.DelCurAskUsed" : "BUXA.Tree.DelCurAsk", { name: esc(name), n: used })}</p>`, rejectClose: false }).catch(() => false);
            return sure ? edit((t) => repriced({ ...t, currencies: t.currencies.filter((c) => c.id !== v) }, v)) : null;
          }
          case "delBase": {
            // Ranks paid in the tree's points move to its first point type.
            const t0 = trees.get(id)?.tree;
            if (!t0?.currencies.length) return null;
            const used = Object.values(t0.nodes).reduce((n, x) => n + x.ranks.filter((r) => !r.cur).length, 0);
            const name = t0.earn.name || L("BUXA.TreeEd.Points");
            const sure = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.Tree.DelCurTitle") }, classes: ["bxf", "bxf-dialog"], content: `<p>${F(used ? "BUXA.Tree.DelBaseAskUsed" : "BUXA.Tree.DelCurAsk", { name: esc(name), n: used, to: esc(t0.currencies[0].name) })}</p>`, rejectClose: false }).catch(() => false);
            return sure ? edit((t) => repriced({ ...t, earn: { ...t.earn, on: false } }, "")) : null;
          }
          case "addBase": return edit((t) => ({ ...t, earn: { ...t.earn, on: true, levels: { ...t.earn.levels, on: true } } }));
          case "baseImg": {
            const path = await pickImage({ current: trees.get(id)?.tree.earn.img ?? "", last: true });
            return path === null ? null : edit((t) => ({ ...t, earn: { ...t.earn, img: path } }));
          }
          case "curLevels": return edit((t) => patchCur(t, v, (c) => ({ levels: { ...c.levels, on: !c.levels.on } })));
          case "curGm": return edit((t) => patchCur(t, v, (c) => ({ gm: !c.gm })));
          case "curImg": {
            // Owner 2026-11-29: Buxa's own picture picker, like everywhere else.
            const cur = trees.get(id)?.tree.currencies.find((c) => c.id === v)?.img ?? "";
            const path = await pickImage({ current: cur, last: true });
            return path === null ? null : edit((t) => patchCur(t, v, () => ({ img: path })));
          }
          case "reset": {
            const actor = env.game.actors.get(b.dataset.actor) ?? env.game.actors.get(trees.get(id)?.tree.assigned[0]);
            if (!actor) return notices.warn(L("BUXA.Tree.NoOne"));
            const sure = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.Tree.ResetTitle") }, classes: ["bxf", "bxf-dialog"], content: `<p>${F("BUXA.Tree.ResetAsk", { who: esc(b.dataset.actor ? actor.name : trees.get(id)?.tree.name ?? "") })}</p>`, rejectClose: false }).catch(() => false);
            if (!sure) return null;
            const r = await trees.reset(id, actor, { byGM: true });
            if (r?.ok === false) notices.warn(L(`BUXA.TreeNode.Why.${r.reason}`));
            return this.render();
          }
          case "who": return edit((t) => ({ ...t, assigned: t.assigned.includes(v) ? t.assigned.filter((a) => a !== v) : [...t.assigned, v] }));
          case "give": {
            const actor = env.game.actors.get(b.dataset.actor) ?? env.game.actors.get(trees.get(id)?.tree.assigned[0]);
            if (!actor) return notices.warn(L("BUXA.Tree.NoOne"));
            await trees.givePoints(id, actor, Number(v), b.dataset.cur ?? "");
            return this.render();
          }
          case "img": {
            const path = await pickImage({ current: trees.get(id)?.tree.img ?? "", last: true });
            return path === null ? null : edit((t) => ({ ...t, img: path }));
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
        if (f === "baseName") edit((t) => ({ ...t, earn: { ...t.earn, name: e.target.value.trim().slice(0, TREE_LIMITS.name) } }));
        if (f === "baseColor") edit((t) => ({ ...t, earn: { ...t.earn, color: e.target.value } }));
        const cur = e.target.dataset.cur;
        if (f === "curName") edit((t) => patchCur(t, cur, () => ({ name: e.target.value.trim().slice(0, TREE_LIMITS.name) || L("BUXA.Tree.NewCurrency") })));
        if (f === "curColor") edit((t) => patchCur(t, cur, () => ({ color: e.target.value })));
        if (f === "curEvery") edit((t) => patchCur(t, cur, (c) => ({ levels: { ...c.levels, every: Math.max(1, Math.min(TREE_LIMITS.every, n || 1)) } })));
        if (f === "curPoints") edit((t) => patchCur(t, cur, (c) => ({ levels: { ...c.levels, points: Math.max(1, Math.min(TREE_LIMITS.points, n || 1)) } })));
      });
    }

    _onRender(context, options) {
      super._onRender?.(context, options);
      const edit = (fn) => this.#edit(fn);
      // Drop an item: a point giver (earn), a point type's giver (cur:<id>), or an item that unlocks / resets the tree.
      for (const zone of this.element.querySelectorAll("[data-tc-drop]")) {
        zone.addEventListener("dragover", (e) => e.preventDefault());
        zone.addEventListener("drop", async (e) => {
          e.preventDefault();
          let data = null;
          try { data = JSON.parse(e.dataTransfer.getData("text/plain")); } catch { /* not ours */ }
          if (data?.type !== "Item" || !data.uuid) return notices.warn(L("BUXA.Tree.DropItem"));
          if (!(await pickedBuxaItem(env, data))) return;
          edit((t) => addTo(t, zone.dataset.tcDrop || "earn", data.uuid));
        });
      }
    }
  }

  const add = (list, u) => [...new Set([...list, u])].slice(0, TREE_LIMITS.items);
  /** Ranks paid in a removed point type (`gone`: its id, "" for the tree's own points) move to what the tree gives now. */
  const repriced = (t, gone) => {
    const to = defaultCur(t);
    const nodes = Object.fromEntries(Object.entries(t.nodes).map(([k, n]) => [k, { ...n, ranks: n.ranks.map((r) => ((r.cur || "") === gone ? { ...r, cur: to } : r)) }]));
    return { ...t, nodes };
  };
  const patchCur = (t, id, fn) => ({ ...t, currencies: t.currencies.map((c) => (c.id === id ? { ...c, ...fn(c) } : c)) });
  function addTo(t, where, u) {
    if (where === "unlock") return { ...t, unlockItems: add(t.unlockItems, u) };
    if (where === "reset") return { ...t, resetItems: add(t.resetItems, u) };
    if (where === "swap") return { ...t, builds: { ...t.builds, items: add(t.builds.items, u) } };
    if (where.startsWith("cur:")) return patchCur(t, where.slice(4), (c) => ({ items: add(c.items, u) }));
    return { ...t, earn: { ...t.earn, item: { on: true, uuids: add(t.earn.item.uuids, u) } } };
  }
  function dropFrom(t, where, u) {
    const out = (list) => list.filter((x) => x !== u);
    if (where === "unlock") return { ...t, unlockItems: out(t.unlockItems) };
    if (where === "reset") return { ...t, resetItems: out(t.resetItems) };
    if (where === "swap") return { ...t, builds: { ...t.builds, items: out(t.builds.items) } };
    if (where.startsWith("cur:")) return patchCur(t, where.slice(4), (c) => ({ items: out(c.items) }));
    return { ...t, earn: { ...t.earn, item: { ...t.earn.item, uuids: out(t.earn.item.uuids) } } };
  }
  return TreeConfig;
}
