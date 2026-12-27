import { stillOf } from "../../core/media/still.mjs";
import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { readSummon, readSummonRule, summonEdit, AURA_WHO, AURA_HOW } from "../../core/summons/summon.mjs";
import { BODIES } from "../../core/summons/pose.mjs";
import { cleanRarity, rarityColorVar } from "../../core/rarity.mjs";
import { readCategories } from "../../core/categories/categories.mjs";
import { formulaScope, formulaWords, runFormula } from "../base/formula-context.mjs";
import { provideLink } from "../base/links.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { stageView, wireStage } from "./pose-stage.mjs";
import { baseOf, boundOf } from "./summon-sheet.mjs";
import { ruleLine } from "./summon-rule.mjs";
import { liveStats, statDetail, statTiles } from "./summon-view.mjs";

const PAGES = ["map", "stats", "parts", "auras", "callers"];
const PARTS = ["skills", "effects", "inventory", "equipment"];

/**
 * GM-only summon settings (owner pick 2026-12-24, board 130 A): the item Configure window's frame. Pages on the left
 * with what is set, the page in the middle, the summon's sheet as it will look on the right.
 */
export function createSummonConfigClass({ api }, BuxaAppMixin, { env, gateway, progression, openItemConfig }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const nameOf = (uuid) => (uuid ? env.foundry.utils.fromUuidSync?.(uuid)?.name ?? "" : "");

  class BuxaSummonConfig extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-summoncfg"],
      window: { icon: "fa-solid fa-paw", resizable: true },
      position: { width: 1120, height: 640 },
      actions: {
        bxfSumToggle: function (_e, el) { return this.#edit({ kind: "toggle", field: el.dataset.field }); },
        bxfSumList: function (_e, el) { return this.#edit({ kind: "list", field: el.dataset.field, id: el.dataset.id }); },
        bxfSumTile: function (_e, el) { return this.#pickTile(el.dataset.id); },
        bxfSumHide: function (_e, el) { this.#sel = null; return this.#edit({ kind: "list", field: el.dataset.field, id: el.dataset.id }); },
        bxfSumGrow: function (_e, el) { return this.#grow(el.dataset.key, el.dataset.way, el.dataset.formula ?? ""); },
        bxfSumAura: function () { return this.#edit({ kind: "addAura", id: env.foundry.utils.randomID(), name: "" }); },
        bxfSumAuraRemove: function (_e, el) { return this.#edit({ kind: "removeAura", id: el.dataset.id }); },
        bxfSumBody: function (_e, el) { return this.#edit({ kind: "body", body: el.dataset.value }); },
        bxfSumPose: function (_e, el) { const f = el.dataset.field; return this.#edit({ kind: "pose", patch: { [f]: el.dataset.value ? el.dataset.value === "true" : !this.#get().pose[f] } }); },
        bxfSumPicture: async function () { const src = await pickImage({ current: this.#get().picture || this.#tokenArt(), type: "image", allowNone: true }); return src === null ? undefined : this.#edit({ kind: "picture", picture: src }); },
        bxfSumCaller: async function (_e, el) { const item = await env.foundry.utils.fromUuid(el.dataset.uuid); return item ? openItemConfig?.(item) : undefined; }
      }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/summons/config.hbs` } };
    static open(actor) {
      const base = baseOf(actor);
      const id = `bxf-summoncfg-${base.id}`;
      return (env.foundry.applications.instances.get(id) ?? new BuxaSummonConfig({ id, actor: base })).render({ force: true });
    }
    constructor(options) { super(options); this.actor = options.actor; }
    get title() { return `${L("BUXA.Config.Configure")} · ${this.actor.name}`; }
    /** The stat whose growth shows under the tiles ("attributes:str"), and whether its formula is being written by hand. */
    #sel = null;
    #writing = false;
    #get() { return readSummon(this.actor._source?.flags?.[MODULE_ID]?.summon); }
    #tokenArt() { return stillOf(this.actor.prototypeToken?.texture?.src, this.actor.img); }
    /** Whose numbers and token the previews use: its summoner's, else a player character's. */
    #summoner() {
      const bound = boundOf(this.actor);
      const chars = (env.game.actors?.contents ?? []).filter((a) => a.type === "character");
      return (bound ? env.foundry.utils.fromUuidSync(bound) : null) ?? chars.find((a) => a.hasPlayerOwner) ?? chars[0] ?? null;
    }
    /** Replaced whole: a merge would keep a growth formula that was cleared. */
    async #edit(op) {
      const next = env.foundry.data.operators.ForcedReplacement.create(summonEdit(this.#get(), op));
      await gateway.update(this.actor, { [`flags.${MODULE_ID}.summon`]: next }, { context: { action: "summon-setup" } });
      return this.render();
    }
    /** A dark stat turns on; a lit one opens its growth. */
    #pickTile(id) {
      const [field, key] = [id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)];
      this.#sel = id;
      this.#writing = false;
      return this.#get()[field].includes(key) ? this.render() : this.#edit({ kind: "list", field, id: key });
    }
    #grow(key, way, formula) {
      this.#writing = way === "write";
      return this.#writing ? this.render() : this.#edit({ kind: "grow", key, formula });
    }

    /** The skills and items that call it: the world's, then the copies characters hold. */
    #callers(resources) {
      const uuid = this.actor.uuid;
      const seen = new Set();
      const from = (item, holder) => {
        const rules = item._source?.flags?.[MODULE_ID]?.item;
        const rule = readSummonRule(rules?.summon);
        if (rule?.uuid !== uuid) return [];
        const key = `${item.name}|${holder}`;
        if (seen.has(key)) return [];
        seen.add(key);
        return [{ uuid: item.uuid, name: item.name, img: item.img, color: rarityColorVar(cleanRarity(rules.rarity, "common")), holder, line: ruleLine(rule, { L, F, resources }) }];
      };
      return [...(env.game.items?.contents ?? []).flatMap((i) => from(i, "")), ...(env.game.actors?.contents ?? []).flatMap((a) => (a.items?.contents ?? []).flatMap((i) => from(i, a.name)))];
    }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const s = this.#get();
      const cfg = env.game.settings.get(MODULE_ID, "progression") ?? {};
      const by = this.#summoner();
      const scope = formulaScope(by);
      const none = L("BUXA.Summon.NoneOn");
      const line = (list) => list.filter(Boolean).join(" · ") || none;
      const tiles = statTiles(s, cfg, { L, words: formulaWords, sel: this.#sel });
      const picked = tiles.find((t) => t.sel && t.on) ?? tiles.find((t) => t.on) ?? null;
      const parts = PARTS.map((f) => ({ field: f, label: L(`BUXA.Summon.Section.${f}`), on: s[f] }));
      const slots = s.equipment ? (env.game.settings.get(MODULE_ID, "equipment")?.slots ?? []).map((x) => ({ id: x.id, label: x.label || x.id, on: !s.noSlots.includes(x.id) })) : [];
      const cats = readCategories(env.game.settings.get(MODULE_ID, "categories")).list;
      const categories = cats.map((x) => ({ id: x.id, label: x.name, on: s.categories.includes(x.id) }));
      const callers = this.#callers(cfg.resources ?? []);
      const auraName = (a) => a.name || L("BUXA.Summon.Aura");
      const isImage = s.body === "image";
      const tags = [...(cfg.resources ?? []).filter((r) => s.resources.includes(r.id)).map((r) => r.label), ...(cfg.attributes ?? []).filter((a) => s.attributes.includes(a.id)).map((a) => a.tag || a.label)];
      const subs = {
        map: L(`BUXA.Summon.Body.${s.body}`), stats: line(tags), auras: line(s.auras.map(auraName)), callers: line([...new Set(callers.map((c) => c.name))]),
        parts: line([...parts, ...categories].filter((x) => x.on).map((x) => x.label))
      };
      const live = liveStats(s, cfg, { state: progression?.state?.(this.actor), run: (f) => (scope ? runFormula(f, scope)?.value ?? null : null), npc: this.actor._source?.flags?.[MODULE_ID]?.npc });
      const bound = nameOf(boundOf(this.actor));
      return {
        ...context,
        name: this.actor.name, img: this.#tokenArt(), pages: PAGES.map((id) => ({ id, label: L(`BUXA.Summon.Cfg.${id}`), sub: subs[id] })),
        body: BODIES.map((v) => ({ value: v, label: L(`BUXA.Summon.Body.${v}`), on: v === s.body, image: v === "image" })), host: by ? stillOf(by.prototypeToken?.texture?.src, by.img) : "",
        stage: isImage ? stageView(s, s.picture || this.#tokenArt()) : null,
        tiles: tiles.map((t) => ({ ...t, sel: t === picked })), stat: statDetail(picked, cfg, { L, F, writing: this.#writing }), growPh: L("BUXA.Summon.GrowPh"),
        parts, slots, categories, callers, ...this.#auras(s, cats),
        live: { ...live, of: bound ? F("BUXA.Summon.Cfg.of", { name: bound }) : L("BUXA.Npc.Kind.summon"), auras: s.auras.map((a) => ({ name: auraName(a), who: `${this.#who(a, cats)} · ${a.range} ${L("BUXA.Summon.Squares")}`, gives: [nameOf(a.effect), L(`BUXA.Summon.How.${a.how}`)].filter(Boolean).join(" · ") })) }
      };
    }

    #who(a, cats) { return (a.who === "category" && cats.find((c) => c.id === a.cat)?.name) || (a.who === "actor" && nameOf(a.actor)) || L(`BUXA.Summon.Who.${a.who}`); }

    #auras(s, cats) {
      const opt = (list, cur, label) => list.map((v) => ({ value: v, label: label(v), on: v === cur }));
      const named = (docs) => docs.map((d) => ({ value: d.uuid, label: d.name })).sort((a, b) => a.label.localeCompare(b.label));
      const effects = named((env.game.items?.contents ?? []).filter((i) => i.flags?.[MODULE_ID]?.item?.kind === "effect"));
      const actors = named(env.game.actors?.contents ?? []);
      const pick = (first, list, cur) => [{ value: "", label: L(first), on: !cur }, ...list.map((x) => ({ ...x, on: x.value === cur }))];
      // Ranges are in squares; the scene's own units show next to them (2 squares = 10 ft).
      const grid = env.canvas?.scene?.grid ?? { distance: 5, units: "ft" };
      return { auras: s.auras.map((a) => ({
        ...a, isCat: a.who === "category", isActor: a.who === "actor", isInside: a.how === "inside", dist: `${a.range * (grid.distance ?? 5)} ${grid.units ?? ""}`.trim(),
        whoOpts: opt(AURA_WHO, a.who, (v) => L(`BUXA.Summon.Who.${v}`)), howOpts: opt(AURA_HOW, a.how, (v) => L(`BUXA.Summon.How.${v}`)),
        catOpts: cats.map((c) => ({ value: c.id, label: c.name, on: c.id === a.cat })), actorOpts: pick("BUXA.Summon.PickActor", actors, a.actor), effectOpts: pick("BUXA.Summon.PickEffect", effects, a.effect)
      })) };
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      // "Write it" puts the cursor in the formula, so its names show at once.
      if (this.#writing) this.element.querySelector("[data-fbox] .bxf-fbox__in")?.focus();
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      wireStage(this.bxfScope, this.element, { pose: () => this.#get().pose, save: (pose) => this.#edit({ kind: "pose", patch: pose }) });
      this.bxfScope.listen(this.element, "change", (e) => {
        const d = e.target.dataset ?? {};
        if (d.sumAlpha !== undefined) return this.#edit({ kind: "pose", patch: { alpha: Number(e.target.value) / 100 } });
        if (d.path?.startsWith("grow.")) { this.#writing = false; return this.#edit({ kind: "grow", key: d.path.slice(5), formula: e.target.value }); }
        const box = e.target.closest?.("[data-aura]");
        if (!box) return undefined;
        const f = box.dataset.field;
        const v = ["range", "linger"].includes(f) ? Math.floor(Number(box.value)) : box.value;
        return this.#edit({ kind: "aura", id: box.dataset.aura, patch: { [f]: v } });
      });
      // What it shows can change elsewhere: its name, its picture, the skill that calls it.
      const refresh = env.foundry.utils.debounce(() => { if (this.rendered && !this.element.contains(env.document.activeElement)) this.render(); }, 150);
      this.#hooks = ["updateActor", "createItem", "updateItem", "deleteItem"].map((h) => [h, env.Hooks.on(h, refresh)]);
    }

    #hooks = [];
    _onClose(options) {
      super._onClose(options);
      for (const [h, id] of this.#hooks.splice(0)) env.Hooks.off(h, id);
    }
  }
  // The item's Summon page opens the summon it calls (board 130).
  provideLink("summons", { open: (uuid) => { const a = env.foundry.utils.fromUuidSync(uuid); return a ? BuxaSummonConfig.open(a) : undefined; } });
  return BuxaSummonConfig;
}
