import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { onEscape } from "../base/escape-stack.mjs";

/**
 * Two buttons instead of Foundry's column of groups (docs/MAPS_INDEX_AND_ATLAS_PLAN.md): the token tools, and one that opens the
 * list of all other groups, also those other modules add. Groups, tools, hooks and shortcuts stay Foundry's.
 * Verified V14: SceneControls (client/applications/ui/scene-controls.mjs); activate() draws only the tools again and marks
 * `button.layer[data-control]`, so the second button is brought in line after it.
 */
const MAIN = "tokens";
export function createToolButtonsClass(Base, { env }) {
  const doc = env.document;
  return class BuxaSceneControls extends Base {
    static DEFAULT_OPTIONS = { classes: ["bxf", "bxf-tools"] };
    static PARTS = { layers: { id: "layers", template: `${TEMPLATE_ROOT}/ui/tool-groups.hbs` }, tools: { id: "tools", template: "templates/ui/scene-controls-tools.hbs" } };

    #shut = null;

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      return { ...context, main: context.controls.find((c) => c.name === MAIN) ?? null, others: context.controls.filter((c) => c.name !== MAIN).map((c) => ({ ...c, short: env.game.i18n.localize(c.title).replace(/ (controls|tools)$/i, "") })) };
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      const more = this.element.querySelector("[data-bxf-more]");
      if (more && !more.dataset.ready) {
        more.dataset.ready = "1";
        this.#shut?.();
        more.addEventListener("click", () => (this.#shut ? this.#shut() : this.#openList()));
        this.element.querySelector(".bxf-tools__list").addEventListener("click", (e) => { if (e.target.closest("[data-control]")) this.#shut?.(); });
      }
      this.#sync();
    }

    async activate(options) {
      await super.activate(options);
      this.#sync();
    }

    /** The second button wears the group that is open. */
    #sync() {
      const more = this.element?.querySelector("[data-bxf-more]"), now = this.control;
      if (!more) return;
      const other = now && now.name !== MAIN;
      more.setAttribute("aria-pressed", String(Boolean(other)));
      more.querySelector("i").className = other ? now.icon : "fa-solid fa-toolbox";
      more.setAttribute("aria-label", env.game.i18n.localize(other ? now.title : "BUXA.Tools.All"));
    }

    #openList() {
      const list = this.element.querySelector(".bxf-tools__list"), more = this.element.querySelector("[data-bxf-more]");
      const away = (e) => { if (!list.contains(e.target) && !more.contains(e.target)) this.#shut?.(); };
      const off = onEscape(() => { this.#shut?.(); return true; });
      this.#shut = () => {
        this.#shut = null;
        list.hidden = true;
        more.setAttribute("aria-expanded", "false");
        this.element.classList.remove("is-open");
        doc.removeEventListener("pointerdown", away, true);
        off();
      };
      list.hidden = false;
      more.setAttribute("aria-expanded", "true");
      this.element.classList.add("is-open");
      doc.addEventListener("pointerdown", away, true);
    }

    /** Foundry counts one more column for the groups; here they stand on top of the tools. */
    setPosition(position) {
      const out = super.setPosition(position), left = doc.getElementById("ui-left");
      const n = Number(left?.style.getPropertyValue("--control-columns"));
      if (n) left.style.setProperty("--control-columns", String(Math.max(1, n - 1)));
      return out;
    }
  };
}
