import { groupById } from "../../core/city/city.mjs";
import { esc } from "../../core/html.mjs";
import { btn } from "../base/kit.mjs";
import { patch } from "../base/patch.mjs";
import { wireItemTooltip } from "../base/item-tooltip.mjs";
import { makeSortable } from "../base/sortable.mjs";
import { enhanceFormulaBoxes } from "../base/formula-box.mjs";
import { worldFormulaNames } from "../base/formula-context.mjs";
import { enhanceTextBoxes } from "../base/text-tools.mjs";
import { workNames } from "./city-words.mjs";
import { buildHtml, groupCard, seen, townHtml } from "./town-view.mjs";
import { depositHtml, storesHtml } from "./store-view.mjs";
import { economyHtml } from "./economy-view.mjs";
import { boardHtml, writeHtml } from "./board-view.mjs";
import { configHtml } from "./config-view.mjs";
import { placeHead, placeHtml } from "./place-view.mjs";
import { createCityActs } from "./city-acts.mjs";
import { createCityConfig } from "./city-config.mjs";

/**
 * The city's window (docs/CITY_PLAN.md): the sheet of a city's actor, so it opens from the Actors list, a link in a text,
 * the scene and the Party Sheet alike, and Foundry redraws it on every change. Nothing in it is ever reopened: each redraw
 * only touches what changed (ui/base/patch).
 * deps: { env, cities (services/city), card (the NPC card), modelOf (city-model.mjs), myActor(), infoHtml(uuid), openCity(uuid, group) }
 * → { CitySheet, PlaceSheet }: a place's window is the same window with one group in it
 */
