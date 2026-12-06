import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { RARITIES, rarityColorVar } from "../../core/rarity.mjs";
import { EFFECT_STARTS, effectStart, newItemData, actorPresets, newActorData, newCount, newNames, NEW_COUNT_MAX, rememberedChoices } from "../../core/creation/new-document.mjs";
import { effectDoes } from "../../core/effects/template.mjs";

/** The tile line for a starting setup: what it does, in the effect editor's words. */
export function startParts(id, { L, F, resource, attribute, field }) {
  const e = effectStart(id);
  if (id === "condition") return [{ text: L("BUXA.New.Start.conditionSay") }];
  if (id === "empty") return [{ text: L("BUXA.New.Start.emptySay") }];
  const d = effectDoes(e, { L, F, resource, attribute, field });
  const t = d.triggers[0];
  const parts = t ? [...t.payloads[0], { text: ` ${L(`BUXA.Item.Fx.When.${t.trigger}`)}` }] : [...(d.modifiers[0] ?? [])];
  if (e.mode === "timed" && id !== "once") parts.push({ text: ` · ${F("BUXA.Fx.Turns", { n: e.turns })}` });
  if (e.mode === "passive") parts.push({ text: ` · ${L("BUXA.Fx.Mode.passive").toLowerCase()}` });
  return parts;
}

/**
 * New item / New effect (owner 2026-11-12; design m5/NewItemEffect, board 23). One small window that sets what you
 * always set next: picture, name, rarity, what it is (items) or a ready setup (effects), and where it lands.
 * deps: { env, effects: { create }, openConfig(item), openEffectEditor(item), resourceLabel(id), healthResource() }
 */
const LAST_KEY = "bxf-new-last";
const LAST_FIELDS = Object.freeze({ item: ["rarity", "skill"], effect: ["rarity", "start", "nature"], actor: ["preset"] });

