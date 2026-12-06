import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { historyLine } from "./tree-history.mjs";

/**
 * The GM's overview of one tree (board 60 D): a table of nodes × characters with each rank. Click a cell to give a
 * rank, right-click to take one back (with its rewards, whatever the path or points say). Under it: points left per
 * character, Give points (the Assign window), Reset tree, and the history of the tree, newest first.
 * Rows: every node someone learned, plus the nodes matching the search. Shared trees: one "Party" column.
 * deps: { env, trees (services/trees), openAssign(id) }
 */
export function createTreeOverviewClass({ api }, BuxaAppMixin, { env, trees, openAssign = () => {} }) {
  const { ApplicationV2, HandlebarsApplicationMixin } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const ROWS = 200;

  class TreeOverview extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-tree-overview"],
      window: { icon: "fa-solid fa-table-cells", resizable: true },
      position: { width: 640, height: 600 }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/trees/overview.hbs`, scrollable: [".bxf-to__scroll"] } };

    static open(treeId) {
      const id = `bxf-tree-overview-${treeId}`;
      const found = env.foundry.applications.instances.get(id);
      return (found ?? new TreeOverview({ id, treeId })).render({ force: true });
    }

    query = "";

    get title() { return F("BUXA.TreeOverview.Title", { name: trees.get(this.options.treeId)?.tree.name ?? "" }); }

    /** The characters of the tree (assigned or unlocked). */
    #people() {
      const t = trees.get(this.options.treeId);
      return t ? [...env.game.actors].filter((a) => trees.isMember(t, a)) : [];
    }

    async _prepareContext() {
      const t = trees.get(this.options.treeId);
      if (!t) return { gone: true };
      const shared = t.tree.progress === "shared";
      const people = this.#people();
      const cols = shared ? (people.length ? [{ id: people[0].id, name: L("BUXA.TreeOverview.Party"), img: t.tree.img, actor: people[0] }] : []) : people.map((a) => ({ id: a.id, name: a.name, img: a.img, actor: a }));
      const views = cols.map((c) => trees.view(t.id, c.actor));
      const q = this.query.trim().toLowerCase();
      const learned = new Set(views.flatMap((v) => Object.keys(v?.prog.ranks ?? {})));
      const nodes = Object.values(t.tree.nodes).filter((n) => learned.has(n.id) || (q && (n.label || "").toLowerCase().includes(q)))
        .sort((a, b) => (a.label || a.id).localeCompare(b.label || b.id)).slice(0, ROWS);
      const rows = nodes.map((n) => ({
        id: n.id, name: n.label || L("BUXA.TreeNode.Unnamed"), img: n.img,
        cells: cols.map((c, i) => { const r = views[i]?.prog.ranks[n.id] ?? 0; return { actor: c.id, rank: r, max: n.ranks.length, text: r ? `${r}/${n.ranks.length}` : "—", full: r >= n.ranks.length }; })
      }));
      const names = new Map([...env.game.actors].map((a) => [a.id, a.name]));
      const history = trees.historyOf(t.id).slice(0, 40).map((e) => historyLine(e, {
        format: F, actorName: (id) => names.get(id) ?? (id === "gm" ? "GM" : null), nodeName: (id) => t.tree.nodes[id]?.label || L("BUXA.TreeNode.Unnamed"),
        curName: (id) => t.tree.currencies.find((c) => c.id === id)?.name, time: (ms) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      }));
      return {
        cols: cols.map((c, i) => ({ id: c.id, name: c.name, img: c.img, left: views[i]?.points.left ?? 0 })),
        rows, empty: !rows.length, none: !cols.length, query: this.query, history, shared
      };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender?.(context, options);
      const root = this.element;
      const id = this.options.treeId;
      const rank = async (cell, give) => {
        let actor = env.game.actors.get(cell.dataset.actor);
        // Shared trees: the rewards of a given rank go to a character of the party (asked).
        if (give && trees.get(id)?.tree.progress === "shared") actor = await this.#who() ?? null;
        if (!actor) return;
        const r = await trees.gmRank(id, actor, cell.closest("[data-node]").dataset.node, give);
        if (r?.ok === false) notices.warn(L(`BUXA.TreeNode.Why.${r.reason}`));
        this.render();
      };
      root.addEventListener("click", async (e) => {
        const cell = e.target.closest("[data-to-cell]");
        if (cell) return rank(cell, true);
        const b = e.target.closest("[data-to]");
        if (!b) return null;
        if (b.dataset.to === "give") return openAssign(id);
        if (b.dataset.to === "reset") return this.#reset();
        return null;
      });
      root.addEventListener("contextmenu", (e) => {
        const cell = e.target.closest("[data-to-cell]");
        if (!cell) return;
        e.preventDefault();
        rank(cell, false);
      });
      root.addEventListener("input", (e) => {
        if (!e.target.matches("[data-to-search]")) return;
        this.query = e.target.value;
        clearTimeout(this.typing);
        this.typing = setTimeout(() => this.render().then(() => { const s = this.element.querySelector("[data-to-search]"); s?.focus(); s?.setSelectionRange(s.value.length, s.value.length); }), 250);
      });
    }

    _onClose(options) {
      clearTimeout(this.typing); // a pending search redraw must not reopen the closed window
      super._onClose?.(options);
    }

    async #who() {
      const people = this.#people();
      if (people.length < 2) return people[0];
      const pick = await env.foundry.applications.api.DialogV2.wait({ window: { title: L("BUXA.TreeOverview.Who") }, classes: ["bxf", "bxf-dialog"], content: `<p>${L("BUXA.TreeOverview.WhoAsk")}</p>`, buttons: people.map((a) => ({ action: a.id, label: a.name })), rejectClose: false }).catch(() => null);
      return pick ? env.game.actors.get(pick) : null;
    }

    async #reset() {
      const t = trees.get(this.options.treeId);
      if (!t) return;
      const people = t.tree.progress === "shared" ? this.#people().slice(0, 1) : this.#people();
      const list = people.filter((a) => Object.keys(trees.progressOf(t, a).ranks).length);
      if (!list.length) return notices.info(L("BUXA.TreeNode.Why.none-learned"));
      const buttons = [...list.map((a) => ({ action: a.id, label: t.tree.progress === "shared" ? L("BUXA.TreeOverview.Party") : a.name })), ...(list.length > 1 ? [{ action: "all", label: L("BUXA.TreeOverview.Everyone") }] : []), { action: "no", label: L("BUXA.Common.Cancel") }];
      const pick = await env.foundry.applications.api.DialogV2.wait({ window: { title: L("BUXA.Tree.ResetTitle") }, classes: ["bxf", "bxf-dialog"], content: `<p>${L("BUXA.TreeOverview.ResetAsk")}</p>`, buttons, rejectClose: false }).catch(() => null);
      if (!pick || pick === "no") return;
      for (const a of pick === "all" ? list : list.filter((x) => x.id === pick)) await trees.reset(t.id, a, { byGM: true });
      this.render();
    }
  }
  return TreeOverview;
}
