import { MODULE_ID } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { openPicker } from "../base/doc-picker.mjs";
import { floatMenu, pointAt } from "../base/float.mjs";
import { makeSortable } from "../base/sortable.mjs";
import { numberOf } from "../base/kit.mjs";
import { patch } from "../base/patch.mjs";
import { fillSlots, swapSlots, wirePictureSlots } from "../base/picture-slots.mjs";
import { LOOK_LIMITS, ORIGINAL_LOOK } from "../../core/looks/looks.mjs";
import { isSwap } from "../../core/looks/swap-shaders.mjs";
import { isFormKind } from "../../core/forms/forms.mjs";
import { readPlayedRules } from "../../core/items/played.mjs";
import { SIZE } from "../../core/looks/worn.mjs";
import { formOf } from "../../core/forms/forms.mjs";
import { createSwapPreview } from "../tokens/swap-preview.mjs";
import { RARITY_HEX } from "../../core/rarity.mjs";
import { wireThumbEditor } from "./thumb-editor.mjs";
import { looksHtml } from "../looks/looks-view.mjs";
import { openSongBox } from "../looks/song-box.mjs";

/**
 * Looks window (board 43; a stage since 2026-12-27): the chosen look stands on the left, its pages beside it, every look
 * in the strip below (drag to reorder, right-click for more). Saves as you change; "Wear this look" switches now.
 * One window per actor; it follows changes made elsewhere (another client, the token right-click strip, a form).
 *
 * deps: { env, looks (services/looks), tokenStamps, openShowcase(actor, cardId), progression (state(actor).resources),
 *         tracks (ui/sound: info(uuid), listen(uuid or path, over), hush()) }
 */
