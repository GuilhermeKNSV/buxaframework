import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { deepClone } from "../../core/deep.mjs";
import { readNpc, withKind, withOverride } from "../../core/npc/npc.mjs";
import { readCategories, readActorCategories, withActorCategory, catFits } from "../../core/categories/categories.mjs";
import { MANY_PAGES, manyActorRows, readManyDraft, planManyActor, planIsEmpty } from "../../core/actors/many-actors.mjs";
import { notices } from "../base/notices.mjs";

/**
 * Board 108, part 3 (owner 2026-12-05): picking several actors and pressing Edit opens one window laid out like
 * Configure: pages on the left (Basics, Resources, Attributes, Token, Vision), one row per number with Set or Add, the
 * picked actors' current range beside it, the footer listing every change with ✕, and a preview that flips through
 * the actors as they will be. Apply checks every actor first and puts back the ones already written if a write fails.
 * Returns open(docs) → the window, or null when it is not for these (one actor, not GM): the caller falls back.
 * deps: { env, gateway, progression }
 */
export function actorManyOpener({ api }, BuxaAppMixin, { env, gateway, progression }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const choiceLabel = (key, c) => (key.startsWith("cat:") ? L(`BUXA.ManyA.Cat.${c}`) : key === "kind" ? L(`BUXA.Doc.NpcKind.${c}`) : key === "doc:disposition" ? L(`BUXA.Doc.Disposition.${c}`) : L(`BUXA.Doc.Display.${c}`));
  // What they have now, in words: "Hostile", "On", "Mob, Boss" (a number range stays as it is).
  const nowText = (row) => (row.now == null || row.now === "" || row.kind === "number" || row.count ? row.now ?? "" : row.now.split(", ").map((c) => (row.kind === "bool" ? L(c === "true" ? "BUXA.Config.On" : "BUXA.Config.Off") : choiceLabel(row.key, c))).join(", "));
  const npcFlag = (a) => a._source?.flags?.[MODULE_ID]?.npc;
  const catFlag = (a) => a._source?.flags?.[MODULE_ID]?.categories;
  const catList = () => { try { return readCategories(env.game.settings.get(MODULE_ID, "categories")).list.filter((c) => catFits(c, "actors")); } catch { return []; } };

  function snapshot(actor) {
    const st = progression.state(actor);
    return {
      id: actor.id, name: actor.name, img: actor.img, type: actor.type, source: actor._source,
      kind: actor.type === "npc" ? readNpc(npcFlag(actor)).kind : null,
      attributes: Object.fromEntries(Object.entries(st.attributes ?? {}).map(([id, a]) => [id, { value: a.value, modifier: a.modifier }])),
      // A resource whose max is a formula cannot be typed (ADR 0018) on players; an NPC takes the GM's number.
      resources: Object.fromEntries((st.resources ?? []).filter((r) => r.formulaMax === undefined || actor.type === "npc").map((r) => [r.id, r.max])),
      cats: readActorCategories(catFlag(actor)),
      cfg: { attributes: st.cfg?.attributes ?? [], resources: st.cfg?.resources ?? [], categories: catList() }
    };
  }

  class ActorMany extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-item-config", "bxf-actor-many"],
      window: { resizable: true },
      position: { width: 1180, height: 720 },
      actions: { bxfMaApply: ActorMany.#apply, bxfMaReset: ActorMany.#reset }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/apps/actor-many.hbs` }, preview: { template: `${TEMPLATE_ROOT}/apps/actor-many-preview.hbs` } };

    constructor(actors, options) {
      super(options);
      this.actors = actors;
      this.draft = {};
      this.page = "resources";
      this.flip = 0;
    }
    get title() { return F("BUXA.ManyA.Title", { n: this.actors.length }); }

    #label(row) { return row.label ?? L(row.labelKey); }

    async _prepareContext() {
      const snaps = this.actors.map(snapshot);
      const cfg = snaps[0].cfg;
      const rows = manyActorRows(snaps, cfg);
      const { ops, errors } = readManyDraft(this.draft, rows);
      const pages = MANY_PAGES.filter((p) => rows.some((r) => r.page === p));
      if (!pages.includes(this.page)) this.page = pages[0];
      const changed = new Set(ops.map((o) => o.key));
      const view = (row) => {
        const d = this.draft[row.key] ?? {};
        return {
          key: row.key, label: this.#label(row), part: row.part ? L(`BUXA.ManyA.Part.${row.part}`) : "", now: nowText(row),
          isNumber: row.kind === "number", isBool: row.kind === "bool", isChoice: row.kind === "choice",
          add: d.mode === "add", value: d.value ?? "", step: row.step ?? "any", changed: changed.has(row.key), err: Boolean(errors[row.key]),
          choices: (row.choices ?? []).map((c) => ({ value: String(c), label: choiceLabel(row.key, c), on: String(d.value) === String(c) })),
          boolOn: d.value === true || d.value === "true", boolOff: d.value === false || d.value === "false"
        };
      };
      const chips = ops.map((o) => {
        const row = rows.find((r) => r.key === o.key);
        const name = `${this.#label(row)}${row.part ? ` ${L(`BUXA.ManyA.Part.${row.part}`).toLowerCase()}` : ""}`;
        const val = row.kind === "choice" ? choiceLabel(o.key, o.value) : row.kind === "bool" ? L(o.value ? "BUXA.Config.On" : "BUXA.Config.Off") : o.value;
        return { key: o.key, text: o.mode === "add" ? `${name} ${o.value >= 0 ? "+" : ""}${o.value} ${L("BUXA.ManyA.Each")}` : `${name} → ${val}` };
      });
      // Preview: the actor being flipped to, before → after for what changes.
      const a = snaps[this.flip] ?? snaps[0];
      const plan = planManyActor(a, ops);
      const lines = [
        ...cfg.resources.filter((r) => Number.isFinite(a.resources[r.id])).map((r) => ({ label: r.label, now: a.resources[r.id], next: plan.resources[r.id] })),
        ...Object.entries(plan.overrides).flatMap(([id, o]) => Object.entries(o).map(([part, v]) => ({ label: `${cfg.attributes.find((x) => x.id === id)?.label ?? id} ${L(`BUXA.ManyA.Part.${part}`).toLowerCase()}`, now: a.attributes[id]?.[part], next: v })))
      ];
      // Board 109 A: its categories before → after.
      if (Object.keys(plan.cats).length) {
        const name = (id) => cfg.categories.find((c) => c.id === id)?.name ?? id;
        const after = [...a.cats.filter((id) => plan.cats[id] !== false), ...Object.keys(plan.cats).filter((id) => plan.cats[id])];
        lines.push({ label: L("BUXA.Cat.Title"), now: a.cats.map(name).join(", ") || "—", next: after.map(name).join(", ") || "—" });
      }
      for (const l of lines) l.moved = l.next !== undefined && l.next !== l.now;
      return {
        n: this.actors.length, count: F("BUXA.ManyA.Count", { n: this.actors.length }), thumbs: this.actors.slice(0, 4).map((x) => x.img), names: this.actors.map((x) => x.name).join(", "),
        nav: pages.map((p) => ({ id: p, label: L(`BUXA.ManyA.Page.${p}`), on: p === this.page, n: ops.filter((o) => rows.find((r) => r.key === o.key)?.page === p).length || "" })),
        title: L(`BUXA.ManyA.Page.${this.page}`), desc: L(`BUXA.ManyA.Desc.${this.page}`),
        rows: rows.filter((r) => r.page === this.page).map(view), npcNote: this.page === "attributes" && snaps.some((s) => s.type !== "npc"),
        chips, none: !chips.length, apply: F("BUXA.Many.Apply", { n: this.actors.length }),
        pv: { name: a.name, img: a.img, kind: a.kind ? L(`BUXA.Doc.NpcKind.${a.kind}`) : L("BUXA.ManyA.Player"), at: `${this.flip + 1} / ${this.actors.length}`, lines, kindNext: plan.kind && plan.kind !== a.kind ? L(`BUXA.Doc.NpcKind.${plan.kind}`) : "" }
      };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const root = this.element;
      const keyOf = (el) => el.closest("[data-ma-key]")?.dataset.maKey;
      this.bxfScope.listen(root, "input", (e) => {
        const key = keyOf(e.target);
        if (key && e.target.matches("input")) this.draft[key] = { ...(this.draft[key] ?? {}), value: e.target.value };
      });
      this.bxfScope.listen(root, "change", (e) => {
        const key = keyOf(e.target);
        if (!key) return;
        this.draft[key] = { ...(this.draft[key] ?? {}), value: e.target.value };
        // Leaving the box by pressing a button: that button's click redraws (a redraw now would swallow the click).
        env.setTimeout(() => { const at = env.document.activeElement; if (!(at?.matches?.("button") && root.contains(at))) this.render(); }, 0);
      });
      this.bxfScope.listen(root, "click", (e) => {
        const t = e.target;
        const page = t.closest("[data-ma-page]");
        if (page) { this.page = page.dataset.maPage; return this.render(); }
        const mode = t.closest("[data-ma-mode]");
        if (mode) { const key = keyOf(mode); this.draft[key] = { ...(this.draft[key] ?? {}), mode: mode.dataset.maMode }; return this.render(); }
        const pick = t.closest("[data-ma-choice]");
        if (pick) { const key = keyOf(pick); const same = String(this.draft[key]?.value) === pick.dataset.maChoice; this.draft[key] = { ...(this.draft[key] ?? {}), value: same ? "" : pick.dataset.maChoice }; return this.render(); }
        const undo = t.closest("[data-ma-undo]");
        if (undo) { delete this.draft[undo.dataset.maUndo]; return this.render(); }
        const flip = t.closest("[data-ma-flip]");
        if (flip) { this.flip = (this.flip + Number(flip.dataset.maFlip) + this.actors.length) % this.actors.length; return this.render(); }
        return undefined;
      });
    }

    static #reset() { this.draft = {}; this.render(); }

    /** Every actor is planned first; writes go one actor at a time and a failed one puts the written ones back. */
    static async #apply() {
      const actors = this.actors.filter((a) => env.game.actors?.get(a.id));
      const snaps = actors.map(snapshot);
      const { ops, errors } = readManyDraft(this.draft, manyActorRows(snaps, snaps[0]?.cfg ?? {}));
      if (Object.keys(errors).length) return notices.warn(L("BUXA.ManyA.FixNumbers"));
      const plans = actors.map((actor, i) => ({ actor, plan: planManyActor(snaps[i], ops) })).filter((p) => !planIsEmpty(p.plan));
      if (!plans.length) return notices.info(L("BUXA.Many.Nothing"));
      const touched = [];
      for (const { actor, plan } of plans) {
        const src = actor._source;
        const back = {
          doc: Object.fromEntries(Object.keys(plan.doc).map((p) => [p, deepClone(p.split(".").reduce((x, k) => x?.[k], src))])),
          sys: !Object.keys(plan.resources).length ? {} : { "system.resources": deepClone(src.system?.resources ?? null), "system.attributes.hp": deepClone(src.system?.attributes?.hp ?? null) },
          npc: deepClone(npcFlag(actor)), res: deepClone(src.flags?.[MODULE_ID]?.resources), cats: Object.keys(plan.cats).length ? { flag: deepClone(catFlag(actor)) } : null
        };
        touched.push({ actor, back });
        let ok = true;
        if (Object.keys(plan.doc).length) ok = (await gateway.update(actor, plan.doc, { context: { action: "actor-many" } })).ok;
        if (ok && (plan.kind || Object.keys(plan.overrides).length)) {
          let next = plan.kind ? withKind(npcFlag(actor), plan.kind) : npcFlag(actor);
          for (const [id, o] of Object.entries(plan.overrides)) next = withOverride(next, id, { ...(readNpc(next).overrides[id] ?? {}), ...o });
          ok = (await gateway.updateFlag(actor, "npc", () => next, { context: { action: "actor-many" } })).ok;
        }
        if (ok && Object.keys(plan.cats).length) {
          const next = Object.entries(plan.cats).reduce((f, [id, on]) => withActorCategory(f, id, on), catFlag(actor));
          ok = (await gateway.updateFlag(actor, "categories", () => next, { context: { action: "actor-many" } })).ok;
        }
        for (const [id, max] of Object.entries(plan.resources)) if (ok) ok = (await progression.editResource(actor, id, "max", max))?.ok !== false;
        if (!ok) {
          for (const t of touched.reverse()) {
            await gateway.update(t.actor, { ...t.back.doc, ...Object.fromEntries(Object.entries(t.back.sys).filter(([, v]) => v !== null)) }, { context: { action: "actor-many-undo" } });
            if (t.back.npc) await gateway.updateFlag(t.actor, "npc", () => t.back.npc, { context: { action: "actor-many-undo" } });
            if (t.back.res) await gateway.updateFlag(t.actor, "resources", () => t.back.res, { context: { action: "actor-many-undo" } });
            if (t.back.cats) await gateway.updateFlag(t.actor, "categories", () => t.back.cats.flag, { context: { action: "actor-many-undo" } });
          }
          return notices.error(F("BUXA.Many.Failed", { name: actor.name }));
        }
      }
      notices.info(F("BUXA.ManyA.Done", { n: plans.length }));
      return this.close();
    }
  }

  return function open(docs) {
    const actors = [...new Set(docs)].filter((a) => a?.documentName === "Actor" && !a.pack);
    if (!env.game.user.isGM || actors.length < 2) return null;
    const id = `bxf-actor-many-${actors.map((a) => a.id).sort().join("").slice(0, 60)}`;
    const existing = env.foundry.applications.instances.get(id);
    if (existing) return existing.render({ force: true });
    return new ActorMany(actors, { id }).render({ force: true });
  };
}
