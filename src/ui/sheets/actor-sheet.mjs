import { createNpcTools } from "./npc-tools.mjs"; import { createNpcSheet, QUICK_SIZE } from "./npc-sheet.mjs"; import { createStatRoll } from "./stat-roll.mjs";
import { formBarView } from "../forms/form-bar.mjs";
import { summonSheet, summonParts, isSummon, summonWidth } from "../summons/summon-sheet.mjs";
import { revealItem } from "./reveal-item.mjs";
import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { setResourceValue } from "../base/hp-drop.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { buildActorSheetContext, attributeBreakdown, rollMenu, resourceBreakdown, portraitTokenTargets } from "./actor-sheet-context.mjs";
import { openPopover } from "../base/popover.mjs";
import { makeSortable } from "../base/sortable.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { tierStyle } from "../../core/progression/config.mjs";
import { linkedOwnership } from "../../core/ownership.mjs";
import { wirePortraitPicker, wireTrackerPick } from "./portrait-picker.mjs";
import { wireThumbEditor } from "../apps/thumb-editor.mjs";
import { readTracker, withTracker } from "../../core/looks/looks.mjs";
import { thumbOf, thumbStyle } from "../../core/items/thumb.mjs";
import { createActorCategories } from "./actor-categories.mjs";
import { createSheetFrame, sheetArtView } from "./sheet-frame.mjs";
import { typedNumber } from "../../core/npc/quick-sheet.mjs";

const T = `${TEMPLATE_ROOT}/actor`;

/**
 * Buxa player sheet (M3). Thin: every rule lives in the progression service / core; this class
 * turns clicks into service calls and renders. deps: { progression, uiState, env }.
 */