export function createLooksWindowClass({ api }, BuxaAppMixin, { env, looks, tokenStamps = null, openShowcase = null, progression = null, tracks = null }) {
  const { ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const open = new Map();
  // One window per actor document: unlinked tokens share their base actor's id, so key by uuid (bug hunt 2026-12-06).
  const keyOf = (actor) => String(actor.uuid ?? actor.id);
  const failed = (r) => {
    if (r.ok || r.reason === "not-allowed") return;
    const k = `BUXA.Lk.Fail.${r.reason}`;
    notices.warn(env.game.i18n.has(k) ? L(k) : L("BUXA.Lk.Fail.failed"));
  };

  class LooksWindow extends BuxaAppMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = { classes: ["bxf", "bxf-lk-window"], window: { resizable: true }, position: { width: 1000, height: 720 } };

    constructor(actor, options = {}) {
      super({ id: `bxf-looks-${keyOf(actor).replace(/[^\w-]/g, "-")}`, ...options });
      this.actor = actor;
      this.selected = looks.read(actor).worn ?? ORIGINAL_LOOK;
      this.page = "pictures";
      this.playing = "";
      this.hook = null;
      this.swap = createSwapPreview(env);
    }

    get title() { return F("BUXA.Lk.Title", { name: this.actor.name }); }
    get card() { return looks.read(this.actor).cards.find((c) => c.id === this.selected) ?? null; }

    model() {
      const actor = this.actor, l = looks.read(actor);
      if (this.selected !== ORIGINAL_LOOK && !l.cards.some((c) => c.id === this.selected)) this.selected = l.worn ?? ORIGINAL_LOOK;
      const card = l.cards.find((c) => c.id === this.selected) ?? null;
      const plain = l.worn === null || !l.base;
      const own = plain ? { name: actor.name, art: actor.img, token: (actor.isToken ? actor.token?.texture?.src : null) ?? actor.prototypeToken?.texture?.src ?? "" } : l.base;
      let resources;
      try { resources = (progression?.state(actor)?.resources ?? []).map((r) => ({ id: r.id, label: r.label })); } catch { resources = []; }
      const rulesOf = (i) => readPlayedRules(i._source?.flags?.[MODULE_ID]);
      const items = [...(actor.items ?? [])].map((i) => ({ id: i.id, name: i.name, img: i.img, type: i.type, kind: rulesOf(i)?.kind, look: formOf(rulesOf(i)).look?.card ?? "" }));
      const songs = card?.songs ?? l.own;
      return {
        L, F, gm: env.game.user.isGM === true, npc: actor.type === "npc", name: actor.name, looks: l, card, own, sel: this.selected, page: this.page, playing: this.playing,
        full: l.cards.length >= LOOK_LIMITS.cards, resources, unit: env.canvas?.scene?.grid?.units ?? "",
        forms: items.filter((i) => isFormKind(i.kind)), gear: items.filter((i) => ["weapon", "equipment"].includes(i.type) && !isFormKind(i.kind)).sort((a, b) => a.name.localeCompare(b.name)),
        songs: { turn: tracks?.info(songs.turn) ?? null, theme: tracks?.info(songs.theme) ?? null }
      };
    }

    async _renderHTML() { return null; }
    _replaceHTML() { this.draw(); }
    draw() {
      const content = this.element?.querySelector(".window-content");
      if (!content) return;
      const title = this.element.querySelector(".window-title");
      if (title) title.textContent = this.title;
      content.classList.add("bxf-k");
      patch(content, looksHtml(this.model()));
      // Drag a picture onto another slot to swap them (owner 2026-11-14).
      this.slotStop?.();
      this.slotStop = wirePictureSlots({
        root: this.element, slot: ".bxf-wd__slots [data-slot]", reduced: () => env.document.documentElement.classList.contains("bxf-reduced-motion"),
        picture: (el) => el.querySelector(".bxf-wd__im img"), frame: (el) => el.querySelector(".bxf-wd__im"),
        onSwap: (a, b) => this.#pictures(swapSlots(this.#current(), a, b))
      });
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.hook ??= env.Hooks.on("updateActor", (a, changes) => { if (a === this.actor && (changes?.flags?.[MODULE_ID] !== undefined || ["name", "img", "prototypeToken"].some((k) => k in (changes ?? {})))) this.draw(); });
      const el = this.element;
      if (!el?.addEventListener) return;
      const on = (type, fn) => this.bxfScope.listen(el, type, (e) => Promise.resolve(fn(e)).catch((error) => console.error("Buxa | Looks", error)));
      on("click", (e) => this.#click(e));
      on("change", (e) => this.#change(e));
      on("input", (e) => { if (e.target.dataset.range) e.target.nextElementSibling.textContent = `${e.target.value}%`; });
      on("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input[type=text]")) { e.preventDefault(); e.target.blur(); } });
      on("contextmenu", (e) => this.#menu(e));
      on("dblclick", (e) => { if (e.target.closest("[data-look]")) return this.#act("wear"); });
      makeSortable(el, { list: ".bxf-wd__cards", item: "[data-sort]", axis: "x", idOf: (x) => x.dataset.look, scope: this.bxfScope, onDrop: (order) => this.#run({ type: "move", order }) });
      // Board 92: the combat card framing uses the Small picture editor, saved on the chosen look.
      wireThumbEditor(el, { scope: this.bxfScope, get: () => ({ thumb: this.card?.banner ?? undefined }), set: (next) => (this.card ? this.#run({ type: "banner", id: this.selected, value: next.thumb ?? null }) : null) });
    }

    _onClose(options) {
      super._onClose?.(options);
      if (this.hook !== null) env.Hooks.off("updateActor", this.hook);
      this.hook = null;
      this.slotStop?.();
      if (this.playing) tracks?.hush();
      open.delete(keyOf(this.actor));
    }

    async #run(action) {
      const r = await looks.act(this.actor, action);
      failed(r);
      this.draw();
      return r;
    }
    async #set(field, value) {
      if (!this.card) return null;
      const r = await this.#run({ type: "set", id: this.selected, field, value });
      // The look worn now shows its new name, size or picture at once, on the sheet and on the map.
      if (r.ok && looks.read(this.actor).worn === this.selected && ["token", "art", "charName", "size", "zoom", "flip", "glow"].includes(field)) failed(await looks.wearOnActor(this.actor, this.selected, { still: true, again: true }));
      return r;
    }
    #current() { const c = this.card; return c ? { token: c.token, art: c.art, show: c.show } : {}; }
    async #pictures(value) {
      if (!this.card) return;
      const r = await this.#run({ type: "pictures", id: this.selected, value });
      if (r.ok && looks.read(this.actor).worn === this.selected) failed(await looks.wearOnActor(this.actor, this.selected, { still: true, again: true }));
    }
    #songs(changes) { return this.card ? this.#set("songs", { ...this.card.songs, ...changes }) : this.#run({ type: "own", value: changes }); }
    #when(changes) { return this.#set("when", { ...this.card.when, ...changes }); }
    #choose(id) { this.selected = id; this.draw(); }

    #click(e) {
      const t = (sel) => { const x = e.target.closest(sel); return x && this.element.contains(x) ? x : null; };
      const look = t("[data-look]"), page = t("[data-page]"), anim = t("[data-anim][role=radio]"), act = t("[data-act]"), sw = t("[data-flip]"), form = t("[data-form]"), by = t("[data-step]"), set = t("[data-set]");
      if (look) return look.dataset.look === this.selected ? undefined : this.#choose(look.dataset.look);
      if (page) { this.page = page.dataset.page; return this.draw(); }
      if (anim) return this.#set("anim", anim.dataset.anim).then(() => this.#preview());
      if (act) return this.#act(act.dataset.act, act);
      if (set) return this.#songs({ [set.dataset.set]: set.dataset.value });
      if (form) { const f = this.card.when.forms, id = form.dataset.form; return this.#when({ forms: f.includes(id) ? f.filter((x) => x !== id) : [...f, id] }); }
      if (sw) {
        const k = sw.dataset.flip, c = this.card;
        if (k === "glow") return this.#set("glow", c.glow ? null : { color: RARITY_HEX[c.stamp?.rarity] ?? "#ffb347", range: 20 });
        return k === "fight" ? this.#when({ fight: !c.when.fight }) : this.#set(k, !c[k]);
      }
      if (by) { const input = by.parentElement.querySelector("[data-num]"); 
        // A size not set yet starts from the character's own.
        if (by.dataset.step === "size" && this.card.size === null) return this.#set("size", Math.min(SIZE.max, Math.max(SIZE.min, (Number(this.actor.prototypeToken?.width) || 1) + Number(by.dataset.by))));
        return this.#number(by.dataset.step, numberOf(input, Number(by.dataset.by)));
      }
      return undefined;
    }

    #number(name, n) {
      if (n === null) return name === "size" ? this.#set("size", null) : this.draw();
      if (name === "size") return this.#set("size", n);
      if (name === "range") return this.#set("glow", { ...this.card.glow, range: n });
      return this.#when({ below: { ...this.card.when.below, pct: n } });
    }

    #change(e) {
      const d = e.target.dataset ?? {}, v = e.target.value;
      if (d.text) return this.#set(d.text, v);
      if (d.range) return this.#set(d.range, Number(v));
      if (d.glow) return this.#set("glow", { ...this.card.glow, [d.glow]: v });
      if (d.num) return this.#number(d.num, numberOf(e.target));
      if (d.sel === "item") return this.#when({ item: v });
      if (d.sel === "below") return this.#when({ below: v ? { resource: v, pct: this.card.when.below?.pct ?? 50 } : null });
      return undefined;
    }

    #menu(e) {
      const c = e.target.closest?.("[data-look]");
      if (!c) return;
      e.preventDefault();
      this.#choose(c.dataset.look);
      const l = looks.read(this.actor), own = this.selected === ORIGINAL_LOOK;
      floatMenu({ env, at: pointAt(e), title: this.card?.name ?? L("BUXA.Lk.Original"), pick: (act) => this.#act(act), items: [
        { act: "wear", label: L("BUXA.Lk.Wear"), off: own ? l.worn === null || !l.base : l.worn === this.selected },
        ...(own ? [] : [{ act: "duplicate", label: L("BUXA.Lk.Duplicate"), off: l.cards.length >= LOOK_LIMITS.cards }, "-", { act: "delete", label: L("BUXA.Lk.Delete"), danger: true }])] });
    }

    async #act(act, el = null) {
      const id = env.foundry.utils.randomID(), key = el?.dataset.slotKey;
      switch (act) {
        case "add": {
          const { own, looks: l } = this.model();
          const r = await this.#run({ type: "add", id, name: F("BUXA.Lk.NewName", { n: l.cards.length + 1 }), token: own.token, art: own.art });
          return r.ok ? this.#choose(id) : undefined;
        }
        case "copy": return this.#copy();
        case "duplicate": { const r = await this.#run({ type: "duplicate", from: this.selected, id }); return r.ok ? this.#choose(id) : undefined; }
        case "delete": return this.#delete();
        case "wear": {
          const r = await looks.wearOnActor(this.actor, this.selected);
          failed(r);
          if (r.ok) this.#preview();
          return this.draw();
        }
        case "play": return this.#preview();
        case "pic": return this.#image(el.dataset.field);
        case "nopic": return this.#set(el.dataset.field, "");
        case "nosize": return this.#set("size", null);
        case "showcase": return openShowcase?.(this.actor, this.selected);
        case "sfx": return new env.foundry.applications.apps.FilePicker.implementation({ type: "audio", current: this.card.sfx, callback: (path) => this.#set("sfx", path) }).render({ force: true });
        case "nosong": this.#hush(); return key === "sfx" ? this.#set("sfx", "") : this.#songs({ [key]: "" });
        case "listen": return this.#listen(key === "sfx" ? this.card.sfx : (this.card?.songs ?? looks.read(this.actor).own)[key]);
        case "song": {
          this.#hush();
          const value = (this.card?.songs ?? looks.read(this.actor).own)[key];
          return void openSongBox({ env, L, at: el.getBoundingClientRect(), value, listen: (uuid) => { if (!uuid) { tracks?.hush(); return ""; } tracks?.listen(uuid); return uuid; }, onPick: (uuid) => this.#songs({ [key]: uuid }) });
        }
        default: return undefined;
      }
    }
    #hush() { if (this.playing) { tracks?.hush(); this.playing = ""; } }
    #listen(what) {
      if (this.playing === what) { this.#hush(); return this.draw(); }
      this.playing = what;
      tracks?.listen(what, () => { if (this.playing === what) { this.playing = ""; if (this.rendered) this.draw(); } });
      return this.draw();
    }

    /** Another creature's looks, or how it looks when it has none: a goblin's Hobgoblin form is one pick away. */
    async #copy() {
      const got = await openPicker({ tab: "actors", multi: true });
      const cards = [];
      for (const p of got ?? []) {
        const other = p.doc === "Actor" ? await env.foundry.utils.fromUuid(p.uuid) : null;
        if (!other) continue;
        const l = looks.read(other), t = other._source?.prototypeToken ?? {};
        cards.push(...(l.cards.length ? l.cards : [{ id: "x", name: other.name, token: t.texture?.src ?? "", art: other.img, charName: other.name, size: t.width && t.width !== this.actor.prototypeToken?.width ? t.width : null }]));
      }
      if (!cards.length) return;
      const ids = cards.map(() => env.foundry.utils.randomID());
      const r = await this.#run({ type: "copy", cards, ids });
      if (r.ok) this.#choose(ids[0]);
    }

    async #image(field) {
      const card = this.card;
      if (!card) return;
      // Owner 2026-12-12: the token is stamped from the look's full body (Buxa settings → Tokens); with "Own picture"
      // the picked picture opens in the stamper (Cancel keeps it as it is).
      if (field === "token" && tokenStamps && tokenStamps.mode() !== "own") return void tokenStamps.open(this.actor, { lookId: card.id });
      // The folder used last; Ctrl + click picks all three at once, in the order token, full body, entrance.
      const path = await pickImage({ current: card[field] ?? "", allowNone: true, last: true, multi: field === "tracker" ? 1 : 3 });
      if (Array.isArray(path)) await (path.length === 1 ? this.#set(field, path[0]) : this.#pictures(fillSlots(["token", "art", "show"], path)));
      else if (path !== null) await this.#set(field, path);
      if (field === "token" && tokenStamps && typeof path === "string" && path) tokenStamps.open(this.actor, { lookId: card.id, src: path });
    }

    async #delete() {
      const card = this.card;
      if (!card) return;
      const yes = await api.DialogV2.confirm({
        window: { title: L("BUXA.Lk.Delete") }, classes: ["bxf", "bxf-dialog"],
        content: `<p>${F("BUXA.Lk.DeleteAsk", { name: env.foundry.utils.escapeHTML(card.name) })}</p>`
      });
      if (!yes) return;
      // Worn right now: its own look comes back first, so the creature is not left in pictures that no look holds.
      if (looks.read(this.actor).worn === card.id) await looks.wearOnActor(this.actor, ORIGINAL_LOOK);
      await this.#run({ type: "remove", id: card.id });
    }

    /** Plays the chosen animation on the preview token (CSS keyframes bxf-lk-<anim>, motion.css respects reduced motion). */
    #preview() {
      const el = this.element?.querySelector("[data-bxf-look-preview]"), card = this.card;
      if (!el || !card?.anim) return;
      el.dataset.anim = "";
      if (isSwap(card.anim) && card.token && !env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return void this.#blend(el, card);
      this.swap.stop();
      el.parentElement.classList.remove("is-blending");
      void el.offsetWidth;
      el.dataset.anim = card.anim;
    }

    /** The ones that blend two pictures: from the token worn now (or another look's) to this look's. */
    async #blend(el, card) {
      const box = el.parentElement, l = looks.read(this.actor);
      const pics = [l.cards.find((c) => c.id === l.worn)?.token, l.base?.token, this.actor.prototypeToken?.texture?.src, ...l.cards.map((c) => c.token), this.actor.img];
      const hex = RARITY_HEX[card.stamp?.rarity] ?? card.stamp?.color;
      const color = /^#[0-9a-f]{6}$/i.test(hex ?? "") ? [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) : null;
      const ok = await this.swap.play(box.querySelector("canvas"), { id: card.anim, from: pics.find((p) => p && p !== card.token) ?? card.token, to: card.token, color, onStart: () => box.classList.add("is-blending") });
      if (!ok) el.dataset.anim = "flash";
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
