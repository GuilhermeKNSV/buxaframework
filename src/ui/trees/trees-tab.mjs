import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { basePointsName, basePointsOn } from "../../core/trees/tree.mjs";
import { notices } from "../base/notices.mjs";
import { agoText, tabView } from "./tab-context.mjs";
import { historyLine } from "./tree-history.mjs";
import { openMenu } from "./editor-menu.mjs";

/**
 * Skill trees sidebar tab: with no trees, the shapes a new one can start from; with trees, one card each: its picture,
 * its real drawing (learned nodes lit), who has it, how far they are and their points with − and +. A press on the card
 * opens the tree, a press on a character opens theirs; right-click or ⋮: the rest. A character dropped on a card gets
 * the tree. Below: the last things that happened, each opening its tree's history.
 * A Sidebar.TABS entry + CONFIG.ui class (foundry-api-notes, "Sidebar tabs"). GM only.
 * deps: { env, trees (services/trees), open: { settings, assign, editor, overview, character, giveTable, exportFile, importNew, newTree(shape) } }
 */
const OFFER = 12;
const NO_PICTURE = "icons/svg/mystery-man.svg";

export function createTreesTabClass({ env, trees, open }) {
  const { HandlebarsApplicationMixin } = env.foundry.applications.api;
  const AbstractSidebarTab = env.foundry.applications.sidebar.AbstractSidebarTab;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const idOf = (el) => el.closest("[data-tree]")?.dataset.tree;
  const membersOf = (t) => [...env.game.actors].filter((a) => trees.isMember(t, a));

  /** Each kind of point of a tree and how many a character has left. */
  function poolsOf(t, v) {
    const base = basePointsOn(t.tree) ? [{ cur: "", name: basePointsName(t.tree, L("BUXA.TreeEd.Points")), left: v?.points.left ?? 0 }] : [];
    return [...base, ...t.tree.currencies.map((c) => ({ cur: c.id, name: c.name, left: v?.currencies?.[c.id]?.left ?? 0 }))];
  }
  /** Who learns in a tree: each character, or the party once in a shared tree. */
  function people(t) {
    const who = membersOf(t);
    const line = (a) => { const v = trees.view(t.id, a); return { learned: Object.keys(v?.prog?.ranks ?? {}), pools: poolsOf(t, v) }; };
    if (t.tree.progress === "shared") return who.length ? [{ id: "party", name: L("BUXA.TreeOverview.Party"), faces: who.slice(0, 4).map((a) => a.img), ...line(who[0]) }] : [];
    return who.map((a) => ({ id: a.id, name: a.name, img: a.img, ...line(a) }));
  }
  /** The character a row is about (the party's points sit on the tree, so any member stands for it). */
  const actorOf = (t, who) => (who === "party" ? membersOf(t)[0] : env.game.actors.get(who)) ?? null;

  /** The last learns and gifts across every tree. */
  function recent() {
    const names = new Map([...env.game.actors].map((a) => [a.id, a.name]));
    const now = Date.now();
    return trees.list().flatMap((t) => trees.historyOf(t.id).slice(0, 5).map((e) => ({ e, t }))).sort((x, y) => y.e.t - x.e.t).slice(0, 5)
      .map(({ e, t }) => ({ tree: t.id, color: t.tree.color, ...historyLine(e, { format: F, actorName: (id) => names.get(id) ?? null, nodeName: (id) => t.tree.nodes[id]?.label || L("BUXA.TreeNode.Unnamed"), curName: (id) => t.tree.currencies.find((c) => c.id === id)?.name, time: (ms) => agoText(ms, now, { L, F }) }) }));
  }

  const failed = (r) => { if (r?.ok === false) notices.warn(L(`BUXA.TreeNode.Why.${r.reason}`)); return r; };
  const assign = (id, fn) => trees.edit(id, (x) => ({ ...x, assigned: fn(x.assigned) }), "tree-settings").then(failed);
  const add = (id, actorId) => assign(id, (list) => [...new Set([...list, actorId])]);

  /** The characters a tree can still be given to, the players' own first. */
  function offer(id) {
    const t = trees.get(id);
    if (!t) return [];
    const inTree = new Set(membersOf(t).map((a) => a.id));
    const list = env.game.actors.filter((a) => a.type === "character" && !inTree.has(a.id)).sort((a, b) => Number(b.hasPlayerOwner) - Number(a.hasPlayerOwner) || a.name.localeCompare(b.name));
    return [
      ...list.slice(0, OFFER).map((a) => ({ label: a.name, icon: "fa-solid fa-user", run: () => add(id, a.id) })),
      ...(list.length > OFFER ? [{ sep: true }, { label: L("BUXA.TreeTab.Everyone"), icon: "fa-solid fa-users", run: () => open.assign(id) }] : [])
    ];
  }

  /** The menu of a card (⋮ and right-click); on a character's row it starts with that character. */
  function menuItems(id, who = null) {
    const t = trees.get(id);
    if (!t) return [];
    const others = offer(id);
    const mine = who && t.tree.assigned.includes(who) ? env.game.actors.get(who) : null;
    return [
      ...(mine ? [{ label: F("BUXA.TreeTab.TakeOut", { name: mine.name }), icon: "fa-solid fa-user-minus", run: () => assign(id, (list) => list.filter((a) => a !== who)) }, { sep: true }] : []),
      ...(others.length ? [{ label: L("BUXA.TreeTab.AddTo"), icon: "fa-solid fa-user-plus", sub: others }] : []),
      { label: L("BUXA.Tree.Menu.GiveTable"), icon: "fa-solid fa-gift", run: () => open.giveTable(id) },
      { sep: true },
      { label: L("BUXA.TreeEd.Page.rules"), icon: "fa-solid fa-gear", run: () => open.settings(id) },
      { label: L("BUXA.TreeEd.Page.people"), icon: "fa-solid fa-users", run: () => open.assign(id) },
      { label: L("BUXA.TreeEd.Page.history"), icon: "fa-solid fa-clock-rotate-left", run: () => open.overview(id) },
      { sep: true },
      { label: L("BUXA.Tree.Menu.Duplicate"), icon: "fa-solid fa-clone", run: () => trees.duplicate(id) },
      { label: L("BUXA.Tree.Menu.Export"), icon: "fa-solid fa-file-export", run: () => open.exportFile(id) },
      { label: L("BUXA.Tree.Menu.Delete"), icon: "fa-solid fa-trash", danger: true, run: () => SkillTreesTab.remove(id) }
    ];
  }

  /** − and +: straight away with one kind of point, else asks which. */
  function points(tab, el) {
    const t = trees.get(idOf(el));
    const actor = t && actorOf(t, el.closest("[data-who]")?.dataset.who);
    if (!actor) return null;
    const n = Number(el.dataset.n);
    const pools = poolsOf(t, trees.view(t.id, actor)).filter((p) => n > 0 || p.left > 0);
    const give = (cur) => trees.givePoints(t.id, actor, n, cur).then(failed);
    if (pools.length < 2) return pools.length ? give(pools[0].cur) : null;
    return below(tab, el, pools.map((p) => ({ label: p.name, key: String(p.left), icon: n > 0 ? "fa-solid fa-plus" : "fa-solid fa-minus", run: () => give(p.cur) })), true);
  }
  function below(tab, el, items, alignRight = false) {
    const r = el.getBoundingClientRect();
    if (items.length) openMenu(tab.element, alignRight ? r.right : r.left, r.bottom + 4, items, { alignRight, trigger: el });
  }

  class SkillTreesTab extends HandlebarsApplicationMixin(AbstractSidebarTab) {
    static tabName = "skilltrees";
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-trees-tab"],
      window: { title: "BUXA.Tree.Title" },
      actions: {
        bxfTreeNew: () => open.newTree(),
        bxfTreeStart: (_e, el) => open.newTree(el.dataset.kind),
        bxfTreeImport: () => open.importNew(),
        bxfTreeOpen: (_e, el) => open.editor(idOf(el)),
        bxfTreePeople: (_e, el) => open.assign(idOf(el)),
        bxfTreeHistory: (_e, el) => open.overview(idOf(el)),
        bxfTreeAdd: function (_e, el) { const list = offer(idOf(el)); if (list.length) below(this, el, list); else open.assign(idOf(el)); },
        bxfTreePoints: function (_e, el) { points(this, el); },
        bxfTreeMore: function (_e, el) { below(this, el, menuItems(idOf(el)), true); },
        // Owner 2026-12-12: a character's picture opens their sheet on the Skill tree tab, on this tree.
        bxfTreeWho: (_e, el) => { const id = idOf(el); const who = el.closest("[data-who]").dataset.who; return who === "party" ? open.assign(id) : open.character(who, id); }
      }
    };
    static PARTS = { list: { template: `${TEMPLATE_ROOT}/trees/tab.hbs`, root: true, scrollable: [".bxf-trees__list"] } };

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
        const card = e.target.closest(".bxf-trees__card");
        if (!card) return;
        e.preventDefault();
        openMenu(this.element, e.clientX, e.clientY, menuItems(card.dataset.tree, e.target.closest("[data-who]")?.dataset.who));
      });
      // A character whose picture file is gone shows Foundry's plain one, not a broken picture.
      this.element.addEventListener("error", (e) => { if (e.target.matches?.(".bxf-trees__who img") && !e.target.src.endsWith(NO_PICTURE)) e.target.src = NO_PICTURE; }, true);
      this._acceptCharacters();
      let typing = null;
      this.element.addEventListener("input", (e) => {
        if (!e.target.matches("[data-trees-find]")) return;
        this.query = e.target.value;
        clearTimeout(typing);
        typing = setTimeout(() => this.render().then(() => { const f = this.element.querySelector("[data-trees-find]"); f?.focus(); f?.setSelectionRange(f.value.length, f.value.length); }), 200);
      });
    }

    /** A character dragged from the Codex (or a folder window) onto a card gets that tree. */
    _acceptCharacters() {
      const over = (card) => { for (const c of this.element.querySelectorAll(".bxf-trees__card.is-over")) if (c !== card) c.classList.remove("is-over"); card?.classList.add("is-over"); };
      this.element.addEventListener("dragover", (e) => { const card = e.target.closest(".bxf-trees__card"); if (card) e.preventDefault(); over(card); });
      this.element.addEventListener("dragleave", (e) => { if (!this.element.contains(e.relatedTarget)) over(null); });
      this.element.addEventListener("drop", async (e) => {
        const card = e.target.closest(".bxf-trees__card");
        over(null);
        let data;
        try { data = JSON.parse(e.dataTransfer.getData("text/plain")); } catch { return; }
        if (!card || data?.type !== "Actor") return;
        e.preventDefault();
        const id = card.dataset.tree;
        const actor = await env.foundry.utils.fromUuid(data.uuid);
        // Only a character of this world can have a tree (not one still in a compendium, nor a token's own copy).
        if (actor?.type !== "character" || env.game.actors.get(actor.id) !== actor) return notices.warn(L("BUXA.TreeTab.OnlyCharacters"));
        await add(id, actor.id);
      });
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
  // One draw for a burst of changes (a fight changes characters many times a second).
  let soon = null;
  const redraw = () => { clearTimeout(soon); soon = setTimeout(() => { const app = env.ui?.skilltrees; if (app?.rendered) app.render(); }, 60); };
  for (const h of ["createJournalEntry", "updateJournalEntry", "deleteJournalEntry"]) env.Hooks.on(h, (doc) => { if (doc.getFlag?.(MODULE_ID, "tree") !== undefined || h === "deleteJournalEntry") redraw(); });
  env.Hooks.on("updateActor", redraw);
}
