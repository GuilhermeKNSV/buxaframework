import { summonerOf } from "../combat/ini-prompt.mjs";
import { fillEmptyDice } from "../../core/dice/fill-empty.mjs";
import { readPlayedRules } from "../../core/items/played.mjs";
import { openItemMenu, readPick } from "../base/item-menu.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { shownPlaces, placesOf, attackSlot, slotRef } from "../../core/hotbar/hotbar.mjs";
import { buildHotbarView } from "./hotbar-context.mjs";
import { createHotbarDrag } from "./hotbar-drag.mjs";
import { rollRows } from "./use-rows.mjs";
import { createSlotState } from "./slot-state.mjs";
import { rollMenu } from "../sheets/actor-sheet-context.mjs";

const NO_PICTURE = "icons/svg/item-bag.svg";

/**
 * The Buxa hotbar on screen (M8, board 127 A; spec hotbar-hud R1–R27, R36–R49). A plain overlay (not a window), swapped
 * with Foundry's hotbar by a small toggle.
 * deps: { env, store, progression, itemUse, explainUse(res), openSettings(bar), attacks?, limits() → services/use-limits }
 * attacks (dice groups, board 119 A): { start(item, groupId, o) }
 * alertOf(actor) → true marks the portrait (board 60: skill tree points to spend).
 */
