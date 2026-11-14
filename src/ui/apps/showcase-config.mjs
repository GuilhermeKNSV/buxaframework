import { TEMPLATE_ROOT, MODULE_ID } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { FIT_LIMITS, DEFAULT_FIT, readFit, SUBTITLE_MAX } from "../../core/looks/looks.mjs";
import { fmtTime } from "../../core/sound/tracks.mjs";
import { showcaseHtml, fitName, fitStyle, freeze } from "../combat/boss-showcase.mjs";

/**
 * Config showcase (owner 2026-11-14): for the character (sheet → its pictures) or one look, a live small copy of the boss showcase where the GM places the
 * showcase picture. Drag the picture to move it; the wheel (or the slider) sizes it; Shift + wheel (or the slider)
 * turns it. Play runs the whole entrance in the preview. Changes save when you let go (cardId null: the character's
 * showcase flag; else that look's show / fit / subtitle, copied to the character when the look is worn).
 *
 * Board 58 A: the character's showcase also has its music (a file or YouTube part, chosen in the music picker), what
 * the playlists do meanwhile, and when it ends.
 * deps: { env, looks (services/looks), pickMusic({ value, title, onPick }) }
 */
export function createShowcaseConfigClass({ api }, BuxaAppMixin, { env, looks, pickMusic = null }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const open = new Map();
  const clamp = (k, v) => Math.min(FIT_LIMITS[k][1], Math.max(FIT_LIMITS[k][0], v));

  class ShowcaseConfig extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-sc-window"],
      window: { resizable: true, icon: "fa-solid fa-crown" },
      position: { width: 900, height: "auto" },
      actions: {
        bxfScImage: ShowcaseConfig.#image, bxfScReset: ShowcaseConfig.#reset, bxfScPlay: ShowcaseConfig.#play,
        bxfScClose: function () { return this.close(); },
        bxfScMusic: ShowcaseConfig.#music, bxfScMusicClear: ShowcaseConfig.#musicClear, bxfScMusicOpt: ShowcaseConfig.#musicOpt
      }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/apps/showcase-config.hbs` } };

    constructor(actor, cardId, options = {}) {
      super({ id: `bxf-showcase-${actor.id}`, ...options });
      this.actor = actor;
      this.cardId = cardId;
      this.fit = null;
      this.hook = env.Hooks.on("updateActor", (a, changes) => {
        const f = changes?.flags?.[MODULE_ID];
        if (a === this.actor && (f?.looks !== undefined || f?.showcase !== undefined) && !this.dragging) { this.fit = null; this.render(); }
      });
    }
    get title() { return F("BUXA.Sc.Title", { name: this.card()?.label ?? this.actor.name }); }
    /** What is being placed: { label, show, base (picture used when there is no showcase picture), fit, subtitle }. */
    card() {
      if (!this.cardId) { const s = looks.readShowcase(this.actor); return { label: this.actor.name, show: s.img, base: this.actor.img, fit: s.fit, subtitle: s.subtitle }; }
      const c = looks.read(this.actor).cards.find((x) => x.id === this.cardId);
      return c ? { label: c.name, show: c.show, base: c.art || this.actor.img, fit: c.fit, subtitle: c.subtitle } : null;
    }

    #musicView() {
      const s = looks.readShowcase(this.actor);
      const m = s.music;
      const opt = (key, list, on) => list.map((id) => ({ id, key, label: L(`BUXA.Sc.Music.${key}.${id}`), on: on === id }));
      return {
        has: Boolean(m),
        name: m?.name || L("BUXA.Pl.Untitled"),
        yt: m?.source === "youtube",
        sub: m ? [m.source === "youtube" ? "YouTube" : decodeURIComponent((m.path ?? "").split("/").pop()), `${fmtTime(m.start, true)} → ${m.end !== null ? fmtTime(m.end, true) : L("BUXA.Mp.ToTheEnd")}`, m.fadeIn || m.fadeOut ? F("BUXA.Sc.Music.Fades", { a: m.fadeIn, b: m.fadeOut }) : ""].filter(Boolean).join(" · ") : L("BUXA.Sc.Music.None"),
        duck: opt("duck", ["quiet", "stop", "keep"], s.duck),
        after: opt("after", ["back", "keep"], s.after)
      };
    }

    static #music() {
      const cur = looks.readShowcase(this.actor).music;
      pickMusic?.({ value: cur, title: F("BUXA.Sc.Music.PickTitle", { name: this.actor.name }), onPick: (m) => looks.setShowcase(this.actor, { music: m }) });
    }

    static async #musicClear() { await looks.setShowcase(this.actor, { music: null }); }

    static async #musicOpt(_e, el) { await looks.setShowcase(this.actor, { [el.dataset.key]: el.dataset.value }); }

    async _prepareContext() {
      const c = this.card();
      this.fit ??= readFit(c?.fit);
      return {
        has: Boolean(c), img: c?.show || c?.base, own: Boolean(c?.show), subtitle: c?.subtitle ?? "",
        placeholder: L("BUXA.Sc.SubtitleDefault"), max: SUBTITLE_MAX,
        size: this.fit.scale, turn: this.fit.rot, lim: FIT_LIMITS,
        music: !this.cardId && pickMusic ? this.#musicView() : null
      };
    }

    _onRender(context, options) {
      super._onRender?.(context, options);
      this.#draw(false);
      const el = this.element;
      const stage = el.querySelector("[data-sc-stage]");
      el.querySelector("[data-sc-size]")?.addEventListener("input", (e) => this.#change({ scale: Number(e.target.value) }, false));
      el.querySelector("[data-sc-turn]")?.addEventListener("input", (e) => this.#change({ rot: Number(e.target.value) }, false));
      for (const r of el.querySelectorAll("[data-sc-size], [data-sc-turn]")) r.addEventListener("change", () => this.#save());
      const sub = el.querySelector("[data-sc-subtitle]");
      sub?.addEventListener("change", () => this.#set("subtitle", sub.value));
      sub?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); sub.blur(); } });
      if (!stage) return;
      // Wheel: size; Shift + wheel: turn. Saved a moment after the wheel stops.
      stage.addEventListener("wheel", (e) => {
        e.preventDefault();
        const d = Math.sign(e.deltaY || e.deltaX);
        if (e.shiftKey) this.#change({ rot: this.fit.rot - d }, true);
        else this.#change({ scale: this.fit.scale - d * 4 }, true);
        clearTimeout(this.wheelTimer);
        this.wheelTimer = setTimeout(() => this.#save(), 350);
      }, { passive: false });
      // Drag: move. Offsets are % of the preview, the same as % of the real screen.
      stage.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        stage.setPointerCapture(e.pointerId);
        const r = stage.getBoundingClientRect();
        const from = { x: e.clientX, y: e.clientY, fx: this.fit.x, fy: this.fit.y };
        this.dragging = true;
        stage.classList.add("is-dragging");
        const move = (ev) => this.#change({ x: from.fx + ((ev.clientX - from.x) / r.width) * 100, y: from.fy + ((ev.clientY - from.y) / r.height) * 100 }, true);
        const up = () => {
          stage.removeEventListener("pointermove", move);
          stage.removeEventListener("pointerup", up);
          stage.classList.remove("is-dragging");
          this.dragging = false;
          this.#save();
        };
        stage.addEventListener("pointermove", move);
        stage.addEventListener("pointerup", up);
      });
    }

    _onClose(options) {
      super._onClose?.(options);
      env.Hooks.off("updateActor", this.hook);
      open.delete(this.actor.id);
    }

    /** Draw the preview: still at the end of the entrance, or playing it from the start. */
    #draw(play) {
      const stage = this.element?.querySelector("[data-sc-stage]");
      const c = this.card();
      if (!stage || !c) return;
      stage.innerHTML = `<div class="bxf bxf-show is-preview">${showcaseHtml({
        name: this.actor.name, subtitle: c.subtitle || L("BUXA.Sc.SubtitleDefault"), img: c.show || c.base, fit: this.fit
      })}</div>`;
      const show = stage.firstElementChild;
      fitName(show, env);
      if (!play) freeze(show);
    }

    /** Apply a change to the placement on screen (and the readouts); `quiet` skips redrawing the sliders. */
    #change(part, quiet) {
      const next = { ...this.fit };
      for (const [k, v] of Object.entries(part)) if (Number.isFinite(v)) next[k] = Math.round(clamp(k, v) * 10) / 10;
      this.fit = next;
      const box = this.element?.querySelector(".bxf-show__figbox");
      if (box) box.setAttribute("style", fitStyle(next));
      const el = this.element;
      if (!el) return;
      const sz = el.querySelector("[data-sc-size]");
      const tn = el.querySelector("[data-sc-turn]");
      if (quiet && sz) sz.value = next.scale;
      if (quiet && tn) tn.value = next.rot;
      el.querySelector("[data-sc-size-v]").textContent = `${Math.round(next.scale)}%`;
      el.querySelector("[data-sc-turn-v]").textContent = `${Math.round(next.rot)}°`;
    }

    async #write(cardAction, patch) {
      const r = this.cardId ? await looks.act(this.actor, { ...cardAction, id: this.cardId }) : await looks.setShowcase(this.actor, patch);
      if (!r.ok && r.reason !== "not-allowed") notices.warn(L("BUXA.Lk.Fail.failed"));
    }
    #save() { return this.#write({ type: "fit", value: this.fit }, { fit: this.fit }); }
    #set(field, value) { return this.#write({ type: "set", field, value }, field === "show" ? { img: value } : { [field]: value }); }

    static async #image() {
      const c = this.card();
      if (!c) return;
      const path = await pickImage({ current: c.show ?? "", allowNone: true, last: true });
      if (path !== null) await this.#set("show", path);
    }
    static async #reset() { this.fit = { ...DEFAULT_FIT }; await this.#save(); this.render(); }
    static #play() { this.#draw(true); }

    /** Opens (or brings forward) the editor for the character (cardId null) or one of its looks. */
    static open(actor, cardId = null) {
      if (!actor?.isOwner) return null;
      let w = open.get(actor.id);
      if (w && w.cardId !== cardId) { w.cardId = cardId; w.fit = null; }
      w ??= new ShowcaseConfig(actor, cardId);
      open.set(actor.id, w);
      return w.render({ force: true });
    }
  }

  return ShowcaseConfig;
}
