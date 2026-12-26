import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { readCategories, addCategory, editCategory, removeCategory } from "../../core/categories/categories.mjs";

/**
 * Buxa settings → Categories (board 95 A): the world's list. Rename and recolour in place (saved on change), remove
 * one (items keep the tag; it is ignored until a category with that id exists again), add one.
 * deps: { env }
 */
export function createCategoriesClass({ api }, BuxaAppMixin, { env }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const get = () => readCategories(env.game.settings.get(MODULE_ID, "categories"));
  const save = (next) => env.game.settings.set(MODULE_ID, "categories", next);

  return class BuxaCategories extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: "bxf-categories",
      classes: ["bxf", "bxf-categories"],
      window: { title: "BUXA.Cat.Title", icon: "fa-solid fa-tags", resizable: true },
      position: { width: 480, height: 520 },
      actions: {
        bxfCatRemove: async function (_e, el) {
          const name = get().list.find((c) => c.id === el.dataset.id)?.name ?? "";
          const ok = await env.foundry.applications.api.DialogV2.confirm({ classes: ["bxf", "bxf-dialog"], window: { title: L("BUXA.Cat.Remove") }, content: `<p>${env.foundry.utils.escapeHTML(env.game.i18n.format("BUXA.Cat.RemoveAsk", { name }))}</p>` });
          if (!ok) return undefined;
          await save(removeCategory(get(), el.dataset.id));
          return this.render();
        }
      }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/gives/categories.hbs` } };

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const list = get().list;
      return { ...context, list, empty: !list.length };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.bxfScope.listen(this.element, "change", async (e) => {
        const row = e.target.closest?.("[data-cat-id]");
        if (!row) return;
        const id = row.dataset.catId;
        const field = e.target.dataset.catField;
        if (field === "name" || field === "color") { await save(editCategory(get(), id, { [field]: e.target.value })); this.render(); }
      });
      this.bxfScope.listen(this.element, "keydown", async (e) => {
        const box = e.target.closest?.("[data-cat-new]");
        if (!box || e.key !== "Enter") return;
        e.preventDefault();
        const res = addCategory(get(), box.value);
        if (res.error) return notices.warn(L(`BUXA.Cat.Why.${res.error}`));
        await save(res.setting);
        this.render();
      });
    }
  };
}
