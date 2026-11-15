import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";

/**
 * Skill Trees sidebar tab (board 59, owner 2026-11-14): the GM's list of trees. "+ Tree" makes one; right-click a
 * tree: Edit, Settings, Assign, Duplicate, Delete. A new Sidebar.TABS entry + CONFIG.ui class (foundry-api-notes,
 * "Sidebar tabs"). GM only.
 * deps: { env, trees (services/trees), open: { settings(id), assign(id), editor(id) } }
 */
export function createTreesTabClass({ env, trees, open }) {
  const { HandlebarsApplicationMixin } = env.foundry.applications.api;
  const AbstractSidebarTab = env.foundry.applications.sidebar.AbstractSidebarTab;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);

  class SkillTreesTab extends HandlebarsApplicationMixin(AbstractSidebarTab) {
    static tabName = "skilltrees";
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-trees-tab"],
      window: { title: "BUXA.Tree.Title" },
      actions: { bxfTreeNew: SkillTreesTab.#create, bxfTreeOpen: SkillTreesTab.#openTree, bxfTreeImport: () => open.importNew() }
    };
    static PARTS = { list: { template: `${TEMPLATE_ROOT}/trees/tab.hbs`, root: true } };

    /** GM only: players never build this hidden tab. */
    _canRender(options) { return env.game.user?.isGM ? super._canRender?.(options) : false; }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const rows = trees.list().map(({ id, tree }) => {
        const nodes = Object.keys(tree.nodes).length;
        const earn = [tree.earn.levels.on ? F("BUXA.Tree.EarnLevels", { n: tree.earn.levels.points, every: tree.earn.levels.every }) : "", tree.earn.item.on ? L("BUXA.Tree.EarnItem") : "", tree.earn.gm ? L("BUXA.Tree.EarnGm") : ""].filter(Boolean)[0] ?? "";
        return {
          id, name: tree.name, img: tree.img, color: tree.color,
          sub: [L(`BUXA.Tree.ProgressShort.${tree.progress}`), earn, F("BUXA.Tree.Nodes", { n: nodes })].filter(Boolean).join(" · "),
          people: tree.assigned.map((a) => env.game.actors.get(a)).filter(Boolean).slice(0, 5).map((a) => ({ name: a.name, img: a.img }))
        };
      });
      return { ...context, rows, empty: !rows.length };
    }

    // The menu is bound once to the tab element (it survives re-renders; the rows inside are replaced).
    async _onFirstRender(context, options) {
      await super._onFirstRender?.(context, options);
      const ContextMenu = env.foundry.applications.ux.ContextMenu.implementation;
      const id = (el) => el.closest("[data-tree]")?.dataset.tree;
      new ContextMenu(this.element, "[data-tree]", [
        { label: "BUXA.Tree.Menu.Edit", icon: '<i class="fa-solid fa-diagram-project"></i>', onClick: (_e, el) => open.editor(id(el)) },
        { label: "BUXA.Tree.Menu.Settings", icon: '<i class="fa-solid fa-gear"></i>', onClick: (_e, el) => open.settings(id(el)) },
        { label: "BUXA.Tree.Menu.Assign", icon: '<i class="fa-solid fa-user-plus"></i>', onClick: (_e, el) => open.assign(id(el)) },
        { label: "BUXA.Tree.Menu.Overview", icon: '<i class="fa-solid fa-table-cells"></i>', onClick: (_e, el) => open.overview(id(el)) },
        { label: "BUXA.Tree.Menu.GiveTable", icon: '<i class="fa-solid fa-gift"></i>', onClick: (_e, el) => open.giveTable(id(el)) },
        { label: "BUXA.Tree.Menu.Export", icon: '<i class="fa-solid fa-file-export"></i>', onClick: (_e, el) => open.exportFile(id(el)) },
        { label: "BUXA.Tree.Menu.Duplicate", icon: '<i class="fa-solid fa-clone"></i>', onClick: (_e, el) => trees.duplicate(id(el)) },
        { label: "BUXA.Tree.Menu.Delete", icon: '<i class="fa-solid fa-trash"></i>', onClick: (_e, el) => SkillTreesTab.#delete(id(el)) }
      ], { jQuery: false, fixed: true });
    }

    static async #create() {
      const name = await env.foundry.applications.api.DialogV2.prompt({
        window: { title: L("BUXA.Tree.New") }, classes: ["bxf", "bxf-dialog"],
        content: `<label class="bxf-field"><span>${L("BUXA.Tree.Name")}</span><input type="text" name="name" autofocus></label>`,
        ok: { label: L("BUXA.Tree.Create"), callback: (_e, b) => b.form.elements.name.value.trim() }
      }).catch(() => null);
      if (!name) return;
      const r = await trees.create(name);
      if (r.ok) open.editor(r.id);
    }

    static #openTree(_e, el) { open.editor(el.closest("[data-tree]").dataset.tree); }

    static async #delete(id) {
      const t = trees.get(id);
      if (!t) return;
      const yes = await env.foundry.applications.api.DialogV2.confirm({
        window: { title: L("BUXA.Tree.Menu.Delete") }, classes: ["bxf", "bxf-dialog"],
        content: `<p>${F("BUXA.Tree.DeleteAsk", { name: `<b>${env.foundry.utils.escapeHTML?.(t.tree.name) ?? t.tree.name}</b>` })}</p>`
      }).catch(() => false);
      if (yes) await trees.remove(id);
    }
  }
  return SkillTreesTab;
}

/** Adds the tab (init): after Playlists, GM only. */
export function registerTreesTab(env, TabClass) {
  const Sidebar = env.foundry.applications.sidebar.Sidebar;
  const tabs = {};
  for (const [k, v] of Object.entries(Sidebar.TABS)) {
    tabs[k] = v;
    if (k === "playlists") tabs.skilltrees = { tooltip: "BUXA.Tree.Title", icon: "fa-solid fa-diagram-project", gmOnly: true };
  }
  tabs.skilltrees ??= { tooltip: "BUXA.Tree.Title", icon: "fa-solid fa-diagram-project", gmOnly: true };
  Sidebar.TABS = tabs;
  env.CONFIG.ui.skilltrees = TabClass;
  // Re-draw on tree changes and on characters' names / pictures.
  const redraw = () => { const app = env.ui?.skilltrees; if (app?.rendered) app.render(); };
  for (const h of ["createJournalEntry", "updateJournalEntry", "deleteJournalEntry"]) env.Hooks.on(h, (doc) => { if (doc.getFlag?.(MODULE_ID, "tree") !== undefined || h === "deleteJournalEntry") redraw(); });
  env.Hooks.on("updateActor", redraw);
}
