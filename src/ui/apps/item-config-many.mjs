import { MODULE_ID } from "../../data/module.mjs";
import { deepClone } from "../../core/deep.mjs";
import { getPath } from "../../core/forms.mjs";
import { ITEM_RULES_VERSION, validateItemRules, readItemRules } from "../../core/items/rules.mjs";
import { stripForKind } from "../../core/skills/skills.mjs";
import { readCategories } from "../../core/categories/categories.mjs";
import { editableRules, manyBase, mixedPaths, isMixed, manyChanges, changeCount, applyMany, revertChange, categoryCounts, clearedRules } from "../../core/items/many-edit.mjs";
import { notices } from "../base/notices.mjs";
import { clearedTypeChange } from "./item-config-clear.mjs";

/**
 * Board 108 A (owner 2026-12-05): picking several items and pressing Edit opens the real Configure window for all of
 * them. Every page is there; a value they share shows as it is, a value that differs shows "Different" (dashed); a
 * field you change turns gold, and the footer lists each change with ✕ to undo it. Apply writes only those changes to
 * every item (categories are added or removed per item), checks all of them first and puts everything back if one
 * write fails. The preview flips through the items as they will look.
 * deps: { env, gateway, itemDisplay, saveForAll, drafts }
 */
const words = (k) => k.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

