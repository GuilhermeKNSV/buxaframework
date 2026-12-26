import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { BACKS, STAMP_LIMITS, DEFAULT_STAMP, NATURAL, readTokenGroups, groupFor, groupLook, panStamp, stampColors, isPictureBorder, popPoint, hasPop, needsRoom, readPop, placeImage, POP_ITEMS, POP_SCALE, TOKEN_PX } from "../../core/tokens/stamp.mjs";
import { stampLayers, drawStamp, exportStamp } from "./compose.mjs";
import { paintTiles } from "./look-tiles.mjs";
import { ringChoices, showChosenRing } from "./ring-choices.mjs";
import { ringGlows, ringsMove } from "./rarity-ring.mjs";

/**
 * Token stamper (owner 2026-12-12): makes a round token from a picture. Drag the picture to move it, the wheel zooms,
 * Shift + wheel turns it. Pick a ring (Buxa's own, or a custom border picture) and a background, recolour and fade
 * them; the group (module settings: Players blue, Boss dark red, …) gives the colours and styles to start from.
 * Save writes two PNGs (the token, and the same picture without its ring for the sheet) and hands the stamp back.
 * deps: { env, groups() → token groups setting, files (services/token-files) }
 * open: new TokenStamper({ actor, key, stamp, kind, title, onSave(stamp) })
 */
