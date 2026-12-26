import { TEMPLATE_ROOT, MODULE_ID } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { fillSlots, swapSlots, wirePictureSlots } from "../base/picture-slots.mjs";
import { ANIMS, LOOK_LIMITS, ORIGINAL_LOOK } from "../../core/looks/looks.mjs";
import { SWAP_SHADERS, isSwap } from "../../core/looks/swap-shaders.mjs";
import { createSwapPreview } from "../tokens/swap-preview.mjs";
import { RARITY_HEX } from "../../core/rarity.mjs";
import { thumbOf, thumbStyle } from "../../core/items/thumb.mjs";
import { wireThumbEditor } from "./thumb-editor.mjs";

/**
 * Looks window (board 43): an actor's look cards on the left (the worn one marked), the chosen card's editor on the
 * right (name, token and full-body pictures, one of the animations with a live preview). Saves as you change;
 * "Wear this look" switches now. One window per actor; it follows changes made elsewhere (another client, the token
 * right-click strip).
 *
 * deps: { env, looks (services/looks), openShowcase(actor, cardId) (Config showcase, owner 2026-11-14) }
 */
export function createLooksWindowClass({ api }, BuxaAppMixin, { env, looks, tokenStamps = null, openShowcase = null }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const animLabel = (a) => L(`BUXA.Lk.Anims.${a}.Name`);
  const open = new Map();
  // One window per actor document: unlinked tokens share their base actor's id, so key by uuid (bug hunt 2026-12-06).
  const keyOf = (actor) => String(actor.uuid ?? actor.id);
  const failed = (r) => {
    if (r.ok || r.reason === "not-allowed") return;
    const k = `BUXA.Lk.Fail.${r.reason}`;
    notices.warn(env.game.i18n.has(k) ? L(k) : L("BUXA.Lk.Fail.failed"));
  };

  class LooksWindow extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-lk-window"],
      window: { resizable: true, icon: "fa-solid fa-masks-theater" },
      position: { width: 880, height: "auto" },
      actions: {
        bxfLookPick: LooksWindow.#pick, bxfLookAdd: LooksWindow.#add, bxfLookImage: LooksWindow.#image,
        bxfLookAnim: LooksWindow.#anim, bxfLookPlay: LooksWindow.#play, bxfLookDuplicate: LooksWindow.#duplicate,
        bxfLookDelete: LooksWindow.#delete, bxfLookWear: LooksWindow.#wear,
        bxfLookShowcase: function () { return this.selected ? openShowcase?.(this.actor, this.selected) : null; }, bxfLookClose: function () { return this.close(); }
      }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/apps/looks.hbs` } };

    constructor(actor, options = {}) {
      super({ id: `bxf-looks-${keyOf(actor).replace(/[^\w-]/g, "-")}`, ...options });
      this.actor = actor;
      this.swap = createSwapPreview(env);
      const l = looks.read(actor);
      this.selected = l.worn ?? l.cards[0]?.id ?? null;
      this.hook = null; // registered on first render, so a window never rendered leaves no hook behind
    }
    get title() { return F("BUXA.Lk.Title", { name: this.actor.name }); }

    async _prepareContext() {
      const l = looks.read(this.actor);
      if (!l.cards.some((c) => c.id === this.selected) && !(this.selected === ORIGINAL_LOOK && l.base)) this.selected = l.worn ?? (l.base ? ORIGINAL_LOOK : l.cards[0]?.id ?? null);
      const card = l.cards.find((c) => c.id === this.selected) ?? null;
      // Owner 2026-12-02: the character's own look (saved before the first look was worn), first in the list.
      const original = l.base ? { ...l.base, on: this.selected === ORIGINAL_LOOK, worn: l.worn === null } : null;
      return {
        original, originalSel: original?.on ? original : null,
        countLabel: l.cards.length ? F("BUXA.Lk.Count", { n: l.cards.length }) : L("BUXA.Lk.CountNone"),
        cards: l.cards.map((c) => ({ ...c, on: c.id === this.selected, worn: c.id === l.worn, animLabel: animLabel(c.anim) })),
        canAdd: l.cards.length < LOOK_LIMITS.cards,
        card: card && { ...card, worn: card.id === l.worn },
        // Board 92: how the full body sits in the combat banner (this look's framing).
        // Owner 2026-12-14: Custom tracker, a picture of its own for the tracker (else the full body), framed the same way.
        banner: card?.art || card?.tracker ? { ...thumbOf({ thumb: card.banner }), img: card.tracker || card.art, custom: Boolean(card.tracker), whole: card.banner?.fit === "whole", style: card.banner ? thumbStyle({ thumb: card.banner }) : "--tz:1;--tx:50%;--ty:0%", set: Boolean(card.banner) } : null,
        animSets: [ANIMS.filter((id) => !SWAP_SHADERS[id]), ANIMS.filter((id) => SWAP_SHADERS[id])].map((ids, i) => ({ label: L(`BUXA.Lk.AnimSet.${i ? "blend" : "move"}`), anims: ids.map((id) => ({ id, label: animLabel(id), on: card?.anim === id })) })),
        animHint: card ? `${animLabel(card.anim)}: ${L(`BUXA.Lk.Anims.${card.anim}.Hint`)}` : ""
      };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.hook ??= env.Hooks.on("updateActor", (a, changes) => {
        if (a === this.actor && (changes?.flags?.[MODULE_ID]?.looks !== undefined || "name" in (changes ?? {}))) this.render({ window: { title: this.title } });
      });
      // Board 92: the banner framing uses the Small picture editor, saved on the chosen look.
      wireThumbEditor(this.element, {
        scope: this.bxfScope,
        get: () => ({ thumb: looks.read(this.actor).cards.find((c) => c.id === this.selected)?.banner ?? undefined }),
        set: (next) => (this.selected ? this.#run({ type: "banner", id: this.selected, value: next.thumb ?? null }) : null)
      });
    }

    _onRender(context, options) {
      super._onRender?.(context, options);
      // Drag a picture onto another slot to swap them (owner 2026-11-14).
      this.slotStop?.();
      this.slotStop = wirePictureSlots({
        root: this.element, slot: ".bxf-lk__pics [data-slot]", reduced: () => env.document.documentElement.classList.contains("bxf-reduced-motion"),
        picture: (el) => el.querySelector(".bxf-lk__im img"), frame: (el) => el.querySelector(".bxf-lk__im"),
        onSwap: (a, b) => this.#pictures(swapSlots(this.#current(), a, b))
      });
      const trk = this.element.querySelector("[data-bxf-look-trk]");
      trk?.addEventListener("change", async () => {
        if (!trk.checked) return void this.#set("tracker", "");
        const path = await pickImage({ current: "", last: true });
        if (typeof path === "string" && path) await this.#set("tracker", path);
        else trk.checked = false;
      });
      for (const [sel, field] of [["[data-bxf-look-name]", "name"], ["[data-bxf-look-charname]", "charName"]]) {
        const input = this.element.querySelector(sel);
        input?.addEventListener("change", () => this.#set(field, input.value));
        input?.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); input.blur(); } });
      }
    }

    _onClose(options) {
      super._onClose?.(options);
      if (this.hook !== null) env.Hooks.off("updateActor", this.hook);
      this.hook = null;
      open.delete(keyOf(this.actor));
    }

    async #run(action) {
      const r = await looks.act(this.actor, action);
      failed(r);
      return r;
    }
    #set(field, value) { return this.selected ? this.#run({ type: "set", id: this.selected, field, value }) : null; }
    #current() { const c = looks.read(this.actor).cards.find((x) => x.id === this.selected); return c ? { token: c.token, art: c.art, show: c.show } : {}; }
    #pictures(value) { return this.selected ? this.#run({ type: "pictures", id: this.selected, value }) : null; }

    /** Plays the chosen animation on the preview token (CSS keyframes bxf-lk-<anim>, motion.css respects reduced motion). */
    #preview() {
      const el = this.element?.querySelector("[data-bxf-look-preview]");
      const card = looks.read(this.actor).cards.find((c) => c.id === this.selected);
      const anim = card?.anim;
      if (!el || !anim) return;
      el.dataset.anim = "";
      if (isSwap(anim) && card.token && !env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return void this.#blend(el, card);
      this.swap.stop();
      el.parentElement.classList.remove("is-blending");
      void el.offsetWidth;
      el.dataset.anim = anim;
    }

    /** The ones that blend two pictures: from the token worn now (or another look's) to this look's. */
    async #blend(el, card) {
      const stage = el.parentElement;
      const l = looks.read(this.actor);
      const pics = [l.cards.find((c) => c.id === l.worn)?.token, l.base?.token, this.actor.prototypeToken?.texture?.src, ...l.cards.map((c) => c.token), this.actor.img];
      const hex = RARITY_HEX[card.stamp?.rarity] ?? card.stamp?.color;
      const color = /^#[0-9a-f]{6}$/i.test(hex ?? "") ? [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) : null;
      const ok = await this.swap.play(stage.querySelector("canvas"), { id: card.anim, from: pics.find((p) => p && p !== card.token) ?? card.token, to: card.token, color, onStart: () => stage.classList.add("is-blending") });
      if (!ok) el.dataset.anim = "flash";
    }

    static #pick(_e, el) { this.selected = el.dataset.id; return this.render(); }

    static async #add() {
      const id = env.foundry.utils.randomID();
      const n = looks.read(this.actor).cards.length;
      const proto = this.actor.prototypeToken?.texture?.src ?? "";
      // The first look starts as what the actor looks like now, so wearing another can always come back.
      const r = await this.#run({ type: "add", id, name: n ? F("BUXA.Lk.NewName", { n: n + 1 }) : L("BUXA.Lk.FirstName"), token: n ? "" : proto, art: n ? "" : this.actor.img });
      if (r.ok) { this.selected = id; this.render(); }
    }

    static async #image(_e, el) {
      const field = el.dataset.field;
      const card = looks.read(this.actor).cards.find((c) => c.id === this.selected);
      if (!card) return;
      // Owner 2026-12-12: the token is stamped from the look's full body (Buxa settings → Tokens); with "Own picture"
      // the picked picture opens in the stamper (Cancel keeps it as it is).
      if (field === "token" && tokenStamps && tokenStamps.mode() !== "own") return tokenStamps.open(this.actor, { lookId: card.id });
      // The folder used last; Ctrl + click picks all three at once, in the order token, full body, showcase.
      const path = await pickImage({ current: card[field] ?? "", allowNone: field !== "tracker", last: true, multi: field === "tracker" ? 1 : 3 });
      if (Array.isArray(path)) await (path.length === 1 ? this.#set(field, path[0]) : this.#pictures(fillSlots(["token", "art", "show"], path)));
      else if (path !== null) await this.#set(field, path);
      if (field === "token" && tokenStamps && typeof path === "string" && path) tokenStamps.open(this.actor, { lookId: card.id, src: path });
    }

    static async #anim(_e, el) {
      const r = await this.#set("anim", el.dataset.anim);
      if (r?.ok) { await this.render(); this.#preview(); }
    }

    static #play() { this.#preview(); }

    static async #duplicate() {
      const id = env.foundry.utils.randomID();
      const r = await this.#run({ type: "duplicate", from: this.selected, id });
      if (r.ok) { this.selected = id; this.render(); }
    }

    static async #delete() {
      const card = looks.read(this.actor).cards.find((c) => c.id === this.selected);
      if (!card) return;
      const yes = await api.DialogV2.confirm({
        window: { title: L("BUXA.Lk.Delete") }, classes: ["bxf", "bxf-dialog"],
        content: `<p>${F("BUXA.Lk.DeleteAsk", { name: env.foundry.utils.escapeHTML(card.name) })}</p>`
      });
      if (yes) await this.#run({ type: "remove", id: card.id });
    }

    static async #wear() {
      const r = await looks.wearOnActor(this.actor, this.selected);
      failed(r);
      if (r.ok) this.#preview();
    }

    /** Opens (or brings forward) the actor's Looks window. */
    static open(actor) {
      if (!actor?.isOwner) return null;
      const w = open.get(keyOf(actor)) ?? new LooksWindow(actor);
      open.set(keyOf(actor), w);
      return w.render({ force: true });
    }
  }

  return LooksWindow;
}
