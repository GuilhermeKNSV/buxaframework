import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { readEconomy, economyEdit, groupOf, MONEY_MODES, ECON_LIMITS } from "../../core/economy/economy.mjs";

/**
 * Buxa settings → Economy (board 98, expanded by board 100): the world's money is numbers, coin items or both;
 * each currency has a name, picture, colour, an exchange group (or none), how many of the previous one in its group
 * make one, an optional coin item with "Turn item into number" and its rate, and whether it is in use. Saved on change.
 * deps: { env }
 */
export function createEconomyClass({ api }, BuxaAppMixin, { env }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const get = () => readEconomy(env.game.settings.get(MODULE_ID, "economy"));
  const save = (econ) => env.game.settings.set(MODULE_ID, "economy", { ...econ, schemaVersion: 2 });

  return class BuxaEconomy extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: "bxf-economy",
      classes: ["bxf", "bxf-economy"],
      window: { title: "BUXA.Econ.Title", icon: "fa-solid fa-coins", resizable: true },
      position: { width: 640, height: 620 },
      actions: {
        bxfCurAdd: async function () { await save(economyEdit(get(), { kind: "add", name: L("BUXA.Econ.NewCurrency") })); return this.render(); },
        bxfCurRemove: async function (_e, el) { await save(economyEdit(get(), { kind: "remove", id: el.dataset.id })); return this.render(); },
        bxfCurMove: async function (_e, el) { await save(economyEdit(get(), { kind: "move", id: el.dataset.id, by: Number(el.dataset.by) })); return this.render(); },
        bxfCurMode: async function (_e, el) { await save(economyEdit(get(), { kind: "mode", value: el.dataset.value })); return this.render(); },
        bxfCurImg: function (_e, el) {
          const FP = env.foundry.applications.apps.FilePicker.implementation;
          return new FP({ type: "image", callback: async (src) => { await save(economyEdit(get(), { kind: "set", id: el.dataset.id, patch: { img: src } })); this.render(); } }).render(true);
        }
      }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/gives/economy.hbs` } };

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const econ = get();
      const items = (env.game.items?.contents ?? []).filter((i) => i.flags?.[MODULE_ID]?.item).map((i) => ({ uuid: i.uuid, name: i.name })).sort((a, b) => a.name.localeCompare(b.name));
      const groups = [...new Set(econ.currencies.map((c) => c.group).filter(Boolean))];
      const rows = econ.currencies.map((c) => {
        const g = groupOf(econ, c.id);
        const i = g.list.indexOf(c);
        const prev = i > 0 ? g.list[i - 1] : null;
        return {
          ...c, first: !c.group || i === 0, prevName: prev?.name ?? "",
          worth: c.group && i > 1 ? F("BUXA.Econ.Worth", { n: g.values[i], base: g.list[0].name }) : "",
          items: [{ uuid: "", name: L("BUXA.Econ.NoItem"), on: !c.item }, ...items.map((x) => ({ ...x, on: x.uuid === c.item }))]
        };
      });
      return { ...context, rows, groups, empty: !rows.length, full: rows.length >= ECON_LIMITS.currencies,
        modes: MONEY_MODES.map((m) => ({ value: m, label: L(`BUXA.Econ.Mode.${m}`), on: m === econ.mode })) };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.bxfScope.listen(this.element, "change", async (e) => {
        const box = e.target.closest?.("[data-cur]");
        if (!box) return;
        const field = box.dataset.field;
        const v = box.type === "checkbox" ? box.checked : ["per", "rate"].includes(field) ? Math.floor(Number(box.value)) : box.value;
        await save(economyEdit(get(), { kind: "set", id: box.dataset.cur, patch: { [field]: v } }));
        this.render();
      });
    }
  };
}
