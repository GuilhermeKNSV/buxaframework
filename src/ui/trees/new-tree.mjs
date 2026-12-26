import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { SHAPES_NEW, starterTree } from "../../core/trees/starters.mjs";
import { shapeCards, shapeSvg } from "./shape-svg.mjs";

/**
 * New skill tree (board 134): its name, one of six shapes drawn as it will come out, and the shape's own numbers.
 * Enter or a double-click on a shape makes it and opens the tree window; Import reads a tree file instead.
 * deps: { env, trees, open: { editor(id), importNew() } }
 */
export function createNewTreeClass({ ApplicationV2, HandlebarsApplicationMixin }, BuxaAppMixin, { env, trees, open }) {
  const L = (k) => env.game.i18n.localize(k);

  return class NewTree extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: "bxf-new-tree",
      classes: ["bxf", "bxf-new-tree"],
      window: { title: "BUXA.TreeNew.Title", icon: "fa-solid fa-diagram-project" },
      position: { width: 620, height: "auto" }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/trees/new.hbs` } };

    static open(kind = "class") {
      const app = env.foundry.applications.instances.get("bxf-new-tree") ?? new NewTree();
      app.kind = Object.hasOwn(SHAPES_NEW, kind) ? kind : "class";
      return app.render({ force: true }).then(() => app.bringToFront());
    }

    kind = "class";
    name = "";
    counts = {};
    busy = false;

    async _prepareContext() {
      const asks = Object.entries(SHAPES_NEW[this.kind]).map(([id, [min, max, start]]) => ({ id, min, max, value: this.counts[this.kind]?.[id] ?? start, label: L(`BUXA.TreeNew.${this.kind === "tiers" ? `Tiers.${id}` : this.kind === "web" ? `Web.${id}` : id === "nodes" && !SHAPES_NEW[this.kind].branches ? "Ladder.nodes" : id}`) }));
      return { name: this.name, shapes: shapeCards(L, this.kind, this.counts), asks };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const root = this.element;
      root.addEventListener("click", (e) => {
        const b = e.target.closest("[data-tn]");
        if (!b) return;
        if (b.dataset.tn === "shape") this.pick(b.dataset.kind);
        if (b.dataset.tn === "create") this.create();
        if (b.dataset.tn === "import") { this.close(); open.importNew(); }
      });
      root.addEventListener("dblclick", (e) => { if (e.target.closest('[data-tn="shape"]')) this.create(); });
      root.addEventListener("input", (e) => {
        if (e.target.matches("[data-tn-name]")) this.name = e.target.value;
        if (!e.target.dataset.tnAsk) return;
        this.counts[this.kind] = { ...this.counts[this.kind], [e.target.dataset.tnAsk]: Math.round(Number(e.target.value)) };
        const art = root.querySelector(`[data-kind="${this.kind}"] [data-tn-art]`);
        if (art) art.innerHTML = shapeSvg(this.kind, this.counts[this.kind]);
      });
      root.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input")) { e.preventDefault(); this.create(); } });
      root.querySelector("[data-tn-name]")?.focus();
    }

    pick(kind) {
      if (kind === this.kind || !Object.hasOwn(SHAPES_NEW, kind)) return;
      this.kind = kind;
      // Redrawn in place, so a double-click still lands on the same card.
      this._prepareContext().then(({ asks }) => {
        for (const el of this.element.querySelectorAll('[data-tn="shape"]')) { const on = el.dataset.kind === kind; el.classList.toggle("is-on", on); el.setAttribute("aria-pressed", String(on)); }
        const box = this.element.querySelector("[data-tn-asks]");
        if (box) box.replaceChildren(...asks.map((a) => {
          const doc = box.ownerDocument;
          const label = doc.createElement("label");
          const span = doc.createElement("span");
          span.textContent = a.label;
          const input = doc.createElement("input");
          Object.assign(input, { type: "number", min: a.min, max: a.max, value: a.value });
          input.dataset.tnAsk = a.id;
          label.append(span, input);
          return label;
        }));
      });
    }

    async create() {
      if (this.busy) return;
      this.busy = true;
      try {
        const name = this.name.trim() || L("BUXA.TreeNew.Title");
        const r = await trees.create(name);
        if (!r.ok) return;
        if (this.kind !== "blank") await trees.edit(r.id, () => starterTree(this.kind, name, () => env.foundry.utils.randomID(12), this.counts[this.kind]), "tree-starter");
        await this.close();
        open.editor(r.id);
      } finally { this.busy = false; }
    }
  };
}
