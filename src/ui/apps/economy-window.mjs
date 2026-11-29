import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { readEconomy, coinValues, ECON_LIMITS } from "../../core/economy/economy.mjs";

/**
 * Buxa settings → Economy (board 98): the coin ladder, smallest first. Each coin is one of the world's items;
 * each row says how many of the coin above it make one. Saved on every change.
 * deps: { env }
 */
export function createEconomyClass({ api }, BuxaAppMixin, { env }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const F = (k, d) => env.game.i18n.format(k, d);
  const get = () => readEconomy(env.game.settings.get(MODULE_ID, "economy"));
  const save = (coins) => env.game.settings.set(MODULE_ID, "economy", { schemaVersion: 1, coins });

  return class BuxaEconomy extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: "bxf-economy",
      classes: ["bxf", "bxf-economy"],
      window: { title: "BUXA.Econ.Title", icon: "fa-solid fa-coins", resizable: true },
      position: { width: 460, height: 520 },
      actions: {
        bxfCoinRemove: async function (_e, el) { await save(get().coins.filter((c) => c.uuid !== el.dataset.uuid)); return this.render(); }
      }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/gives/economy.hbs` } };

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const econ = get();
      const values = coinValues(econ);
      const used = new Set(econ.coins.map((c) => c.uuid));
      const rows = econ.coins.map((c, i) => ({ ...c, base: i === 0, below: i > 0 ? econ.coins[i - 1].name : "", worth: i > 1 ? F("BUXA.Econ.Worth", { n: values[i], base: econ.coins[0].name }) : "" }));
      const choices = (env.game.items?.contents ?? []).filter((i) => i.flags?.[MODULE_ID]?.item && !used.has(i.uuid)).map((i) => ({ uuid: i.uuid, name: i.name })).sort((a, b) => a.name.localeCompare(b.name));
      return { ...context, rows, choices, empty: !rows.length, full: rows.length >= ECON_LIMITS.coins };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.bxfScope.listen(this.element, "change", async (e) => {
        const per = e.target.closest?.("[data-coin-per]");
        if (per) {
          const n = Math.floor(Number(per.value));
          await save(get().coins.map((c) => (c.uuid === per.dataset.coinPer ? { ...c, per: n } : c)));
          return this.render();
        }
        const add = e.target.closest?.("[data-coin-add]");
        if (add?.value) {
          const item = env.foundry.utils.fromUuidSync(add.value);
          if (item) await save([...get().coins, { uuid: item.uuid, name: item.name, img: item.img, per: 10 }]);
          return this.render();
        }
        return undefined;
      });
    }
  };
}
