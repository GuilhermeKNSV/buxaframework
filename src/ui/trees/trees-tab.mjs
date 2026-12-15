import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { tabView } from "./tab-context.mjs";
import { historyLine } from "./tree-history.mjs";
import { starterTree } from "../../core/trees/starters.mjs";
import { openMenu } from "./editor-menu.mjs";

/**
 * Skill Trees sidebar tab (board 59; reworked on board 63, owner pick A): with no trees, a short welcome and four
 * starts (blank, class tree, passive web, import); with trees, one card each (colour, picture, how it earns, who has
 * it with points to spend) with Edit · Assign · Overview · ⋯, a search, and the last few learns and gifts.
 * Right-click a card: the full menu. A new Sidebar.TABS entry + CONFIG.ui class (foundry-api-notes, "Sidebar tabs").
 * GM only.
 * deps: { env, trees (services/trees), open: { settings, assign, editor, overview, giveTable, exportFile, importNew } }
 */
export function createTreesTabClass({ env, trees, open }) {
  const { HandlebarsApplicationMixin } = env.foundry.applications.api;
  const AbstractSidebarTab = env.foundry.applications.sidebar.AbstractSidebarTab;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const idOf = (el) => el.closest("[data-tree]")?.dataset.tree;

  /** Who has a tree and their points left (points and point types together); a shared tree: the party once. */
  function people(t) {
    const who = [...env.game.actors].filter((a) => trees.isMember(t, a));
    const leftOf = (a) => { const v = trees.view(t.id, a); return v ? Math.max(0, v.points.left) + Object.values(v.currencies ?? {}).reduce((n, c) => n + Math.max(0, c.left), 0) : 0; };
    if (t.tree.progress === "shared") { const left = who.length ? leftOf(who[0]) : 0; return who.map((a) => ({ id: a.id, name: a.name, img: a.img, left })); }
    return who.map((a) => ({ id: a.id, name: a.name, img: a.img, left: leftOf(a) }));
  }

  /** The last learns and gifts across every tree. */
  function recent() {
    const names = new Map([...env.game.actors].map((a) => [a.id, a.name]));
    const time = (ms) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return trees.list().flatMap((t) => trees.historyOf(t.id).slice(0, 5).map((e) => ({ e, t }))).sort((x, y) => y.e.t - x.e.t).slice(0, 5)
      .map(({ e, t }) => historyLine(e, { format: F, actorName: (id) => names.get(id) ?? null, nodeName: (id) => t.tree.nodes[id]?.label || L("BUXA.TreeNode.Unnamed"), curName: (id) => t.tree.currencies.find((c) => c.id === id)?.name, time }));
  }

  /** The full menu of a tree (right-click a card); ⋯ leaves out what the card's own buttons do (owner 2026-12-12). */
  const menuItems = (id, short = false) => [
    ...(short ? [] : [{ label: L("BUXA.Tree.Menu.Edit"), icon: "fa-solid fa-pen", run: () => open.editor(id) }]),
    ...(short ? [] : [
      { label: L("BUXA.Tree.Menu.Settings"), icon: "fa-solid fa-gear", run: () => open.settings(id) },
      { label: L("BUXA.Tree.Menu.Assign"), icon: "fa-solid fa-user-plus", run: () => open.assign(id) },
      { label: L("BUXA.Tree.Menu.Overview"), icon: "fa-solid fa-table-cells", run: () => open.overview(id) }
    ]),
    { label: L("BUXA.Tree.Menu.GiveTable"), icon: "fa-solid fa-gift", run: () => open.giveTable(id) },
    { sep: true },
    { label: L("BUXA.Tree.Menu.Export"), icon: "fa-solid fa-file-export", run: () => open.exportFile(id) },
    { label: L("BUXA.Tree.Menu.Duplicate"), icon: "fa-solid fa-clone", run: () => trees.duplicate(id) },
    { sep: true },
    { label: L("BUXA.Tree.Menu.Delete"), icon: "fa-solid fa-trash", danger: true, run: () => SkillTreesTab.remove(id) }
  ];

  class SkillTreesTab extends HandlebarsApplicationMixin(AbstractSidebarTab) {
    static tabName = "skilltrees";
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-trees-tab"],
      window: { title: "BUXA.Tree.Title" },
      actions: {
        bxfTreeNew: () => SkillTreesTab.create("blank"),
        bxfTreeStart: (_e, el) => SkillTreesTab.create(el.dataset.kind),
        bxfTreeImport: () => open.importNew(),
        bxfTreeOpen: (_e, el) => open.editor(idOf(el)),
        bxfTreeAssign: (_e, el) => open.assign(idOf(el)),
        bxfTreeOverview: (_e, el) => open.overview(idOf(el)),
        bxfTreeSettings: (_e, el) => open.settings(idOf(el)),
        bxfTreeMore: function (_e, el) { const r = el.getBoundingClientRect(); openMenu(this.element, r.right, r.bottom + 4, menuItems(idOf(el), true), { alignRight: true, trigger: el }); },
        // Owner 2026-12-12: a character's picture opens their sheet on the Skill tree tab, on this tree.
        bxfTreeWho: (_e, el) => open.character(el.dataset.actor, idOf(el))
      }
    };
    static PARTS = { list: { template: `${TEMPLATE_ROOT}/trees/tab.hbs`, root: true } };

    query = "";

    /** GM only: players never build this hidden tab. */
    _canRender(options) { return env.game.user?.isGM ? super._canRender?.(options) : false; }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      return { ...context, ...tabView({ trees: trees.list(), people, recent: recent(), query: this.query, L, F }) };
    }

    // Bound once to the tab element (it survives re-renders; the cards inside are replaced).
    async _onFirstRender(context, options) {
      await super._onFirstRender?.(context, options);
      this.element.addEventListener("contextmenu", (e) => {
        const card = e.target.closest("[data-tree]");
        if (!card) return;
        e.preventDefault();
        openMenu(this.element, e.clientX, e.clientY, menuItems(card.dataset.tree));
      });
      let typing = null;
      this.element.addEventListener("input", (e) => {
        if (!e.target.matches("[data-trees-find]")) return;
        this.query = e.target.value;
        clearTimeout(typing);
        typing = setTimeout(() => this.render().then(() => { const f = this.element.querySelector("[data-trees-find]"); f?.focus(); f?.setSelectionRange(f.value.length, f.value.length); }), 200);
      });
    }

    /** A new tree: blank, or a starter shape (class tree, passive web); import reads a file. Opens the editor. */
    static async create(kind) {
      if (kind === "import") return open.importNew();
      const name = await env.foundry.applications.api.DialogV2.prompt({
        window: { title: L("BUXA.Tree.New") }, classes: ["bxf", "bxf-dialog"],
        content: `<label class="bxf-field"><span>${L("BUXA.Tree.Name")}</span><input type="text" name="name" value="${kind === "blank" ? "" : L(`BUXA.TreeTab.Start.${kind}`)}" autofocus></label>`,
        ok: { label: L("BUXA.Tree.Create"), callback: (_e, b) => b.form.elements.name.value.trim() }
      }).catch(() => null);
      if (!name) return;
      const r = await trees.create(name);
      if (!r.ok) return;
      if (kind === "class" || kind === "web") await trees.edit(r.id, () => starterTree(kind, name, () => env.foundry.utils.randomID(12)), "tree-starter");
      open.editor(r.id);
    }

    static async remove(id) {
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