export function createActorSheetClass({ api, sheets }, BuxaAppMixin, { progression, gateway, uiState, invTab, fxStrip = null, forms = null, areas = null, wallet = null, openSummonConfig = null, env, npc = null, dropTable = null, openLooks = null, showcase = null, tokenStamps = null, companions = null, skillsPanel = null, treesTab = null, dnaTab = null, openDna = null, actionsTab = null, openSlots = null, inventory = null }) {
  const { HandlebarsApplicationMixin, DialogV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const render = (path, data) => env.foundry.applications.handlebars.renderTemplate(`${T}/${path}.hbs`, data);

  // GM tools on NPC sheets (M7, board 30).
  const npcTools = npc ? createNpcTools({ env, npc, progression }) : null;
  // Owner 2026-12-27: NPC, mob and boss on one compact page.
  const quickNpc = npc && inventory ? createNpcSheet({ env, gateway, npc, progression, invTab, inventory, actionsTab, dropTable }) : null;
  // Board 109 A: the actor's own categories under the name.
  const actorCats = gateway ? createActorCategories({ env, gateway }) : null;

  // Board 136 A: the pictures of the column, placed by hand on the sheet itself.
  const frame = gateway ? createSheetFrame({ env, gateway, pickImage }) : null;

  class BuxaActorSheet extends BuxaAppMixin(HandlebarsApplicationMixin(sheets.ActorSheetV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-player-sheet", "bxf-char"],
      // One size for every tab (owner 2026-11-09). Board 136 A: the character's column beside the page.
      position: { width: 980, height: 740 },
      window: { resizable: true },
      actions: {
        bxfSpend: BuxaActorSheet.#spend, bxfRefund: BuxaActorSheet.#refund, bxfAddPoints: BuxaActorSheet.#addPoints,
        bxfLevelUp: BuxaActorSheet.#levelUp, bxfLevelDown: BuxaActorSheet.#levelDown, bxfRebirth: BuxaActorSheet.#rebirth,
        bxfRollMenu: BuxaActorSheet.#rollMenu, bxfBreakdown: BuxaActorSheet.#breakdown,
        bxfToggle: BuxaActorSheet.#toggle, bxfProfGroup: BuxaActorSheet.#profGroup, bxfPortrait: BuxaActorSheet.#portrait, bxfLooks: function () { return openLooks?.(this.actor); },
        bxfLink: BuxaActorSheet.#link, bxfAward: BuxaActorSheet.#award, bxfNpcSettings: function () { return npcTools?.settings(this); }, bxfSummonCfg: function () { return openSummonConfig?.(this.document); },
        // ADR 0017 phase 3: this character's DNA settings (GM).
        bxfDna: function () { return openDna?.(this.actor); },
        bxfInvSort: function (_e, el) { return invTab?.sort(this, el); },
        // M11b (R23, board 39): a breakdown's item line shows that item in the inventory.
        bxfReveal: function (_e, el) { return revealItem(this, el.dataset.uuid, { localize: L }); }
      }
    };
    static PARTS = {
      header: { template: `${T}/header.hbs`, scrollable: [".bxf-ps__info"] },
      // Each tab panel keeps its scroll position when the sheet redraws (owner 2026-11-09: no jump to the top).
      basic: { template: `${T}/basic.hbs`, scrollable: [".bxf-ps__panel"] },
      stats: { template: `${T}/stats.hbs`, scrollable: [".bxf-ps__panel"] },
      inventory: { template: `${T}/inventory.hbs`, scrollable: [".bxf-ps__panel"] },
      // Board 59: skill trees.
      trees: { template: `${T}/trees.hbs` },
      // ADR 0017 / board 86: DNA (the character's collection and its Equippable header fields).
      dna: { template: `${T}/dna.hbs`, scrollable: [".bxf-ps__panel"] },
      // Board 110 A: an NPC's actions.
      actions: { template: `${T}/actions.hbs`, scrollable: [".bxf-ps__panel"] }
    };

    // The header (effects strip) redraws when the user changes how effects are shown.
    static BXF_SUBSCRIPTIONS = [{ event: "setting.changed", parts: ["header"], filter: (_app, p) => String(p?.key).startsWith("effects") }];

    _configureRenderParts(options) { const parts = summonParts(super._configureRenderParts(options), this.document); return quickNpc?.parts(parts, this.document) ?? parts; }

    get title() { return quickNpc?.quick(this.actor) ? this.actor.name : super.title; }

    _initializeApplicationOptions(options) {
      const out = super._initializeApplicationOptions(options);
      if (quickNpc?.quick(options.document)) out.position = { ...out.position, ...QUICK_SIZE, ...options.position };
      const wide = summonWidth(options.document, env.innerWidth ?? 1920);
      if (wide) out.position = { ...out.position, width: wide, ...options.position };
      return out;
    }

    #last = null;
    /** Board 118 A: the proficiency group shown when groups are tabs (this window only). */
    bxfProfTab = null;
    get actor() { return this.document; }
    /** The part that shows this actor's inventory (an NPC has it on Basic). */
    get bxfInvPart() { return this.actor.type === "npc" ? "basic" : "inventory"; }
    get #uiKey() { return `${env.game.world.id}:${env.game.user.id}:${this.actor.uuid}`; }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const actor = this.actor;
      const flags = actor._source.flags?.[MODULE_ID] ?? {};
      const dna = dnaTab?.context(actor, this) ?? null;
      const out = {
        ...context,
        dna,
        ...buildActorSheetContext({
          state: progression.state(actor),
          // Owner 2026-12-12: the round portrait shows the stamped token without its ring (the full body often shows a chest).
          actor: { name: actor.name, img: tokenStamps?.portrait(actor) ?? actor.img, fields: flags.profile?.fields, damageReduction: flags.otherStats?.damageReduction, drBonus: progression.bonusFor?.(actor, "stat", "damageReduction") ?? [] },
          ui: { ...uiState.get(this.#uiKey), profTab: this.bxfProfTab },
          isGM: env.game.user.isGM,
          isOwner: actor.isOwner,
          localize: L,
          format: F
        }),
        inv: invTab?.context(actor, this),
        fx: fxStrip?.context(actor),
        // Board 95: the forms the character is in (name, turns left, keep-up cost, End).
        formBar: forms ? formBarView(forms.view(actor), { F, L, canEnd: actor.isOwner, isGM: env.game.user.isGM }) : null,
        // Board 100: the character's currency balances.
        walletBar: wallet?.context(actor) ?? null,
        // Quick NPC (M7, board 29 A): one dense page, no Stats page, no level-up effects. Every NPC (owner 2026-11-14).
        quick: actor.type === "npc",
        // Board 49: Boss and Mob carry a tag beside the name.
        kindTag: ["boss", "mob"].includes(npc?.kindOf(actor)) ? { id: npc.kindOf(actor), text: L(`BUXA.Npc.Kind.${npc.kindOf(actor)}`) } : null,
        // Owner 2026-11-14: an NPC's inventory sits on Basic (no Inventory tab, no equipment slots).
        npcSheet: actor.type === "npc",
        drops: dropTable?.context(actor) ?? null,
        // Board 57 A: the Skills panel beside the inventory.
        sk: skillsPanel?.context(actor, this) ?? null,
        // Owner 2026-12-13: bound summons under the Skills panel.
        cmp: companions?.context(actor) ?? null,
        tt: treesTab?.context(actor, this) ?? null,
        actorCats: actorCats?.context(actor) ?? null,
        actions: actionsTab?.context(actor) ?? null
      };
      // Owner 2026-11-28: on Basic a DNA field reads like the others, a small picture and the name of the active DNA.
      for (const f of out.fields ?? []) if (f.isDna) f.dna = dna?.header?.[f.id] ?? null;
      out.art = sheetArtView(actor, { panel: out.inv?.eq?.bg ?? "", dim: out.inv?.eq?.dim ?? 0, gear: actor.type !== "npc", canSlots: env.game.user.isGM && Boolean(openSlots) });
      // Board 100: a Summon shows only what the GM turned on.
      summonSheet(out, actor, { env, L, F });
      quickNpc?.context(out, actor, tokenStamps?.portrait(actor) ?? actor.img);
      return out;
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.bxfScope.listen(this.element, "change", (e) => this.#onChange(e));
      // Owner 2026-12-13: the DR chip shows the total that hits really lose (items and skills included); typing edits the
      // character's own number.
      const drSwap = (key) => (e) => { const t = e.target; if (t?.dataset && "bxfDr" in t.dataset && t.dataset[key] !== undefined) t.value = t.dataset[key]; };
      this.bxfScope.listen(this.element, "focusin", drSwap("base"));
      this.bxfScope.listen(this.element, "focusout", drSwap("total"));
      // The mouse wheel over the focused number no longer changes the character's DR by accident.
      this.bxfScope.listen(this.element, "wheel", (e) => { if (e.target?.dataset && "bxfDr" in e.target.dataset && e.target === env.document.activeElement) e.target.blur(); }, { passive: true });
      this.#wireDrag(this.element, this.bxfScope);
      invTab?.wire(this);
      fxStrip?.wire(this);
      this.bxfScope.listen(this.element, "click", (e) => { const b = e.target.closest?.("[data-form-end]"); if (b && forms) forms.end(this.document, b.dataset.formEnd); if (e.target.closest?.("[data-summon-cfg]")) openSummonConfig?.(this.document); });
      npcTools?.wire(this);
      quickNpc?.wire(this);
      frame?.wire(this);
      this.bxfScope.listen(this.element, "click", (e) => { if (e.target.closest?.("[data-ps-slots]")) openSlots?.(this); });
      actorCats?.wire(this);
      dropTable?.wire(this);
      skillsPanel?.wire(this);
      companions?.wire(this);
      treesTab?.wire(this);
      dnaTab?.wire(this);
      actionsTab?.wire(this);
      // Owner 2026-12-12: DNA settings live only in the ⋮ menu (no button in the title bar).
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      // Board 98: inside a roleplay zone the inventory stays closed (players).
      wallet?.wire(this);
      const rp = areas?.roleplayLocked(this.document) === true;
      this.element.classList.toggle("is-rp-locked", rp);
      if (rp) this.element.dataset.rpText = L("BUXA.Area.RoleplaySheet");
      this.#pulse(context);
      this.element.classList.toggle("is-npc", this.actor.type === "npc");
      quickNpc?.afterRender(this);
      frame?.afterRender(this);
      invTab?.afterRender(this);
      fxStrip?.afterRender(this);
      skillsPanel?.afterRender(this);
      treesTab?.afterRender(this);
    }

    async _onClose(options) { await frame?.done(this); treesTab?.close?.(this); return super._onClose?.(options); }

    /** The effect cards beside the sheet follow it: moved, resized, minimised, brought to the front (M5-7). */
    _onPosition(position) { super._onPosition(position); fxStrip?.place(this); }
    minimize() { const done = super.minimize(); fxStrip?.place(this); return done; }
    bringToFront() { super.bringToFront(); fxStrip?.place(this); }

    /** Changed numbers roll like an odometer and their tile flashes gold once (owner choice "roll + flash", R70). */
    #pulse(context) {
      if (context.quick) return;
      const now = { level: context.level?.value };
      for (const p of context.pools) now[`pool-${p.id}`] = p.available;
      for (const a of context.attributes) now[`attr-${a.id}`] = a.value;
      const before = this.#last;
      this.#last = now;
      if (!before || !context.fx?.pulses) return;
      const reduced = env.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
      for (const [key, value] of Object.entries(now)) {
        const prev = before[key];
        if (typeof prev !== "number" || prev === value) continue;
        const num = this.element.querySelector(`[data-bxf-roll="${key}"]`);
        if (!num) continue;
        const tile = num.closest("[data-bxf-flash]") ?? num.closest(".bxf-ps__badge") ?? num;
        tile.classList.remove("is-flash");
        void tile.offsetWidth;
        tile.classList.add("is-flash");
        tile.addEventListener("animationend", () => tile.classList.remove("is-flash"), { once: true });
        if (reduced) continue;
        const up = value > prev;
        const track = document.createElement("span");
        track.className = `bxf-odo ${up ? "is-up" : "is-down"}`;
        const a = document.createElement("span");
        const b = document.createElement("span");
        a.textContent = String(up ? prev : value);
        b.textContent = String(up ? value : prev);
        track.append(a, b);
        num.textContent = "";
        num.classList.add("bxf-odo-host");
        num.append(track);
        track.addEventListener("animationend", () => { num.classList.remove("bxf-odo-host"); num.textContent = String(value); }, { once: true });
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
        // A cleared field is not 0 (that would empty the bar, or hit for all of it): put the number back.
        const typed = "math" in t.dataset ? typedNumber(t.value, Number(t.defaultValue)) : Number(t.value);
        if (!String(t.value).trim() || typed === null) return this.render({ parts: ["header"] });
        const res = t.dataset.field === "value"
          ? await setResourceValue({ env, progression, actor, id: t.dataset.bxfResource, value: typed })
          : await progression.editResource(actor, t.dataset.bxfResource, t.dataset.field, typed);
        if (res && res.ok === false) this.#explain(res);
        else if (res?.changed === false) this.render({ parts: ["header"] });
      }
      if ("bxfDr" in t.dataset) {
        const v = Math.max(0, Math.trunc(Number(t.value) || 0));
        return gateway.updateFlag(actor, "otherStats", (cur) => ({ ...(cur ?? {}), damageReduction: v }), { context: { action: "sheet-dr" } });
      }
    }

    /** Live sortable rows: ghost follows the pointer, other rows make room (sheets R42). */
    #wireDrag(el, scope) {
      makeSortable(el, {
        list: "[data-bxf-attr-list]", item: "[data-attr]", handle: ".bxf-ps__grip",
        idOf: (row) => row.dataset.attr,
        onDrop: (ids) => uiState.set(this.#uiKey, { order: ids }),
        scope
      });
    }

    #explain(res) {
      if (res && res.ok === false && res.reason) notices.warn(L(`BUXA.Sheet.Why.${res.reason}`));
    }

    static async #spend(_e, el) {
      this.#explain(await progression.spend(this.actor, { pool: el.dataset.pool || "attribute", target: el.dataset.id, amount: 1 }));
    }

    static async #refund(_e, el) {
      this.#explain(await progression.refund(this.actor, { pool: el.dataset.pool || "attribute", target: el.dataset.id, amount: 1 }));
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
          if (!Number.isInteger(amount) || amount <= 0) return notices.warn(L("BUXA.Sheet.Why.bad-amount"));
          const res = await progression.spend(this.actor, { pool, target: id, amount });
          if (res.ok) close();
          else this.#explain(res);
        }
      });
    }

    static async #levelUp() {
      // ADR 0018: a GM-set Power Level moves by one (no points or resources change).
      const pw = progression.state(this.actor).power;
      if (pw?.gm) return this.#explain(await progression.setPower(this.actor, pw.value + 1));
      return this.#explain(await progression.setLevel(this.actor, progression.state(this.actor).level + 1));
    }

    static async #levelDown() {
      const st = progression.state(this.actor);
      if (st.power?.gm) return this.#explain(await progression.setPower(this.actor, st.power.value - 1));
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
          await this.#roll(id, kind, entry);
        }
      });
    }

    async #roll(id, kind, entry) { return createStatRoll({ env, progression }).roll(this.actor, kind, id, entry.mode, entry); }

    static async #breakdown(_e, el) {
      const { kind, id } = el.dataset;
      const st = progression.state(this.actor);
      let data;
      if (kind === "attribute") data = attributeBreakdown(st, id, progression.sourcesFor(this.actor, id), L);
      else {
        data = resourceBreakdown(st.resources.find((x) => x.id === id), L);
      }
      openPopover(this.element, el, await render("breakdown", data), { scope: this.bxfScope, className: "bxf-pop--breakdown" });
    }

    /** Board 118 A: fold a proficiency group (kept per user), or show another group when groups are tabs. */
    static async #profGroup(_e, el) {
      if (el.dataset.tab) { this.bxfProfTab = el.dataset.tab; return this.render({ parts: ["stats"] }); }
      const id = `pgx:${el.dataset.fold}`;
      const cur = new Set(uiState.get(this.#uiKey).open ?? []);
      cur.has(id) ? cur.delete(id) : cur.add(id);
      await uiState.set(this.#uiKey, { open: [...cur] });
      this.render({ parts: ["stats"] });
    }

    static async #toggle(_e, el) {
      const cur = new Set(uiState.get(this.#uiKey).open ?? []);
      cur.has(el.dataset.id) ? cur.delete(el.dataset.id) : cur.add(el.dataset.id);
      await uiState.set(this.#uiKey, { open: [...cur] });
      this.render({ parts: ["basic"] });
    }


    /** Native drops (Items sidebar, compendiums, other sheets) go through the inventory (D1, R40, R51). */
    /** Owner 2026-12-13: an actor dropped into the Summons space becomes this character's bound summon (GM). */
    async _onDropActor(event, actor) {
      if (companions && await companions.dropActor(this, event, actor)) return null;
      return super._onDropActor(event, actor);
    }

    async _onDropItem(event, item) {
      // Onto an NPC's drop table (M10-3): a copy of the item, never the item itself.
      if (dropTable && event.target?.closest?.("[data-bxf-drops]")) return dropTable.add(this.actor, item.toObject());
      // Board 110 A: onto an NPC's Actions tab, a copy becomes one of its actions.
      // Owner 2026-12-14: anywhere on the sheet while the Actions tab is the one shown, not only on its list.
      if (actionsTab && (event.target?.closest?.("[data-bxf-actions]") || this.element?.querySelector?.("[data-bxf-actions].is-active"))) return actionsTab.drop(this.actor, item);
      // Skills never land in a character's inventory (board 57 A): a new one is taught, its own ones stay in the panel.
      if (skillsPanel && await skillsPanel.dropNative(this, item)) return null;
      // Without an inventory an Effect still becomes a condition, never an item (effects R34).
      if (!invTab && fxStrip?.isEffect(item)) return fxStrip.drop(this, item);
      return invTab ? invTab.dropNative(this, event, item) : super._onDropItem(event, item);
    }

    /** GM: a summon's settings are one click away, where every item has its Configure button (board 130 A). */
    async _renderFrame(options) {
      const frame = await super._renderFrame(options);
      if (!env.game.user.isGM || !openSummonConfig || !isSummon(this.actor)) return frame;
      const button = env.document.createElement("button");
      Object.assign(button, { type: "button", className: "header-control bxf-configure-btn", textContent: L("BUXA.Config.Configure") });
      button.dataset.action = "bxfSummonCfg";
      const toggle = frame.querySelector("[data-action=toggleControls]");
      toggle ? toggle.before(button) : frame.querySelector(".window-header")?.append(button);
      return frame;
    }

    _getHeaderControls() {
      // Owner 2026-12-05: a player cannot switch to another sheet (the system's one skips Buxa's rules).
      const controls = super._getHeaderControls().filter((c) => env.game.user.isGM || c.action !== "configureSheet");
      if (env.game.user.isGM && openDna && this.actor.type === "character") controls.unshift({ icon: "fa-solid fa-dna", label: "BUXA.Dna.Settings", action: "bxfDna" });
      if (env.game.user.isGM) {
        if (npc?.isNpc(this.actor)) controls.unshift({ icon: "fa-solid fa-sliders", label: "BUXA.Npc.Settings", action: "bxfNpcSettings" });
        // Owner 2026-12-13 (board 1): a summon's settings live in the title bar, not under its name.
        if (openSummonConfig && isSummon(this.actor)) controls.unshift({ icon: "fa-solid fa-paw", label: "BUXA.Summon.Settings", action: "bxfSummonCfg" });
        controls.unshift({ icon: "fa-solid fa-user-group", label: "BUXA.Sheet.LinkPlayers", action: "bxfLink" });
        controls.unshift({ icon: "fa-solid fa-gift", label: "BUXA.Sheet.Award.Title", action: "bxfAward" });
      }
      return controls;
    }

    /** GM: give (or take back) bonus points; recorded in the ledger with a note (R31 sheets, progression R1). */
    static async #award() {
      if (!env.game.user.isGM) return;
      const st = progression.state(this.actor);
      const pools = [{ id: "attribute", label: st.cfg.attributePoints.label }];
      if (st.cfg.proficiencies.enabled) pools.push({ id: "proficiency", label: st.cfg.proficiencies.points.label });
      const data = await DialogV2.prompt({
        window: { title: L("BUXA.Sheet.Award.Title") }, classes: ["bxf", "bxf-dialog"],
        content: await render("award", { pools, hint: L("BUXA.Sheet.Award.Hint") }),
        ok: { label: L("BUXA.Sheet.Award.Give"), icon: "", callback: (_e, button) => ({ pool: button.form.elements.pool.value, amount: Number(button.form.elements.amount.value), note: button.form.elements.note.value.trim() }) }
      });
      if (!data) return;
      this.#explain(await progression.award(this.actor, data));
    }

    /** GM: choose the players who own this character, then confirm the ownership change (R47). */
    static async #link() {
      if (!env.game.user.isGM) return;
      const actor = this.actor;
      const linked = actor._source.flags?.[MODULE_ID]?.linkedUsers ?? [];
      const me = env.game.user.id;
      const users = env.game.users.contents
        .map((u) => ({ id: u.id, name: u.id === me ? F("BUXA.Sheet.You", { name: u.name }) : u.name, isGM: u.isGM, active: u.active, linked: linked.includes(u.id) }))
        .sort((a, b) => Number(a.isGM) - Number(b.isGM));
      const picked = await DialogV2.prompt({
        window: { title: L("BUXA.Sheet.LinkPlayers") }, classes: ["bxf", "bxf-dialog", "bxf-link-dialog"], position: { width: 300 },
        content: await render("link-players", { users }),
        ok: { label: L("BUXA.Sheet.Next"), icon: "", callback: (_e, button) => [...button.form.querySelectorAll("input[name=link]:checked")].map((i) => i.value) }
      });
      if (!picked) return;
      const { ownership, summary } = linkedOwnership(env.game.users.contents.map((u) => ({ id: u.id, name: u.name, isGM: u.isGM })), picked, actor._source.ownership);
      // Approved design m3/Rolls (3): who becomes Owner, who gets None, everyone else None, GMs unchanged.
      const names = (ids) => env.game.users.contents.filter((u) => ids.includes(u.id)).map((u) => u.name).join(", ");
      const others = env.game.users.contents.filter((u) => !u.isGM && !picked.includes(u.id)).map((u) => u.id);
      const rows = [
        picked.length ? { names: names(picked), level: L("BUXA.Sheet.Owner"), owner: true } : null,
        others.length ? { names: names(others), level: L("BUXA.Sheet.None"), owner: false } : null,
        { names: L("BUXA.Sheet.EveryoneElse"), level: L("BUXA.Sheet.None"), owner: false }
      ].filter(Boolean);
      const sameLinks = [...linked].sort().join() === [...picked].sort().join();
      if (!summary.owners.length && !summary.removed.length && sameLinks) {
        notices.info(L("BUXA.Sheet.LinkUnchanged"));
        return;
      }
      const ok = await DialogV2.confirm({
        window: { title: L("BUXA.Sheet.ChangeOwnership") }, classes: ["bxf", "bxf-dialog", "bxf-link-dialog"], position: { width: 300 },
        content: await render("link-summary", { rows }),
        yes: { label: L("BUXA.Sheet.Apply"), icon: "" }, no: { label: L("BUXA.Common.Cancel"), icon: "" }
      });
      if (!ok) return;
      const res = await gateway.update(actor, { ownership, flags: { [MODULE_ID]: { linkedUsers: picked } } }, { context: { action: "link-players" } });
      // A linked player's character is theirs for looting and opening bags without selecting a token: it also
      // becomes their Foundry character when they have none yet (owner 2026-11-12).
      if (res.ok) {
        for (const id of picked) {
          const user = env.game.users.get(id);
          if (user && !user.isGM && !user.character) await gateway.update(user, { character: actor.id }, { context: { action: "link-players" } });
        }
      }
      if (res.ok) notices.info(picked.length ? F("BUXA.Sheet.LinkedNotice", { names: names(picked), actor: actor.name }) : F("BUXA.Sheet.Unlinked", { actor: actor.name }));
    }

    /**
     * Images (sheets R43): full body (sheet, combat carousel), token (prototype token plus this scene's tokens of the
     * actor) and showcase (owner 2026-11-14: the boss entrance, a see-through PNG; "Config showcase" places it).
     * An empty path keeps the full body and token; an empty showcase means none (the full body is used).
     */
    static async #portrait() {
      const actor = this.actor;
      if (!actor.isOwner) return;
      const tokenImg = (actor.isToken ? actor.token?.texture?.src : actor.prototypeToken?.texture?.src) ?? actor.img;
      // Owner 2026-12-12 (Buxa settings → Tokens): the token is stamped from the full body (click it to place it), has
      // its own picture, or one picture is everything ("Image" and "Token").
      const mode = tokenStamps?.mode() ?? "own";
      const single = mode === "single";
      const slots = [
        { key: "body", label: L(single ? "BUXA.Sheet.Pick.Image" : "BUXA.Sheet.Pick.Body"), hint: L(single ? "BUXA.Sheet.Pick.ImageHint" : "BUXA.Sheet.Pick.BodyHint"), path: actor.img },
        { key: "token", label: L("BUXA.Sheet.Pick.Token"), hint: L(!tokenStamps ? "BUXA.Sheet.Pick.TokenHint" : mode === "own" ? "BUXA.Sheet.Pick.SourceHint" : "BUXA.Sheet.Pick.StampHint"), path: tokenImg, round: true, nobrowse: mode !== "own" && Boolean(tokenStamps), stamp: Boolean(tokenStamps) }
      ];
      const show = showcase?.read(actor) ?? null;
      if (show && !single) slots.push({ key: "show", label: L("BUXA.Sheet.Pick.Show"), hint: L("BUXA.Sheet.Pick.ShowHint"), path: show.img, cut: true, config: L("BUXA.Lk.ConfigShowcase") });
      // Owner 2026-12-14: a custom combat tracker picture, in every token mode.
      const trk = readTracker(actor._source.flags?.[MODULE_ID]?.tracker);
      const tracker = { on: Boolean(trk.img), img: trk.img, preview: trk.img || actor.img, fit: thumbOf({ thumb: trk.banner }), json: trk.banner ? JSON.stringify(trk.banner) : "", style: trk.banner ? thumbStyle({ thumb: trk.banner }) : "--tz:1;--tx:50%;--ty:0%",
        label: L("BUXA.Sheet.Pick.Tracker"), hint: L("BUXA.Sheet.Pick.TrackerHint"), placeHint: L("BUXA.Sheet.Pick.TrackerPlace"), zoomLabel: L("BUXA.Thumb.Zoom"), turnLabel: L("BUXA.Thumb.Turn") };
      if (!trk.banner) tracker.fit.y = 0;
      const picked = await DialogV2.wait({
        window: { title: L("BUXA.Sheet.Pick.Title") }, classes: ["bxf", "bxf-dialog"],
        content: await render("portrait-picker", { slots, tracker, browseLabel: L("BUXA.Sheet.Pick.Browse"), stampLabel: L("BUXA.Ts.Edit") }), position: { width: slots.length > 2 ? 760 : 520 },
        render: (_e, dialog) => (wireTrackerPick(dialog.element, { pickImage, wireThumbEditor }), wirePortraitPicker(dialog.element, {
          // The token opens the stamper with the picture chosen here (saved or not); the new token shows at once.
          onStamp: tokenStamps ? (src, done) => tokenStamps.open(actor, { src, onDone: (s) => done(s.token) }) : null,
          sourceOf: (v) => (mode === "own" ? v.token : v.body),
          pickImage, reduced: () => env.document.documentElement.classList.contains("bxf-reduced-motion"),
          // Keep a showcase picture chosen here, then place it.
          onConfig: (v) => Promise.resolve(v !== (show?.img ?? "") ? showcase.set(actor, { img: v }) : null).then(() => showcase.config(actor))
        })),
        buttons: [
          { action: "save", label: L("BUXA.Sheet.Pick.Save"), default: true, callback: (_e, button) => { const f = button.form.elements; let fit; try { fit = JSON.parse(f.trackerFit?.value || "null"); } catch { fit = null; } return { body: f.body.value.trim(), token: f.token.value.trim(), show: f.show?.value.trim(), tracker: f.trackerOn?.checked ? f.tracker.value.trim() : "", trackerFit: fit }; } },
          { action: "cancel", label: L("BUXA.Common.Cancel") }
        ]
      });
      if (!picked || typeof picked !== "object") return;
      const nextTrk = withTracker(picked.tracker, picked.trackerFit);
      if (JSON.stringify(nextTrk) !== JSON.stringify(withTracker(trk.img, trk.banner))) await gateway.update(actor, { flags: { [MODULE_ID]: { tracker: nextTrk } } }, { context: { action: "portrait-tracker" } });
      if (show && picked.show !== undefined && picked.show !== show.img) await showcase.set(actor, { img: picked.show });
      // One picture for everything: the showcase follows the image.
      if (show && single && picked.body && picked.body !== show.img) await showcase.set(actor, { img: picked.body });
      const bodyChanged = Boolean(picked.body) && picked.body !== actor.img;
      if (bodyChanged) await gateway.update(actor, { img: picked.body }, { context: { action: "portrait" } });
      // The token is made from the full body: a new full body makes a new token, placed as before.
      if (bodyChanged && tokenStamps && mode !== "own") return tokenStamps.restamp(actor);
      if (picked.token && picked.token !== tokenImg) {
        const { prototype, tokens } = portraitTokenTargets(actor, env.canvas?.scene?.tokens);
        if (prototype) await gateway.update(actor, { prototypeToken: { texture: { src: picked.token } } }, { context: { action: "portrait-token" } });
        for (const t of tokens) await gateway.update(t, { texture: { src: picked.token } }, { context: { action: "portrait-token" } });
      }
    }
  }
  return BuxaActorSheet;
}
