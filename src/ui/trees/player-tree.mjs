import { TEMPLATE_ROOT } from "../../data/module.mjs";

/**
 * A character's skill trees in a window of their own (board 134): the same tree as the sheet's tab, with room.
 * It is a "sheet" to ui/trees/sheet-trees: an element, an actor, a render.
 * deps: { env, tab() → the sheet-trees instance, trees }
 */
export function createPlayerTreeClass({ ApplicationV2, HandlebarsApplicationMixin }, BuxaAppMixin, { env, tab, trees }) {
  return class PlayerTree extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-player-tree"],
      window: { icon: "fa-solid fa-diagram-project", resizable: true },
      position: { width: 1080, height: 760 }
    };
    static PARTS = { trees: { template: `${TEMPLATE_ROOT}/actor/trees.hbs` } };

    static open(actor, treeId = null) {
      const id = `bxf-player-tree-${actor.uuid.replaceAll(".", "-")}`;
      const app = env.foundry.applications.instances.get(id) ?? new PlayerTree({ id, actorUuid: actor.uuid });
      if (treeId) tab().select(app, treeId);
      if (app.minimized) app.maximize();
      return app.render({ force: true }).then(() => app.bringToFront());
    }

    bxfTreeWindow = true;
    get actor() { return env.foundry.utils.fromUuidSync(this.options.actorUuid); }
    get title() {
      const t = trees.get(tab().treeOf(this));
      return [this.actor?.name, t?.tree.name].filter(Boolean).join(" · ");
    }

    async _prepareContext() { return { tt: this.actor ? tab().context(this.actor, this) : null }; }
    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      // Drawn again when the character changes, closed with it.
      if (this.actor) this.actor.apps[this.id] = this;
      tab().wire(this);
    }
    async _onRender(context, options) {
      await super._onRender(context, options);
      const title = this.window.title;
      if (title) title.textContent = this.title;
      tab().afterRender(this);
    }
    async _onClose(options) {
      if (this.actor) delete this.actor.apps[this.id];
      tab().close(this);
      return super._onClose(options);
    }
  };
}