export function createTokenStamperClass({ api }, BuxaAppMixin, { env, groups, files }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const clamp = (k, v) => Math.min(STAMP_LIMITS[k][1], Math.max(STAMP_LIMITS[k][0], Math.round(v)));

  class TokenStamper extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-ts-window"],
      window: { resizable: true, icon: "fa-solid fa-stamp" },
      position: { width: 980, height: "auto" },
      actions: {
        bxfTsCentre: TokenStamper.#centre, bxfTsPicture: TokenStamper.#picture, bxfTsGroupColour: TokenStamper.#groupColour, bxfTsNatural: TokenStamper.#natural,
        bxfTsMoves: TokenStamper.#moves, bxfTsAnimated: TokenStamper.#animated, bxfTsShowAll: TokenStamper.#showAll, bxfTsPopClear: TokenStamper.#popClear, bxfTsPopUndo: TokenStamper.#popUndo,
        bxfTsSave: TokenStamper.#save, bxfTsCancel: function () { return this.close(); }
      }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/apps/token-stamper.hbs`, scrollable: [".bxf-ts__rings"] } };

    constructor({ actor, key = "", stamp, kind, title, onSave }, options = {}) {
      super({ id: `bxf-stamper-${actor.id}${key ? `-${key}` : ""}`, ...options });
      Object.assign(this, { actor, kind, label: title ?? actor.name, onSave });
      this.s = { ...DEFAULT_STAMP, ...stamp };
      this.layers = null;
      this.busy = false;
      // Pop out (owner 2026-12-13): the tool dragging on the picture uses: move it, draw a shape, the pen or the eraser.
      this.tool = "move";
      this.brush = 6; // pen / eraser width, % of the token
      this.showAll = false; // the whole picture in grey behind the token
    }
    get title() { return F("BUXA.Ts.Title", { name: this.label }); }
    get popping() { return this.tool !== "move"; }
    get group() { return groupFor(groups(), { kind: this.kind, id: this.s.group }); }

    async _prepareContext() {
      const g = this.group;
      const { color, bgColor } = stampColors(this.s, g);
      return {
        s: this.s, lim: STAMP_LIMITS, hasPicture: Boolean(this.s.src), popping: this.popping, hasPop: hasPop(this.s), showAll: this.showAll, brush: this.brush, brushOn: this.tool === "pen" || this.tool === "erase",
        tools: ["move", "shape", "pen", "erase"].map((id) => ({ id, label: L(`BUXA.Ts.Tool.${id}`), on: this.tool === id })), howPop: L(`BUXA.Ts.ToolHow.${this.tool}`), color: color === NATURAL ? g.color : color, bgColor,
        natural: { show: isPictureBorder(this.s.border), on: color === NATURAL && !this.s.rarity },
        groups: readTokenGroups(groups()).groups.map((x) => ({ id: x.id, name: x.name, on: x.id === g.id })),
        ...ringChoices(this.s, L, this.animated), groupOn: !this.s.color && !this.s.rarity,
        custom: { on: this.s.border === "custom", img: this.s.borderImg },
        backs: BACKS.map((id) => ({ id, label: L(`BUXA.Ts.Back.${id}`), on: this.s.bg === id }))
      };
    }

    async _onRender(context, options) {
      await super._onRender?.(context, options);
      this.#tiles();
      await this.#reload();
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      showChosenRing(this.element);
      const el = this.element;
      const sc = this.bxfScope;
      let drag = null;
      sc.listen(el, "pointerdown", (e) => {
        const stage = e.target.closest?.("[data-ts-stage]");
        if (!stage || e.button !== 0 || !this.s.src) return;
        e.preventDefault();
        stage.setPointerCapture?.(e.pointerId);
        // Each drag adds a shape (up to POP_SHAPES; the oldest goes first).
        if (this.popping) {
          const pt = this.#toPicture(e);
          if (!pt) return;
          const mark = this.tool === "shape" ? { k: "shape", pts: [pt] } : { k: this.tool, w: this.#brushW(), pts: [pt] };
          drag = { mark, keep: readPop(this.s.pop).slice(-(POP_ITEMS - 1)) };
          if (mark.k !== "shape") { this.s.pop = [...drag.keep, mark]; this.#draw(); }
          return;
        }
        drag = { x: e.clientX, y: e.clientY, from: { ...this.s }, w: stage.getBoundingClientRect().width / this.#room() };
        stage.classList.add("is-dragging");
      });
      sc.listen(el, "pointermove", (e) => {
        if (!drag) return;
        if (drag.mark) {
          const pt = this.#toPicture(e);
          const pts = drag.mark.pts;
          const last = pts.at(-1);
          if (pt && (!last || Math.hypot(pt[0] - last[0], pt[1] - last[1]) > 0.003) && pts.length < 800) pts.push(pt);
          const ok = drag.mark.k !== "shape" || pts.length >= 3;
          this.s.pop = ok ? [...drag.keep, { ...drag.mark, pts: [...pts] }] : drag.keep;
          return this.#draw();
        }
        Object.assign(this.s, panStamp(drag.from, e.clientX - drag.x, e.clientY - drag.y, drag.w));
        this.#draw();
      });
      const end = () => {
        const drew = Boolean(drag?.mark);
        drag = null;
        el.querySelector("[data-ts-stage]")?.classList.remove("is-dragging");
        if (drew) this.render();
      };
      sc.listen(el, "pointerup", end);
      sc.listen(el, "pointercancel", end);
      sc.listen(el, "wheel", (e) => {
        if (!e.target.closest?.("[data-ts-stage]") || !this.s.src) return;
        // With the pen or eraser the wheel sizes the brush; with a shape it does nothing.
        if (this.tool === "pen" || this.tool === "erase") { e.preventDefault(); return this.#setBrush(this.brush + ((e.deltaY || e.deltaX) < 0 ? 1 : -1)); }
        if (this.popping) return;
        e.preventDefault();
        const up = (e.deltaY || e.deltaX) < 0;
        if (e.shiftKey) this.#set({ rot: clamp("rot", this.s.rot + (up ? 5 : -5)) });
        else this.#set({ zoom: clamp("zoom", this.s.zoom * (up ? 1.08 : 1 / 1.08)) });
      }, { passive: false });
      sc.listen(el, "input", (e) => {
        const f = e.target.dataset?.tsField;
        if (f === "brush") return this.#setBrush(Number(e.target.value));
        if (f === "zoom" || f === "rot" || f === "opacity" || f === "bgOpacity") this.#set({ [f]: Number(e.target.value) }, f === "opacity" || f === "bgOpacity");
        else if (f === "color" || f === "bgColor") this.#set({ [f]: e.target.value, ...(f === "color" ? { rarity: null } : {}) }, true);
      });
      sc.listen(el, "change", (e) => {
        if (e.target.dataset?.tsField !== "group") return;
        const g = groupFor(groups(), { id: e.target.value });
        Object.assign(this.s, { group: g.id, ...groupLook(g) });
        this.render();
      });
      sc.listen(el, "click", (e) => {
        const tool = e.target.closest?.("[data-ts-tool]")?.dataset.tsTool;
        if (tool) { this.tool = tool; return this.render(); }
        const b = e.target.closest?.("[data-ts-border]")?.dataset.tsBorder;
        const bg = e.target.closest?.("[data-ts-bg]")?.dataset.tsBg;
        const rarity = e.target.closest?.("[data-ts-rarity]")?.dataset.tsRarity;
        // The rarity in use, pressed again, gives the ring its colour back.
        if (rarity) { this.s.rarity = this.s.rarity === rarity ? null : rarity; if (this.s.border === "none") this.s.border = DEFAULT_STAMP.border; return this.render(); }
        if (b === "custom") return this.#custom();
        if (b) { this.s.border = b; if (!isPictureBorder(b) && this.s.color === NATURAL) this.s.color = null; return this.render(); }
        if (bg) { this.s.bg = bg; return this.render(); }
      });
    }

    /** Change the stamp; `restyle`: the ring or background changed too (their pictures are redrawn). */
    #set(patch, restyle = false) {
      Object.assign(this.s, patch);
      for (const [k, v] of Object.entries(patch)) {
        const out = this.element?.querySelector(`[data-ts-out="${k}"]`);
        if (out) out.textContent = k === "rot" ? `${v}°` : `${Math.round(v)}%`;
        const input = this.element?.querySelector(`input[type=range][data-ts-field="${k}"]`);
        if (input && Number(input.value) !== v) input.value = String(v);
      }
      if (patch.color !== undefined || patch.bgColor !== undefined) {
        for (const w of ["color", "bgColor"]) this.element?.querySelector(`[data-action=bxfTsGroupColour][data-which=${w}]`)?.classList.toggle("is-on", !this.s[w] && !(w === "color" && this.s.rarity));
        this.element?.querySelector("[data-action=bxfTsNatural]")?.classList.toggle("is-on", this.s.color === NATURAL && !this.s.rarity);
        if (patch.rarity === null) for (const b of this.element?.querySelectorAll("[data-ts-rarity].is-on") ?? []) { b.classList.remove("is-on"); b.setAttribute("aria-pressed", "false"); }
      }
      if (!restyle) return this.#draw();
      // Colours change many times a second while a picker is dragged: redraw once per frame.
      if (this.pending) return;
      this.pending = env.requestAnimationFrame(async () => { this.pending = null; this.#tiles(); await this.#reload(); });
    }

    /** The style tiles, drawn in the current colours. */
    #tiles() { if (this.element) paintTiles(this.element, this.s, this.group); }

    async #reload() {
      const n = (this.loads = (this.loads ?? 0) + 1);
      const layers = await stampLayers(env.document, { stamp: this.s, group: this.group });
      // A newer load started meanwhile (fast colour changes): keep that one.
      if (n !== this.loads) return;
      if (this.s.src && !layers.img) notices.warn(L("BUXA.Ts.PictureFailed"));
      this.layers = layers;
      layers.live?.paint(0);
      this.#draw();
      this.#live(layers);
    }

    /** A rarity's ring is alive in the preview too, as it will be on the map. */
    #live(layers) {
      if (!layers.live || !this.s.moves || !ringsMove(env.document)) return;
      let last = 0;
      const step = (now) => {
        if (this.layers !== layers || !this.element?.isConnected || !this.s.moves) return;
        if (now - last > 33) { last = now; layers.live.paint(now / 1000); this.#draw(); }
        env.requestAnimationFrame(step);
      };
      env.requestAnimationFrame(step);
    }

    #draw() {
      const c = this.element?.querySelector("[data-ts-canvas]");
      if (c && this.layers) drawStamp(c, this.s, this.layers, { outline: this.popping, room: this.#room() > 1, ghost: this.showAll });
    }

    /** While popping out (or with a pop-out) the preview leaves the room the saved token will have. */
    #room() { return this.popping || needsRoom(this.s) || ringGlows(this.s) ? POP_SCALE : 1; }

    /** Where the pointer is on the picture ([u, v]), or null before the picture has loaded. */
    #toPicture(e) {
      const c = this.element?.querySelector("[data-ts-canvas]");
      const img = this.layers?.img;
      if (!c || !img) return null;
      const r = c.getBoundingClientRect();
      const k = this.#room();
      const tx = ((e.clientX - r.left) / Math.max(1, r.width)) * TOKEN_PX * k - (TOKEN_PX * (k - 1)) / 2;
      const ty = ((e.clientY - r.top) / Math.max(1, r.height)) * TOKEN_PX * k - (TOKEN_PX * (k - 1)) / 2;
      return popPoint(this.s, img.naturalWidth || img.width, img.naturalHeight || img.height, tx, ty, TOKEN_PX);
    }

    static #showAll() { this.showAll = !this.showAll; this.render(); }

    /** Pen / eraser width: % of the token → share of the picture's width (so it keeps its size on the picture). */
    #brushW() {
      const img = this.layers?.img;
      if (!img) return 0.04;
      const p = placeImage(this.s, img.naturalWidth || img.width, img.naturalHeight || img.height, TOKEN_PX);
      return ((this.brush / 100) * TOKEN_PX) / Math.max(1, p.w);
    }
    #setBrush(v) {
      this.brush = Math.min(30, Math.max(1, Math.round(v)));
      const out = this.element?.querySelector("[data-ts-out=brush]");
      if (out) out.textContent = `${this.brush}%`;
      const input = this.element?.querySelector("input[data-ts-field=brush]");
      if (input && Number(input.value) !== this.brush) input.value = String(this.brush);
    }
    static #popClear() { this.s.pop = []; this.render(); }
    static #popUndo() { this.s.pop = readPop(this.s.pop).slice(0, -1); this.render(); }

    static #centre() { this.#set({ zoom: 100, x: 0, y: 0, rot: 0 }); }

    static async #picture() {
      const path = await pickImage({ current: this.s.src, last: true });
      if (!path || typeof path !== "string") return;
      Object.assign(this.s, { src: path, zoom: 100, x: 0, y: 0, rot: 0 });
      this.render();
    }

    async #custom() {
      const path = await pickImage({ current: this.s.borderImg, last: true });
      if (!path || typeof path !== "string") { if (this.s.borderImg) { this.s.border = "custom"; this.render(); } return; }
      Object.assign(this.s, { border: "custom", borderImg: path });
      this.render();
    }

    static #natural() { this.#set({ color: NATURAL, rarity: null }, true); this.render(); }
    static #animated(_e, el) { this.animated = el.getAttribute("aria-pressed") !== "true"; this.render(); }
    static #moves() { this.s.moves = !this.s.moves; this.render(); }

    static #groupColour(_e, el) { this.#set({ [el.dataset.which]: null, ...(el.dataset.which === "color" ? { rarity: null } : {}) }, true); this.render(); }

    static async #save(_e, button) {
      if (this.busy || !this.s.src) return;
      this.busy = true;
      button.disabled = true;
      try {
        const blobs = await exportStamp(env.document, this.s, this.group);
        const paths = await files.save(this.actor, blobs);
        if (!paths) throw new Error("upload");
        await this.onSave?.({ ...this.s, group: this.s.group ?? this.group.id, token: paths.token, face: paths.face });
        notices.info(F("BUXA.Ts.Saved", { name: this.label }));
        this.close();
      } catch (err) {
        notices.warn(L(err?.message === "tainted" ? "BUXA.Ts.Tainted" : "BUXA.Ts.SaveFailed"));
        button.disabled = false;
      } finally { this.busy = false; }
    }
  }
  return TokenStamper;
}
