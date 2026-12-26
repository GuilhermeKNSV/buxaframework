import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { openPicker } from "../base/doc-picker.mjs";
import { readEconomy, economyEdit, MONEY_MODES, ECON_LIMITS } from "../../core/economy/economy.mjs";
import { economyView } from "../../core/economy/economy-view.mjs";

/**
 * Buxa settings → Economy (board 98, expanded by board 100; reworked 2026-12-16): the world's money is numbers, coin
 * items or both. Each currency is a card (picture, name, colour glow, in use); currencies of one exchange group stand
 * in a chain joined by "1 Gold = 50 Silver" links, each with its worth in the group's base; a coin item is picked with
 * the item picker. Saved on change. Name, colour, value and on/off update the window in place (so their transitions
 * show); changes to the layout (group, coin item, order, add, remove) draw it again, keeping the scroll.
 * deps: { env }
 */
const MODE_ICONS = { numbers: "fa-solid fa-hashtag", items: "fa-solid fa-coins", both: "fa-solid fa-scale-balanced" };
const LIVE = new Set(["name", "color", "per", "rate", "active"]);

export function createEconomyClass({ api }, BuxaAppMixin, { env }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const get = () => readEconomy(env.game.settings.get(MODULE_ID, "economy"));
  const write = (econ) => env.game.settings.set(MODULE_ID, "economy", { ...econ, schemaVersion: 2 });
  const worthText = (n, base) => F("BUXA.Econ.Worth", { n: Number(n).toLocaleString(), base });
  const itemView = (uuid) => {
    if (!uuid) return null;
    let d;
    try { d = env.foundry.utils.fromUuidSync(uuid); } catch { d = null; }
    return d ? { name: d.name, img: d.img ?? "" } : { name: L("BUXA.Econ.MissingItem"), img: "", gone: true };
  };

  return class BuxaEconomy extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: "bxf-economy",
      classes: ["bxf", "bxf-economy"],
      window: { title: "BUXA.Econ.Title", icon: "fa-solid fa-coins", resizable: true },
      position: { width: 660, height: 680 },
      actions: {
        bxfCurAdd: async function () {
          const next = economyEdit(this.#now(), { kind: "add", name: L("BUXA.Econ.NewCurrency") });
          this.fresh = next.currencies.at(-1)?.id ?? null;
          await this.#save(next);
          await this.render();
          this.element?.querySelector(`[data-card="${this.fresh}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
          this.fresh = null;
        },
        bxfCurRemove: async function (_e, el) {
          el.closest("[data-card]")?.classList.add("is-leaving");
          await new Promise((r) => env.setTimeout(r, 180));
          await this.#save(economyEdit(this.#now(), { kind: "remove", id: el.dataset.id }));
          return this.render();
        },
        bxfCurMove: async function (_e, el) {
          const by = Number(el.dataset.by);
          if (!by) return;
          await this.#save(economyEdit(this.#now(), { kind: "move", id: el.dataset.id, by }));
          this.fresh = el.dataset.id;
          await this.render();
          this.fresh = null;
        },
        bxfCurMode: async function (_e, el) {
          for (const b of this.element.querySelectorAll("[data-action=bxfCurMode]")) { const on = b === el; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); }
          await this.#save(economyEdit(this.#now(), { kind: "mode", value: el.dataset.value }));
        },
        bxfCurImg: async function (_e, el) {
          const src = await pickImage({ type: "image" });
          if (!src) return;
          await this.#save(economyEdit(this.#now(), { kind: "set", id: el.dataset.id, patch: { img: src } }));
          this.render();
        },
        bxfCurItem: async function (_e, el) {
          const pick = (await openPicker({ tab: "items" }, env))?.[0];
          if (!pick?.uuid) return;
          // Owner 2026-12-16: the currency takes the coin item's picture.
          let img = pick.doc?.img ?? "";
          if (!img) { try { img = env.foundry.utils.fromUuidSync(pick.uuid)?.img ?? ""; } catch { img = ""; } }
          await this.#save(economyEdit(this.#now(), { kind: "set", id: el.dataset.id, patch: { item: pick.uuid, ...(img ? { img } : {}) } }));
          this.render();
        },
        bxfCurItemClear: async function (_e, el) {
          await this.#save(economyEdit(this.#now(), { kind: "set", id: el.dataset.id, patch: { item: "" } }));
          this.render();
        }
      }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/gives/economy.hbs`, scrollable: [".bxf-econ__list"] } };

    fresh = null;
    #econ = null;
    #queue = Promise.resolve();
    /**
     * The economy as this window has it: every change starts from the last change made here, not from the setting
     * (a quick second change read the setting before the first one was saved and undid it).
     */
    #now() { return this.#pending && this.#econ ? this.#econ : (this.#econ = get()); }
    #pending = 0;
    /** Saves in order (a quick second change never lands before the first). Once all are saved, the setting is read again. */
    #save(econ) {
      this.#econ = econ;
      this.#pending++;
      this.#queue = this.#queue.then(() => write(econ)).catch((err) => env.console?.error?.("Buxa | economy save failed", err)).finally(() => { this.#pending--; });
      return this.#queue;
    }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const econ = this.#now();
      const blocks = economyView(econ).map((b) => ({
        group: b.group, count: b.count,
        cards: b.cards.map((x) => ({
          ...x.currency, isBase: x.isBase, prev: x.prev, up: x.up, down: x.down, fresh: x.currency.id === this.fresh,
          worth: x.worth ? worthText(x.worth, b.base.name) : "", itemView: itemView(x.currency.item)
        }))
      }));
      return { ...context, blocks, groups: [...new Set(econ.currencies.map((c) => c.group).filter(Boolean))],
        empty: !blocks.length, full: econ.currencies.length >= ECON_LIMITS.currencies,
        modes: MONEY_MODES.map((m) => ({ value: m, label: L(`BUXA.Econ.Mode.${m}`), icon: MODE_ICONS[m], on: m === econ.mode })) };
    }

    /** Name, colour, values and on/off change what is on screen now, without drawing the window again. */
    #paint(econ) {
      const root = this.element;
      for (const c of econ.currencies) {
        const card = root.querySelector(`[data-card="${c.id}"]`);
        if (card) { card.style.setProperty("--c", c.color); card.classList.toggle("is-off", !c.active); }
        for (const el of root.querySelectorAll(`[data-name-of="${c.id}"]`)) el.textContent = c.name;
      }
      for (const b of economyView(econ)) for (const x of b.cards) {
        const el = x.worth ? root.querySelector(`[data-worth="${x.currency.id}"]`) : null;
        if (!el) continue;
        const text = worthText(x.worth, b.base.name);
        if (el.textContent === text) continue;
        el.textContent = text;
        el.classList.remove("is-bump");
        void el.offsetWidth;
        el.classList.add("is-bump");
      }
    }

    /** The economy with one field of one card changed (null for a number box left empty). */
    #edit(box) {
      const field = box.dataset.field;
      const v = box.type === "checkbox" ? box.checked : ["per", "rate"].includes(field) ? Math.floor(Number(box.value)) : box.value;
      if (["per", "rate"].includes(field) && (!Number.isFinite(v) || box.value === "")) return null;
      return economyEdit(this.#now(), { kind: "set", id: box.dataset.cur, patch: { [field]: v } });
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.bxfScope.listen(this.element, "input", (e) => {
        const box = e.target.closest?.("[data-cur]");
        if (!box || !LIVE.has(box.dataset.field) || box.type === "checkbox") return;
        const next = this.#edit(box);
        if (next) this.#paint(next);
      });
      this.bxfScope.listen(this.element, "change", async (e) => {
        const rename = e.target.closest?.("[data-group-rename]");
        if (rename) {
          const from = rename.dataset.groupRename;
          const to = rename.value.trim().slice(0, 30);
          if (!to || to === from) { rename.value = from; return; }
          let econ = this.#now();
          for (const c of econ.currencies.filter((x) => x.group === from)) econ = economyEdit(econ, { kind: "set", id: c.id, patch: { group: to } });
          await this.#save(econ);
          this.render();
          return;
        }
        const box = e.target.closest?.("[data-cur]");
        if (!box) return;
        const next = this.#edit(box);
        if (!next) return;
        const live = LIVE.has(box.dataset.field);
        if (live) this.#paint(next);
        await this.#save(next);
        if (!live) this.render();
      });
    }
  };
}
