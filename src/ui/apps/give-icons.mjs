import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { catalog, invalidateGives } from "../base/gives.mjs";
import { giveIconsView, withIcon, withColor } from "./give-icons-context.mjs";

/**
 * Buxa settings → Icons (board 65 C, owner 2026-11-21): a picture and a colour for every attribute, proficiency,
 * resource and combat stat. Click a tile: the image library (PNG, WEBP, SVG…); right-click: back to the built-in symbol.
 * Attributes, proficiencies and resources keep their picture in the progression settings (the same field the
 * player sheet uses); the combat stats in the "giveIcons" setting. Each choice saves at once.
 * deps: { env, registry }
 */
export function createGiveIconsClass({ api }, BuxaAppMixin, { env, registry }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);

  return class BuxaGiveIcons extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: "bxf-give-icons",
      classes: ["bxf", "bxf-give-icons"],
      window: { title: "BUXA.Gives.Icons.Title", icon: "fa-solid fa-icons", resizable: true },
      position: { width: 860, height: 560 },
      actions: {
        bxfIconGroup: function (_e, el) { this.group = el.dataset.group; return this.render(); },
        bxfIconPick: function (_e, el) { return this.#pick(el.dataset.key); },
        bxfIconsReset: function () { return this.#resetGroup(); }
      }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/gives/icons.hbs` } };

    group = "attributes";

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      // Categories have no icon of their own (their colour lives in the categories list).
      return { ...context, ...giveIconsView({ ...catalog(), groups: catalog().groups.filter((g) => g.id !== "categories") }, this.group, L) };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.bxfScope.listen(this.element, "contextmenu", (e) => {
        const t = e.target.closest?.("[data-key]");
        if (!t) return;
        e.preventDefault();
        this.#save(t.dataset.key, "");
      });
      // Owner 2026-11-27: each thing's colour (names on item cards, "+ DEX", skill tree text), saved on change.
      this.bxfScope.listen(this.element, "change", (e) => {
        const c = e.target.closest?.("[data-color-key]");
        if (c) this.#saveColor(c.dataset.colorKey, c.value);
      });
    }

    async #pick(key) {
      const e = catalog().groups.flatMap((g) => g.entries).find((x) => x.key === key);
      const path = await pickImage({ current: e?.own ? e.icon : "", type: "image", allowNone: true, title: e?.label });
      if (path === null || path === undefined) return;
      await this.#save(key, String(path));
    }

    async #resetGroup() {
      const g = catalog().groups.find((x) => x.id === this.group);
      for (const key of new Set((g?.entries ?? []).filter((e) => e.own).map((e) => e.key))) await this.#save(key, "", false);
      this.render();
    }

    async #saveColor(key, hex) {
      if (!env.game.user.isGM) return;
      const before = { prog: registry.get("progression"), icons: registry.get("giveIcons") };
      const next = withColor(before, key, hex);
      const res = next.prog !== before.prog ? await registry.set("progression", next.prog) : next.icons !== before.icons ? await registry.set("giveIcons", next.icons) : { ok: true };
      if (!res?.ok) return notices.error(L("BUXA.Gives.Icons.Failed"));
      invalidateGives();
      this.render();
    }

    async #save(key, path, redraw = true) {
      if (!env.game.user.isGM) return;
      const before = { prog: registry.get("progression"), icons: registry.get("giveIcons") };
      const next = withIcon(before, key, path);
      const res = next.prog !== before.prog ? await registry.set("progression", next.prog) : next.icons !== before.icons ? await registry.set("giveIcons", next.icons) : { ok: true };
      if (!res?.ok) return notices.error(L("BUXA.Gives.Icons.Failed"));
      invalidateGives();
      if (redraw) this.render();
    }
  };
}
