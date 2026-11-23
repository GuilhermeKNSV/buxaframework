import { TEMPLATE_ROOT, MODULE_ID } from "../../data/module.mjs";
import { readTableShow } from "../../core/items/roleplay.mjs";
import { notices } from "../base/notices.mjs";
import { fitWindowToPicture, wireZoom, syncZoomBar } from "./picture-view.mjs";

/**
 * "Show to the table" (owner 2026-11-23, with board 73 A): whoever has the item puts its picture on everyone else's
 * screen. Each player gets a picture window and closes it when they want; nothing is written to any document.
 * The message is checked when it arrives (core/items/roleplay readTableShow), from any player.
 */
export function createTableShow({ api }, BuxaAppMixin, { env }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const channel = `module.${MODULE_ID}`;

  class ShownPicture extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-rp-sheet", "bxf-rp-shown"],
      window: { resizable: true },
      position: { width: 600, height: 440 },
      actions: { bxfZoomIn: ShownPicture.#zoomIn, bxfZoomOut: ShownPicture.#zoomOut, bxfZoomFit: ShownPicture.#zoomFit }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/roleplay/picture.hbs` } };

    constructor(show) {
      super({ id: `bxf-rp-shown-${show.id}` });
      this.show = show;
    }
    get title() { return F(this.show.title ? "BUXA.Rp.ShownBy" : "BUXA.Rp.ShownByNoTitle", { name: this.show.by || "?", title: this.show.title }); }

    static #zoomIn() { this.bxfZoomer?.step(1); }
    static #zoomOut() { this.bxfZoomer?.step(-1); }
    static #zoomFit() { this.bxfZoomer?.reset(); }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      return { ...context, src: this.show.src, alt: this.show.title, fit: this.show.fit, zoom: this.show.zoom, hint: L("BUXA.Rp.ZoomHint"), tools: false };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.bxfZoomer = wireZoom(this, this.bxfScope);
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      syncZoomBar(this, this.show.zoom, L);
      this.bxfZoomer?.paint();
      if (options.isFirstRender) fitWindowToPicture(this, "auto");
    }
  }

  function receive(msg) {
    const show = readTableShow(msg);
    if (!show) return;
    env.foundry.applications.instances.get(`bxf-rp-shown-${show.id}`)?.close();
    new ShownPicture(show).render({ force: true });
  }

  return {
    start() {
      env.game.socket.on(channel, (msg) => receive(msg));
    },
    /** Puts the picture on everyone else's screen. The id is the item's, so showing it again replaces the window. */
    show(item, img, title) {
      env.game.socket.emit(channel, { kind: "rp-show", id: item.id, src: img.src, title, by: item.actor?.name || env.game.user.name, zoom: img.zoom === true, fit: img.fit });
      notices.info(L("BUXA.Rp.ShownNotice"));
    }
  };
}
