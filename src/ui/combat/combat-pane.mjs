import { fillEmptyDice } from "../../core/dice/fill-empty.mjs";
import { readPlayedRules } from "../../core/items/played.mjs";
import { TEMPLATE_ROOT, MODULE_ID } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { explainUse } from "../base/use-why.mjs";
import { buildPaneView, npcToRoll, PICKER_PAGE, MAX_TIMES } from "./pane-context.mjs";
import { carouselEffects } from "./carousel-context.mjs";
import { createPaneHands } from "./pane-hands.mjs";
import { readNpc } from "../../core/npc/npc.mjs";
import { unplaced, isPlayerActor } from "../../services/encounter.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { rollMenu } from "../sheets/actor-sheet-context.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { shownHp } from "./shown-hp.mjs";
import { createPlanLibrary } from "./plan-library.mjs";
import { PLAN_STARTED } from "./plan-start.mjs";
import { createDropJoin } from "./drop-join.mjs";
import { esc } from "../../core/html.mjs";
import { stillOf } from "../../core/media/still.mjs";

/** The delete-encounter question; the encounter's name is plain text, never HTML. */
export const deleteEncounterAsk = (F, name, n) => `<p>${n ? F("BUXA.Cp.DeleteTokens", { name: esc(name), n }) : F("BUXA.Cp.DeleteAsk", { name: esc(name) })}</p>`;

/**
 * Buxa's combat pane (M10-4, board 36; combat-death R2–R9, R29–R32). It replaces the sidebar's combat tab by
 * extending the tracker class the system set up (CONFIG.ui.combat), so the encounter stays a native Combat and
 * Foundry keeps re-rendering it on every combat change. Only the parts and the behaviour are Buxa's.
 *
 * deps: { env, encounter, place(combat), itemUse: { use(item, rules) }, progression: { state(actor) },
 *         showcase? (ui/combat/showcase-run: right-click a boss → Boss showcase, owner 2026-11-14),
 *         plans?, startPlan?(planId), openPlanner?(planId) (board 52 B: the Plan side, GM) }
 */
export { npcToRoll };

/** Buttons that change meaning once pressed (Roll, then Reroll): the second click of a double click is not a new press. */
const ONCE = new Set(["rollNpc", "rollAll", "start", "new", "end"]);