export function withManyEdit(Base, { env, gateway, itemDisplay, saveForAll, drafts }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const flagOf = (item) => item._source.flags?.[MODULE_ID]?.item;

  return class BuxaItemConfigMany extends Base {
    static DEFAULT_OPTIONS = { actions: { save: BuxaItemConfigMany.#apply, discard: BuxaItemConfigMany.#reset } };

    /** Configure for one item, or for many (2+) world items with Buxa rules. GM only. null: not for these (effects, plain dnd5e items). */
    static openMany(list) {
      if (!env.game.user.isGM) return null;
      const items = [...new Set(list)].filter((i) => i && !i.pack);
      if (items.some((i) => readItemRules(flagOf(i))?.kind === "effect" || !readItemRules(flagOf(i)))) return null;
      if (items.length < 2) return items[0] ? Base.open(items[0]) : null;
      const id = `bxf-item-config-many-${items.map((i) => i.id).sort().join("").slice(0, 60)}`;
      const existing = env.foundry.applications.instances.get(id);
      if (existing) return existing.render({ force: true });
      return new BuxaItemConfigMany({ id, item: items[0], items }).render({ force: true });
    }

    many = true;
    flip = 0;

    constructor(options) {
      super(options);
      this.items = options.items;
      this.manyRules = this.items.map((i) => editableRules(flagOf(i), itemDisplay?.()?.newItem ?? {}));
      this.manyBase = manyBase(this.manyRules);
      this.manyMixed = mixedPaths(this.manyRules);
      this.manyImg = this.items[0].img;
      this.imgMixed = new Set(this.items.map((i) => i.img)).size > 1;
      if (!this.dirty) { this.draft = deepClone(this.manyBase); this.lastValid = deepClone(this.draft); this.draftImg = this.manyImg; }
      // A kept draft made after Clear item still counts its changes from the cleared rules.
      else if (drafts.get(this.draftKey)?.manyClear) this.#setClear(drafts.get(this.draftKey).manyClear);
    }

    get draftKey() { return `many:${(this.options.items ?? []).map((i) => i.uuid).sort().join("|")}`; }
    get bxfStateKey() { return "config:many"; }
    get title() { return F("BUXA.Many.Title", { n: this.items?.length ?? 0 }); }

    /** After Clear item the changes count from the cleared draft (manyClear: null | "all" | "keep"). */
    manyClear = null;
    #from() { return this.manyClear ? this.clearBase : this.manyBase; }
    #changes() { return manyChanges(this.#from(), this.draft); }
    /** One item's rules before the changes: its own, or cleared like the others. */
    #start(i, own = this.manyRules[i]) { return this.manyClear ? clearedRules(own, this.manyClear, itemDisplay?.()?.newItem ?? {}) : own; }
    #defaultName(item) { return env.CONFIG.Item.documentClass.defaultName?.({ type: item.type }) ?? item.name; }

    /** Clear item for all of them (owner 2026-12-05): shown as one change in the footer, Apply writes it. */
    clearDraft(mode) {
      this.#setClear(mode);
      this.draft = deepClone(this.clearBase); this.lastValid = deepClone(this.draft);
      this.draftImg = mode === "all" ? env.CONFIG.Item.documentClass.DEFAULT_ICON ?? this.manyImg : this.manyImg;
      this.dirty = true; this.errors = {};
      this.#keep();
      this.render({ parts: ["body", "preview"] });
    }
    #setClear(mode) {
      this.manyClear = mode;
      this.clearBase = clearedRules(this.manyBase, mode, itemDisplay?.()?.newItem ?? {});
      this.manyMixed = mode === "keep" ? new Set([...mixedPaths(this.manyRules)].filter((p) => p === "rarity")) : new Set();
    }
    /** Keeps the draft (with its Clear state) for the next opening, as the one-item window does. */
    #keep() { drafts.set(this.draftKey, { draft: this.draft, draftName: this.draftName, draftImg: this.draftImg, dirty: true, cleared: false, manyClear: this.manyClear }); }
    #unclear() {
      this.manyClear = null; this.manyMixed = mixedPaths(this.manyRules);
      this.draft = deepClone(this.manyBase); this.lastValid = deepClone(this.draft); this.draftImg = this.manyImg;
    }

    /** The footer's list: one chip per change, with what it becomes. */
    #chips() {
      const c = this.#changes();
      const cats = new Map(readCategories(env.game.settings.get(MODULE_ID, "categories")).list.map((x) => [x.id, x.name]));
      const show = (v) => (v === null || typeof v !== "object" ? ` → ${String(v === "" ? "—" : v).slice(0, 24)}` : "");
      const label = (path) => path.split(".").filter((p) => !/^\d+$/.test(p)).slice(-2).map(words).join(" ").replace(/^./, (x) => x.toUpperCase());
      const out = [
        ...(this.manyClear ? [{ path: "clear:", text: L(`BUXA.Clear.Chip.${this.manyClear}`) }] : []),
        ...c.set.map(({ path, value }) => ({ path, text: `${label(path)}${show(value)}` })),
        ...c.unset.map((path) => ({ path, text: `${label(path)} → ${L("BUXA.Many.Default")}` })),
        ...c.add.map((id) => ({ path: `cat:${id}`, text: `+ ${cats.get(id) ?? id}` })),
        ...c.remove.map((id) => ({ path: `cat:${id}`, text: `− ${cats.get(id) ?? id}` }))
      ];
      if (this.draftImg && this.draftImg !== this.manyImg) out.push({ path: "img:", text: L("BUXA.Many.Picture") });
      return out;
    }

    async _prepareContext(options) {
      const out = await super._prepareContext(options);
      const chips = this.#chips();
      const n = this.items.length;
      out.canSaveForAll = false;
      out.many = {
        n, chips, none: !chips.length, apply: F("BUXA.Many.Apply", { n }), count: F("BUXA.Many.Count", { n }),
        thumbs: this.items.slice(0, 4).map((i) => i.img), names: this.items.map((i) => i.name).join(", "),
        flipName: this.items[this.flip]?.name ?? "", flipAt: `${this.flip + 1} / ${n}`
      };
      return out;
    }

    /** The preview shows the item being flipped to, as it will be after Apply. */
    async _preparePartContext(partId, context, options) {
      if (partId !== "preview" || this.flip === 0) return super._preparePartContext(partId, context, options);
      const keep = { item: this.item, draft: this.draft, draftName: this.draftName, draftImg: this.draftImg, lastValid: this.lastValid };
      const item = this.items[this.flip];
      Object.assign(this, { item, draft: applyMany(this.#start(this.flip), this.#changes()), draftName: this.manyClear === "all" ? this.#defaultName(item) : item.name, draftImg: keep.draftImg !== this.manyImg ? keep.draftImg : item.img });
      try { return await super._preparePartContext(partId, context, options); } finally { Object.assign(this, keep); }
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.bxfScope.listen(this.element, "click", (event) => {
        const flip = event.target.closest?.("[data-many-flip]");
        if (flip) { this.flip = (this.flip + Number(flip.dataset.manyFlip) + this.items.length) % this.items.length; return this.render({ parts: ["body", "preview"] }); }
        const undo = event.target.closest?.("[data-many-undo]");
        if (!undo) return undefined;
        const path = undo.dataset.manyUndo;
        if (path === "clear:") this.#unclear();
        else if (path === "img:") this.draftImg = this.manyImg;
        else this.draft = revertChange(this.#from(), this.draft, path);
        if (this.dirty) this.#keep();
        return this.render({ parts: ["body", "preview"] });
      });
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      this.#markFields();
    }

    /** Different values show as "Different"; changed fields turn gold. Works on every page without page-by-page code. */
    #markFields() {
      const root = this.element;
      if (!root) return;
      const c = this.#changes();
      const changed = [...c.set.map((x) => x.path), ...c.unset];
      const touched = (p) => changed.some((m) => m === p || m.startsWith(`${p}.`) || p.startsWith(`${m}.`));
      const differs = (p) => !touched(p) && isMixed(this.manyMixed, p);
      for (const el of root.querySelectorAll(".bxf-config__main [data-path]")) {
        const p = el.dataset.path;
        if (p === "name") { el.value = ""; el.disabled = true; el.placeholder = F("BUXA.Many.Names", { n: this.items.length }); continue; }
        if (p === "itemImg") {
          if (this.draftImg !== this.manyImg) el.classList.add("is-many-changed");
          else if (this.imgMixed) { el.classList.add("is-many-mixed"); if (el.tagName === "INPUT") { el.value = ""; el.placeholder = L("BUXA.Many.Mixed"); } else el.querySelector("img")?.remove(); }
          continue;
        }
        if (touched(p)) { el.classList.add("is-many-changed"); continue; }
        if (!differs(p)) continue;
        el.classList.add("is-many-mixed");
        if (el.type === "checkbox") el.indeterminate = true;
        else if (el.tagName === "SELECT") { const o = env.document.createElement("option"); o.value = ""; o.textContent = L("BUXA.Many.Mixed"); o.disabled = true; el.prepend(o); el.value = ""; }
        else { el.value = ""; el.placeholder = L("BUXA.Many.Mixed"); }
      }
      for (const el of root.querySelectorAll(".bxf-config__main [data-seg-path]")) {
        const p = el.dataset.segPath;
        if (touched(p)) { if (el.matches(".is-on, .is-selected")) el.classList.add("is-many-changed"); continue; }
        if (!differs(p)) continue;
        el.classList.remove("is-on", "is-selected");
        el.setAttribute("aria-pressed", "false");
        if (this.manyRules.some((r) => String(getPath(r, p)) === el.dataset.segValue)) el.classList.add("is-many-some");
      }
      // Categories: how many of the items have each one.
      const counts = categoryCounts(this.manyRules);
      for (const chip of root.querySelectorAll("[data-cat-toggle]")) {
        const n = counts.get(chip.dataset.catToggle) ?? 0;
        if (!chip.querySelector(".bxf-many__n")) chip.insertAdjacentHTML("beforeend", `<em class="bxf-many__n">${n ? `${n}/${this.items.length}` : L("BUXA.Many.New")}</em>`);
      }
    }

    static #reset() {
      drafts.delete(this.draftKey);
      this.#unclear();
      this.draft = deepClone(this.manyBase); this.lastValid = deepClone(this.draft);
      this.draftImg = this.manyImg; this.dirty = false; this.errors = {}; this.flip = 0;
      this.render({ parts: ["body", "preview"] });
    }

    /** Apply to every picked item: all are checked first; a failed write puts the ones already written back. */
    static async #apply() {
      const c = this.#changes();
      const img = this.draftImg && this.draftImg !== this.manyImg ? this.draftImg : null;
      if (!changeCount(c) && !img && !this.manyClear) return notices.info(L("BUXA.Many.Nothing"));
      const plans = [];
      for (const [i, item] of this.items.entries()) {
        const raw = flagOf(item);
        const rules = { ...stripForKind(applyMany(this.#start(i, editableRules(raw, itemDisplay?.()?.newItem ?? {})), c, { newKey: () => `stk${env.foundry.utils.randomID(12)}` })), schemaVersion: ITEM_RULES_VERSION };
        const problems = validateItemRules(rules);
        if (problems.length) return notices.warn(F("BUXA.Many.Bad", { name: item.name, problem: problems[0] }));
        plans.push({ item, raw: deepClone(raw), old: readItemRules(raw), rules });
      }
      const done = [];
      for (const p of plans) {
        const res = await gateway.updateFlag(p.item, "item", () => p.rules, { context: { action: "item-config-many" } });
        if (!res.ok) {
          for (const d of done.reverse()) await gateway.updateFlag(d.item, "item", () => d.raw, { context: { action: "item-config-many-undo" } });
          return notices.error(F("BUXA.Many.Failed", { name: p.item.name }));
        }
        done.push(p);
      }
      let copies = 0;
      for (const p of plans) {
        const name = this.manyClear === "all" ? this.#defaultName(p.item) : p.item.name;
        const retype = this.manyClear ? clearedTypeChange(env, p.item, p.rules) : null;
        if (img || retype || name !== p.item.name) await gateway.update(p.item, { ...(img ? { img } : {}), ...(name !== p.item.name ? { name } : {}), ...(retype ?? {}) });
        // World items: their copies follow every rule they did not change themselves (items R63), as with one item.
        if (!p.item.parent && p.old) copies += (await saveForAll({ env, gateway, template: p.item, next: { rules: p.rules, name, img: img ?? p.item.img }, oldRules: p.old, force: false })).changed ?? 0;
      }
      drafts.delete(this.draftKey);
      notices.info(F("BUXA.Many.Done", { n: plans.length }) + (copies ? ` ${F("BUXA.Disc.CopiesUpdated", { n: copies })}` : ""));
      return this.close();
    }
  };
}
