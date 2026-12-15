import { fillEmptyDice } from "../../core/dice/fill-empty.mjs";
import { readPlayedRules } from "../../core/items/played.mjs";
import { TEMPLATE_ROOT, MODULE_ID } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { buildPaneView, PICKER_PAGE } from "./pane-context.mjs";
import { unplaced, isPlayerActor } from "../../services/encounter.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { rollMenu } from "../sheets/actor-sheet-context.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { shownHp } from "./shown-hp.mjs";
import { createPlanLibrary } from "./plan-library.mjs";
import { PLAN_STARTED } from "./plan-start.mjs";
import { createDropJoin } from "./drop-join.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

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
/** Combatants no player owns that have no initiative yet (and are not defeated): ids. */
export const npcToRoll = (combat) => [...(combat?.combatants ?? [])].filter((c) => !c.actor?.hasPlayerOwner && !c.hasPlayerOwner && typeof c.initiative !== "number" && !c.isDefeated).map((c) => c.id);

export function createCombatPaneClass(Base, { env, encounter, place, itemUse, progression, showcase = null, plans = null, startPlan = null, openPlanner = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const why = (code) => { const k = `BUXA.Cp.Why.${code}`; return env.game.i18n.has?.(k) ? L(k) : code; };
  const sign = (n) => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);

  // Owner 2026-12-12: "Drop to join": actors dragged onto the map or the pane join the combat.
  const join = createDropJoin({ env, encounter, word: () => L("BUXA.Cp.Word") });
  const itemView = (item) => ({ id: item.id, img: item.img, name: item.name, color: rarityColorVar(readPlayedRules(item._source?.flags?.[MODULE_ID])?.rarity ?? "common") });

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
    env.Hooks.on("updateCombatant", (c, changes) => { if (changes?.defeated === true) for (const p of panes) p.bxfDefeated(c); });
    // A plan became a battle (from any window): every pane shows Battle and that encounter.
    env.Hooks.on(PLAN_STARTED, (combat) => { mode = "battle"; for (const p of panes) if (p.rendered) p.render({ combat }); });
    env.Hooks.on("updateSetting", (s) => { if (s.key === `${MODULE_ID}.encounterPlans` && mode === "plan") for (const p of panes) if (p.rendered) p.render({ parts: ["pane"] }); });
  }

  class BuxaCombatPane extends Base {
    static DEFAULT_OPTIONS = { classes: ["bxf-cpane"] };
    static PARTS = { pane: { template: `${TEMPLATE_ROOT}/combat/pane.hbs`, scrollable: [".bxf-cp"] } };

    #open = { dead: false, picker: false, row: null };
    #picker = { query: "", shown: PICKER_PAGE };

    /** Opens one combatant's row (the carousel's click, GM). */
    openRow(id) { this.#open.row = id; if (this.rendered) this.render({ parts: ["pane"] }); }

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
      return { attrs, items, toggle: null };
    }

    #view() {
      if (mode === "plan" && env.game.user.isGM && this.lib) return { isGM: true, planMode: true, plans: this.lib.view() };
      const combat = this.viewed;
      const user = env.game.user;
      const sceneId = env.canvas?.scene?.id ?? null;
      const combats = env.game.combats.contents.filter((c) => !c.scene || c.scene.id === sceneId || c === combat)
        .map((c) => ({ id: c.id, name: c.name || L("BUXA.Cp.Title"), started: c.started }));
      const turns = combat ? combat.turns.filter((c) => c.visible).map((c) => {
        const actor = c.actor;
        return {
          id: c.id, name: c.name, img: c.img ?? actor?.img, initiative: c.initiative, actorType: isPlayerActor(actor) ? "character" : "npc",
          level: actor?.system?.details?.level, cr: actor?.system?.details?.cr, hp: shownHp(actor, progression),
          showHp: user.isGM || actor?.testUserPermission?.(user, "OBSERVER") === true,
          defeated: c.isDefeated, hidden: c.hidden, unplaced: unplaced(c), current: combat.combatant?.id === c.id, owner: c.isOwner,
          // Only the row that is open shows its tray, so only that one is built (M12 performance pass).
          tray: c.id === this.#open.row || (this.#open.row === null && combat.combatant?.id === c.id) ? this.#tray(c, actor) : null
        };
      }) : [];
      const actors = this.#open.picker ? env.game.actors.contents.filter((a) => ["character", "npc"].includes(a.type))
        .sort((a, b) => a.name.localeCompare(b.name)).map((a) => ({ id: a.id, name: a.name, img: a.img, type: isPlayerActor(a) ? "character" : "npc" })) : [];
      const view = buildPaneView({
        isGM: user.isGM, sceneId, combats,
        combat: combat ? { id: combat.id, name: combat.name || L("BUXA.Cp.Title"), started: combat.started, round: combat.round, sceneId: combat.scene?.id ?? null } : null,
        turns, open: this.#open, picker: { ...this.#picker, actors }
      }, { localize: L, format: F });
      return { ...view, dropJoin: user.isGM ? { on: join.on, label: L("BUXA.Cp.DropJoin"), hint: L("BUXA.Cp.DropJoinHint") } : null };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const el = this.element;
      if (plans && startPlan) {
        this.lib = createPlanLibrary({ env, plans, start: startPlan, openPlanner: (id) => openPlanner?.(id), redraw: () => this.render({ parts: ["pane"] }) });
        this.lib.wire(el);
      }
      el.addEventListener("click", (e) => this.#click(e));
      el.addEventListener("contextmenu", (e) => {
        const b = e.target.closest("[data-cp='roll']");
        if (b) { e.preventDefault(); this.#act("roll", b, e); return; }
        const row = e.target.closest("[data-cid]");
        const c = row && this.#combatant(row);
        if (c && env.game.user.isGM && showcase?.isBoss(c)) { e.preventDefault(); this.#bossMenu(c, row); }
      });
      el.addEventListener("dblclick", (e) => {
        const c = this.#combatant(e.target.closest("[data-cid]"));
        if (c && !e.target.closest("button") && c.actor?.sheet?.isVisible) c.actor.sheet.render(true);
      });
      el.addEventListener("input", (e) => {
        if (!e.target.matches("[data-cp-search]")) return;
        this.#picker = { query: e.target.value, shown: PICKER_PAGE };
        clearTimeout(this.searchTimer);
        this.searchTimer = setTimeout(() => this.render({ parts: ["pane"] }).then(() => {
          const box = this.element.querySelector("[data-cp-search]");
          box?.focus();
          box?.setSelectionRange?.(box.value.length, box.value.length);
        }), 150);
      });
      el.addEventListener("dragstart", (e) => {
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

    /** An actor in this combat changed (HP, items, level): not a combat change, so redraw here. */
    bxfActorChanged(actor) { if (this.rendered && this.viewed?.combatants.some((c) => c.actor === actor)) this.render({ parts: ["pane"] }); }
    /** R29: someone going down opens the Defeated drawer. */
    bxfDefeated(c) { if (c.parent === this.viewed) { this.#open.dead = true; if (this.rendered) this.render({ parts: ["pane"] }); } }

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

    /** GM: a combatant's initiative (owner 2026-12-05): roll or roll again, type a number, or clear it. */
    async #iniMenu(combat, c, anchor) {
      if (!c) return null;
      const has = typeof c.initiative === "number";
      const k = await openItemMenu({ doc: env.document, anchor, title: c.name, subtitle: L("BUXA.Cp.Ini"), entries: [
        { key: "roll", label: L(has ? "BUXA.Cp.Reroll" : "BUXA.Cp.RollIni"), icon: "roll" },
        { key: "set", label: L("BUXA.Cp.SetIni") },
        has ? { key: "clear", label: L("BUXA.Cp.ClearIni") } : null
      ] });
      if (k === "roll") return combat.rollInitiative([c.id]);
      if (k === "clear") return c.update({ initiative: null });
      if (k !== "set") return null;
      const v = await env.foundry.applications.api.DialogV2.prompt({
        window: { title: c.name }, classes: ["bxf", "bxf-dialog"], position: { width: 260 },
        content: `<label class="bxf-field"><span>${L("BUXA.Cp.Ini")}</span><input type="number" name="v" step="1" value="${has ? c.initiative : ""}" autofocus></label>`,
        ok: { label: L("BUXA.Cp.SetIniOk"), callback: (_e, btn) => btn.form.elements.v.value }, rejectClose: false
      }).catch(() => null);
      if (v === null || v === undefined || String(v).trim() === "" || !Number.isFinite(Number(v))) return null;
      return c.update({ initiative: Number(v) });
    }

    #combatant(rowEl) { return rowEl ? this.viewed?.combatants.get(rowEl.dataset.cid ?? rowEl.dataset.id) ?? null : null; }

    async #click(e) {
      const b = e.target.closest("[data-cp]");
      if (!b) {
        // A row: open its tray; the GM also pans to its token.
        const rowEl = e.target.closest("[data-cid]");
        const c = this.#combatant(rowEl);
        if (!c) return;
        this.#open.row = this.#open.row === c.id ? "" : c.id;
        if (env.game.user.isGM && c.token?.object) { c.token.object.control({ releaseOthers: true }); env.canvas.animatePan({ x: c.token.object.center.x, y: c.token.object.center.y }); }
        return this.render({ parts: ["pane"] });
      }
      const k = b.dataset.cp;
      const combat = this.viewed;
      const gm = env.game.user.isGM;
      const run = async (task) => { try { const r = await task(); if (r?.ok === false) notices.warn(why(r.reason)); return r; } catch (err) { notices.warn(why("failed")); console.error(err); return null; } };
      if (k === "dead") { this.#open.dead = !this.#open.dead; return this.render({ parts: ["pane"] }); }
      if (k === "mode") { mode = b.dataset.mode === "plan" ? "plan" : "battle"; for (const p of panes) if (p.rendered) p.render({ parts: ["pane"] }); return; }
      if (k === "endTurn") return run(() => combat?.nextTurn());
      if (k === "roll" || k === "use") return this.#act(k, b);
      // Owner 2026-12-05: a player rolls initiative for a combatant they own (Foundry lets owners update their own).
      if (k === "rollIni") { const c = combat?.combatants.get(b.dataset.id); return c?.isOwner ? run(() => combat.rollInitiative([c.id])) : null; }
      if (!gm) return;
      if (k === "dropJoin") return join.toggle();
      if (k === "new") {
        const created = await run(() => encounter.create(env.canvas?.scene, env.game.combats.contents.map((c) => c.name), L("BUXA.Cp.Word")));
        if (created?.id) this.render({ combat: created });
        return;
      }
      if (k === "view") { const c = env.game.combats.get(b.dataset.id); if (c) { await c.activate?.(); this.render({ combat: c }); } return; }
      if (!combat) return;
      if (k === "delete") {
        const n = encounter.spawned(combat).length;
        const ok = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.Cp.Delete") }, content: deleteEncounterAsk(F, combat.name, n) });
        if (ok) await run(() => encounter.remove(combat));
        return;
      }
      if (k === "ini") return run(() => this.#iniMenu(combat, combat.combatants.get(b.dataset.id), b));
      if (k === "prev") return run(() => combat.previousTurn());
      if (k === "next") return run(() => combat.nextTurn());
      if (k === "end") return run(() => combat.endCombat());
      // Owner 2026-12-13: every creature no player owns rolls its own initiative (dnd5e's "Roll Once per Creature"
      // gave a pack of wolves one shared roll, which players read as cheating): Foundry's own roll, one per combatant.
      if (k === "rollNpc") return run(() => env.foundry.documents.Combat.prototype.rollInitiative.call(combat, npcToRoll(combat)));
      if (k === "start") return run(() => combat.startCombat());
      if (k === "goScene") return run(() => combat.scene?.view());
      if (k === "place") return run(() => place(combat));
      if (k === "picker") { this.#open.picker = !this.#open.picker; return this.render({ parts: ["pane"] }); }
      if (k === "more") { this.#picker.shown += PICKER_PAGE; return this.render({ parts: ["pane"] }); }
      if (k === "sheet") { const s = env.game.actors.get(b.dataset.id)?.sheet; return s?.isVisible ? s.render(true) : null; }
      if (k === "add") { const a = env.game.actors.get(b.dataset.id); if (a) await run(() => encounter.addActor(combat, a)); return; }
      if (k === "addTokens") {
        const tokens = (env.canvas?.tokens?.controlled ?? []).map((t) => t.document);
        if (!tokens.length) return notices.warn(why("no-tokens"));
        const r = await run(() => encounter.addTokens(combat, tokens));
        if (r?.skipped) notices.info(F("BUXA.Cp.Skipped", { n: r.skipped }));
        return;
      }
      if (k === "revive") { const c = combat.combatants.get(b.dataset.id); if (c) await run(() => encounter.revive(c)); return; }
    }

    /** Tray buttons: roll an attribute, use an item (R9, R32). */
    /** Tray buttons: use an item; roll an attribute (right-click: advantage / disadvantage, like the hotbar). */
    async #act(k, b, event = null) {
      const actor = this.viewed?.combatants.get(b.dataset.id)?.actor;
      if (!actor || !env.game.user.isGM) return;
      if (k === "use") {
        const item = actor.items.get(b.dataset.item);
        if (item) await itemUse.use(item, readPlayedRules(item._source?.flags?.[MODULE_ID]));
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
        let to = over ? rows.indexOf(over) : rows.length;
        if (over && e.clientY > over.getBoundingClientRect().top + over.offsetHeight / 2) to += 1;
        const from = rows.findIndex((r) => r.dataset.cid === data.id);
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