export function createCombatPaneClass(Base, { env, encounter, place, rollIni = (cb, c) => cb.rollInitiative([c.id]), itemUse, progression, effects = null, registry = null, showcase = null, plans = null, startPlan = null, openPlanner = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const why = (code) => { const k = `BUXA.Cp.Why.${code}`; return env.game.i18n.has?.(k) ? L(k) : code; };
  const sign = (n) => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);

  // Owner 2026-12-12: "Drop to join": actors dragged onto the map or the pane join the combat.
  const join = createDropJoin({ env, encounter, word: () => L("BUXA.Cp.Word") });
  const itemView = (item) => ({ id: item.id, img: item.img, name: item.name, color: rarityColorVar(readPlayedRules(item._source?.flags?.[MODULE_ID])?.rarity ?? "common") });

  const rolling = { get: () => ({ auto: false, chat: true, ...registry?.get("mobInitiative") }), set: (patch) => registry?.set("mobInitiative", { ...rolling.get(), ...patch }) };
  const confirm = (title, text) => env.foundry.applications.api.DialogV2.confirm({ classes: ["bxf", "bxf-dialog"], window: { title }, content: `<p>${esc(text)}</p>` });
  const hands = createPaneHands({ env, progression, encounter, rolling, confirm, marks: () => registry?.get("deathMarks") === true, L, F });
  const redraw = () => { for (const p of panes) if (p.rendered) p.render({ parts: ["pane"] }); };
  /** The effects running on an actor, as the carousel shows them. */
  const fxOf = (actor) => { try { return carouselEffects(effects.list(actor).map(({ instance }) => instance), env.game.user.isGM).slice(0, 6); } catch { return []; } };

  // Hooks are registered once for every pane (the sidebar one and pop-outs), never once per window (M12 leak pass).
  const panes = new Set();
  let wired = false;
  // Board 52 B: Plan or Battle, the same for every pane of this client; players only ever see Battle.
  let mode = "battle";
  function wireHooks() {
    if (wired) return;
    wired = true;
    join.onChange(() => { for (const p of panes) if (p.rendered) p.render({ parts: ["pane"] }); });
    env.Hooks.on("updateActor", (actor) => { for (const p of panes) p.bxfActorChanged(actor); });
    // Items looted off or added to an NPC redraw its list too (multiplayer audit 2026-11-27).
    for (const h of ["updateItem", "createItem", "deleteItem"]) env.Hooks.on(h, (item) => { for (const p of panes) p.bxfActorChanged(item.parent); });
    for (const h of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) env.Hooks.on(h, (e) => { for (const p of panes) p.bxfActorChanged(e.parent?.documentName === "Item" ? e.parent.parent : e.parent); });
    env.Hooks.on("createCombatant", (c, _o, userId) => hands.onJoin(c, userId));
    env.Hooks.on("targetToken", (user) => { if (user === env.game.user && env.game.user.isGM) redraw(); });
    env.Hooks.on("updateCombatant", (c, changes) => { if (changes?.defeated === true) for (const p of panes) p.bxfDefeated(c); });
    // A plan became a battle (from any window): every pane shows Battle and that encounter.
    env.Hooks.on(PLAN_STARTED, (combat) => { mode = "battle"; for (const p of panes) if (p.rendered) p.render({ combat }); });
    // The first change of a setting creates it.
    for (const h of ["createSetting", "updateSetting"]) env.Hooks.on(h, (s) => { if ((s.key === `${MODULE_ID}.encounterPlans` && mode === "plan") || s.key === `${MODULE_ID}.mobInitiative`) redraw(); });
  }

  class BuxaCombatPane extends Base {
    static DEFAULT_OPTIONS = { classes: ["bxf-cpane"] };
    static PARTS = { pane: { template: `${TEMPLATE_ROOT}/combat/pane.hbs`, scrollable: [".bxf-cp__scroll", ".bxf-cp__actors"] } };

    #open = { dead: false, add: false, ini: null, row: null };
    #picker = { query: "", shown: PICKER_PAGE, times: 1 };
    /** The combatants picked to change together; null: not picking. */
    #picks = null;
    #amount = "";
    #turn = null;
    #seen = null;
    /** The mouse is down in the pane: redraws wait, or the button under it is replaced and its click is lost. */
    #held = false;
    #owed = null;
    #busy = new Set();
    #swapping = false;
    #last = null;

    /** Opens one combatant's row (the carousel's click, GM). */
    openRow(id) { this.#open.row = id; this.#turn = null; if (this.rendered) this.render({ parts: ["pane"] }); }

    /** dnd5e groups rows of its own tracker list; the pane has none. */
    renderGroups() {}

    async _preparePartContext(partId, context, options) {
      context = await super._preparePartContext(partId, context, options);
      if (partId === "pane") Object.assign(context, this.#view());
      return context;
    }

    /**
     * The tray (owner 2026-11-13): GM only, NPC rows only, to run NPCs fast. Players have their hotbar and
     * inventory, so their rows have none. Attributes to roll and the NPC's own items and actions to use.
     */
    #tray(c, actor) {
      if (!actor || !env.game.user.isGM || isPlayerActor(actor)) return null;
      const st = progression.state(actor);
      const attrs = (st.cfg?.attributes ?? []).slice(0, 6).map((a) => ({ id: a.id, label: String(a.tag || a.label || a.id).slice(0, 4).toUpperCase(), mod: sign(st.attributes[a.id]?.modifier ?? 0) }));
      const items = actor.items.contents.filter((i) => !["class", "subclass", "background", "race"].includes(i.type)).slice(0, 20).map(itemView);
      return { attrs, items };
    }

    async render(options, _options) {
      if (!this.#held || !this.rendered) return super.render(options, _options);
      this.#owed = { ...this.#owed, ...(options && typeof options === "object" ? options : {}) };
      return this;
    }
    #hold(e) {
      if (this.#held) return;
      this.#held = true;
      const view = e.view ?? env;
      let dragging = false;
      const events = ["pointerup", "pointercancel", "pointermove", "dragstart", "dragend"];
      const on = (x) => {
        if (x.type === "dragstart") { dragging = !x.defaultPrevented; return; }
        // A move with no button down: the release was missed (outside the window).
        if ((x.type === "pointercancel" && dragging) || (x.type === "pointermove" && (x.buttons || dragging))) return;
        for (const t of events) view.removeEventListener(t, on);
        // After the click, which follows the release at once.
        setTimeout(() => { this.#held = false; const owed = this.#owed; this.#owed = null; if (owed && this.rendered) this.render(owed); }, 0);
      };
      for (const t of events) view.addEventListener(t, on);
    }

    /** What was picked or open belongs to one fight, and to creatures still in it. */
    #tidy(combat) {
      if (this.#seen !== (combat?.id ?? null)) { this.#seen = combat?.id ?? null; this.#picks = null; this.#open.ini = null; }
      if (this.#picks) for (const id of this.#picks) if (!combat?.combatants.has(id)) this.#picks.delete(id);
      if (this.#open.row && !combat?.combatants.has(this.#open.row)) this.#open.row = null;
    }

    #view() {
      if (mode === "plan" && env.game.user.isGM && this.lib) return { isGM: true, planMode: true, plans: this.lib.view() };
      const combat = this.viewed;
      this.#tidy(combat);
      const user = env.game.user;
      const sceneId = env.canvas?.scene?.id ?? null;
      const combats = env.game.combats.contents.filter((c) => !c.scene || c.scene.id === sceneId || c === combat)
        .map((c) => ({ id: c.id, name: c.name || L("BUXA.Cp.Title"), started: c.started }));
      const turns = combat ? combat.turns.filter((c) => c.visible).map((c) => {
        const actor = c.actor;
        const acting = combat.combatant?.id === c.id;
        return {
          id: c.id, actorId: c.actorId, kind: actor?.type === "npc" ? readNpc(actor._source?.flags?.[MODULE_ID]?.npc).kind : null, fx: fxOf(actor),
          targeted: env.game.user.targets?.ids?.includes(c.tokenId) === true, name: c.name, img: stillOf(c.img, actor?.img), initiative: c.initiative, actorType: isPlayerActor(actor) ? "character" : "npc",
          level: progression?.playedLevel?.(actor) ?? null, cr: actor?.system?.details?.cr, hp: shownHp(actor, progression),
          showHp: user.isGM || actor?.testUserPermission?.(user, "OBSERVER") === true,
          defeated: c.isDefeated, hidden: c.hidden, unplaced: unplaced(c), current: acting, owner: c.isOwner,
          // Only the row that is open shows its tray, so only that one is built (M12 performance pass).
          tray: acting && combat.started || c.id === this.#open.row ? this.#tray(c, actor) : null
        };
      }) : [];
      const actors = this.#open.add ? env.game.actors.contents.filter((a) => ["character", "npc"].includes(a.type))
        .sort((a, b) => a.name.localeCompare(b.name)).map((a) => ({ id: a.id, name: a.name, img: a.img, type: isPlayerActor(a) ? "character" : "npc" })) : [];
      const view = buildPaneView({
        isGM: user.isGM, sceneId, combats,
        combat: combat ? { id: combat.id, name: combat.name || L("BUXA.Cp.Title"), started: combat.started, round: combat.round, sceneId: combat.scene?.id ?? null } : null,
        turns, open: this.#open, picks: this.#picks, rolling: user.isGM ? rolling.get() : null, add: { ...this.#picker, actors }
      }, { localize: L, format: F });
      return { ...view, amount: this.#amount, dropJoin: user.isGM ? { on: join.on, label: L("BUXA.Cp.DropJoin") } : null };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const el = this.element;
      if (plans && startPlan) {
        this.lib = createPlanLibrary({ env, plans, start: startPlan, openPlanner: (id) => openPlanner?.(id), redraw: () => this.render({ parts: ["pane"] }) });
        this.lib.wire(el);
      }
      el.addEventListener("pointerdown", (e) => this.#hold(e));
      el.addEventListener("click", (e) => this.#click(e));
      el.addEventListener("contextmenu", (e) => {
        const b = e.target.closest("[data-cp='roll']");
        if (b) { e.preventDefault(); this.#act("roll", b, e); return; }
        const row = e.target.closest("[data-cid]");
        const c = row && this.#combatant(row);
        if (c && env.game.user.isGM && e.target.closest(".bxf-cp__ini.is-edit")) { e.preventDefault(); this.#iniMenu(this.viewed, c, e.target.closest(".bxf-cp__ini")); return; }
        if (c && env.game.user.isGM && showcase?.isBoss(c)) { e.preventDefault(); this.#bossMenu(c, row); }
      });
      // HP and initiative are typed in place: Enter or leaving the box saves, Escape takes it back.
      el.addEventListener("focusin", (e) => { if (e.target.matches("[data-cp-edit]")) e.target.select(); });
      // Clicked again before anything is typed: still the whole number, so "+3" never lands inside it.
      el.addEventListener("click", (e) => { if (e.target.matches("[data-cp-edit='hp'], [data-cp-edit='ini']") && e.target.value === e.target.defaultValue) e.target.select(); });
      el.addEventListener("focusout", (e) => { if (e.target.matches("[data-cp-edit]") && !this.#swapping) this.#typed(e.target); });
      el.addEventListener("keydown", (e) => {
        const amount = e.target.matches("[name='cp-amount']");
        if (!amount && !e.target.matches("[data-cp-edit]")) return;
        e.stopPropagation();
        if (e.key === "Enter") { e.preventDefault(); if (!amount) e.target.blur(); }
        if (e.key === "Escape") { e.preventDefault(); e.target.value = e.target.defaultValue; e.target.blur(); }
      });
      el.addEventListener("input", (e) => {
        if (e.target.matches("[name='cp-amount']")) this.#amount = e.target.value;
        if (!e.target.matches("[data-cp-search]")) return;
        this.#picker = { ...this.#picker, query: e.target.value, shown: PICKER_PAGE };
        clearTimeout(this.searchTimer);
        this.searchTimer = setTimeout(() => this.render({ parts: ["pane"] }), 150);
      });
      el.addEventListener("dragstart", (e) => {
        if (e.target.closest?.(".bxf-cp__row") && this.element.querySelector("[data-cp-edit]:focus")) { e.preventDefault(); return; }
        const a = e.target.closest?.("[data-actor-id]");
        const r = e.target.closest?.("[data-cid]");
        if (a) e.dataTransfer.setData("text/plain", JSON.stringify({ type: "Actor", uuid: `Actor.${a.dataset.actorId}` }));
        else if (r && env.game.user.isGM) e.dataTransfer.setData("text/plain", JSON.stringify({ type: "BuxaCombatant", id: r.dataset.cid }));
      });
      el.addEventListener("dragover", (e) => { if (env.game.user.isGM && e.target.closest?.(".bxf-cp")) e.preventDefault(); });
      el.addEventListener("drop", (e) => this.#drop(e));
      panes.add(this);
      wireHooks();
    }

    async close(options) { panes.delete(this); return super.close(options); }

    /** Chrome says a box "lost focus" when a redraw takes it out: nobody left it, so what is in it is not entered (it was, again
     *  on every redraw: "+3" healed over and over, or the tab redrew forever). */
    _replaceHTML(...args) {
      this.#swapping = true;
      try { return super._replaceHTML(...args); } finally { this.#swapping = false; }
    }

    /** A redraw while the GM types (someone's HP changed) keeps the box, what is in it and the cursor. */
    _preSyncPartState(partId, now, before, state) {
      super._preSyncPartState(partId, now, before, state);
      const box = before.querySelector("input:focus");
      if (box && (!box.matches("[data-cp-edit]") || box.value !== box.defaultValue)) state.bxfTyping = { name: box.name, value: box.value, at: [box.selectionStart, box.selectionEnd] };
    }
    _syncPartState(partId, now, before, state) {
      super._syncPartState(partId, now, before, state);
      const t = state.bxfTyping;
      const box = t && now.querySelector(`[name="${t.name}"]`);
      if (box) { box.value = t.value; box.setSelectionRange(...t.at); }
      // The turn went on: whoever acts comes into view.
      const turn = this.viewed?.started ? this.viewed.combatant?.id ?? null : null;
      const list = now.querySelector(".bxf-cp__scroll");
      if (turn === this.#turn || !list?.clientHeight) return;
      this.#turn = turn;
      const row = now.querySelector(".bxf-cp__row.is-open") ?? now.querySelector(".bxf-cp__row.is-on");
      if (!row) return;
      // Only this list scrolls (never the page around it), and the buttons that stay on top of it do not cover the row.
      const at = row.getBoundingClientRect();
      const area = list.getBoundingClientRect();
      const top = area.top + (now.querySelector(".bxf-cp__bar.is-tools")?.offsetHeight ?? 0);
      if (at.top < top) list.scrollTop -= top - at.top; else if (at.bottom > area.bottom) list.scrollTop += at.bottom - area.bottom;
    }
    async #typed(box) {
      if (box.value === box.defaultValue) return;
      const was = box.defaultValue;
      const text = box.value;
      box.defaultValue = text;
      const combat = this.viewed;
      const kind = box.dataset.cpEdit;
      const back = () => { if (box.isConnected) box.value = box.defaultValue = was; };
      if (kind === "name") { if (text.trim()) await combat?.update({ name: text.trim() }); else back(); return; }
      const c = combat?.combatants.get(box.dataset.id);
      const r = !c ? null : await (kind === "hp" ? hands.typeHp(c.actor, text) : hands.typeIni(c, text)).catch((err) => { console.error(err); notices.warn(why("failed")); return null; });
      // Not a number, or clamped back to what it was: the box shows the truth again.
      if (r?.ok) this.render({ parts: ["pane"] }); else back();
    }

    /** An actor in this combat changed (HP, items, level): not a combat change, so redraw here. */
    bxfActorChanged(actor) { if (this.rendered && this.viewed?.combatants.some((c) => c.actor === actor)) this.render({ parts: ["pane"] }); }
    /** Someone went down: they move to the defeated, whose faces show who (owner 2026-12-24: the list no longer opens itself). */
    bxfDefeated(c) { if (c.parent === this.viewed) { this.#picks?.delete(c.id); if (this.rendered) this.render({ parts: ["pane"] }); } }

    /** Right-click a boss (GM): turn its showcase on or off, or play it now on this screen only. */
    async #bossMenu(c, anchor) {
      const st = showcase.state(c);
      const k = await openItemMenu({ doc: env.document, anchor, title: c.name, subtitle: L("BUXA.Npc.Kind.boss"), color: "var(--bxf-boss)", entries: [
        { key: "toggle", label: L(st.on ? "BUXA.Sc.Off" : "BUXA.Sc.On"), detail: L(st.on ? (st.only ? "BUXA.Sc.WillShowLook" : st.shown ? "BUXA.Sc.WasShown" : "BUXA.Sc.WillShow") : "BUXA.Sc.OnHint") },
        st.on ? { key: "again", label: L(st.again ? "BUXA.Sc.AgainOff" : "BUXA.Sc.AgainOn"), detail: L("BUXA.Sc.AgainHint") } : null,
        st.on ? { key: "only", label: L("BUXA.Sc.Only"), detail: st.only ? F("BUXA.Sc.OnlyIs", { look: showcase.looksOf(c).find((x) => x.id === st.only)?.name ?? "?" }) : L("BUXA.Sc.OnlyNone") } : null,
        { key: "play", label: L("BUXA.Sc.PlayNow"), detail: L("BUXA.Sc.PlayNowHint") }
      ] });
      if (k === "toggle") await showcase.toggle(c);
      if (k === "again") await showcase.toggleAgain(c);
      if (k === "only") {
        // Which look triggers it; "First turn" goes back to the usual.
        const list = showcase.looksOf(c);
        const pick = await openItemMenu({ doc: env.document, anchor, title: L("BUXA.Sc.Only"), subtitle: c.name, color: "var(--bxf-boss)", entries: [
          { key: "-first", label: L("BUXA.Sc.OnlyFirst"), detail: st.only ? "" : L("BUXA.Sc.Chosen") },
          ...(list.length ? list.map((x) => ({ key: x.id, label: x.name, detail: x.id === st.only ? L("BUXA.Sc.Chosen") : "" })) : [{ key: "-none", label: L("BUXA.Sc.NoLooks"), disabled: true }])
        ] });
        if (pick && pick !== "-none") await showcase.setOnly(c, pick === "-first" ? null : pick);
      }
      if (k === "play") await showcase.preview(c);
    }

    /** GM: a combatant's initiative (owner 2026-12-05): roll, roll again or clear it (right-click; a number is typed in the box). */
    async #iniMenu(combat, c, anchor) {
      if (!c) return null;
      const has = typeof c.initiative === "number";
      const k = await openItemMenu({ doc: env.document, anchor, title: c.name, subtitle: L("BUXA.Cp.Ini"), entries: [
        { key: "roll", label: L(has ? "BUXA.Cp.Reroll" : "BUXA.Cp.RollIni"), icon: "roll" },
        has ? { key: "clear", label: L("BUXA.Cp.ClearIni") } : null
      ] });
      if (k === "roll") return hands.roll(combat, [c.id]);
      if (k === "clear") return c.update({ initiative: null });
      return null;
    }

    #combatant(rowEl) { return rowEl ? this.viewed?.combatants.get(rowEl.dataset.cid ?? rowEl.dataset.id) ?? null : null; }

    async #click(e) {
      const b = e.target.closest("[data-cp]");
      if (!b) {
        if (e.target.closest("input, .bxf-cp__tray, .bxf-cp__tools")) return;
        // A row: open its tools; the GM also pans to its token. Ctrl (or Select) picks it instead.
        const rowEl = e.target.closest("[data-cid]");
        const c = this.#combatant(rowEl);
        if (!c) return;
        if (env.game.user.isGM && rowEl.matches(".bxf-cp__row") && (this.#picks || e.ctrlKey || e.metaKey)) {
          this.#picks ??= new Set();
          if (!this.#picks.delete(c.id)) this.#picks.add(c.id);
          return this.render({ parts: ["pane"] });
        }
        // Twice opens the sheet. The first click redraws the row, so the browser itself never sees a double click.
        const now = Date.now();
        const twice = this.#last?.id === c.id && now - this.#last.at < 400;
        this.#last = twice ? null : { id: c.id, at: now };
        if (twice) return c.actor?.sheet?.isVisible ? c.actor.sheet.render(true) : null;
        if (rowEl.matches(".bxf-cp__row")) this.#open.row = this.#open.row === c.id ? null : c.id;
        if (env.game.user.isGM && c.token?.object) { c.token.object.control({ releaseOthers: true }); env.canvas.animatePan({ x: c.token.object.center.x, y: c.token.object.center.y }); }
        return this.render({ parts: ["pane"] });
      }
      const k = b.dataset.cp;
      const combat = this.viewed;
      const gm = env.game.user.isGM;
      const show = () => this.render({ parts: ["pane"] });
      // The same button again before it is done (a double click) does nothing: mobs never roll twice, a hit never lands on old HP.
      const key = `${k}:${b.dataset.id ?? ""}`;
      const run = async (task) => { if (this.#busy.has(key)) return null; if (k !== "place") this.#busy.add(key); try { const r = await task(); if (r?.ok === false) notices.warn(why(r.reason)); return r; } catch (err) { notices.warn(why("failed")); console.error(err); return null; } finally { if (ONCE.has(k)) env.setTimeout(() => this.#busy.delete(key), 500); else this.#busy.delete(key); } };
      if (k === "dead") { this.#open.dead = !this.#open.dead; return this.render({ parts: ["pane"] }); }
      if (k === "mode") { mode = b.dataset.mode === "plan" ? "plan" : "battle"; for (const p of panes) if (p.rendered) p.render({ parts: ["pane"] }); return; }
      if (k === "endTurn") return run(() => combat?.nextTurn());
      if (k === "roll" || k === "use") return this.#act(k, b);
      // Owner 2026-12-05: a player rolls initiative for a combatant they own (Foundry lets owners update their own).
      if (k === "rollIni") { const c = combat?.combatants.get(b.dataset.id); return c?.isOwner ? run(() => rollIni(combat, c)) : null; }
      if (!gm) return;
      if (k === "dropJoin") return join.toggle();
      if (k === "iniAuto") { await rolling.set({ auto: !rolling.get().auto }); return redraw(); }
      if (k === "iniChat") { await rolling.set({ chat: rolling.get().chat === false }); return redraw(); }
      if (k === "new") {
        const created = await run(() => encounter.create(env.canvas?.scene, env.game.combats.contents.map((c) => c.name), L("BUXA.Cp.Word")));
        if (created?.id) this.render({ combat: created });
        return;
      }
      if (k === "view") { const c = env.game.combats.get(b.dataset.id); if (c) { await c.activate?.(); this.render({ combat: c }); } return; }
      if (!combat) return;
      if (k === "delete") {
        const n = encounter.spawned(combat).length;
        const ok = await env.foundry.applications.api.DialogV2.confirm({ classes: ["bxf", "bxf-dialog"], window: { title: L("BUXA.Cp.Delete") }, content: deleteEncounterAsk(F, combat.name, n) });
        if (ok) await run(() => encounter.remove(combat));
        return;
      }
      const one = () => combat.combatants.get(b.dataset.id);
      if (k === "iniRoll") return run(() => hands.roll(combat, [b.dataset.id]));
      if (k === "prev") return run(() => combat.previousTurn());
      if (k === "next") return run(() => combat.nextTurn());
      if (k === "end") return run(() => combat.endCombat());
      if (k === "rollNpc") return run(() => hands.rollMobs(combat));
      if (k === "rollAll") return run(() => hands.rollAll(combat));
      if (k === "iniClear") return run(() => hands.clearIni(combat));
      if (k === "iniOpen") { this.#open.ini = !(this.#open.ini ?? !combat.started); return show(); }
      if (k === "start") { this.#open.ini = null; this.#open.add = false; return run(() => hands.start(combat)); }
      if (k === "goScene") return run(() => combat.scene?.view());
      if (k === "place") return run(() => place(combat));
      if (k === "add") { this.#open.add = !this.#open.add; return show(); }
      if (k === "more") { this.#picker.shown += PICKER_PAGE; return show(); }
      if (k === "times" || k === "less") { this.#picker.times = Math.max(1, Math.min(MAX_TIMES, this.#picker.times + (k === "times" ? 1 : -1))); return show(); }
      if (k === "join") { const a = env.game.actors.get(b.dataset.id); if (a) await run(() => hands.join(combat, a, this.#picker.times)); return show(); }
      if (k === "addPlayers" || k === "addAll") {
        const scene = combat.scene ?? env.canvas?.scene;
        const found = hands.onMap(scene, k === "addPlayers" ? "players" : "all");
        if (!found.length) return notices.warn(why("nobody"));
        return run(() => encounter.addTokens(combat, found));
      }
      if (k === "sheetOf") { const s = one()?.actor?.sheet; return s?.isVisible ? s.render(true) : null; }
      if (k === "target") { const t = one()?.token?.object; return t?.setTarget(!t.isTargeted, { releaseOthers: false }); }
      if (k === "hide") return run(() => hands.hide(combat, [one()]));
      if (k === "defeat") return run(() => hands.defeat([one()]));
      if (k === "remove") return run(() => hands.remove(combat, [one()]));
      if (k === "clearDead") return run(() => hands.clearDead(combat));
      if (k === "clearDeadTokens") return run(() => hands.clearDeadTokens(combat));
      if (k === "pick" || k === "pickOff") { this.#picks = this.#picks || k === "pickOff" ? null : new Set(); return show(); }
      if (k.startsWith("pick") || k === "hit" || k === "heal") return this.#picked(k, combat, run, show);
      if (k === "addTokens") {
        const tokens = (env.canvas?.tokens?.controlled ?? []).map((t) => t.document);
        if (!tokens.length) return notices.warn(why("no-tokens"));
        const r = await run(() => encounter.addTokens(combat, tokens));
        if (r?.skipped) notices.info(F("BUXA.Cp.Skipped", { n: r.skipped }));
        return;
      }
      if (k === "revive") { const c = combat.combatants.get(b.dataset.id); if (c) await run(() => hands.revive(c)); return; }
    }

    /** What happens to every picked combatant at once. */
    async #picked(k, combat, run, show) {
      const group = (mobs) => combat.turns.filter((c) => !c.isDefeated && isPlayerActor(c.actor) !== mobs).map((c) => c.id);
      if (k === "pickMobs" || k === "pickPlayers") {
        // The same button again lets them go.
        const ids = group(k === "pickMobs");
        const all = ids.every((id) => this.#picks.has(id));
        for (const id of ids) if (all) this.#picks.delete(id); else this.#picks.add(id);
        return show();
      }
      const list = [...this.#picks].map((id) => combat.combatants.get(id)).filter(Boolean);
      if (!list.length) return null;
      if (k === "hit" || k === "heal") {
        const n = Math.abs(Math.round(Number(this.#amount)));
        if (!n) return this.element.querySelector("[name='cp-amount']")?.focus();
        return run(() => hands.hit(list, k === "hit" ? -n : n));
      }
      if (k === "pickRoll") return run(() => hands.roll(combat, list.map((c) => c.id)));
      if (k === "pickHide") return run(() => hands.hide(combat, list));
      if (k === "pickDefeat") { this.#picks.clear(); return run(() => hands.defeat(list)); }
      if (k === "pickRemove") { this.#picks.clear(); return run(() => hands.remove(combat, list)); }
      return null;
    }

    /** Tray buttons: use an item; roll an attribute (right-click: advantage / disadvantage, like the hotbar). */
    async #act(k, b, event = null) {
      const actor = this.viewed?.combatants.get(b.dataset.id)?.actor;
      if (!actor || !env.game.user.isGM) return;
      if (k === "use") {
        const item = actor.items.get(b.dataset.item);
        if (item) explainUse(await itemUse.use(item, readPlayedRules(item._source?.flags?.[MODULE_ID])), L);
        return;
      }
      const src = progression.state(actor).attributes[b.dataset.attr];
      if (!src) return;
      const entries = rollMenu(src.dice ?? 1, src.modifier ?? 0, { localize: L });
      let entry = entries[0];
      if (event?.type === "contextmenu") {
        const m = src.modifier ?? 0;
        const pick = await openItemMenu({ doc: env.document, anchor: b, title: src.label, subtitle: `${src.dice ?? 1}d20 ${m < 0 ? "−" : "+"} ${Math.abs(m)}`,
          entries: entries.slice(1).map((x) => ({ key: x.mode, label: x.label, detail: x.detail, icon: x.mode === "advantage" ? "up" : "down" })) });
        if (!pick) return;
        entry = entries.find((x) => x.mode === pick);
      }
      const r = fillEmptyDice(await new env.foundry.dice.Roll(entry.formula).evaluate());
      await r.toMessage({ speaker: env.CONFIG.ChatMessage.documentClass.getSpeaker({ actor }), flavor: `${src.label}${entry.mode === "normal" ? "" : ` · ${entry.label}`}` });
    }

    async #drop(e) {
      if (!env.game.user.isGM) return;
      let data = null;
      try { data = JSON.parse(e.dataTransfer?.getData("text/plain") || "null"); } catch { data = null; }
      const combat = this.viewed;
      if (!data || data.type === "BuxaPlan") return;
      // An actor or a folder of actors joins (an encounter is made first when there is none).
      if (data.type === "Actor" || data.type === "Folder") {
        e.preventDefault();
        const actors = await join.actorsOf(data);
        if (!actors.length) return;
        const target = combat ?? (await join.combatFor(env.canvas?.scene));
        if (!target) return;
        let skipped = 0;
        for (const actor of actors) { const r = await encounter.addActor(target, actor).catch(() => ({ ok: false, reason: "failed" })); if (!r?.ok) { skipped += 1; if (actors.length === 1) notices.warn(why(r?.reason)); } }
        if (skipped && actors.length > 1) notices.info(F("BUXA.Cp.Skipped", { n: skipped }));
        if (!combat) this.render({ combat: target });
        return;
      }
      if (!combat) return;
      e.preventDefault();
      if (data.type === "BuxaCombatant") {
        const rows = [...this.element.querySelectorAll(".bxf-cp__rows:not(.bxf-cp__dead *) > [data-cid]")];
        const over = e.target.closest("[data-cid]");
        // On the acting card: the top; on the defeated: the end.
        let to = over && !over.closest(".bxf-cp__dead") ? rows.indexOf(over) : rows.length;
        if (to < rows.length && to >= 0 && e.clientY > over.getBoundingClientRect().top + over.offsetHeight / 2) to += 1;
        const from = rows.findIndex((r) => r.dataset.cid === data.id);
        to = Math.max(0, to);
        if (from >= 0 && from < to) to -= 1;
        // Defeated combatants keep their initiative: order against the whole turn order, so no value collides with
        // theirs (bug hunt 2026-11-13). The drop index among live rows maps onto that list.
        const all = combat.turns.map((c) => ({ id: c.id, initiative: c.initiative ?? null }));
        const live = rows.map((r) => r.dataset.cid).filter((id) => id !== data.id);
        const anchor = live[to] ?? null;
        const order = all;
        const rest = all.filter((c) => c.id !== data.id);
        const index = anchor ? rest.findIndex((c) => c.id === anchor) : rest.length;
        const r = await encounter.reorder(combat, order, data.id, index < 0 ? rest.length : index);
        if (!r.ok) notices.warn(why(r.reason));
        return;
      }
    }
  }
  return BuxaCombatPane;
}
