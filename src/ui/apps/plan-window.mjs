import { stillOf } from "../../core/media/still.mjs";
import { TEMPLATE_ROOT, MODULE_ID } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { PARTY, PLAN_LIMITS } from "../../core/combat/plans.mjs";
import { readNpc } from "../../core/npc/npc.mjs";
import { buildPlanWindow } from "../combat/plan-window-context.mjs";

/**
 * Planner window (board 52 B, owner 2026-11-14): one plan. Its name and note; its units (copies − / +, starts hidden,
 * remove); a formation board where each copy is a token you drag to where it stands (onto another: they trade places);
 * add actors by searching or by dropping them from the Actors list. Every change saves at once. GM only.
 * A battle starts only from the plan's right-click in the pane (owner 2026-11-14), never from here.
 * deps: { env, plans (services/plans) }
 */
export function createPlanWindowClass({ api }, BuxaAppMixin, { env, plans }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const open = new Map();

  const actorInfo = (id) => {
    const a = env.game.actors.get(id);
    if (!a) return null;
    return { name: a.name, img: stillOf(a.prototypeToken?.texture?.src, a.img), boss: a.type === "npc" && readNpc(a._source?.flags?.[MODULE_ID]?.npc).kind === "boss",
      w: a.prototypeToken?.width ?? 1, h: a.prototypeToken?.height ?? 1, npc: a.type === "npc" };
  };
  const party = () => env.game.actors.filter((a) => a.type === "character" && a.hasPlayerOwner).map((a) => ({ name: a.name, img: stillOf(a.prototypeToken?.texture?.src, a.img) }));
  const pickable = () => env.game.actors.filter((a) => ["npc", "character"].includes(a.type)).sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "npc" ? -1 : 1))
    .map((a) => ({ id: a.id, name: a.name, img: stillOf(a.prototypeToken?.texture?.src, a.img), boss: actorInfo(a.id).boss }));

  class PlanWindow extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-pw-window"],
      window: { resizable: true, icon: "fa-solid fa-chess-board" },
      position: { width: 820, height: "auto" }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/apps/plan-window.hbs` } };

    constructor(planId, options = {}) {
      super({ id: `bxf-plan-${planId}`, ...options });
      this.planId = planId;
      this.query = "";
      this.hook = env.Hooks.on("updateSetting", (s) => { if (s.key === `${MODULE_ID}.encounterPlans` && !this.dragging) this.render({ window: { title: this.title } }); });
    }
    plan() { return plans.read().plans.find((p) => p.id === this.planId) ?? null; }
    get title() { return F("BUXA.Plan.WindowTitle", { name: this.plan()?.name ?? "" }); }

    async _prepareContext() {
      return buildPlanWindow({ plan: this.plan(), actor: actorInfo, party: party(), query: this.query, actors: pickable() }, { localize: L, format: F });
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender?.(context, options);
      const el = this.element;
      el.addEventListener("click", (e) => this.#click(e));
      el.addEventListener("change", (e) => {
        if (e.target.matches("[data-pw-name]")) this.#act({ type: "renamePlan", id: this.planId, name: e.target.value });
        if (e.target.matches("[data-pw-note]")) this.#act({ type: "note", id: this.planId, value: e.target.value });
      });
      el.addEventListener("input", (e) => {
        if (!e.target.matches("[data-pw-search]")) return;
        this.query = e.target.value;
        clearTimeout(this.searchTimer);
        this.searchTimer = setTimeout(() => this.render().then(() => { const b = this.element.querySelector("[data-pw-search]"); b?.focus(); b?.setSelectionRange?.(b.value.length, b.value.length); }), 150);
      });
      // Actors dropped from the Actors list join the plan.
      el.addEventListener("dragover", (e) => e.preventDefault());
      el.addEventListener("drop", async (e) => {
        const data = (() => { try { return JSON.parse(e.dataTransfer.getData("text/plain")); } catch { return null; } })();
        if (data?.type !== "Actor" || !data.uuid) return;
        e.preventDefault();
        const doc = await env.foundry.utils.fromUuid(data.uuid);
        if (doc?.documentName === "Actor" && !doc.pack) this.#add(doc.id);
        else notices.warn(L("BUXA.Plan.Fail.bad-actor"));
      });
      el.addEventListener("pointerdown", (e) => this.#dragToken(e));
    }

    _onClose(options) {
      super._onClose?.(options);
      env.Hooks.off("updateSetting", this.hook);
      open.delete(this.planId);
    }

    async #act(action) {
      const r = await plans.act(action);
      if (!r.ok && r.reason !== "not-allowed") {
        const k = `BUXA.Plan.Fail.${r.reason}`;
        notices.warn(env.game.i18n.has(k) ? L(k) : L("BUXA.Plan.Fail.failed"));
      }
      return r;
    }
    #add(actor) { return this.#act({ type: "addUnit", plan: this.planId, id: env.foundry.utils.randomID(), actor }); }

    async #click(e) {
      const b = e.target.closest("[data-pw]");
      if (!b || b.disabled) return;
      const k = b.dataset.pw;
      const unit = b.closest("[data-unit]")?.dataset.unit;
      const u = this.plan()?.units.find((x) => x.id === unit);
      if (k === "close") return this.close();
      if (k === "dup") return this.#act({ type: "duplicatePlan", from: this.planId, id: env.foundry.utils.randomID(), name: F("BUXA.Plan.CopyName", { name: this.plan()?.name ?? "" }) });
      if (k === "add") return this.#add(b.dataset.actor);
      if (k === "party") return this.#add(PARTY);
      if (!u) return;
      if (k === "less" || k === "more") return this.#act({ type: "copies", plan: this.planId, unit, n: u.spots.length + (k === "more" ? 1 : -1) });
      if (k === "hidden") return this.#act({ type: "hidden", plan: this.planId, unit, value: !u.hidden });
      if (k === "remove") return this.#act({ type: "removeUnit", plan: this.planId, unit });
    }

    /** Drag a token on the formation board; it snaps to a square and saves when let go. */
    #dragToken(e) {
      const tok = e.target.closest?.("[data-pw-tok]");
      const board = tok?.closest("[data-pw-board]");
      if (!tok || e.button !== 0) return;
      e.preventDefault();
      const r = board.getBoundingClientRect();
      const cw = r.width / PLAN_LIMITS.board.w;
      const ch = r.height / PLAN_LIMITS.board.h;
      const start = { x: e.clientX, y: e.clientY, sx: Number(tok.style.getPropertyValue("--x")), sy: Number(tok.style.getPropertyValue("--y")) };
      const cell = (ev) => ({
        x: Math.max(0, Math.min(PLAN_LIMITS.board.w - 1, Math.round(start.sx + (ev.clientX - start.x) / cw))),
        y: Math.max(0, Math.min(PLAN_LIMITS.board.h - 1, Math.round(start.sy + (ev.clientY - start.y) / ch)))
      });
      this.dragging = true;
      tok.classList.add("is-drag");
      tok.setPointerCapture(e.pointerId);
      const move = (ev) => { const c = cell(ev); tok.style.setProperty("--x", c.x); tok.style.setProperty("--y", c.y); };
      const up = (ev) => {
        tok.removeEventListener("pointermove", move);
        tok.removeEventListener("pointerup", up);
        tok.classList.remove("is-drag");
        this.dragging = false;
        const c = cell(ev);
        if (c.x === start.sx && c.y === start.sy) return;
        this.#act({ type: "moveSpot", plan: this.planId, unit: tok.dataset.unit, index: Number(tok.dataset.index), x: c.x, y: c.y });
      };
      tok.addEventListener("pointermove", move);
      tok.addEventListener("pointerup", up);
    }

    /** Opens (or brings forward) the planner for a plan. */
    static open(planId) {
      if (!env.game.user.isGM) return null;
      const w = open.get(planId) ?? new PlanWindow(planId);
      open.set(planId, w);
      return w.render({ force: true });
    }
  }

  return PlanWindow;
}