export function createHotbarUi({ env, store, progression, itemUse, explainUse = () => {}, openSettings = () => {}, alertOf = () => false, attacks = null, limits = () => null }) {
  const doc = env.document;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  // What each slot says: waiting, short of Mana, locked, on.
  const slotState = createSlotState({ look: itemUse.look, limits, numbersOf: (a) => progression.diceStats(a), L });
  let root = null;
  let toggle = null;
  let drawer = false;
  let busyUse = 0;
  let renderQueued = false;
  // Shortcuts are stored per character under its id: a uuid has dots, which Foundry would split into nested keys
  // when saving (owner bug 2026-11-12: "Added" but the slot stayed empty). The id is also the same for the
  // character and its unlinked tokens.
  const keyOf = (a) => a.id;
  const flagsOf = (item) => item._source.flags?.[MODULE_ID];

  // ---- Whose bar (R4, R47, R48) -----------------------------------------------------------------------
  /**
   * Whose bar it is (owner 2026-11-12): a player always gets the character linked to them (Link players), else their
   * Foundry character; the GM gets the character whose token they have selected, and no bar otherwise. NPCs have no
   * hotbar.
   */
  function actor() {
    const me = env.game.user;
    const isChar = (a) => a && a.type !== "npc";
    if (me.isGM) {
      const controlled = env.canvas?.tokens?.controlled?.[0]?.actor;
      return isChar(controlled) ? controlled : null;
    }
    const linked = env.game.actors?.find((a) => a.isOwner && (a._source.flags?.[MODULE_ID]?.linkedUsers ?? []).includes(me.id));
    if (isChar(linked)) return linked;
    return isChar(me.character) ? me.character : null;
  }

  const barsOf = (st) => st.resources.map((r) => ({ id: r.id, label: r.label, value: r.value, max: r.max, color: st.cfg.resources.find((d) => d.id === r.id)?.color ?? "var(--bxf-accent)" }));
  const readState = (item, attack, resources) => {
    try { return slotState.stateOf(item, { group: attack, resources }); } catch (err) { console.error("Buxa | hotbar slot", err); return null; }
  };
  /** An item's rolls, for the inventory's menu. */
  function rollsOf(item) {
    try { return item?.actor ? slotState.stateOf(item, { resources: barsOf(progression.state(item.actor)) }).rolls : []; } catch { return []; }
  }
  /** Only what the open page shows is read. */
  function itemsOf(a, resources) {
    const h = store.view();
    const map = new Map();
    for (const id of new Set(Object.values(h.bindings[keyOf(a)]?.[h.active] ?? {}).map((v) => slotRef(v).itemId))) {
      const it = a.items.get(id);
      if (!it) continue;
      map.set(id, { name: it.name, img: it.img || NO_PICTURE, rarity: readPlayedRules(flagsOf(it))?.rarity ?? "common", quantity: it._source.system?.quantity ?? 1, attacks: (readState(it, null, resources)?.rolls ?? []).map((r) => ({ id: r.id, name: r.name })) });
    }
    return map;
  }

  // ---- Render (R22: never under a drag) -------------------------------------------------------------
  let renderSeq = 0;
  async function render({ force = false } = {}) {
    if (drag.active() && !force) { renderQueued = true; return; }
    const seq = ++renderSeq;
    const h = store.view();
    placeToggle(h);
    if (!h.enabled) { if (root) root.hidden = true; doc.body.classList.remove("bxf-hotbar-on"); return; }
    doc.body.classList.add("bxf-hotbar-on");
    const a = actor();
    // The GM's bar shows only while one of the characters' tokens is selected.
    if (!a && env.game.user.isGM) { if (root) root.hidden = true; return; }
    const st = a ? progression.state(a) : null;
    const resources = st ? barsOf(st) : [];
    const attributes = st ? st.cfg.attributes.map((def) => { const s = st.attributes[def.id]; return { id: def.id, label: def.label, modifier: s.modifier, dice: s.dice, rarity: s.tier?.rarity ?? null }; }) : [];
    const view = buildHotbarView(h, a ? { uuid: keyOf(a), name: a.name, img: a.img, level: st.level ?? null, alert: Boolean(alertOf(a)) } : null, {
      items: a ? itemsOf(a, resources) : new Map(), state: (id, attack) => readState(a.items.get(id), attack, resources), resources, attributes, isGM: env.game.user.isGM, drawer, localize: L, format: F
    });
    // Owner 2026-11-13: "End turn", only while it is this character's turn. Its room stays through the whole fight.
    const fight = a && env.game.combat?.started ? env.game.combat : null;
    const mine = (c) => c?.actor && (c.actor === a || c.actor.id === a.id);
    view.inFight = Boolean(fight && [...fight.combatants].some(mine));
    view.endTurn = Boolean(view.inFight && fight.combatant?.isOwner && (mine(fight.combatant) || summonerOf(fight.combatant) === a.uuid)); // a summon's turn too (2026-12-23)
    const html = await env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/hotbar/hotbar.hbs`, view);
    // A newer render started while this one waited, or a drag began: this one is stale (R22).
    if (seq !== renderSeq) return;
    if (drag.active() && !force) { renderQueued = true; return; }
    if (!root) {
      root = doc.createElement("div");
      root.id = "bxf-hotbar";
      root.className = "bxf bxf-hotbar";
      doc.body.append(root);
      wire();
    }
    root.hidden = false;
    paint(html);
    drag.repaint();
  }
  /** Draws it, keeping the keyboard where it was and letting the bars slide from their last value. */
  function paint(html) {
    const at = doc.activeElement?.closest?.("#bxf-hotbar [data-hb-slot], #bxf-hotbar [data-hb-tab], #bxf-hotbar [data-hb-act]");
    const focus = at ? ["hbSlot", "hbTab", "hbAct"].filter((k) => at.dataset[k]).map((k) => `[data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${at.dataset[k]}"]`)[0] : null;
    const was = new Map([...root.querySelectorAll("[data-hb-bar]")].map((b) => [b.dataset.hbBar, b.style.getPropertyValue("--f")]));
    root.innerHTML = html;
    if (focus) root.querySelector(focus)?.focus({ preventScroll: true });
    for (const b of root.querySelectorAll("[data-hb-bar]")) {
      const now = b.style.getPropertyValue("--f");
      const old = was.get(b.dataset.hbBar);
      if (!old || old === now) continue;
      b.style.setProperty("--f", old);
      void b.offsetWidth;
      b.style.setProperty("--f", now);
    }
  }
  const refresh = (o) => render(o).catch((e) => console.error(e));

  /** The small "Buxa hotbar" button beside Foundry's hotbar (R1, R45). */
  function placeToggle(h) {
    if (!toggle) {
      toggle = doc.createElement("button");
      toggle.type = "button";
      toggle.className = "bxf bxf-hb-toggle";
      toggle.addEventListener("click", () => store.act({ type: "toggle", on: true }));
    }
    toggle.innerHTML = `<i class="fa-solid fa-diamond" inert></i>${L("BUXA.Hotbar.Toggle")}`;
    toggle.hidden = h.enabled;
    // It sits on Foundry's own bar, so it moves with it (the chat box and the sidebar push that bar around).
    const home = doc.getElementById("hotbar") ?? doc.body;
    if (toggle.parentElement !== home) home.append(toggle);
  }

  // ---- Actions -------------------------------------------------------------------------------------
  const report = (res) => { if (!res.ok && res.reason) notices.warn(L(`BUXA.Hotbar.Why.${res.reason}`)); return res; };

  async function use(slotEl) {
    const a = actor();
    const item = a?.items.get(slotEl.dataset.itemId);
    if (!item || Date.now() < busyUse) return;
    busyUse = Date.now() + 400;
    const rules = readPlayedRules(flagsOf(item));
    if (!rules) return item.sheet?.render({ force: true });
    slotEl.classList.remove("is-used");
    void slotEl.offsetWidth;
    slotEl.classList.add("is-used");
    // Board 119 A: a slot holding one dice group rolls that group; the whole item asks which group (Use menu).
    if (slotEl.dataset.attack && attacks) return attacks.start(item, slotEl.dataset.attack, {});
    const res = await itemUse.use(item, rules, { from: slotEl });
    if (!res.ok) explainUse(res);
  }

  /** The one right-click menu (board 127, menu 1): each roll with Adv · Dis · +, then "Roll dice only". */
  async function menu(slotEl) {
    const a = actor();
    if (!a) return;
    const place = { tab: store.view().active, key: slotEl.dataset.hbSlot };
    const locked = store.view().locked;
    const drop = async () => report(await store.act({ type: "remove", actor: keyOf(a), ...place }));
    if (slotEl.classList.contains("is-missing")) return drop();
    const item = a.items.get(slotEl.dataset.itemId);
    if (!item) return;
    const st = readState(item, slotEl.dataset.attack ?? null, barsOf(progression.state(a)));
    const rarity = readPlayedRules(flagsOf(item))?.rarity ?? "common";
    const all = st?.rolls ?? [];
    const list = slotEl.dataset.attack ? all.filter((r) => r.id === slotEl.dataset.attack) : all;
    const rows = rollRows(list, { L, drag: !locked, only: slotEl.dataset.attack || list[0]?.name !== L("BUXA.Grp.Untitled") ? "" : L("BUXA.Inv.Menu.Use") });
    const carry = async (key, x, y) => {
      hover(null);
      const to = doc.elementFromPoint(x, y)?.closest?.("[data-hb-slot]");
      if (to) report(await store.act({ type: "put", actor: keyOf(a), tab: store.view().active, key: to.dataset.hbSlot, itemId: attackSlot(item.id, key.slice(5)) }));
    };
    carry.hover = (x, y) => hover(doc.elementFromPoint(x, y));
    const picked = await openItemMenu({
      doc, anchor: slotEl, wide: true, title: item.name, color: rarityColorVar(rarity), onDrop: carry,
      subtitle: st?.charges ? F("BUXA.Hotbar.Charges", { n: st.charges.remaining, max: st.charges.max }) : L(`BUXA.Rarity.${rarity}`), note: st?.block && st.block.kind !== "empty" ? st.block.text : "",
      tools: [{ key: "open", icon: "open", label: L("BUXA.Inv.Menu.Open") }, locked ? null : { key: "remove", icon: "close", label: L("BUXA.Hotbar.Remove"), danger: true }],
      entries: [...(rows.length ? rows : [{ key: "use", label: L("BUXA.Inv.Menu.Use") }]), list.some((r) => r.test && r.rolls) ? { key: "dice", label: L("BUXA.Atk.DiceOnly") } : null]
    });
    if (!picked) return;
    if (picked === "use") return use(slotEl);
    if (picked === "open") return item.sheet?.render({ force: true });
    if (picked === "remove") return drop();
    if (picked === "dice") return attacks.start(item, list.find((r) => r.test && r.rolls).id, { skipTest: true });
    const { key, rollMode, bonus } = readPick(picked);
    // One plain press on the only roll is the same as clicking the slot.
    if (list.length === 1 && !rollMode && !bonus) return use(slotEl);
    return attacks.start(item, key.slice(5), { rollMode, bonus });
  }

  async function roll(attrId, mode, event) {
    const a = actor();
    if (!a?.isOwner) return;
    const src = progression.state(a).attributes[attrId];
    if (!src) return;
    const entries = rollMenu(src.dice, src.modifier, { localize: L });
    let entry = entries[0];
    if (mode === "menu") {
      const k = await openItemMenu({ doc, anchor: event.target.closest("[data-hb-roll]"), title: src.label, subtitle: `${src.dice}d20 ${src.modifier < 0 ? "−" : "+"}${Math.abs(src.modifier)}`, entries: entries.slice(1).map((x) => ({ key: x.mode, label: x.label, detail: x.detail, icon: x.mode === "advantage" ? "up" : "down" })) });
      if (!k) return;
      entry = entries.find((x) => x.mode === k);
    }
    try {
      const r = fillEmptyDice(await new env.foundry.dice.Roll(entry.formula).evaluate());
      await r.toMessage({ speaker: env.CONFIG.ChatMessage.documentClass.getSpeaker({ actor: a }), flavor: `${src.label}${entry.mode === "normal" ? "" : ` · ${entry.label}`}` });
    } catch (err) {
      notices.warn(L("BUXA.Hotbar.Why.roll-failed"));
      console.error(err);
    }
  }

  // ---- Drag within the bar, and drops onto it (R12) -------------------------------------------------
  const settled = () => { if (renderQueued) { renderQueued = false; refresh(); } };
  const drag = createHotbarDrag({
    doc, win: env.window ?? env, root: () => root, locked: () => store.view().locked, click: use,
    openPage: (tab) => { store.act({ type: "tab", tab }); refresh({ force: true }); },
    drop: async ({ from, tab, key }) => { busyUse = Date.now() + 300; const a = actor(); if (a) report(await store.act({ type: "move", actor: keyOf(a), from, to: { tab, key } })); settled(); },
    remove: async ({ from }) => { busyUse = Date.now() + 300; const a = actor(); if (a) report(await store.act({ type: "remove", actor: keyOf(a), ...from })); settled(); },
    idle: settled
  });

  /** Put one of the bar's actor's items in a slot (sheet drag, Foundry drag, menu). Other actors' items are refused. */
  async function bind(itemActor, itemId, slotKey = null) {
    const a = actor();
    if (!a) return report({ ok: false, reason: "no-actor" });
    // The same character whether its sheet came from the Actors list or from its token (an unlinked token's actor
    // has another uuid but the same id).
    if (!itemActor || (itemActor.uuid !== a.uuid && itemActor.id !== a.id)) return report({ ok: false, reason: "other-actor" });
    if (!a.items.get(itemId)) return report({ ok: false, reason: "other-actor" });
    if (!slotKey) return report(await store.act({ type: "add", actor: keyOf(a), itemId }));
    return report(await store.act({ type: "put", actor: keyOf(a), tab: store.view().active, key: slotKey, itemId }));
  }

  /** Ends this character's turn (Foundry lets the owner of the current combatant do it). One click, one turn. */
  async function endTurn(btn) {
    const combat = env.game.combat;
    if (!combat?.started || !combat.combatant?.isOwner || btn?.disabled) return;
    if (btn) btn.disabled = true;
    try { await combat.nextTurn(); } catch (error) {
      console.error("Buxa | could not end the turn", error);
      notices.warn(L("BUXA.Hotbar.Why.end-turn"));
      if (btn) btn.disabled = false;
    }
  }

  const ACTS = {
    sheet: () => actor()?.sheet?.render({ force: true }),
    settings: () => openSettings(root),
    off: () => store.act({ type: "toggle", on: false }),
    endTurn: (btn) => endTurn(btn),
    lock: async () => {
      const on = !store.view().locked;
      if ((await store.act({ type: "lock", on })).ok) notices.info(L(on ? "BUXA.Hotbar.Locked" : "BUXA.Hotbar.Unlocked"));
    },
    // Opened in place, so the tray rises instead of appearing.
    drawer: (btn) => {
      drawer = !drawer;
      const tray = root.querySelector(".bxf-hb__tray");
      tray?.classList.toggle("is-open", drawer);
      if (tray) tray.inert = !drawer;
      btn.classList.toggle("is-on", drawer);
      btn.setAttribute("aria-expanded", String(drawer));
    }
  };

  function wire() {
    root.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const slot = e.target.closest("[data-hb-slot]");
      if (!slot?.dataset.itemId || slot.classList.contains("is-missing")) return;
      e.preventDefault();
      drag.start(slot, e, store.view().active);
    });
    root.addEventListener("click", (e) => {
      const tab = e.target.closest("[data-hb-tab]");
      if (tab) return store.act({ type: "tab", tab: tab.dataset.hbTab });
      const rollEl = e.target.closest("[data-hb-roll]");
      if (rollEl) return roll(rollEl.dataset.hbRoll, "normal", e);
      const btn = e.target.closest("[data-hb-act]");
      if (btn) ACTS[btn.dataset.hbAct]?.(btn);
    });
    // Enter or Space uses the slot the keyboard is on; the arrows go from slot to slot.
    root.addEventListener("keydown", (e) => {
      const slot = e.target.closest?.("[data-hb-slot]");
      if (!slot || e.target !== slot) return;
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: store.view().cols, ArrowUp: -store.view().cols }[e.key];
      if (step === undefined && e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      e.stopPropagation();
      if (step === undefined) { if (slot.dataset.itemId && !slot.classList.contains("is-missing")) use(slot); return; }
      const all = [...root.querySelectorAll("[data-hb-slot]")];
      all[all.indexOf(slot) + step]?.focus();
    });
    root.addEventListener("contextmenu", (e) => {
      const rollEl = e.target.closest("[data-hb-roll]");
      const slot = e.target.closest("[data-hb-slot]");
      e.preventDefault();
      if (rollEl) roll(rollEl.dataset.hbRoll, "menu", e);
      else if (slot?.dataset.itemId) menu(slot);
    });
    // A picture that is gone shows a plain bag instead of a broken image.
    root.addEventListener("error", (e) => { if (e.target.matches?.("img") && !e.target.src.endsWith(NO_PICTURE)) e.target.src = NO_PICTURE; }, true);
    // Foundry item drags (an item of this actor from its sheet or the sidebar): bound to that slot (R12).
    root.addEventListener("dragover", (e) => { const slot = e.target.closest("[data-hb-slot]"); if (slot) { e.preventDefault(); hover(slot); } });
    root.addEventListener("dragleave", (e) => { if (!root.contains(e.relatedTarget)) hover(null); });
    root.addEventListener("drop", async (e) => {
      const slot = e.target.closest("[data-hb-slot]");
      hover(null);
      if (!slot) return;
      e.preventDefault();
      let data = null;
      try { data = JSON.parse(e.dataTransfer?.getData("text/plain") || "null"); } catch { /* not ours */ }
      if (data?.type !== "Item") return;
      const item = env.foundry.utils.fromUuidSync?.(data.uuid);
      if (!item?.parent) return report({ ok: false, reason: "world-item" });
      const kind = item._source?.flags?.[MODULE_ID]?.item?.kind;
      if ((data.bxfSkill && !data.usable) || kind === "passive" || kind === "branch") return report({ ok: false, reason: "skill-off" });
      bind(item.parent, item.id, slot.dataset.hbSlot);
    });
  }

  /** Number keys 1–0 (owner Q1): the slot that shows that number. Returns true when it handled the key. */
  function useNumber(n) {
    if (!store.view().enabled || !root || root.hidden) return false;
    const slot = root.querySelectorAll("[data-hb-slot]")[n];
    if (!slot?.dataset.itemId || slot.classList.contains("is-missing")) return false;
    use(slot);
    return true;
  }

  /** Inventory menu entry: Add to hotbar / Remove shortcut (R13, R36). */
  function menuEntry(a, itemId) {
    const h = store.view();
    const bound = shownPlaces(h, keyOf(a), itemId).length;
    return bound ? { key: "hotbar-remove", label: L("BUXA.Hotbar.Remove"), detail: placesOf(h, keyOf(a), itemId).length > 1 ? L("BUXA.Hotbar.RemoveDetail") : "" } : { key: "hotbar-add", label: L("BUXA.Hotbar.Add") };
  }
  async function onMenu(key, a, itemId) {
    if (key === "hotbar-add") { const r = await bind(a, itemId); if (r.ok) notices.info(L("BUXA.Hotbar.Added")); return true; }
    if (key === "hotbar-remove") { report(await store.act({ type: "remove", actor: keyOf(a), itemId })); return true; }
    return false;
  }

  /** While something is carried over the bar, the slot under it lights up (a drop target you can see). */
  function hover(el) {
    root?.querySelectorAll(".is-target").forEach((x) => x.classList.remove("is-target"));
    el?.closest?.("[data-hb-slot]")?.classList.add("is-target");
  }

  /** A sheet item dropped on the bar; every outcome is reported (a silent drop is a bug). */
  async function dropFromSheet(sheet, drop) {
    hover(null);
    const slot = drop.target?.closest?.("[data-hb-slot]");
    if (!slot) { notices.warn(L("BUXA.Hotbar.Why.no-slot")); return false; }
    const r = await bind(sheet.actor, drop.id, slot.dataset.hbSlot);
    if (r.ok) notices.info(L("BUXA.Hotbar.Added"));
    return r.ok;
  }

  // Foundry empties its own bar on every redraw (another page of macros), and the toggle with it.
  env.Hooks?.on?.("renderHotbar", () => placeToggle(store.view()));

  return { render: () => refresh(), useNumber, menuEntry, onMenu, dropFromSheet, hover, actor, rollsOf };
}
