import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { readSummon, summonEdit, readSummonRule, readSummoned, newSummonRule, AURA_WHO, AURA_HOW, SUMMON_COUNT, NEED_HOW } from "../../core/summons/summon.mjs";
import { readNpc } from "../../core/npc/npc.mjs";
import { readCategories } from "../../core/categories/categories.mjs";

/**
 * Summons (board 100): the Summon sheet (only what the GM turned on), the GM-only Summon settings window, and the
 * item / skill "Summons" page (which summon it calls and how it is kept).
 */
export const isSummon = (actor) => actor?.type === "npc" && readNpc(actor?._source?.flags?.[MODULE_ID]?.npc).kind === "summon";
const baseOf = (actor) => (actor?.isToken ? actor.baseActor ?? actor : actor);

/** Trims the sheet context to what this Summon uses, and adds who called it. */
export function summonSheet(out, actor, { env, L, F }) {
  if (!isSummon(actor)) return out;
  const s = readSummon(baseOf(actor)?._source?.flags?.[MODULE_ID]?.summon);
  out.attributes = (out.attributes ?? []).filter((a) => s.attributes.includes(a.id));
  out.resources = (out.resources ?? []).filter((r) => s.resources.includes(r.id));
  out.proficiencies = { ...(out.proficiencies ?? {}), show: false };
  if (!s.skills) out.sk = null;
  if (!s.effects && out.fx) out.fx = { ...out.fx, show: false };
  out.sumNoInv = !s.inventory;
  out.sumNoEq = !s.equipment;
  out.drops = null;
  out.kindTag = { id: "summon", text: L("BUXA.Npc.Kind.summon") };
  out.summonCfg = env.game.user.isGM;
  const sd = readSummoned(actor.token?._source?.flags?.[MODULE_ID]?.summoned);
  const by = sd ? env.foundry.utils.fromUuidSync?.(sd.by) : null;
  out.summonInfo = [by ? F("BUXA.Summon.CalledBy", { name: by.name }) : "", sd?.left ? F("BUXA.Summon.TurnsLeft", { n: sd.left }) : "", sd?.upkeep ? F("BUXA.Summon.Each", { n: sd.upkeep.amount, res: sd.upkeep.resource }) : ""].filter(Boolean).join(" · ");
  out.summonAuras = s.auras.map((a) => ({ name: a.name || L("BUXA.Summon.Aura"), who: L(`BUXA.Summon.Who.${a.who}`), range: a.range, how: L(`BUXA.Summon.How.${a.how}`), effect: env.foundry.utils.fromUuidSync?.(a.effect)?.name ?? "" }));
  return out;
}

/** A Summon that uses neither inventory nor equipment has no inventory part at all. */
export function summonParts(parts, actor) {
  if (!isSummon(actor)) return parts;
  const s = readSummon(baseOf(actor)?._source?.flags?.[MODULE_ID]?.summon);
  if (!s.inventory && !s.equipment) delete parts.inventory;
  return parts;
}

