import { TEMPLATE_ROOT, MODULE_ID } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { buildPaneView, PICKER_PAGE } from "./pane-context.mjs";
import { unplaced, isPlayerActor } from "../../services/encounter.mjs";
import { readHotbar } from "../../core/hotbar/hotbar.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";

/**
 * Buxa's combat pane (M10-4, board 36; combat-death R2–R9, R29–R32). It replaces the sidebar's combat tab by
 * extending the tracker class the system set up (CONFIG.ui.combat), so the encounter stays a native Combat and
 * Foundry keeps re-rendering it on every combat change. Only the parts and the behaviour are Buxa's.
 *
 * deps: { env, encounter, place(combat), itemUse: { use(item, rules) }, progression: { state(actor) } }
 */
export function createCombatPaneClass(Base, { env, encounter, place, itemUse, progression }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const why = (code) => { const k = `BUXA.Cp.Why.${code}`; return env.game.i18n.has?.(k) ? L(k) : code; };
  const sign = (n) => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);

  /** Shortcut items of an actor: the viewer's own bindings first, then any user's (R9). */
  function shortcuts(actor) {
    const users = [env.game.user, ...env.game.users.contents.filter((u) => u !== env.game.user)];
    for (const u of users) {
      const h = readHotbar(u._source?.flags?.[MODULE_ID]?.hotbar);
      const b = h.bindings[actor.id];
      if (!b) continue;
      const tabs = [h.active, ...h.tabs.map((t) => t.id).filter((id) => id !== h.active)];
      const ids = tabs.flatMap((t) => Object.values(b[t] ?? {}));
      const items = [...new Set(ids)].map((id) => actor.items.get(id)).filter(Boolean);
      if (items.length) return items;
    }
    return [];
  }
  const itemView = (item) => ({ id: item.id, img: item.img, name: item.name, color: rarityColorVar(readItemRules(item._source?.flags?.[MODULE_ID]?.item)?.rarity ?? "common") });

  class BuxaCombatPane extends Base {
    static DEFAULT_OPTIONS = { classes: ["bxf-cpane"] };
    static PARTS = { pane: { template: `${TEMPLATE_ROOT}/combat/pane.hbs`, scrollable: [".bxf-cp"] } };

    #open = { dead: false, picker: false, row: null };
    #picker = { query: "", shown: PICKER_PAGE };
    #trayAll = new Set();

    /** dnd5e groups rows of its own tracker list; the pane has none. */
    renderGroups() {}

    async _preparePartContext(partId, context, options) {
      context = await super._preparePartContext(partId, context, options);
      if (partId === "pane") Object.assign(context, this.#view());
      return context;
    }

    #tray(c, actor) {
      const user = env.game.user;
      if (!actor || !(user.isGM || actor.isOwner)) return null;
      const st = progression.state(actor);
      const attrs = (st.cfg?.attributes ?? []).slice(0, 6).map((a) => ({ id: a.id, label: String(a.tag || a.label || a.id).slice(0, 4).toUpperCase(), mod: sign(st.attributes[a.id]?.modifier ?? 0) }));
      const short = shortcuts(actor);
      const all = actor.items.contents.filter((i) => !["class", "subclass", "background", "race", "feat"].includes(i.type) || short.includes(i));
      const showAll = this.#trayAll.has(c.id) || !short.length;
      const items = (showAll ? all.slice(0, 20) : short.slice(0, 20)).map(itemView);
      const toggle = user.isGM && short.length ? (showAll ? L("BUXA.Cp.Shortcuts") : F("BUXA.Cp.AllItems", { n: all.length })) : null;
      return { attrs, items, toggle };
    }

    #view() {
      const combat = this.viewed;
      const user = env.game.user;
      const sceneId = env.canvas?.scene?.id ?? null;
      const combats = env.game.combats.contents.filter((c) => !c.scene || c.scene.id === sceneId || c === combat)
        .map((c) => ({ id: c.id, name: c.name || L("BUXA.Cp.Title"), started: c.started }));
      const turns = combat ? combat.turns.filter((c) => c.visible).map((c) => {
        const actor = c.actor;
        return {
          id: c.id, name: c.name, img: c.img ?? actor?.img, initiative: c.initiative, actorType: isPlayerActor(actor) ? "character" : "npc",
          level: actor?.system?.details?.level, cr: actor?.system?.details?.cr, hp: actor?.system?.attributes?.hp ?? null,
          showHp: user.isGM || actor?.testUserPermission?.(user, "OBSERVER") === true,
          defeated: c.isDefeated, hidden: c.hidden, unplaced: unplaced(c), current: combat.combatant?.id === c.id, owner: c.isOwner,
          tray: this.#tray(c, actor)
        };
      }) : [];
      const actors = this.#open.picker ? env.game.actors.contents.filter((a) => ["character", "npc"].includes(a.type))
        .sort((a, b) => a.name.localeCompare(b.name)).map((a) => ({ id: a.id, name: a.name, img: a.img, type: isPlayerActor(a) ? "character" : "npc" })) : [];
      return buildPaneView({
        isGM: user.isGM, sceneId, combats,
        combat: combat ? { id: combat.id, name: combat.name || L("BUXA.Cp.Title"), started: combat.started, round: combat.round, sceneId: combat.scene?.id ?? null } : null,
        turns, open: this.#open, picker: { ...this.#picker, actors }
      }, { localize: L, format: F });
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const el = this.element;
      el.addEventListener("click", (e) => this.#click(e));
      el.addEventListener("dblclick", (e) => {
        const c = this.#combatant(e.target.closest("[data-cid]"));
        if (c && !e.target.closest("button")) c.actor?.sheet?.render(true);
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
      // Actor changes (HP, items, level) are not combat changes: redraw when one in this combat changes.
      const redraw = (actor) => { if (this.rendered && this.viewed?.combatants.some((c) => c.actor === actor)) this.render({ parts: ["pane"] }); };
      env.Hooks.on("updateActor", redraw);
      env.Hooks.on("updateItem", (item) => redraw(item.parent));
      // R29: someone going down opens the Defeated drawer.
      env.Hooks.on("updateCombatant", (c, changes) => { if (changes.defeated === true && c.parent === this.viewed) { this.#open.dead = true; this.render({ parts: ["pane"] }); } });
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
      if (k === "endTurn") return run(() => combat?.nextTurn());
      if (k === "roll" || k === "use") return this.#act(k, b);
      if (!gm) return;
      if (k === "new") {
        const created = await run(() => encounter.create(env.canvas?.scene, env.game.combats.contents.map((c) => c.name), L("BUXA.Cp.Word")));
        if (created?.id) this.render({ combat: created });
        return;
      }
      if (k === "view") { const c = env.game.combats.get(b.dataset.id); if (c) { await c.activate?.(); this.render({ combat: c }); } return; }
      if (!combat) return;
      if (k === "delete") {
        const n = encounter.spawned(combat).length;
        const ok = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.Cp.Delete") }, content: `<p>${n ? F("BUXA.Cp.DeleteTokens", { name: combat.name, n }) : F("BUXA.Cp.DeleteAsk", { name: combat.name })}</p>` });
        if (ok) await run(() => encounter.remove(combat));
        return;
      }
      if (k === "prev") return run(() => combat.previousTurn());
      if (k === "next") return run(() => combat.nextTurn());
      if (k === "end") return run(() => combat.endCombat());
      if (k === "rollNpc") return run(() => combat.rollNPC());
      if (k === "start") return run(() => combat.startCombat());
      if (k === "goScene") return run(() => combat.scene?.view());
      if (k === "place") return run(() => place(combat));
      if (k === "picker") { this.#open.picker = !this.#open.picker; return this.render({ parts: ["pane"] }); }
      if (k === "more") { this.#picker.shown += PICKER_PAGE; return this.render({ parts: ["pane"] }); }
      if (k === "sheet") return env.game.actors.get(b.dataset.id)?.sheet?.render(true);
      if (k === "add") { const a = env.game.actors.get(b.dataset.id); if (a) await run(() => encounter.addActor(combat, a)); return; }
      if (k === "addTokens") {
        const tokens = (env.canvas?.tokens?.controlled ?? []).map((t) => t.document);
        if (!tokens.length) return notices.warn(why("no-tokens"));
        const r = await run(() => encounter.addTokens(combat, tokens));
        if (r?.skipped) notices.info(F("BUXA.Cp.Skipped", { n: r.skipped }));
        return;
      }
      if (k === "revive") { const c = combat.combatants.get(b.dataset.id); if (c) await run(() => encounter.revive(c)); return; }
      if (k === "trayMode") { const id = b.dataset.id; if (this.#trayAll.has(id)) this.#trayAll.delete(id); else this.#trayAll.add(id); this.render({ parts: ["pane"] }); }
    }

    /** Tray buttons: roll an attribute, use an item (R9, R32). */
    async #act(k, b) {
      const actor = this.viewed?.combatants.get(b.dataset.id)?.actor;
      if (!actor || !(env.game.user.isGM || actor.isOwner)) return;
      if (k === "use") {
        const item = actor.items.get(b.dataset.item);
        if (item) await itemUse.use(item, readItemRules(item._source?.flags?.[MODULE_ID]?.item));
        return;
      }
      const src = progression.state(actor).attributes[b.dataset.attr];
      if (!src) return;
      const m = src.modifier ?? 0;
      const r = await new env.foundry.dice.Roll(`${src.dice ?? 1}d20 ${m < 0 ? "-" : "+"} ${Math.abs(m)}`).evaluate();
      await r.toMessage({ speaker: env.CONFIG.ChatMessage.documentClass.getSpeaker({ actor }), flavor: src.label });
    }

    async #drop(e) {
      if (!env.game.user.isGM) return;
      let data = null;
      try { data = JSON.parse(e.dataTransfer?.getData("text/plain") || "null"); } catch { data = null; }
      const combat = this.viewed;
      if (!data || !combat) return;
      e.preventDefault();
      if (data.type === "BuxaCombatant") {
        const rows = [...this.element.querySelectorAll(".bxf-cp__rows:not(.bxf-cp__dead *) > [data-cid]")];
        const over = e.target.closest("[data-cid]");
        let to = over ? rows.indexOf(over) : rows.length;
        if (over && e.clientY > over.getBoundingClientRect().top + over.offsetHeight / 2) to += 1;
        const from = rows.findIndex((r) => r.dataset.cid === data.id);
        if (from >= 0 && from < to) to -= 1;
        const order = rows.map((r) => ({ id: r.dataset.cid, initiative: combat.combatants.get(r.dataset.cid)?.initiative ?? null }));
        const r = await encounter.reorder(combat, order, data.id, to);
        if (!r.ok) notices.warn(why(r.reason));
        return;
      }
      if (data.type === "Actor" && data.uuid) {
        const actor = await env.foundry.utils.fromUuid(data.uuid);
        if (actor?.documentName !== "Actor") return;
        const r = await encounter.addActor(combat, actor);
        if (!r.ok) notices.warn(why(r.reason));
      }
    }
  }
  return BuxaCombatPane;
}