export function createCityWindow({ env, gateway, applications, BuxaAppMixin, cities, card, modelOf, myActor, infoHtml, openCity }) {
  const TABS = ["town", "store", "economy", "board"];

  class BuxaCitySheet extends BuxaAppMixin(applications.api.DocumentSheetV2) {
    static DEFAULT_OPTIONS = { tag: "div", classes: ["bxf", "bxf-city"], window: { resizable: true }, position: { width: 1040, height: 740 }, form: { handler: undefined, submitOnChange: false, closeOnSubmit: false } };
    constructor(options) {
      super(options);
      this.view = { tab: "town", query: "", sort: "name", period: 7, feed: "all", page: "city", entry: null, build: null, deposit: null, busy: false };
      this.acts = createCityActs({ env, app: this, cities, card, myActor });
      this.config = createCityConfig({ env, app: this, cities, gateway });
    }
    get title() { return this.document.name; }
    /** The one group a place's window shows; null in the city's own. */
    get only() { return null; }
    // Everything here is asked of the GM, so a player who only sees the city can still press its buttons.
    _toggleDisabled() {}

    ask(op, payload = {}) { return this.acts.ask(op, payload); }

    model() { return modelOf(this.document, this.view, this.acts.bagOf); }

    async _renderHTML() { return null; }
    _replaceHTML() { this.draw(); }
    /** Several changes at once (a stack moved, an item gone, coins paid) are one drawing. */
    soon() { this.wait ??= env.requestAnimationFrame(() => { this.wait = null; this.draw(); }); }

    draw() {
      const content = this.element?.querySelector(".window-content");
      const m = content ? this.model() : null;
      if (!m) return;
      this.m = m;
      const only = this.only ? [...m.town, ...m.stores].find((g) => g.id === this.only && seen(m, g)) : null;
      // The place was removed, or hidden from this player, while its window was open.
      if (this.only && !only) { this.close(); return; }
      const { w } = m;
      const title = this.element.querySelector(".window-title");
      if (title) title.textContent = this.title;
      content.classList.add("bxf-k");
      const tabs = [...TABS, ...(m.gm ? ["config"] : [])];
      const page = only ? placeHtml(m, only) : { town: townHtml, store: storesHtml, economy: economyHtml, board: boardHtml, config: configHtml }[m.view.tab](m);
      const first = !content.firstElementChild;
      const over = m.build ? buildHtml(m) : m.view.deposit ? depositHtml(m) : "";
      patch(content, `${only ? placeHead(m, only) : `<header class="bxf-city__top" data-key="top">${m.actor.img ? `<img class="bxf-city__back" data-key="back" src="${esc(m.actor.img)}" alt="">` : ""}<nav class="bxf-city__tabs" role="tablist" data-key="tabs">${tabs.map((t) => `<button type="button" role="tab" aria-selected="${t === m.view.tab}" data-act="tab" data-id="${t}">${esc(w.L(`Tab.${t}`))}</button>`).join("")}</nav><span class="bxf-city__gap"></span><span class="bxf-city__day" data-key="day">${esc(w.F("DayN", { n: m.city.day }))}</span>${m.gm ? `${cities.canUnpass(m.actor) ? btn("unpass", w.L("TakeBack"), { kind: "is-quiet" }) : ""}${btn("pass", w.L("PassTime"), { kind: "is-go" })}` : ""}</header>`}
<div class="bxf-city__page is-${m.view.tab}" data-key="page-${m.view.tab}" role="tabpanel">${page}</div>${over ? `<div class="bxf-city__over" data-key="over"><div class="bxf-city__sheet" data-key="sheet">${over}</div></div>` : ""}`);
      const write = content.querySelector(".bxf-city__write");
      if (write && !write.firstElementChild) write.innerHTML = writeHtml(w);
      enhanceTextBoxes(content);
      if (m.view.tab === "config") this.#formulas();
      if (this.drawn !== m.view.tab && !first) content.querySelector(".bxf-city__page")?.animate?.([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], { duration: 180, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
      this.drawn = m.view.tab;
      if (this.found) this.#showFound(content);
    }
    /** Escape closes the panel over the page first, then the window (ui/base/escape-stack). */
    stepBack() {
      if (!this.view.build && !this.view.deposit) return false;
      this.show({ build: null, deposit: null });
      return true;
    }

    /** Opens on one group (from the map, an NPC's card): its tab, scrolled to it and lit for a moment. */
    focusGroup(id) {
      const g = cities.read(this.document)?.groups.find((x) => x.id === id);
      if (!g) return;
      Object.assign(this.view, { tab: g.side, query: "", build: null, deposit: null });
      this.found = id;
      if (this.rendered) this.draw();
    }
    #showFound(content) {
      const el = this.found && content.querySelector(`.bxf-city__group[data-key="g-${CSS.escape(this.found)}"]`);
      this.found = null;
      if (!el) return;
      el.scrollIntoView({ block: "nearest" });
      el.classList.add("is-found");
      env.setTimeout(() => el.classList.remove("is-found"), 1400);
    }

    show(change) { Object.assign(this.view, change); this.draw(); }

    async _onRender(context, options) {
      await super._onRender(context, options);
      // The base window gave the formula boxes the world's names; a city's formulas know the NPC proficiencies too.
      if (this.view.tab === "config" && this.m) this.#formulas();
    }
    #formulas() { enhanceFormulaBoxes(this.element, { names: [...worldFormulaNames(), ...workNames(this.m.skills)], sample: null }); }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const el = this.element;
      const on = (type, fn, o) => this.bxfScope.listen(el, type, fn, o);
      on("click", (e) => this.#click(e));
      on("dblclick", (e) => { const p = e.target.closest("[data-person]"); if (p) this.acts.openCard(p.dataset.person); });
      on("contextmenu", (e) => this.acts.menu(e));
      on("input", (e) => this.#input(e));
      on("change", (e) => this.#change(e));
      on("keydown", (e) => { if (e.key === "Enter" && e.target.matches("[data-num]")) e.target.blur(); if (e.key === "Escape" && e.target.closest(".bxf-city__over") && this.stepBack()) e.preventDefault(); });
      this.acts.wireDrag(on);
      wireItemTooltip(el, { scope: this.bxfScope, selector: "[data-group-card]", delay: 500, build: async (x) => { const g = [...this.m.town, ...this.m.stores].find((y) => y.id === x.dataset.groupCard); return g ? groupCard(this.m, g) : null; } });
      wireItemTooltip(el, { scope: this.bxfScope, selector: "[data-person]", delay: 450, build: async (x) => this.acts.personTip(x.dataset.person) });
      wireItemTooltip(el, { scope: this.bxfScope, selector: ".bxf-city__slot", delay: 450, build: async (x) => (x.dataset.uuid ? infoHtml(x.dataset.uuid) : null) });
      makeSortable(el, { scope: this.bxfScope, list: ".bxf-city__entries", item: ".bxf-city__erow", handle: ".bxf-city__grip", idOf: (x) => x.dataset.id, onDrop: (ids) => this.config.order(ids) });
      const mine = (d) => { const a = d?.documentName === "Actor" ? d : d?.parent; return a && (a === this.m?.me || this.m?.city.people.some((p) => p.uuid === a.uuid)); };
      const hooks = [["updateScene", () => { if (this.view.tab === "config") this.soon(); }], ["updateActor", (a) => { if (a !== this.document && mine(a)) this.soon(); }], ["controlToken", () => { if (this.m?.gm) this.soon(); }],
        ...["createItem", "updateItem", "deleteItem"].map((h) => [h, (i) => { if (i.parent === this.document || mine(i) || !i.parent) this.soon(); }])];
      for (const [name, fn] of hooks) { const id = env.Hooks.on(name, fn); this.bxfScope.add(() => env.Hooks.off(name, id)); }
    }

    #click(e) {
      const set = e.target.closest("[data-set]");
      const flipped = e.target.closest("[data-flip]");
      const stepped = e.target.closest("[data-step]");
      const act = e.target.closest("[data-act]");
      if (set) return this.#value(set.dataset.set, set.dataset.value);
      if (flipped) {
        if (flipped.dataset.flip.startsWith("map-open:")) return this.config.linkMap(flipped.dataset.flip.slice(9), flipped.getAttribute("aria-checked") !== "true");
        if (flipped.dataset.flip.includes("/")) return this.config.set(flipped.dataset.flip, flipped.getAttribute("aria-checked") !== "true");
        return flipped.setAttribute("aria-checked", String(flipped.getAttribute("aria-checked") !== "true"));
      }
      if (stepped) { const input = stepped.parentElement.querySelector("[data-num]"); return this.#number(input, Number(stepped.dataset.by)); }
      if (!act || act.disabled) return undefined;
      const id = act.dataset.id;
      const own = { "open-city": () => openCity(this.document.uuid, id), tab: () => this.show({ tab: id, build: null, deposit: null }), "build-close": () => this.show({ build: null, deposit: null }), "build-pick": () => this.show({ build: { ...this.view.build, kind: id, option: null, name: "" } }), "build-option": () => this.show({ build: { ...this.view.build, option: id } }),
        page: () => this.show({ page: id, entry: null }), "open-entry": () => this.show({ entry: id }) }[act.dataset.act];
      if (own) return own();
      return this.acts.run(act) ?? this.config.run(act);
    }
    #value(name, value) {
      if (name.includes("/")) return this.config.set(name, /\/every$|\/days$/.test(name) ? Number(value) : value);
      if (name === "build-from") return this.show({ build: { ...this.view.build, from: value } });
      if (name === "period") return this.show({ period: Number(value) || (["1", "7", "30"].includes(String(this.view.period)) ? 14 : this.view.period) });
      if (name === "sort" || name === "feed") return this.show({ [name]: value });
      return undefined;
    }
    #number(input, by = 0) {
      const dec = Boolean(input.closest("[data-dec]"));
      const n = Number(String(input.value).replace(",", "."));
      const lo = Number(input.dataset.min);
      const hi = Number(input.dataset.max);
      if (!Number.isFinite(n) || String(input.value).trim() === "") return this.draw();
      const next = Math.min(hi, Math.max(lo, (dec ? Math.round(n * 100) / 100 : Math.round(n)) + by));
      input.value = String(next);
      const name = input.dataset.num;
      if (name.includes("/")) return this.config.set(name, next, { slow: by !== 0 });
      if (name === "period-n") return this.show({ period: next });
      if (name === "deposit-n") return this.show({ deposit: { ...this.view.deposit, n: next } });
      return undefined;
    }
    #input(e) {
      const t = e.target;
      if (t.matches("[data-find]")) return this.show({ query: t.value.trim() });
      if (t.matches("[data-deposit-find]")) return this.show({ deposit: { ...this.view.deposit, query: t.value } });
      if (t.matches("[data-build-name]")) { this.view.build.name = t.value; return undefined; }
      // Long texts save while they are written; the box itself is never drawn again.
      if (t.matches("textarea[data-text]")) this.config.later(t.dataset.text, t.value);
      return undefined;
    }
    #change(e) {
      const t = e.target;
      if (t.matches("[data-num]")) return this.#number(t);
      if (t.matches("[data-city-name]")) return this.config.rename(t.value);
      if (t.matches("[data-map-add]")) return t.value ? this.config.linkMap(t.value, true) : undefined;
      if (t.dataset.text) return this.config.set(t.dataset.text, t.value);
      if (t.dataset.path?.includes("/")) return this.config.set(t.dataset.path, t.value);
      return undefined;
    }
    _onClose(options) { this.config.flush(); super._onClose?.(options); }
  }

  class BuxaPlaceSheet extends BuxaCitySheet {
    static DEFAULT_OPTIONS = { classes: ["bxf-place"], position: { width: 780, height: 540 } };
    constructor({ group, ...options }) {
      super({ ...options, id: `bxf-place-${options.document.id}-${group}` });
      this.group = group;
      this.view.tab = cities.read(options.document)?.groups.find((g) => g.id === group)?.side ?? "town";
    }
    get only() { return this.group; }
    get title() { const city = cities.read(this.document); return (city && groupById(city, this.group)?.name) || this.document.name; }
  }
  return { CitySheet: BuxaCitySheet, PlaceSheet: BuxaPlaceSheet };
}
