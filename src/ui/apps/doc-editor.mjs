import { TEMPLATE_ROOT, MODULE_ID } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { getPath } from "../../core/forms.mjs";
import { SECTIONS, sharedValue, MIXED, parseValues, patchFor, fieldsFor } from "../../core/editor/doc-edit.mjs";
import { validateItemRules, readItemRules, defaultItemRules } from "../../core/items/rules.mjs";
import { readCategories, readActorCategories, withActorCategory, catFits } from "../../core/categories/categories.mjs";

/**
 * Document and batch editor (M11b, board 40 A; directories R12–R14, R38, R39). GM only, world Actors and Items.
 * One document: only touched fields are written. Several: each field has a tick; only ticked fields are written,
 * and changing a field ticks it. Sections on the left (with how many fields are ticked), a live token preview for
 * actors on the right. Every document is checked again when applied; failures are reported, the rest still apply.
 *
 * deps: { env, gateway }
 */
export function createDocEditorClass({ api }, BuxaAppMixin, { env, gateway }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  // A plain item (or one with an unreadable flag) starts from complete default rules, never from a partial object.
  const rulesOf = (doc) => readItemRules(doc._source?.flags?.[MODULE_ID]?.item) ?? defaultItemRules();
  const choiceLabel = (f, c) => (f.id === "rarity" ? L(`BUXA.Rarity.${c}`) : f.id === "disposition" ? L(`BUXA.Doc.Disposition.${c}`) : f.id === "npcKind" ? L(`BUXA.Doc.NpcKind.${c}`) : L(`BUXA.Doc.Display.${c}`));

  class DocEditor extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-doced-window"],
      window: { resizable: true },
      position: { width: 760, height: "auto" },
      actions: { bxfDocSection: DocEditor.#section, bxfDocTick: DocEditor.#tick, bxfDocChoice: DocEditor.#choice, bxfDocPic: DocEditor.#pic, bxfDocApply: DocEditor.#apply, bxfDocCat: DocEditor.#cat }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/apps/doc-editor.hbs` } };

    constructor(docs, options = {}) {
      super(options);
      this.docs = docs;
      this.type = docs[0].documentName;
      this.section = SECTIONS[this.type][0];
      this.checked = new Set();
      this.raw = {};
      // Board 109 A: one actor's categories, toggled here and written with Apply.
      this.cats = this.type === "Actor" && docs.length === 1 ? readActorCategories(docs[0]._source?.flags?.[MODULE_ID]?.categories) : null;
      this.catsAt = this.cats ? [...this.cats] : null;
    }
    get catsChanged() { return Boolean(this.cats) && (this.cats.length !== this.catsAt.length || this.cats.some((id) => !this.catsAt.includes(id))); }
    get batch() { return this.docs.length > 1; }
    get title() {
      const kind = L(`BUXA.Doc.Kind.${this.type}`);
      return this.batch ? F("BUXA.Doc.TitleMany", { n: this.docs.length, kind }) : F("BUXA.Doc.TitleOne", { name: this.docs[0].name });
    }
    #live() { return this.docs.filter((d) => Boolean(env.game[this.type === "Actor" ? "actors" : "items"]?.get(d.id))); }

    async _prepareContext() {
      const docs = this.docs.map((d) => ({ source: d._source, rules: rulesOf(d) }));
      // Board 92: kind-only fields when every selected document is that kind.
      const fields = fieldsFor(this.type, docs);
      // "Max per stack" only means something for stackable items (shown when on, or when the selection differs).
      const stackable = "stackable" in this.raw ? this.raw.stackable === true || this.raw.stackable === "true"
        : this.type === "Item" ? sharedValue(fields.find((f) => f.id === "stackable"), docs) !== false : true;
      const shown = (f) => !(this.batch && f.single) && (f.id !== "stackMax" || stackable);
      const view = (f) => {
        const shared = sharedValue(f, docs);
        const value = f.id in this.raw ? this.raw[f.id] : shared === MIXED ? "" : shared;
        return {
          id: f.id, kind: f.kind, label: L(`BUXA.Doc.Field.${f.id}`), checked: this.checked.has(f.id), mixed: shared === MIXED && !(f.id in this.raw),
          value: value ?? "", step: f.step ?? "any", on: value === true,
          choices: f.choices ? f.choices.map((c) => ({ value: String(c), label: choiceLabel(f, c), on: String(value) === String(c) })) : null,
          select: f.id !== "disposition" && Boolean(f.choices)
        };
      };
      const counts = Object.fromEntries(SECTIONS[this.type].map((s) => [s, fields.filter((f) => f.section === s && this.checked.has(f.id)).length]));
      const first = this.docs[0]._source;
      const t = first.prototypeToken;
      const unit = env.game.scenes?.current?.grid?.distance || 5;
      const px = 34;
      const r = (k, d) => Math.min(82, Math.round(((Number(k in this.raw ? this.raw[k] : d) || 0) / unit) * px));
      return {
        batch: this.batch, multiple: this.docs.length,
        names: this.batch ? this.docs.slice(0, 4).map((d) => d.name).join(", ") + (this.docs.length > 4 ? "…" : "") : "",
        sections: SECTIONS[this.type].map((s) => ({ id: s, label: L(`BUXA.Doc.Section.${s}`), on: s === this.section, count: counts[s] || "" })),
        fields: fields.filter((f) => f.section === this.section && shown(f)).map(view),
        cats: this.cats && this.section === SECTIONS.Actor[0] ? { changed: this.catsChanged, rows: readCategories(env.game.settings.get(MODULE_ID, "categories")).list.filter((c) => catFits(c, "actors") || this.cats.includes(c.id)).map((c) => ({ ...c, on: this.cats.includes(c.id) })) } : null,
        preview: this.type === "Actor" && t ? {
          img: this.raw.tokenImg || t.texture?.src || first.img, size: Math.round(px * (Number(this.raw.size) || t.width || 1)),
          sight: (this.raw.sight ?? t.sight?.enabled) ? r("sightRange", t.sight?.range) : 0,
          dim: r("lightDim", t.light?.dim), bright: r("lightBright", t.light?.bright)
        } : null,
        summary: this.checked.size || this.catsChanged ? F("BUXA.Doc.Summary", { n: this.checked.size + (this.catsChanged ? 1 : 0), docs: this.docs.length }) : L("BUXA.Doc.Nothing"),
        apply: this.batch ? F("BUXA.Doc.ApplyMany", { n: this.docs.length }) : L("BUXA.Doc.Apply")
      };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      // Typing ticks the field without redrawing (the cursor stays); the tick and the counts follow.
      const onInput = (e) => {
        const el = e.target.closest("[data-doc-field]");
        if (!el) return;
        const id = el.dataset.docField;
        this.raw[id] = el.type === "checkbox" ? el.checked : el.value;
        // Switches redraw (they can show or hide other fields); text keeps its cursor and redraws only once.
        if (el.type === "checkbox") { this.checked.add(id); this.render(); return; }
        // A colour picker would close if the window redrew while it is open; its change event redraws.
        if (el.type === "color") { this.checked.add(id); return; }
        if (this.checked.has(id)) return;
        this.checked.add(id);
        // The first keystroke ticks the field: redraw, then put the cursor back where it was.
        const at = el.selectionStart ?? null;
        this.render().then(() => {
          const again = this.element.querySelector(`[data-doc-field="${id}"]`);
          again?.focus();
          if (at !== null) try { again.setSelectionRange(at, at); } catch { /* number inputs have no selection */ }
        });
      };
      this.bxfScope.listen(this.element, "input", onInput);
      this.bxfScope.listen(this.element, "change", (e) => { onInput(e); if (e.target.matches("select, input[type=color]")) this.render(); });
    }

    static #section(_e, el) { this.section = el.dataset.id; this.render(); }
    static #tick(_e, el) {
      const id = el.dataset.id;
      if (this.checked.has(id)) this.checked.delete(id);
      else {
        this.checked.add(id);
        // Ticking a field without touching it means "write what it shows" (not an empty value).
        if (!(id in this.raw)) {
          const row = el.closest(".bxf-doced__row");
          const input = row?.querySelector("[data-doc-field]");
          const seg = row?.querySelector(".bxf-doced__seg button.is-on");
          if (input) this.raw[id] = input.type === "checkbox" ? input.checked : input.value;
          else if (seg) this.raw[id] = seg.dataset.value;
        }
      }
      this.render();
    }
    static #cat(_e, el) { const id = el.dataset.id; this.cats = this.cats.includes(id) ? this.cats.filter((x) => x !== id) : [...this.cats, id]; this.render(); }
    static #choice(_e, el) { this.raw[el.dataset.id] = el.dataset.value; this.checked.add(el.dataset.id); this.render(); }
    static async #pic(_e, el) {
      const id = el.dataset.id;
      const path = await pickImage({ current: this.raw[id] ?? "" });
      if (path) { this.raw[id] = path; this.checked.add(id); this.render(); }
    }

    static async #apply() {
      if (!env.game.user.isGM) return notices.warn(L("BUXA.Doc.Why.gm"));
      if (!this.checked.size && !this.catsChanged) return notices.warn(L("BUXA.Doc.Nothing"));
      const { values, errors } = parseValues(this.type, this.raw, this.checked, { batch: this.batch });
      const bad = Object.keys(errors);
      if (bad.length) return notices.warn(F("BUXA.Doc.Why.bad", { fields: bad.map((id) => L(`BUXA.Doc.Field.${id}`)).join(", ") }));
      let done = 0;
      const failed = [];
      for (const doc of this.#live()) {
        try {
          const p = patchFor(this.type, values, doc._source, rulesOf(doc), { newKey: () => `stk${env.foundry.utils.randomID(12)}` });
          const before = doc._source?.flags?.[MODULE_ID]?.item;
          let rulesWritten = false;
          if (p.rules) {
            const problems = validateItemRules(p.rules);
            if (problems.length) throw new Error(problems.join("; "));
            const res = await gateway.updateFlag(doc, "item", () => p.rules, { context: { action: "doc-edit" } });
            if (!res.ok) throw new Error(res.reason);
            rulesWritten = true;
          }
          // Hard rule 7: no half edits; what was already written goes back to what it was.
          const undoRules = async () => { if (rulesWritten) await gateway.updateFlag(doc, "item", () => (before === undefined ? undefined : before), { context: { action: "doc-edit-undo" } }); };
          // A path that had no value goes back to none with Foundry's `_del` (an undefined in an update is ignored).
          const was = (k) => { const v = getPath(doc._source, k); return v === undefined ? new env.foundry.data.operators.ForcedDeletion() : structuredClone(v); };
          const oldFields = p.update ? Object.fromEntries(Object.keys(p.update).map((k) => [k, was(k)])) : null;
          if (p.update) {
            let res;
            try { res = await gateway.update(doc, foundryExpand(p.update), { context: { action: "doc-edit" } }); } catch (error) { res = { ok: false, reason: error.message }; }
            if (res?.ok === false) { await undoRules(); throw new Error(res.reason); }
          }
          if (this.catsChanged) {
            const at = this.catsAt, want = this.cats;
            const next = [...at.filter((id) => !want.includes(id)).map((id) => [id, false]), ...want.filter((id) => !at.includes(id)).map((id) => [id, true])].reduce((f, [id, on]) => withActorCategory(f, id, on), doc._source?.flags?.[MODULE_ID]?.categories);
            let res;
            try { res = await gateway.updateFlag(doc, "categories", () => next, { context: { action: "doc-edit" } }); } catch (error) { res = { ok: false, reason: error.message }; }
            if (!res?.ok) {
              if (oldFields) await gateway.update(doc, foundryExpand(oldFields), { context: { action: "doc-edit-undo" } });
              await undoRules();
              throw new Error(res?.reason);
            }
          }
          done++;
        } catch (error) {
          failed.push(doc.name);
          console.error(`Buxa | could not edit ${doc.name}`, error);
        }
      }
      const gone = this.docs.length - this.#live().length;
      if (failed.length || gone) notices.warn(F("BUXA.Doc.Partly", { done, failed: failed.length + gone }));
      else notices.info(F("BUXA.Doc.Done", { n: done }));
      if (!failed.length) this.close();
    }

    /** Opens the editor for one or several world documents of one type (GM). */
    static open(docs) {
      const list = docs.filter((d) => d && !d.pack && !d.parent && ["Actor", "Item"].includes(d.documentName));
      if (!env.game.user.isGM || !list.length) return null;
      const same = list.filter((d) => d.documentName === list[0].documentName);
      return new DocEditor(same).render({ force: true });
    }
  }

  /** "a.b.c": v → { a: { b: { c: v } } } (the gateway compares against nested source data). */
  function foundryExpand(flat) {
    const out = {};
    for (const [k, v] of Object.entries(flat)) {
      const parts = k.split(".");
      let o = out;
      for (const p of parts.slice(0, -1)) o = o[p] ??= {};
      o[parts.at(-1)] = v;
    }
    return out;
  }

  return DocEditor;
}