/** GM-only Summon settings: which attributes and resources show, which sections, and the auras. */
export function createSummonConfigClass({ api }, BuxaAppMixin, { env, gateway }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  return class BuxaSummonConfig extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-summoncfg"],
      window: { title: "BUXA.Summon.Settings", icon: "fa-solid fa-paw", resizable: true },
      position: { width: 560, height: 640 },
      actions: {
        bxfSumToggle: function (_e, el) { return this.#edit({ kind: "toggle", field: el.dataset.field }); },
        bxfSumList: function (_e, el) { return this.#edit({ kind: "list", field: el.dataset.field, id: el.dataset.id }); },
        bxfSumAura: function () { return this.#edit({ kind: "addAura", id: env.foundry.utils.randomID(), name: "" }); },
        bxfSumAuraRemove: function (_e, el) { return this.#edit({ kind: "removeAura", id: el.dataset.id }); }
      }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/summons/config.hbs` } };
    static open(actor) {
      const base = baseOf(actor);
      const id = `bxf-summoncfg-${base.id}`;
      return (env.foundry.applications.instances.get(id) ?? new BuxaSummonConfig({ id, actor: base })).render({ force: true });
    }
    constructor(options) { super(options); this.actor = options.actor; }
    get title() { return `${L("BUXA.Summon.Settings")} · ${this.actor.name}`; }
    #get() { return readSummon(this.actor._source?.flags?.[MODULE_ID]?.summon); }
    async #edit(op) { await gateway.update(this.actor, { [`flags.${MODULE_ID}.summon`]: summonEdit(this.#get(), op) }, { context: { action: "summon-setup" } }); return this.render(); }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const s = this.#get();
      const cfg = env.game.settings.get(MODULE_ID, "progression") ?? {};
      const effects = (env.game.items?.contents ?? []).filter((i) => i.flags?.[MODULE_ID]?.item?.kind === "effect").map((i) => ({ uuid: i.uuid, name: i.name })).sort((a, b) => a.name.localeCompare(b.name));
      const cats = readCategories(env.game.settings.get(MODULE_ID, "categories")).list;
      const opt = (list, cur, label) => list.map((v) => ({ value: v, label: label(v), on: v === cur }));
      // Ranges are in squares; the scene's own units show next to them (2 squares = 10 ft).
      const grid = env.canvas?.scene?.grid ?? { distance: 5, units: "ft" };
      const actors = (env.game.actors?.contents ?? []).map((a) => ({ value: a.uuid, label: a.name })).sort((x, y) => x.label.localeCompare(y.label));
      return {
        ...context,
        attributes: (cfg.attributes ?? []).map((a) => ({ id: a.id, label: a.label, on: s.attributes.includes(a.id) })),
        // Board 101: HP and the shown attributes can grow with the summoner (formula boxes; {lv} = the summoner's level).
        grow: [{ key: "hp", label: L("BUXA.Summon.GrowHp") }, ...(cfg.attributes ?? []).filter((a) => s.attributes.includes(a.id)).map((a) => ({ key: a.id, label: a.label }))].map((g) => ({ ...g, formula: s.grow[g.key] ?? "" })),
        resources: (cfg.resources ?? []).map((r) => ({ id: r.id, label: r.label, on: s.resources.includes(r.id) })),
        sections: ["skills", "effects", "inventory", "equipment"].map((f) => ({ field: f, label: L(`BUXA.Summon.Section.${f}`), on: s[f] })),
        categories: cats.map((x) => ({ id: x.id, label: x.name, color: x.color, on: s.categories.includes(x.id) })),
        auras: s.auras.map((a) => ({ ...a, whoOpts: opt(AURA_WHO, a.who, (v) => L(`BUXA.Summon.Who.${v}`)), howOpts: opt(AURA_HOW, a.how, (v) => L(`BUXA.Summon.How.${v}`)),
          catOpts: cats.map((c) => ({ value: c.id, label: c.name, on: c.id === a.cat })), isCat: a.who === "category", isInside: a.how === "inside",
          isActor: a.who === "actor", actorOpts: [{ value: "", label: L("BUXA.Summon.PickActor"), on: !a.actor }, ...actors.map((x) => ({ ...x, on: x.value === a.actor }))],
          dist: `${a.range * (grid.distance ?? 5)} ${grid.units ?? ""}`.trim(),
          effectOpts: [{ value: "", label: L("BUXA.Summon.PickEffect"), on: !a.effect }, ...effects.map((e) => ({ value: e.uuid, label: e.name, on: e.uuid === a.effect }))] }))
      };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.bxfScope.listen(this.element, "change", (e) => {
        const gp = e.target.dataset?.path;
        if (gp?.startsWith("grow.")) return this.#edit({ kind: "grow", key: gp.slice(5), formula: e.target.value });
        const box = e.target.closest?.("[data-aura]");
        if (!box) return undefined;
        const f = box.dataset.field;
        const v = ["range", "linger"].includes(f) ? Math.floor(Number(box.value)) : box.value;
        return this.#edit({ kind: "aura", id: box.dataset.aura, patch: { [f]: v } });
      });
    }
  };
}

/** Configure → Summons (an item or skill): which summon it calls and how it is kept. */
export function summonRuleView(draft, { env, L, resources }) {
  if (draft.kind === "effect" || draft.kind === "dna") return null;
  const r = readSummonRule(draft.summon) ?? null;
  const summons = (env.game.actors?.contents ?? []).filter(isSummon).map((a) => ({ value: a.uuid, label: a.name, on: a.uuid === r?.uuid })).sort((a, b) => a.label.localeCompare(b.label));
  const items = (env.game.items?.contents ?? []).filter((i) => i.flags?.[MODULE_ID]?.item && !["effect", "dna"].includes(i.flags[MODULE_ID].item.kind)).map((i) => ({ value: i.uuid, label: i.name, on: i.uuid === r?.need?.uuid })).sort((a, b) => a.label.localeCompare(b.label));
  const seg = (path, list, cur, key) => list.map((v) => ({ path, value: String(v), label: L(`BUXA.Summon.${key}.${v}`), selected: v === cur }));
  return {
    on: Boolean(r), none: !summons.length,
    summons: [{ value: "", label: L("BUXA.Summon.PickSummon"), on: !r }, ...summons],
    count: seg("summon.count", SUMMON_COUNT, r?.count, "Count"), several: r?.count === "several", max: r?.max ?? 3,
    lasts: seg("summon.lasts", ["dismissed", "turns"], r?.lasts, "Lasts"), timed: r?.lasts === "turns", turns: r?.turns ?? 3,
    upkeepRes: [{ value: "", label: L("BUXA.Form.Cfg.noCost"), on: !r?.upkeep }, ...resources.map((x) => ({ value: x.id, label: x.label, on: x.id === r?.upkeep?.resource }))], upkeepOn: Boolean(r?.upkeep), upkeepAmount: r?.upkeep?.amount ?? 1,
    needItems: [{ value: "", label: L("BUXA.Summon.NoItem"), on: !r?.need }, ...items], needOn: Boolean(r?.need), needHow: seg("summon.need.how", NEED_HOW, r?.need?.how, "Need"),
    ends: ["cantPay", "itemGone", "summonerDown"].map((k) => ({ key: k, label: L(`BUXA.Summon.Ends.${k}`), on: r?.ends?.[k] === true }))
  };
}

/** One edit of the Summons page. → next draft, or null when not ours. */
export function summonRuleEdit(draft, path, raw) {
  if (!path.startsWith("summon.")) return null;
  const r = readSummonRule(draft.summon) ?? newSummonRule("");
  const v = String(raw ?? "");
  const put = (patch) => ({ ...draft, summon: { ...r, ...patch } });
  const n = (lo, hi, d) => { const x = Number.parseInt(v, 10); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
  switch (path) {
    case "summon.uuid": { if (!v) { const { summon: _gone, ...rest } = draft; return rest; } return put({ uuid: v }); }
    case "summon.count": return put({ count: v });
    case "summon.max": return put({ max: n(1, 10, r.max) });
    case "summon.lasts": return put({ lasts: v === "turns" ? "turns" : "dismissed" });
    case "summon.turns": return put({ turns: n(1, 99, r.turns) });
    case "summon.upkeep.resource": return put({ upkeep: v ? { resource: v, amount: r.upkeep?.amount ?? 1 } : null });
    case "summon.upkeep.amount": return r.upkeep ? put({ upkeep: { ...r.upkeep, amount: n(1, 999999, r.upkeep.amount) } }) : draft;
    case "summon.need.uuid": return put({ need: v ? { uuid: v, how: r.need?.how ?? "owned" } : null });
    case "summon.need.how": return r.need ? put({ need: { ...r.need, how: v } }) : draft;
    case "summon.ends": return put({ ends: { ...r.ends, [v]: !r.ends[v] } });
    default: return null;
  }
}
