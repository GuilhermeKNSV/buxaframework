import { MODULE_ID } from "../../data/module.mjs";
import { addWork, editWork, orderWork, readCard, readWork, removeWork } from "../../core/npc/card.mjs";
import { cross } from "../base/kit.mjs";
import { esc } from "../../core/html.mjs";
import { notices } from "../base/notices.mjs";
import { patch } from "../base/patch.mjs";
import { makeSortable } from "../base/sortable.mjs";
import { enhanceTextBoxes } from "../base/text-tools.mjs";
import { cardHtml, confHtml, tipHtml } from "./card-view.mjs";

/**
 * The NPC card, its Configure window and the world's list of NPC proficiencies (docs/CITY_PLAN.md). The card is what
 * players see instead of the raw sheet; every change shows on it at once.
 * deps: { env, gateway, registry, applications, BuxaAppMixin, progression, homesOf(uuid) → [{ key, uuid, city, group, place }], openCity(uuid, groupId) }
 */
export function createNpcCard({ env, gateway, registry, applications, BuxaAppMixin, progression, homesOf, openCity }) {
  const L = (k) => env.game.i18n.localize(`BUXA.Npc.Card.${k}`);
  const F = (k, d) => env.game.i18n.format(`BUXA.Npc.Card.${k}`, d);
  const { ApplicationV2, DialogV2 } = applications.api;
  const skills = () => readWork(registry.get("npcWork")).list;
  const read = (actor) => readCard(actor?._source?.flags?.[MODULE_ID]?.card);
  const saveSkills = (next) => env.game.settings.set(MODULE_ID, "npcWork", next);

  function statsOf(actor) {
    try {
      const st = progression.state(actor);
      return {
        attributes: st.cfg.attributes.map((a) => ({ id: a.id, label: a.label, value: st.attributes[a.id]?.value ?? 0, color: a.color ?? "" })),
        resources: st.resources.map((r) => ({ id: r.id, label: r.label, value: r.value, max: r.max, color: st.cfg.resources.find((x) => x.id === r.id)?.color ?? "var(--bxf-accent)" })),
        profs: st.proficiencies.map((p) => ({ id: p.id, label: p.label ?? st.cfg.proficiencies.entries.find((e) => e.id === p.id)?.label ?? "", value: p.modifier ?? 0 }))
      };
    } catch { return { attributes: [], resources: [], profs: [] }; }
  }
  const model = (actor, view = {}) => ({ L, F, actor, card: read(actor), stats: statsOf(actor), skills: skills(), homes: homesOf(actor.uuid), gm: env.game.user.isGM, view });

  /** A window about one actor: redrawn with it, closed with it. */
  class ActorWindow extends BuxaAppMixin(ApplicationV2) {
    constructor(options) { super(options); this.actor = options.actor; this.view = { page: "look" }; }
    get bxfStateKey() { return `${this.constructor.name}:${this.actor.uuid}`; }
    async _renderHTML() { return null; }
    _replaceHTML() { this.draw(); }
    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.actor.apps[this.id] = this;
      this.bxfScope.add(() => { delete this.actor.apps[this.id]; });
      const on = (name, fn) => { const id = env.Hooks.on(name, fn); this.bxfScope.add(() => env.Hooks.off(name, id)); };
      on("updateSetting", (s) => { if (/\.npcWork$/.test(s.key ?? "")) this.draw(); });
      on("deleteActor", (a) => { if (a === this.actor) this.close(); });
      this.wire((type, fn) => this.bxfScope.listen(this.element, type, fn));
    }
  }

  class BuxaNpcCard extends ActorWindow {
    static DEFAULT_OPTIONS = { classes: ["bxf", "bxf-npc"], window: { resizable: true }, position: { width: 640, height: 520 } };
    get title() { return this.actor.name; }
    draw() {
      const el = this.element?.querySelector(".window-content");
      if (!el) return;
      const d = model(this.actor);
      el.classList.add("bxf-k");
      if (d.card.color) this.element.style.setProperty("--c", d.card.color); else this.element.style.removeProperty("--c");
      const title = this.element.querySelector(".window-title");
      if (title) title.textContent = this.title;
      patch(el, cardHtml(d));
    }
    wire(on) {
      on("click", (e) => {
        const b = e.target.closest("[data-act]");
        if (b) ({ configure: () => configure(this.actor.uuid), sheet: () => this.actor.sheet?.render({ force: true }), city: () => openCity(b.dataset.uuid, b.dataset.id) })[b.dataset.act]?.();
      });
    }
  }

  class BuxaNpcSetup extends ActorWindow {
    static DEFAULT_OPTIONS = { classes: ["bxf", "bxf-npc-setup", "bxf-city"], window: { resizable: true }, position: { width: 620, height: 520 } };
    get title() { return F("Setup", { name: this.actor.name }); }
    draw() {
      const el = this.element?.querySelector(".window-content");
      if (!el) return;
      el.classList.add("bxf-k");
      patch(el, confHtml(model(this.actor, this.view)));
      enhanceTextBoxes(el);
    }
    /** One change at a time, each on the card as it is saved then. */
    save(change) {
      this.line = (this.line ?? Promise.resolve()).then(() => {
        const card = readCard(change(read(this.actor)));
        return gateway.update(this.actor, { flags: { [MODULE_ID]: { card } } }, { context: { action: "npc-card" } });
      }).catch((e) => { console.error("Buxa | npc card", e); notices.warn(env.game.i18n.localize("BUXA.City.Why.write-failed")); });
      return this.line;
    }
    #field(t) {
      const [name, id, key] = t.dataset.field.split(":");
      const value = t.value;
      this.save((c) => (name === "fact" ? { ...c, facts: c.facts.map((f) => (f.id === id ? { ...f, [key]: value } : f)) } : { ...c, [name]: value }));
    }
    #level(input, by = 0) {
      const id = input.dataset.num.split(":")[1];
      const n = Math.round(Number(input.value)) + by;
      if (!Number.isFinite(n)) { this.draw(); return; }
      const level = Math.min(9999, Math.max(0, n));
      input.value = String(level);
      env.clearTimeout(this.wait);
      this.wait = env.setTimeout(() => this.save((c) => ({ ...c, work: c.work.map((w) => (w.id === id ? { ...w, level } : w)) })), by ? 300 : 0);
    }
    wire(on) {
      let typing = 0;
      on("input", (e) => { if (e.target.matches("textarea[data-field]")) { env.clearTimeout(typing); typing = env.setTimeout(() => this.#field(e.target), 600); } });
      on("change", (e) => { if (e.target.dataset.field) { env.clearTimeout(typing); this.#field(e.target); } else if (e.target.matches("[data-num]")) this.#level(e.target); });
      on("click", (e) => {
        const f = e.target.closest("[data-flip]");
        const s = e.target.closest("[data-step]");
        const b = e.target.closest("[data-act]");
        if (f) { const k = f.dataset.flip.split(":")[1]; this.save((c) => ({ ...c, shows: { ...c.shows, [k]: !c.shows[k] } })); return; }
        if (s) { this.#level(s.parentElement.querySelector("[data-num]"), Number(s.dataset.by)); return; }
        const id = b?.dataset.id;
        ({
          page: () => { this.view.page = id; this.draw(); }, "work-list": () => openWork(),
          "work-add": () => this.save((c) => ({ ...c, work: [...c.work, { id, level: 1 }] })), "work-del": () => this.save((c) => ({ ...c, work: c.work.filter((w) => w.id !== id) })),
          hide: () => this.save((c) => ({ ...c, hide: c.hide.includes(id) ? c.hide.filter((x) => x !== id) : [...c.hide, id] })),
          "fact-add": () => this.save((c) => ({ ...c, facts: [...c.facts, { id: env.foundry.utils.randomID(), label: "", value: "" }] })), "fact-del": () => this.save((c) => ({ ...c, facts: c.facts.filter((x) => x.id !== id) })),
          "no-color": () => this.save((c) => ({ ...c, color: "" }))
        })[b?.dataset.act]?.();
      });
    }
  }

  /** The world's list: name, order, remove. */
  class BuxaNpcWork extends BuxaAppMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = { id: "bxf-npc-work", classes: ["bxf", "bxf-city", "bxf-npc-list"], window: { title: "BUXA.Npc.Card.ListTitle", resizable: true }, position: { width: 420, height: 480 } };
    async _renderHTML() { return null; }
    _replaceHTML() { this.draw(); }
    draw() {
      const el = this.element?.querySelector(".window-content");
      if (!el) return;
      el.classList.add("bxf-k");
      patch(el, `<div class="bxf-city__entries" data-key="list">${skills().map((s) => `<div class="bxf-city__erow is-line" data-key="${s.id}" data-id="${s.id}"><i class="bxf-city__grip fa-solid fa-grip-vertical" aria-hidden="true"></i><input class="bxf-k-in" type="text" maxlength="60" data-name="${s.id}" value="${esc(s.name)}" aria-label="${esc(L("SkillName"))}">${cross("del", L("Remove"), ` data-id="${s.id}"`)}</div>`).join("") || `<p class="bxf-city__none" data-key="none">${esc(L("ListEmpty"))}</p>`}</div>
<form class="bxf-npc-list__new" data-key="new"><input class="bxf-k-in" type="text" maxlength="60" data-new placeholder="${esc(L("NewSkill"))}" aria-label="${esc(L("NewSkill"))}"><button type="submit" class="bxf-k-btn is-go">${esc(L("Add"))}</button></form>`);
    }
    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const on = (type, fn) => this.bxfScope.listen(this.element, type, fn);
      const id = env.Hooks.on("updateSetting", (s) => { if (/\.npcWork$/.test(s.key ?? "")) this.draw(); });
      const made = env.Hooks.on("createSetting", (s) => { if (/\.npcWork$/.test(s.key ?? "")) this.draw(); });
      this.bxfScope.add(() => { env.Hooks.off("updateSetting", id); env.Hooks.off("createSetting", made); });
      on("change", (e) => { if (e.target.dataset.name) saveSkills(editWork(registry.get("npcWork"), e.target.dataset.name, { name: e.target.value.trim() || skills().find((s) => s.id === e.target.dataset.name)?.name })); });
      on("submit", async (e) => {
        e.preventDefault();
        const box = this.element.querySelector("[data-new]");
        const r = addWork(registry.get("npcWork"), env.foundry.utils.randomID(), box.value);
        if (r.error === "taken") notices.warn(L("Taken"));
        if (r.error) return;
        box.value = "";
        await saveSkills(r.setting);
        this.draw();
        box.focus();
      });
      on("click", async (e) => {
        const b = e.target.closest('[data-act="del"]');
        if (!b) return;
        const s = skills().find((x) => x.id === b.dataset.id);
        const ok = await DialogV2.confirm({ classes: ["bxf", "bxf-dialog"], window: { title: L("Remove") }, content: `<p>${esc(F("RemoveSkill", { name: s?.name ?? "" }))}</p>` });
        if (ok) { await saveSkills(removeWork(registry.get("npcWork"), b.dataset.id)); this.draw(); }
      });
      makeSortable(this.element, { scope: this.bxfScope, list: ".bxf-city__entries", item: ".bxf-city__erow", handle: ".bxf-city__grip", idOf: (x) => x.dataset.id, onDrop: (ids) => saveSkills(orderWork(registry.get("npcWork"), ids)) });
    }
  }

  const show = (Class, prefix, uuid) => {
    const actor = env.foundry.utils.fromUuidSync?.(uuid);
    if (!actor) { notices.warn(env.game.i18n.localize("BUXA.City.Why.gone")); return undefined; }
    const id = `${prefix}-${actor.uuid.replaceAll(".", "-")}`;
    return (applications.instances.get(id) ?? new Class({ id, actor })).render({ force: true });
  };
  const open = (uuid) => show(BuxaNpcCard, "bxf-npc", uuid);
  const configure = (uuid) => (env.game.user.isGM ? show(BuxaNpcSetup, "bxf-npc-setup", uuid) : undefined);
  const openWork = () => (applications.instances.get("bxf-npc-work") ?? new BuxaNpcWork()).render({ force: true });
  const tip = (uuid, { name, img, more = "" }) => tipHtml({ L, F, card: read(env.foundry.utils.fromUuidSync?.(uuid)), skills: skills(), name, img, more });
  return { open, configure, openWork, tip, skills, read };
}
