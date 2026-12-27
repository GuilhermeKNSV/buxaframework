import { FLAT_ONLY } from "../../core/gives/catalog.mjs";
import { TEMPLATE_ROOT, MODULE_ID } from "../../data/module.mjs";
import { readCategories } from "../../core/categories/categories.mjs";
import { notices } from "../base/notices.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { effectDrag, EFFECT_DRAG_TYPE } from "../base/effect-drag.mjs";
import { deepClone } from "../../core/deep.mjs";
import { getPath, setPath, coerce, errorsByPath } from "../../core/forms.mjs";
import { descriptionOf } from "../../core/items/writing.mjs";
import { buildEffectListView, buildEffectEditorView, sayOpts } from "./effects-context.mjs";
import { defaultCounter } from "../../core/effects/stacks.mjs";
import { newAction } from "../../core/effects/rules.mjs";
import { lifeAdds, lifeAdd, lifeDrop, lifeWake, lifeMove } from "../../core/effects/life.mjs";
import { openPopover } from "../base/popover.mjs";
import { cycleDtype, toggleStatus, toggleBlock } from "./effects-extras-view.mjs";
import { esc } from "../../core/html.mjs";
import { plusLists, plusEdit } from "../options/plus-page.mjs";
import { registerSettingsRun } from "./settings-runs.mjs";

/**
 * The Effects windows (M5-5; owner pick board 10 B, design m5/EffectWindow board 11): a list of every effect and a
 * one-page editor per effect. GM only. The editor edits an in-memory draft; nothing is written until Save.
 * deps: { env, effects (services/effects.mjs), resourceChoices() }
 */
