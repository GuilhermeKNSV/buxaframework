import { TEMPLATE_ROOT, MODULE_ID } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { holdItem } from "../base/held-items.mjs";
import { rarityColorVar, cleanRarity } from "../../core/rarity.mjs";

/**
 * Corpse window (M10-3, board 37; combat-death R20–R22, R34). One per dead NPC token, beside it. Clicking an item
 * asks the GM to give it to your character (exactly once); the window follows the corpse as anyone takes from it.
 *
 * deps: { env, kill: { corpse(token), take(payload) }, myActor() }
 */
export function createCorpseWindows({ api }, BuxaAppMixin, { env, kill, myActor }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const instance = (id) => env.foundry.applications.instances.get(id);
  const why = (code) => { const k = `BUXA.Corpse.Why.${code}`; return env.game.i18n.has?.(k) ? L(k) : code; };
  const rarityOf = (item) => { const r = item?.flags?.[MODULE_ID]?.item?.rarity; return cleanRarity(r, "common"); };

  class CorpseWindow extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-corpse-win"],
      window: { resizable: false, minimizable: false },
      position: { width: "auto", height: "auto" }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/combat/corpse.hbs` } };

    #busy = new Set();
    constructor(token, options = {}) {
      super({ id: `bxf-corpse-${token.id}`, ...options });
      this.sceneId = token.parent?.id;
      this.tokenId = token.id;
    }
    get token() { return env.game.scenes.get(this.sceneId)?.tokens.get(this.tokenId) ?? null; }
    get title() { return F("BUXA.Corpse.Title", { name: this.token?.name ?? "" }); }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const token = this.token;
      const items = token ? kill.corpse(token) : [];
      return {
        ...context,
        title: this.title,
        hint: L("BUXA.Corpse.Hint"),
        empty: L("BUXA.Corpse.Empty"),
        items: items.map((c) => ({
          receipt: c.receipt, img: c.item.img, qty: c.qty > 1 ? c.qty : null, color: rarityColorVar(rarityOf(c.item)),
          label: c.qty > 1 ? `${c.item.name} ×${c.qty}` : c.item.name, busy: this.#busy.has(c.receipt)
        }))
      };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.bxfScope.listen(this.element, "click", (e) => {
        const b = e.target.closest("[data-receipt]");
        if (b) this.#take(b.dataset.receipt);
      });
      // Dragged out: onto a sheet, a name, a token, a bag or the ground.
      this.bxfScope.listen(this.element, "dragstart", (e) => {
        const b = e.target.closest?.("[data-receipt]");
        if (!b) return;
        e.dataTransfer.setData("text/plain", JSON.stringify({ type: "BuxaHeld" }));
        e.dataTransfer.effectAllowed = "all";
        const img = b.querySelector("img");
        if (img) e.dataTransfer.setDragImage(img, img.clientWidth / 2, img.clientHeight / 2);
        holdItem({ max: 1, inside: this.element, take: (actor) => this.#take(b.dataset.receipt, actor) });
      });
    }

    async #take(receipt, actor = myActor()) {
      if (this.#busy.has(receipt)) return null;
      if (!actor || actor === this.token?.actor) { notices.warn(why("no-character")); return null; }
      this.#busy.add(receipt);
      this.render();
      const res = await kill.take({ sceneId: this.sceneId, tokenId: this.tokenId, receipt, actorUuid: actor.uuid });
      this.#busy.delete(receipt);
      if (res.ok) notices.info(F("BUXA.Corpse.Took", { name: res.name, qty: res.quantity, actor: res.actorName }));
      else notices.warn(why(res.reason));
      if (this.rendered) this.render();
      return res;
    }
  }

  /** Opens (or brings forward) the corpse window of a token, beside it on screen. */
  async function open(token, at = null) {
    const app = instance(`bxf-corpse-${token.id}`) ?? new CorpseWindow(token, at ? { position: { left: Math.round(at.x), top: Math.round(at.y) } } : {});
    await app.render({ force: true });
    app.bringToFront?.();
    return app;
  }

  /** R22: a change to the corpse redraws its window for everyone; a scene change closes them. */
  function start() {
    env.Hooks.on("updateToken", (doc, changes) => {
      if (changes?.flags?.[MODULE_ID]?.kill === undefined) return;
      const app = instance(`bxf-corpse-${doc.id}`);
      if (app?.rendered) app.render();
    });
    env.Hooks.on("deleteToken", (doc) => instance(`bxf-corpse-${doc.id}`)?.close());
    env.Hooks.on("canvasTearDown", () => {
      for (const app of env.foundry.applications.instances.values()) if (app instanceof CorpseWindow) app.close();
    });
  }

  return { open, start };
}
