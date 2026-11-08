import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { buildActorSheetContext, attributeBreakdown, rollMenu } from "./actor-sheet-context.mjs";
import { openPopover } from "../base/popover.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { tierStyle } from "../../core/progression/config.mjs";
import { linkedOwnership } from "../../core/ownership.mjs";

const T = `${TEMPLATE_ROOT}/actor`;

/**
 * Buxa player sheet (M3). Thin: every rule lives in the progression service / core; this class
 * turns clicks into service calls and renders. deps: { progression, uiState, env }.
 */
export function createActorSheetClass({ api, sheets }, BuxaAppMixin, { progression, gateway, uiState, env }) {
  const { HandlebarsApplicationMixin, DialogV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const render = (path, data) => env.foundry.applications.handlebars.renderTemplate(`${T}/${path}.hbs`, data);

  class BuxaActorSheet extends BuxaAppMixin(HandlebarsApplicationMixin(sheets.ActorSheetV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-player-sheet"],
      position: { width: 860, height: 760 },
      window: { resizable: true },
      actions: {
        bxfSpend: BuxaActorSheet.#spend, bxfRefund: BuxaActorSheet.#refund, bxfAddPoints: BuxaActorSheet.#addPoints,
        bxfLevelUp: BuxaActorSheet.#levelUp, bxfLevelDown: BuxaActorSheet.#levelDown, bxfRebirth: BuxaActorSheet.#rebirth,
        bxfRollMenu: BuxaActorSheet.#rollMenu, bxfBreakdown: BuxaActorSheet.#breakdown, bxfLock: BuxaActorSheet.#lock,
        bxfToggle: BuxaActorSheet.#toggle, bxfTrack: BuxaActorSheet.#track, bxfPortrait: BuxaActorSheet.#portrait,
        bxfLink: BuxaActorSheet.#link
      }
    };
    static PARTS = {
      header: { template: `${T}/header.hbs` },
      basic: { template: `${T}/basic.hbs` },
      stats: { template: `${T}/stats.hbs` }
    };

    #last = null;
    #flip = null;
    get actor() { return this.document; }
    get #uiKey() { return `${env.game.world.id}:${env.game.user.id}:${this.actor.uuid}`; }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const actor = this.actor;
      const flags = actor._source.flags?.[MODULE_ID] ?? {};
      return {
        ...context,
        ...buildActorSheetContext({
          state: progression.state(actor),
          actor: { name: actor.name, img: actor.img, fields: flags.profile?.fields, tracked: flags.resourceHud?.tracked, damageReduction: flags.otherStats?.damageReduction },
          ui: uiState.get(this.#uiKey),
          isGM: env.game.user.isGM,
          isOwner: actor.isOwner,
          localize: L,
          format: F
        })
      };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.bxfScope.listen(this.element, "change", (e) => this.#onChange(e));
      this.#wireDrag(this.element, this.bxfScope);
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      this.#pulse(context);
      this.#playFlip();
    }

    /** Floating "+N" labels when a shown number changes (R70). */
    #pulse(context) {
      const now = { level: context.level?.value };
      for (const p of context.pools) now[`pool-${p.id}`] = p.available;
      for (const a of context.attributes) now[`attr-${a.id}`] = a.value;
      const before = this.#last;
      this.#last = now;
      if (!before || !context.fx?.pulses) return;
      for (const [key, value] of Object.entries(now)) {
        const prev = before[key];
        if (typeof prev !== "number" || prev === value) continue;
        const host = this.element.querySelector(`[data-bxf-pulse="${key}"]`);
        if (!host) continue;
        const tag = document.createElement("span");
        const d = value - prev;
        tag.className = `bxf-pulse ${d > 0 ? "is-gain" : "is-loss"}`;
        tag.textContent = key === "level" ? F("BUXA.Sheet.LevelPulse", { n: value }) : `${d > 0 ? "+" : "−"}${Math.abs(d)}`;
        host.append(tag);
        tag.addEventListener("animationend", () => tag.remove(), { once: true });
      }
    }

    async #onChange(event) {
      const t = event.target;
      const actor = this.actor;
      if (t.dataset.bxfField) {
        const id = t.dataset.bxfField;
        if (id === "name") return t.value.trim() ? gateway.update(actor, { name: t.value.trim() }) : this.render({ parts: ["header"] });
        return gateway.updateFlag(actor, "profile", (cur) => ({ ...(cur ?? {}), fields: { ...(cur?.fields ?? {}), [id]: t.value } }), { context: { action: "sheet-field" } });
      }
      if (t.dataset.bxfResource) {
        const res = await progression.editResource(actor, t.dataset.bxfResource, t.dataset.field, Number(t.value));
        if (res && res.ok === false) this.#explain(res);
        else if (res?.changed === false) this.render({ parts: ["basic"] });
      }
      if ("bxfDr" in t.dataset) {
        const v = Math.max(0, Math.trunc(Number(t.value) || 0));
        return gateway.updateFlag(actor, "otherStats", (cur) => ({ ...(cur ?? {}), damageReduction: v }), { context: { action: "sheet-dr" } });
      }
    }

    /** Rows slide from where they were to where they are now (FLIP), unless reduced motion. */
    #playFlip() {
      const before = this.#flip;
      this.#flip = null;
      if (!before || env.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      for (const row of this.element.querySelectorAll("[data-bxf-attr-list] [data-attr]")) {
        const old = before.get(row.dataset.attr);
        if (old === undefined) continue;
        const dy = old - row.getBoundingClientRect().top;
        if (Math.abs(dy) < 1) continue;
        row.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 240, easing: "cubic-bezier(.2,.8,.2,1)" });
      }
    }

    #rememberRows() {
      this.#flip = new Map([...this.element.querySelectorAll("[data-bxf-attr-list] [data-attr]")].map((r) => [r.dataset.attr, r.getBoundingClientRect().top]));
    }

    /** Delegated on the window root, so re-rendered parts keep working (no duplicate listeners). */
    #wireDrag(el, scope) {
      let dragged = null;
      let over = null;
      const clearOver = () => { over?.classList.remove("is-drop-before", "is-drop-after"); over = null; };
      scope.listen(el, "dragstart", (e) => {
        dragged = e.target.closest?.("[data-bxf-attr-list] [data-attr]") ?? null;
        if (!dragged) return;
        e.dataTransfer?.setData("text/plain", dragged.dataset.attr);
        if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
        requestAnimationFrame(() => dragged?.classList.add("is-dragging"));
      });
      scope.listen(el, "dragend", () => { dragged?.classList.remove("is-dragging"); dragged = null; clearOver(); });
      scope.listen(el, "dragover", (e) => {
        if (!dragged || !e.target.closest?.("[data-bxf-attr-list]")) return;
        e.preventDefault();
        const row = e.target.closest("[data-attr]");
        if (!row || row === dragged) return clearOver();
        const after = e.clientY > row.getBoundingClientRect().top + row.offsetHeight / 2;
        if (over !== row) clearOver();
        over = row;
        row.classList.toggle("is-drop-after", after);
        row.classList.toggle("is-drop-before", !after);
      });
      scope.listen(el, "drop", (e) => {
        const list = e.target.closest?.("[data-bxf-attr-list]");
        const target = e.target.closest?.("[data-attr]");
        if (!list || !dragged || !target || target === dragged) return;
        e.preventDefault();
        const after = target.classList.contains("is-drop-after");
        const ids = [...list.querySelectorAll("[data-attr]")].map((n) => n.dataset.attr).filter((id) => id !== dragged.dataset.attr);
        ids.splice(ids.indexOf(target.dataset.attr) + (after ? 1 : 0), 0, dragged.dataset.attr);
        dragged.classList.remove("is-dragging");
        dragged = null;
        clearOver();
        this.#rememberRows();
        uiState.set(this.#uiKey, { order: ids }).then(() => this.render({ parts: ["basic"] }));
      });
    }

    #explain(res) {
      if (res && res.ok === false && res.reason) env.ui.notifications.warn(L(`BUXA.Sheet.Why.${res.reason}`));
    }

    static async #spend(_e, el) {
      this.#explain(await progression.spend(this.actor, { pool: "attribute", target: el.dataset.id, amount: 1 }));
    }

    static async #refund(_e, el) {
      this.#explain(await progression.refund(this.actor, { pool: "attribute", target: el.dataset.id, amount: 1 }));
    }

    static async #addPoints(_e, el) {
      const { pool, id } = el.dataset;
      const st = progression.state(this.actor);
      const label = pool === "attribute" ? st.attributes[id].label : st.proficiencies.find((p) => p.id === id)?.label;
      const room = pool === "attribute" && Number.isFinite(st.attributes[id].room) ? st.attributes[id].room : null;
      const available = st.pools[pool].available;
      const html = await render("add-points", { label, value: pool === "attribute" ? st.attributes[id].value : st.proficiencies.find((p) => p.id === id)?.invested, available, room, max: Math.min(available, room ?? available) });
      openPopover(this.element, el, html, {
        scope: this.bxfScope,
        className: "bxf-pop--add",
        onClick: (_b, close) => close(),
        onSubmit: async (form, close) => {
          const amount = Number(form.amount.value);
          if (!Number.isInteger(amount) || amount <= 0) return env.ui.notifications.warn(L("BUXA.Sheet.Why.bad-amount"));
          const res = await progression.spend(this.actor, { pool, target: id, amount });
          if (res.ok) close();
          else this.#explain(res);
        }
      });
    }

    static async #levelUp() {
      this.#explain(await progression.setLevel(this.actor, progression.state(this.actor).level + 1));
    }

    static async #levelDown() {
      const st = progression.state(this.actor);
      const to = st.level - 1;
      const preview = progression.previewLevel(this.actor, to);
      if (!preview.ok) return this.#explain(preview);
      const labelOf = (r) => (r.pool === "attribute" ? st.attributes[r.target]?.label : st.proficiencies.find((p) => p.id === r.target)?.label) ?? r.target;
      const rows = preview.refunds.map((r) => {
        const before = r.pool === "attribute" ? st.attributes[r.target]?.invested ?? 0 : st.proficiencies.find((p) => p.id === r.target)?.invested ?? 0;
        return { label: labelOf(r), amount: r.amount, before, after: before - r.amount };
      });
      const revoked = preview.revoked.map((v) => F("BUXA.Sheet.RebirthLost", { name: st.attributes[v.attribute]?.label ?? v.attribute, n: v.count }));
      const ok = await DialogV2.confirm({
        window: { title: F("BUXA.Sheet.LevelDownTitle", { from: st.level, to }) },
        classes: ["bxf", "bxf-dialog"],
        content: await render("level-down", { rows, revoked }),
        yes: { label: L("BUXA.Sheet.LevelDown"), icon: "" },
        no: { label: L("BUXA.Common.Cancel"), icon: "" }
      });
      if (ok) this.#explain(await progression.setLevel(this.actor, to));
    }

    static async #rebirth(_e, el) {
      const id = el.dataset.id;
      const st = progression.state(this.actor);
      const a = st.attributes[id];
      const def = st.cfg.attributes.find((x) => x.id === id);
      const from = a.tier;
      const to = tierStyle(st.cfg, a.claimed + 1);
      const borrowed = Math.max(0, (a.claimed + 1) * def.rebirth.maxPoints - a.invested);
      const ok = await DialogV2.confirm({
        window: { title: F("BUXA.Sheet.RebirthTitle", { name: a.label }) },
        classes: ["bxf", "bxf-dialog"],
        content: await render("rebirth", {
          fromTag: from?.tag ?? "0", fromColor: from ? rarityColorVar(from.rarity) : "var(--bxf-ink-muted)",
          toTag: to.tag, toColor: rarityColorVar(to.rarity), invested: a.invested,
          diceFrom: `${a.dice}d20`, diceTo: `${1 + Math.floor((a.claimed + 1) / def.rebirth.dieEvery)}d20`,
          capFrom: def.rebirth.lockModifier ? a.modCap : null, capTo: def.rebirth.lockModifier ? a.modCap + def.rebirth.capPer : null,
          borrowed, borrowedText: F("BUXA.Sheet.BorrowedWarning", { n: borrowed })
        }),
        yes: { label: L("BUXA.Sheet.Rebirth"), icon: "" },
        no: { label: L("BUXA.Sheet.NotNow"), icon: "" }
      });
      if (ok) this.#explain(await progression.rebirth(this.actor, id));
    }

    static async #rollMenu(_e, el) {
      const { kind, id } = el.dataset;
      const st = progression.state(this.actor);
      const src = kind === "attribute" ? st.attributes[id] : st.proficiencies.find((p) => p.id === id);
      if (!src) return;
      const entries = rollMenu(kind === "attribute" ? src.dice : 1, src.modifier, { proficiency: kind === "proficiency", localize: L });
      openPopover(this.element, el, await render("roll-menu", { entries }), {
        scope: this.bxfScope,
        className: "bxf-pop--menu",
        onClick: async (b, close) => {
          close();
          const entry = entries.find((x) => x.mode === b.dataset.pop);
          await this.#roll(src, kind, entry);
        }
      });
    }

    async #roll(src, kind, entry) {
      const roll = await new env.foundry.dice.Roll(entry.formula).evaluate();
      const results = roll.dice[0]?.results ?? [];
      const tier = kind === "attribute" ? src.tier : null;
      const content = await render("roll-card", {
        label: src.label,
        color: tier ? rarityColorVar(tier.rarity) : "var(--bxf-accent)",
        modeText: entry.mode === "normal" ? "" : entry.label,
        tierText: tier ? F("BUXA.Sheet.RebirthTier", { tag: tier.tag }) : "",
        dice: results.map((r) => ({ result: r.result, kept: r.active !== false && results.length > 1 })),
        modText: src.modifier ? `${src.modifier < 0 ? "−" : "+"} ${Math.abs(src.modifier)}` : "",
        detail: entry.detail,
        total: roll.total
      });
      const speaker = env.CONFIG.ChatMessage.documentClass.getSpeaker({ actor: this.actor });
      return roll.toMessage({ speaker, content });
    }

    static async #breakdown(_e, el) {
      const { kind, id } = el.dataset;
      const st = progression.state(this.actor);
      let data;
      if (kind === "attribute") data = attributeBreakdown(st, id, progression.sourcesFor(this.actor, id), L);
      else {
        const r = st.resources.find((x) => x.id === id);
        data = { title: r.label, rows: [{ label: L("BUXA.Sheet.BaseMax"), value: String(r.baseMax) }, { label: L("BUXA.Sheet.Current"), value: String(r.value) }], total: `${r.value} / ${r.max}` };
      }
      openPopover(this.element, el, await render("breakdown", data), { scope: this.bxfScope, className: "bxf-pop--breakdown" });
    }

    static async #lock(_e, el) {
      const cur = new Set(uiState.get(this.#uiKey).locked ?? []);
      cur.has(el.dataset.id) ? cur.delete(el.dataset.id) : cur.add(el.dataset.id);
      await uiState.set(this.#uiKey, { locked: [...cur] });
      this.render({ parts: ["basic"] });
    }

    static async #toggle(_e, el) {
      const cur = new Set(uiState.get(this.#uiKey).open ?? []);
      cur.has(el.dataset.id) ? cur.delete(el.dataset.id) : cur.add(el.dataset.id);
      await uiState.set(this.#uiKey, { open: [...cur] });
      this.render({ parts: ["basic"] });
    }

    static async #track(_e, el) {
      const id = el.dataset.id;
      await gateway.updateFlag(this.actor, "resourceHud", (cur) => ({ ...(cur ?? {}), tracked: { ...(cur?.tracked ?? {}), [id]: cur?.tracked?.[id] !== true } }), { context: { action: "sheet-track" } });
    }

    _getHeaderControls() {
      const controls = super._getHeaderControls();
      if (env.game.user.isGM) controls.unshift({ icon: "fa-solid fa-user-group", label: "BUXA.Sheet.LinkPlayers", action: "bxfLink" });
      return controls;
    }

    /** GM: choose the players who own this character, then confirm the ownership change (R47). */
    static async #link() {
      if (!env.game.user.isGM) return;
      const actor = this.actor;
      const linked = actor._source.flags?.[MODULE_ID]?.linkedUsers ?? [];
      const users = env.game.users.contents.filter((u) => !u.isGM).map((u) => ({ id: u.id, name: u.name, active: u.active, linked: linked.includes(u.id) }));
      const picked = await DialogV2.prompt({
        window: { title: L("BUXA.Sheet.LinkPlayers") }, classes: ["bxf", "bxf-dialog"],
        content: await render("link-players", { users }),
        ok: { label: L("BUXA.Sheet.Next"), icon: "", callback: (_e, button) => [...button.form.querySelectorAll("input[name=link]:checked")].map((i) => i.value) }
      });
      if (!picked) return;
      const { ownership, summary } = linkedOwnership(env.game.users.contents.map((u) => ({ id: u.id, name: u.name, isGM: u.isGM })), picked, actor._source.ownership);
      const lines = [
        summary.owners.length ? F("BUXA.Sheet.BecomeOwner", { names: summary.owners.join(", ") }) : "",
        summary.removed.length ? F("BUXA.Sheet.LoseAccess", { names: summary.removed.join(", ") }) : "",
        L("BUXA.Sheet.GMsUnchanged")
      ].filter(Boolean).map((t) => `<p>${env.foundry.utils.escapeHTML?.(t) ?? t}</p>`).join("");
      const ok = await DialogV2.confirm({
        window: { title: L("BUXA.Sheet.ChangeOwnership") }, classes: ["bxf", "bxf-dialog"], content: `<div class="bxf-dlg">${lines}</div>`,
        yes: { label: L("BUXA.Sheet.Apply"), icon: "" }, no: { label: L("BUXA.Common.Cancel"), icon: "" }
      });
      if (!ok) return;
      await gateway.update(actor, { ownership, flags: { [MODULE_ID]: { linkedUsers: picked } } }, { context: { action: "link-players" } });
    }

    static #portrait() {
      if (!this.actor.isOwner) return;
      new env.foundry.applications.apps.FilePicker.implementation({
        type: "image", current: this.actor.img, callback: (path) => gateway.update(this.actor, { img: path })
      }).render({ force: true });
    }
  }
  return BuxaActorSheet;
}