export function createEffectWindows({ api }, BuxaAppMixin, { env, effects, resourceChoices, showList = null }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const attributes = () => Object.entries(env.CONFIG.DND5E?.abilities ?? {}).map(([key, a]) => ({ key, label: L(a.label ?? key) }));
  const info = (uuid) => { const r = effects.list().find((x) => x.uuid === uuid); return r ? { name: r.name, img: r.img } : null; };
  // Conditions (dnd5e's own list) and damage types for the extra options.
  const statuses = () => (env.CONFIG.statusEffects ?? []).filter((s) => s.id).map((s) => ({ id: s.id, label: L(s.name ?? s.label ?? s.id), img: s.img ?? s.icon ?? "" }));
  const dtypes = () => Object.entries(env.CONFIG.DND5E?.damageTypes ?? {}).map(([id, d]) => ({ id, label: L(d.label ?? id) }));
  const opts = () => ({ L, F, statuses: statuses(), dtypes: dtypes(), cats: readCategories(env.game.settings.get(MODULE_ID, "categories")).list, resources: resourceChoices(), attributes: attributes(), effectInfo: info, effectName: (uuid) => info(uuid)?.name });
  const watchItems = (app, fn) => {
    for (const hook of ["createItem", "updateItem", "deleteItem"]) {
      const id = env.Hooks.on(hook, (item) => { if (!item.parent) fn(item, hook); });
      app.bxfScope.add(() => env.Hooks.off(hook, id));
    }
  };
  const drafts = new Map();

  class EffectEditor extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-fx-editor"],
      window: { resizable: true },
      position: { width: 1120, height: 780 }
    };
    static PARTS = {
      page: { template: `${TEMPLATE_ROOT}/effects/editor-page.hbs`, scrollable: [".bxf-fx__page"] },
      summary: { template: `${TEMPLATE_ROOT}/effects/editor-summary.hbs` },
      footer: { template: `${TEMPLATE_ROOT}/effects/editor-footer.hbs` }
    };

    item; d; errors = {}; ui = { open: null, more: false };
    constructor(options) {
      super(options);
      this.item = options.item;
      const saved = drafts.get(this.item.uuid);
      if (saved) { this.d = saved; } else this.#reset();
    }
    get title() { return F("BUXA.Fx.EditorTitle", { name: this.d.name || this.item.name }); }
    get bxfStateKey() { return `fx-editor:${this.item.uuid}`; }

    #reset() {
      const row = effects.list().find((r) => r.id === this.item.id);
      this.d = row
        ? { name: row.name, img: row.img, rarity: row.rarity, effect: deepClone(row.effect), description: descriptionOf(row.rules).text, dirty: false }
        : { name: this.item.name, img: this.item.img, rarity: "common", effect: null, description: "", dirty: false };
      this.errors = {};
      drafts.delete(this.item.uuid);
    }

    async _prepareContext(options) {
      return { ...(await super._prepareContext(options)), ...buildEffectEditorView(this.d, this.errors, this.#opts(), this.ui) };
    }

    #opts() {
      const o = opts();
      return { ...o, lists: plusLists(env, { resources: o.resources, cats: o.cats }) };
    }

    /** A line was added, taken out, moved or opened: the effect it leaves, and the line to open. */
    async #life(effect, open = this.ui.open, added = false) {
      this.ui.open = open;
      if (effect !== this.d.effect) await this.#change("effect", effect);
      else await this.render({ parts: ["page"] });
      // A line just added: its first number or name is ready to type in.
      const line = added && open ? this.element?.querySelector(".bxf-fx__li.is-open") : null;
      line?.scrollIntoView({ block: "nearest" });
      line?.querySelector('.bxf-fx__ctl input[type="text"]')?.select();
    }

    #change(path, value, parts = ["page", "summary", "footer"]) {
      this.d = path.startsWith("effect.plus.") ? { ...this.d, effect: plusEdit(this.d.effect, path.slice(7), value, "effect") ?? this.d.effect } : setPath(this.d, path, value);
      this.d.dirty = true;
      drafts.set(this.item.uuid, this.d);
      return parts ? this.render({ parts }) : undefined;
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const sc = this.bxfScope;
      sc.listen(this.element, "click", (e) => this.#onClick(e));
      // Typing only touches the draft; the summary and footer follow without redrawing the field being typed in.
      sc.listen(this.element, "input", (e) => {
        const path = e.target.dataset?.path;
        if (!path || e.target.type === "checkbox" || e.target.tagName === "SELECT") return;
        this.#change(path, coerce(e.target.value, e.target.dataset.type ?? "text"), ["summary", "footer"]);
      });
      sc.listen(this.element, "change", (e) => {
        const t = e.target;
        if (t.dataset?.modTarget !== undefined) {
          const [kind, key, field = "value"] = t.value.split(":");
          const i = Number(t.dataset.modTarget);
          // AC, speed, initiative and damage dealt/taken take a flat amount only.
          const mods = this.d.effect.modifiers.map((m, j) => (j === i ? { ...m, target: { kind, key, field }, mode: FLAT_ONLY.has(`${kind}:${key}`) ? "flat" : m.mode } : m));
          return this.#change("effect.modifiers", mods);
        }
        if (t.dataset?.addAction !== undefined) {
          const i = Number(t.dataset.addAction);
          if (!t.value) return;
          return this.#change(`effect.rules.${i}.do`, [...(this.d.effect.rules[i].do ?? []), newAction(t.value, resourceChoices()[0]?.id ?? "hp")]);
        }
        if (!t.dataset?.path) return;
        if (t.type === "checkbox") return this.#change(t.dataset.path, t.checked);
        if (t.dataset.path === "effect.ends.save.ability") {
          const cur = this.d.effect.ends?.save;
          return this.#change("effect.ends.save", { ability: t.value, dc: cur?.dc ?? 12, at: cur?.at ?? "end" });
        }
        if (t.tagName === "SELECT" && t.dataset.path.endsWith(".dtype")) return this.#change(t.dataset.path, t.value || null);
        // A rule's "when" changes as a whole: "count reaches" comes with a count and a mode.
        if (t.tagName === "SELECT" && t.dataset.path.endsWith(".when.kind")) return this.#change(t.dataset.path.slice(0, -5), t.value === "reaches" ? { kind: t.value, n: 3, mode: "every" } : { kind: t.value });
        if (t.tagName === "SELECT") return this.#change(t.dataset.path, t.value);
        this.render({ parts: ["page"] });
      });
      watchItems(this, (item, hook) => {
        if (item.id !== this.item.id) return;
        if (hook === "deleteItem") { drafts.delete(this.item.uuid); this.close(); return; }
        if (!this.d.dirty) { this.#reset(); this.render(); }
      });
    }

    async #onClick(e) {
      const segBtn = e.target.closest?.("[data-seg-path]");
      if (segBtn) return this.#seg(segBtn.dataset.segPath, segBtn.dataset.segValue);
      const act = e.target.closest?.("[data-fx]");
      if (!act) return;
      const { fx, index } = act.dataset;
      const e2 = this.d.effect;
      switch (fx) {
        case "img": {
          const path = await pickImage({ current: this.d.img, type: "image" });
          if (path) this.#change("img", path);
          break;
        }
        case "more": this.ui.more = !this.ui.more; return this.render({ parts: ["page"] });
        case "open": return this.#life(e2, this.ui.open === act.dataset.id ? null : act.dataset.id);
        case "add": return this.#pickLine(act);
        case "drop": return this.#life(lifeDrop(e2, act.dataset.id), null);
        case "wake": return this.#life(lifeWake(e2, act.dataset.id));
        case "move": { const m = lifeMove(e2, act.dataset.id, act.dataset.to); return this.#life(m.effect, m.open); }
        case "step": {
          const { path, by, min, max } = act.dataset;
          const now = Number(getPath(this.d, path)) || 0;
          return this.#change(path, Math.min(Number(max), Math.max(Number(min), now + Number(by) * (e.shiftKey ? 5 : 1))));
        }
        case "status": return this.#change("effect.extra", toggleStatus(e2.extra, act.dataset.value));
        case "block": return this.#change("effect.extra", toggleBlock(e2.extra, act.dataset.value));
        case "dtype": return this.#change("effect.extra", cycleDtype(e2.extra, act.dataset.value));
        case "pickAura": return this.#pickEffect(act, (uuid) => this.#change("effect.aura.give", uuid));
        // Board 68: a stack's max (or none), and what it turns into at the max.
        case "maxOn": return this.#change("effect.counter.max", e2.counter?.max > 0 ? e2.counter.max : 3);
        case "maxOff": return this.#change("effect.counter.max", 0);
        case "pickInto": return this.#pickInto(act);
        case "removeAction": {
          const i = Number(index);
          return this.#change(`effect.rules.${i}.do`, e2.rules[i].do.filter((_, j) => j !== Number(act.dataset.action)));
        }
        case "pickRuleEffect": return this.#pickEffect(act, (uuid) => this.#change(act.dataset.path, uuid));
        case "save": return this.#save();
        case "discard": this.#reset(); this.ui.open = null; return this.render();
        case "delete": return this.#delete();
      }
      return undefined;
    }

    /** Segmented choices; changing how an amount is given resets its value to something valid for it. */
    #seg(path, value) {
      // Board 68: a stack is an effect with a counter; its timers decide whether it is timed.
      if (path === "effect.kind") {
        const e = this.d.effect;
        if ((e.kind ?? "effect") === value) return undefined;
        if (value === "stack") {
          const does = e.modifiers.length > 0 || Object.values(e.triggers).some((t) => t.on && t.payloads.length);
          const counter = e.counter ?? { ...defaultCounter(), max: e.stack?.rule === "stack" ? e.stack.max : 3, does, timers: e.mode === "timed" ? "shared" : "none" };
          return this.#change("effect", { ...e, kind: "stack", counter, mode: counter.timers === "none" ? "permanent" : "timed", stack: { ...e.stack, rule: "stack" } });
        }
        return this.#change("effect", { ...e, kind: "effect" });
      }
      if (path === "effect.counter.timers") {
        const c = this.d.effect.counter;
        const counter = { ...c, timers: value, again: value === "each" && c.again === "extend" ? "keep" : c.again, atMax: value === "none" && c.atMax === "refresh" ? "ignore" : c.atMax };
        return this.#change("effect", { ...this.d.effect, counter, mode: value === "none" ? "permanent" : "timed", turns: this.d.effect.turns || 2 });
      }
      if (path === "effect.mapTip") return this.#change(path, value === "1");
      if (path === "effect.counter.perSource") return this.#change(path, value === "1");
      if (path === "effect.extra.shield.mode") return this.#change("effect.extra.shield", { mode: value, value: value === "dice" ? "2d6" : 10 });
      if (path.endsWith(".amount.mode")) {
        const start = { dice: "1d4", flat: 1, percent: 10 }[value];
        return this.#change(path.replace(/\.mode$/, ""), { mode: value, value: start });
      }
      if (getPath(this.d, path) === value) return undefined;
      return this.#change(path, value);
    }

    /** "+ Add" of a moment: a searchable list of what it can still get; a search looks through every moment. */
    #pickLine(anchor) {
      const at = anchor.dataset.moment;
      const say = sayOpts(this.#opts());
      const all = lifeAdds(this.d.effect, say);
      const row = (x) => `<button type="button" class="bxf-fx-add__row" data-pop="${esc(x.id)}" data-at="${x.at}" data-words="${esc(`${x.label} ${x.words}`.toLowerCase())}"${x.at === at ? "" : " hidden"}><span>${esc(x.label)}</span><small${x.at === at ? " hidden" : ""}>${esc(L(`BUXA.Fx.Life.Moment.${x.at}`))}</small></button>`;
      const groups = [...new Set(all.map((x) => x.group))];
      const html = `<div class="bxf-fx-add"><label class="bxf-give__search"><i class="fa-solid fa-magnifying-glass" inert></i><input type="search" data-add-search placeholder="${esc(L("BUXA.Fx.Life.Find"))}" aria-label="${esc(L("BUXA.Fx.Life.Find"))}"></label><div class="bxf-fx-add__list">${groups.map((g) => `<section>${g ? `<h4>${esc(g)}</h4>` : ""}${all.filter((x) => x.group === g).sort((a, b) => (b.at === at) - (a.at === at)).map(row).join("")}</section>`).join("")}<p hidden>${esc(L("BUXA.Fx.NoMatch"))}</p></div></div>`;
      openPopover(this.element, anchor, html, {
        scope: this.bxfScope, className: "bxf-pop--fxadd",
        onClick: (b, close) => {
          close();
          const next = lifeAdd(this.d.effect, b.dataset.pop, { newId: env.foundry.utils.randomID(8), resource: resourceChoices().find((r) => r.id === "hp")?.id ?? resourceChoices()[0]?.id ?? "hp" });
          this.#life(next.effect, next.open, true);
        }
      });
      const pop = this.element.querySelector(".bxf-pop--fxadd");
      const input = pop?.querySelector("[data-add-search]");
      const show = () => {
        const q = input.value.toLowerCase().trim();
        for (const b of pop.querySelectorAll("[data-pop]")) {
          b.hidden = q ? !q.split(/\s+/).every((w) => b.dataset.words.includes(w)) : b.dataset.at !== at;
          b.querySelector("small").hidden = b.dataset.at === at;
        }
        let any = false;
        for (const s of pop.querySelectorAll("section")) { s.hidden = !s.querySelector("[data-pop]:not([hidden])"); any ||= !s.hidden; }
        pop.querySelector("p").hidden = any;
      };
      if (!input) return;
      show();
      input.addEventListener("input", show);
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); pop.querySelector("section:not([hidden]) [data-pop]:not([hidden])")?.click(); } });
      input.focus();
    }

    /** What a stack turns into at its max: a small picker of every other effect, with pictures. */
    #pickInto(anchor) {
      return this.#pickEffect(anchor, (uuid) => this.#change("effect.counter.into", { uuid, count: this.d.effect.counter?.into?.count ?? 1 }));
    }

    #pickEffect(anchor, onPick) {
      const rows = effects.list().filter((r) => r.id !== this.item.id).sort((a, b) => a.name.localeCompare(b.name));
      const tiles = rows.map((r) => `<button type="button" class="bxf-give__tile" data-pop="${esc(r.uuid)}" data-words="${esc(r.name.toLowerCase())}"><span class="bxf-giveic"><img src="${esc(r.img)}" alt=""></span><span class="bxf-give__name"><b>${esc(r.name)}</b><small>${esc(r.line ?? "")}</small></span></button>`).join("");
      const html = `<div class="bxf-give"><label class="bxf-give__search"><i class="fa-solid fa-magnifying-glass" inert></i><input type="search" data-give-search placeholder="${esc(L("BUXA.Fx.PickInto"))}" aria-label="${esc(L("BUXA.Fx.PickInto"))}"></label><div class="bxf-give__list"><div class="bxf-give__tiles">${tiles || `<p class="bxf-fx__note">${esc(L("BUXA.Fx.NoOtherEffects"))}</p>`}</div></div></div>`;
      openPopover(this.element, anchor, html, {
        scope: this.bxfScope, className: "bxf-pop--give",
        onClick: (b, close) => { close(); onPick(b.dataset.pop); }
      });
      const pop = this.element.querySelector(".bxf-pop--give");
      const input = pop?.querySelector("[data-give-search]");
      input?.addEventListener("input", () => {
        const q = input.value.toLowerCase().trim();
        for (const t of pop.querySelectorAll(".bxf-give__tile")) t.hidden = Boolean(q) && !t.dataset.words.includes(q);
      });
      input?.focus();
    }

    async #save() {
      const res = await effects.save(this.item, this.d);
      if (!res.ok) {
        this.errors = errorsByPath(res.problems);
        if (res.problems.length) notices.warn(F("BUXA.Config.FixProblems", { count: res.problems.length }));
        // Open the first line that needs fixing.
        this.ui.open = buildEffectEditorView(this.d, this.errors, this.#opts(), this.ui).life.firstBad ?? this.ui.open;
        return this.render();
      }
      drafts.delete(this.item.uuid);
      this.d.dirty = false;
      this.errors = {};
      notices.info(F("BUXA.Fx.Saved", { name: this.d.name }));
      return this.render();
    }

    async #delete() {
      const ok = await api.DialogV2.confirm({ window: { title: L("BUXA.Fx.DeleteTitle") }, content: `<p>${F("BUXA.Fx.DeleteAsk", { name: env.foundry.utils.escapeHTML(this.item.name) })}</p>`, classes: ["bxf", "bxf-dialog"] });
      if (!ok) return;
      drafts.delete(this.item.uuid);
      await effects.remove(this.item);
    }
  }

  class EffectList extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: "bxf-effects",
      classes: ["bxf", "bxf-fx-list"],
      window: { title: "BUXA.Fx.Window", resizable: true },
      position: { width: 420, height: 700 }
    };
    static PARTS = {
      head: { template: `${TEMPLATE_ROOT}/effects/list-head.hbs` },
      rows: { template: `${TEMPLATE_ROOT}/effects/list-rows.hbs`, scrollable: [".bxf-fxl__rows"] }
    };
    s = { search: "", filter: "all", selected: null };
    get bxfStateKey() { return "effects-list"; }

    async _prepareContext(options) {
      return { ...(await super._prepareContext(options)), ...buildEffectListView(effects.list(), this.s, opts()) };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const sc = this.bxfScope;
      sc.listen(this.element, "input", (e) => {
        if (e.target.dataset?.fxSearch === undefined) return;
        this.s.search = e.target.value;
        this.render({ parts: ["rows"] });
      });
      sc.listen(this.element, "click", (e) => this.#onClick(e));
      // A row carries standard Item drag data, so it can be dropped on a sheet or a compendium (applying it is M5-6).
      sc.listen(this.element, "dragstart", (e) => {
        const row = e.target.closest?.("[data-fx-row]");
        if (!row) return;
        e.dataTransfer.setData("text/plain", JSON.stringify({ type: "Item", uuid: row.dataset.uuid }));
        e.dataTransfer.setData(EFFECT_DRAG_TYPE, row.dataset.uuid);
        effectDrag.name = row.querySelector("b")?.textContent ?? null;
      });
      sc.listen(this.element, "dragend", () => { effectDrag.name = null; });
      watchItems(this, () => this.render({ parts: ["rows"] }));
    }

    async #onClick(e) {
      const f = e.target.closest?.("[data-fx-filter]")?.dataset.fxFilter;
      if (f) { this.s.filter = f; return this.render(); }
      if (e.target.closest?.("[data-fx-new]")) {
        // One new effect per click: a double click must not make two.
        if (this.creating) return undefined;
        this.creating = true;
        try {
          const item = await effects.create(L("BUXA.Fx.NewName"));
          if (item) { this.s.selected = item.id; openEditor(item); }
        } finally { this.creating = false; }
        return undefined;
      }
      const row = e.target.closest?.("[data-fx-row]");
      if (!row) return undefined;
      this.s.selected = row.dataset.id;
      this.render({ parts: ["rows"] });
      const item = env.game.items.get(row.dataset.id);
      if (item) openEditor(item);
      return undefined;
    }
  }

  function openEditor(item) {
    if (!env.game.user.isGM) return null;
    const id = `bxf-fx-editor-${item.id}`;
    const app = env.foundry.applications.instances.get(id) ?? new EffectEditor({ id, item });
    return app.render({ force: true });
  }
  function openList() {
    if (!env.game.user.isGM) return null;
    return (env.foundry.applications.instances.get("bxf-effects") ?? new EffectList()).render({ force: true });
  }

  /**
   * The Settings → Effects button. Foundry only accepts an ApplicationV2 (or FormApplication) subclass as a menu
   * type (client/helpers/client-settings.mjs registerMenu) and opens it with `new type()` then `render(true)`
   * (client/applications/settings/config.mjs): this one never draws itself, it opens the one Effects list.
   */
  class EffectsMenu extends ApplicationV2 {
    async render() {
      (showList ?? openList)();
      return this;
    }
  }

  registerSettingsRun("openEffects", () => (showList ?? openList)());
  return { openList, openEditor, EffectsMenu, EffectList };
}