export function createNewDocumentClass({ api }, BuxaAppMixin, { env, effects, openConfig, openEffectEditor, resourceLabel = (id) => id, healthResource = () => "hp" }) {
  const presets = () => actorPresets((env.CONFIG.Actor.documentClass.TYPES ?? ["character", "npc"]).filter((t) => t !== "base"));
  const presetLabel = (p) => (p.id.startsWith("type:") ? L(env.CONFIG.Actor.typeLabels?.[p.type] ?? p.type) : L(`BUXA.New.Preset.${p.id}`));
  const { ApplicationV2, HandlebarsApplicationMixin } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const firstAttr = () => Object.keys(env.CONFIG.DND5E?.abilities ?? { str: 1 })[0] ?? "str";
  const attrLabel = (key) => { const a = env.CONFIG.DND5E?.abilities?.[key]; return a ? L(a.label ?? key) : key; };

  class NewDocument extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-new-window"],
      tag: "div",
      window: { resizable: false },
      position: { width: 560, height: "auto" },
      actions: {
        bxfNewPic: NewDocument.#pic, bxfNewRarity: NewDocument.#rarity, bxfNewMagic: NewDocument.#magic,
        bxfNewStart: NewDocument.#start, bxfNewNature: NewDocument.#nature, bxfNewCreate: NewDocument.#create, bxfNewPreset: NewDocument.#preset
      }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/new-document.hbs` } };

    constructor(options) {
      super(options);
      const fx = options.mode === "effect";
      const mode = ["effect", "actor"].includes(options.mode) ? options.mode : "item";
      this.d = { mode, folder: options.folder ?? null, name: "", img: "", rarity: fx ? "rare" : "common", skill: "", start: "dot", nature: "harmful", preset: options.preset ?? "player", count: 1 };
      // Owner 2026-12-02: making 20 mobs in a row, the window kept opening on Player. It starts on the choices made
      // last time for this kind of document (this browser only); a preset asked for by the caller still wins.
      const last = rememberedChoices(NewDocument.#last()[mode], LAST_FIELDS[mode]);
      for (const k of Object.keys(last)) if (!(k === "preset" && options.preset)) this.d[k] = last[k];
    }
    static #last() { try { return JSON.parse(env.localStorage?.getItem?.(LAST_KEY) ?? "{}") ?? {}; } catch { return {}; } }
    #remember() {
      try {
        const all = NewDocument.#last();
        all[this.d.mode] = Object.fromEntries(LAST_FIELDS[this.d.mode].map((k) => [k, this.d[k]]));
        env.localStorage?.setItem?.(LAST_KEY, JSON.stringify(all));
      } catch { /* private window or storage off: it simply starts on the defaults */ }
    }
    get title() { return L({ effect: "BUXA.New.EffectTitle", actor: "BUXA.New.ActorTitle" }[this.d.mode] ?? "BUXA.New.ItemTitle"); }

    async _prepareContext() {
      const d = this.d;
      this.#remember();
      if (d.mode === "actor") return { n: this.#actorView() };
      const fx = d.mode === "effect";
      const rarityName = L(`BUXA.Rarity.${d.rarity}`);
      const folder = d.folder ? env.game.folders.get(d.folder)?.name : null;
      const o = { L, F, resource: resourceLabel, attribute: attrLabel, field: (f) => L(`BUXA.Fx.Field.${f}`) };
      return { n: {
        item: !fx, color: rarityColorVar(d.rarity), nameColor: `var(--bxf-rarity-${d.rarity}-name)`,
        img: d.img || (fx ? "icons/svg/aura.svg" : env.CONFIG.Item.documentClass.DEFAULT_ICON ?? "icons/svg/item-bag.svg"),
        name: d.name, placeholder: L(fx ? "BUXA.New.EffectPlaceholder" : "BUXA.New.ItemPlaceholder"),
        rarityText: F("BUXA.New.RarityIs", { rarity: rarityName }),
        rarities: RARITIES.map((id) => ({ id, label: L(`BUXA.Rarity.${id}`), color: `var(--bxf-rarity-${id === "secret" ? "secret-edge" : id})`, on: id === d.rarity })),
        // ADR 0017: DNA is made here too (no dnd5e type to pick; it is never an inventory item).
        isSkill: ["magic", "passive", "branch", "form", "dna"].includes(d.skill),
        skillKinds: [{ id: "", label: L("BUXA.Disc.ItemKind.item"), on: !d.skill },
          { id: d.skill && d.skill !== "dna" ? d.skill : "magic", label: L("BUXA.Disc.ItemKind.magic"), on: Boolean(d.skill) && d.skill !== "dna" },
          { id: "dna", label: L("BUXA.Disc.ItemKind.dna"), on: d.skill === "dna" }],
        skillTypes: d.skill && d.skill !== "dna" ? ["magic", "passive", "branch", "form"].map((k) => ({ id: k, label: L(`BUXA.Disc.SkillType.${k}`), on: d.skill === k })) : null,
        say: F("BUXA.New.Say", { rarity: rarityName, kind: L(`BUXA.Disc.ItemKind.${d.skill || "item"}`) }),
        starts: EFFECT_STARTS.map((id) => ({ id, label: L(`BUXA.New.Start.${id}`), parts: startParts(id, o), on: id === d.start })),
        natures: ["helpful", "harmful"].map((id) => ({ id, label: L(`BUXA.Fx.NatureIs.${id}`), on: id === d.nature })),
        where: folder ? F("BUXA.New.In", { folder }) : L("BUXA.New.NoFolder"), count: d.count, countMax: NEW_COUNT_MAX,
        primary: L(fx ? "BUXA.New.CreateEdit" : "BUXA.New.CreateConfigure")
      } };
    }

    /** New actor (board 39 A): picture, name, who it is. */
    #actorView() {
      const d = this.d;
      const list = presets();
      if (!list.some((p) => p.id === d.preset)) d.preset = list[0]?.id ?? "player";
      const folder = d.folder ? env.game.folders.get(d.folder)?.name : null;
      return {
        actor: true, color: "var(--bxf-rarity-rare)", nameColor: "var(--bxf-text-strong)",
        img: d.img || (env.CONFIG.Actor.documentClass.DEFAULT_ICON ?? "icons/svg/mystery-man.svg"),
        name: d.name, placeholder: L("BUXA.New.ActorPlaceholder"),
        presets: list.map((p) => ({ id: p.id, label: presetLabel(p), hint: "", on: p.id === d.preset })),
        where: folder ? F("BUXA.New.In", { folder }) : L("BUXA.New.NoFolder"), count: d.count, countMax: NEW_COUNT_MAX,
        primary: L("BUXA.New.CreateOpen")
      };
    }
    static #preset(_e, el) { this.d.preset = el.dataset.value; this.#redraw(); }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      // Typing keeps the window as is (no redraw); Enter creates and opens, like the main button.
      this.bxfScope.listen(this.element, "input", (e) => { if (e.target.name === "name") this.d.name = e.target.value; if (e.target.name === "count") this.d.count = newCount(e.target.value); });
      this.bxfScope.listen(this.element, "submit", (e) => { e.preventDefault(); this.#make(true); });
    }

    #redraw() {
      const input = this.element?.querySelector("input[name=name]");
      if (input) this.d.name = input.value;
      const count = this.element?.querySelector("input[name=count]");
      if (count) this.d.count = newCount(count.value);
      return this.render();
    }

    static async #pic() {
      const path = await pickImage({ current: this.d.img });
      if (path) { this.d.img = path; this.#redraw(); }
    }
    static #rarity(_e, el) { this.d.rarity = el.dataset.value; this.#redraw(); }
    static #magic(_e, el) { this.d.skill = el.dataset.value ?? ""; this.#redraw(); }
    static #start(_e, el) {
      this.d.start = el.dataset.value;
      // A setup brings its own nature; the user can still change it.
      const n = effectStart(this.d.start).nature;
      if (n) this.d.nature = n;
      this.#redraw();
    }
    static #nature(_e, el) { this.d.nature = el.dataset.value; this.#redraw(); }
    static #create(e, el) { e.preventDefault(); return this.#make(el.dataset.open === "1"); }

    #busy = false;
    /** One creation at a time: a double click or Enter plus a click never makes two documents. */
    async #make(open) {
      if (this.#busy) return null;
      this.#busy = true;
      try { return await this.#makeOnce(open); } catch (error) {
        console.error("Buxa | could not create the document", error);
        notices.warn(L("BUXA.New.Failed"));
        return null;
      } finally { this.#busy = false; }
    }

    async #makeOnce(open) {
      const input = this.element?.querySelector("input[name=name]");
      if (input) this.d.name = input.value;
      const d = this.d;
      if (!d.name.trim()) { notices.warn(L("BUXA.New.NeedName")); input?.focus(); return null; }
      // Several at once (owner 2026-12-05): numbered names, one write; several items open in Configure together.
      const names = newNames(d.name.trim(), newCount(this.element?.querySelector("input[name=count]")?.value ?? d.count));
      let docs = [];
      if (d.mode === "actor") {
        const rs = names.map((name) => newActorData({ ...d, name }, presets()));
        if (rs.some((r) => !r.ok)) { notices.warn(L("BUXA.New.Failed")); return null; }
        docs = await env.CONFIG.Actor.documentClass.createDocuments(rs.map((r) => r.data));
        if (docs[0] && open) docs[0].sheet?.render(true);
      } else if (d.mode === "effect") {
        const effect = { ...effectStart(d.start, { resource: healthResource(), attribute: firstAttr() }), nature: d.nature };
        for (const name of names) docs.push(await effects.create(name, { folder: d.folder, img: d.img || null, rarity: d.rarity, effect }));
        docs = docs.filter(Boolean);
        if (docs[0] && open) openEffectEditor(docs[0]);
      } else {
        const rs = names.map((name) => newItemData({ ...d, name }));
        if (rs.some((r) => !r.ok)) { notices.warn(L("BUXA.New.Failed")); return null; }
        docs = await env.CONFIG.Item.documentClass.createDocuments(rs.map((r) => r.data));
        if (docs.length && open) openConfig(docs.length > 1 ? docs : docs[0]);
      }
      const doc = docs[0];
      if (!doc) { notices.warn(L("BUXA.New.Failed")); return null; }
      if (docs.length < names.length) notices.warn(F("BUXA.New.SomeFailed", { n: names.length - docs.length }));
      await this.close();
      return doc;
    }

    /** Open the window. o: { mode: "item" | "effect" | "actor", folder, preset? } */
    static open(o = {}) {
      return new NewDocument(o).render({ force: true });
    }
  }
  return NewDocument;
}
