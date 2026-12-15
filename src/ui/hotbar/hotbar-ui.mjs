import { fillEmptyDice } from "../../core/dice/fill-empty.mjs";
import { readPlayedRules } from "../../core/items/played.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { chargeState } from "../../core/items/uses.mjs";
import { placesOf, attackSlot } from "../../core/hotbar/hotbar.mjs";
import { openAttackRing } from "./attack-ring.mjs";
import { readLoadout, readSkillFlag, skillUsable } from "../../core/skills/skills.mjs";
import { buildHotbarView } from "./hotbar-context.mjs";
import { rollMenu } from "../sheets/actor-sheet-context.mjs";

/**
 * The Buxa hotbar on screen (M8, board 31 A; spec hotbar-hud R1–R27, R36–R49). A plain overlay (not a window):
 * orb · centre · orb at the bottom of the screen, swapped with Foundry's hotbar by a small toggle.
 * deps: { env, store, progression, itemUse, explainUse(res), openSettings(), attacks? }
 * attacks (dice groups, board 119 A): { attacksOf(item) (two or more groups that start a turn, else empty), start(item, groupId, o) }
 */
/** alertOf(actor) → true marks the portrait (board 60: skill tree points to spend). */
export function createHotbarUi({ env, store, progression, itemUse, explainUse = () => {}, openSettings = () => {}, alertOf = () => false, attacks = null }) {
  const doc = env.document;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  let root = null;
  let toggle = null;
  let drawer = false;
  let selecting = false;
  let dragging = null;
  let busyUse = 0;
  let renderQueued = false;
  // Shortcuts are stored per character under its id: a uuid has dots, which Foundry would split into nested keys
  // when saving (owner bug 2026-11-12: "Added" but the slot stayed empty). The id is also the same for the
  // character and its unlinked tokens.
  const keyOf = (a) => a.id;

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

  function itemsOf(a) {
    const map = new Map();
    for (const it of a?.items ?? []) {
      const rules = readPlayedRules(it._source.flags?.[MODULE_ID]);
      const ch = rules ? chargeState(rules, it._source.flags?.[MODULE_ID]?.usage) : { limited: false };
      map.set(it.id, { name: it.name, img: it.img, rarity: rules?.rarity ?? "common", quantity: it._source.system?.quantity ?? 1, uses: ch.limited ? { remaining: ch.remaining, max: ch.max } : null, exhausted: ch.limited && ch.exhausted, attacks: (attacks?.attacksOf(it) ?? []).map((x) => ({ id: x.id, name: x.name })) });
    }
    return map;
  }

  // ---- Render (R22: never under a drag) -------------------------------------------------------------
  let renderSeq = 0;
  async function render() {
    if (dragging) { renderQueued = true; return; }
    const seq = ++renderSeq;
    const h = store.view();
    placeToggle(h);
    if (!h.enabled) { if (root) root.hidden = true; doc.body.classList.remove("bxf-hotbar-on"); return; }
    doc.body.classList.add("bxf-hotbar-on");
    const a = actor();
    // The GM's bar shows only while one of the characters' tokens is selected.
    if (!a && env.game.user.isGM) { if (root) root.hidden = true; return; }
    let resources = [];
    let attributes = [];
    let level = null;
    if (a) {
      const st = progression.state(a);
      level = st.level ?? null;
      resources = st.resources.map((r) => ({ id: r.id, label: r.label, value: r.value, max: r.max, color: st.cfg.resources.find((d) => d.id === r.id)?.color ?? "var(--bxf-accent)" }));
      attributes = st.cfg.attributes.map((def) => { const s = st.attributes[def.id]; return { id: def.id, label: def.label, modifier: s.modifier, dice: s.dice, rarity: s.tier?.rarity ?? null }; });
    }
    const view = buildHotbarView(h, a ? { uuid: keyOf(a), name: a.name, img: a.img, level, alert: Boolean(alertOf(a)) } : null, { items: itemsOf(a), resources, attributes, isGM: env.game.user.isGM, selecting, drawer, localize: L, format: F });
    // Owner 2026-11-13: "End turn" above the bar, only while it is this character's turn in a running combat.
    const turn = env.game.combat?.started ? env.game.combat.combatant : null;
    view.endTurn = Boolean(a && turn && turn.isOwner && (turn.actor === a || turn.actor?.id === a.id));
    const html = await env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/hotbar/hotbar.hbs`, view);
    // A newer render started while this one waited, or a drag began: this one is stale (R22).
    if (seq !== renderSeq) return;
    if (dragging) { renderQueued = true; return; }
    if (!root) {
      root = doc.createElement("div");
      root.id = "bxf-hotbar";
      root.className = "bxf bxf-hotbar";
      doc.body.append(root);
      wire();
    }
    root.hidden = false;
    root.innerHTML = html;
  }
  const refresh = () => render().catch((e) => console.error(e));

  /** The small "Buxa hotbar" button beside Foundry's hotbar (R1, R45). */
  function placeToggle(h) {
    if (!toggle) {
      toggle = doc.createElement("button");
      toggle.type = "button";
      toggle.className = "bxf bxf-hb-toggle";
      toggle.addEventListener("click", () => store.act({ type: "toggle", on: true }));
      doc.body.append(toggle);
    }
    toggle.innerHTML = `<i class="fa-solid fa-diamond" inert></i>${L("BUXA.Hotbar.Toggle")}`;
    toggle.hidden = h.enabled;
    const native = doc.getElementById("hotbar")?.getBoundingClientRect();
    const left = native?.width ? native.right + 8 : env.innerWidth / 2 + 260;
    const top = native?.height ? native.top + native.height / 2 - 13 : env.innerHeight - 50;
    Object.assign(toggle.style, { left: `${left}px`, top: `${top}px` });
  }

  // ---- Actions -------------------------------------------------------------------------------------
  const report = (res) => { if (!res.ok && res.reason) notices.warn(L(`BUXA.Hotbar.Why.${res.reason}`)); return res; };

  async function use(slotEl) {
    const a = actor();
    const item = a?.items.get(slotEl.dataset.itemId);
    if (!item || Date.now() < busyUse) return;
    busyUse = Date.now() + 400;
    const rules = readPlayedRules(item._source.flags?.[MODULE_ID]);
    if (!rules) return item.sheet?.render({ force: true });
    // A skill unequipped after it was put on the bar keeps its shortcut, but only an equipped one is used.
    const lo = readLoadout(a._source?.flags?.[MODULE_ID]?.skills);
    if (!skillUsable({ id: item.id, kind: rules.kind, branchOf: readSkillFlag(item._source.flags?.[MODULE_ID]?.skill).branchOf }, lo)) return notices.warn(L("BUXA.Hotbar.Why.skill-unequipped"));
    slotEl.classList.remove("is-used");
    void slotEl.offsetWidth;
    slotEl.classList.add("is-used");
    // Board 119 A: a slot holding one dice group rolls that group; the whole item asks which group (Use menu).
    const list = attacks?.attacksOf(item) ?? [];
    if (slotEl.dataset.attack && list.some((x) => x.id === slotEl.dataset.attack)) { await attacks.start(item, slotEl.dataset.attack, {}); return; }
    const res = await itemUse.use(item, rules);
    if (!res.ok) explainUse(res);
  }

  async function menu(slotEl) {
    const a = actor();
    const key = slotEl.dataset.hbSlot;
    const tab = store.view().active;
    if (slotEl.classList.contains("is-missing")) return report(await store.act({ type: "remove", actor: keyOf(a), tab, key }));
    const item = a?.items.get(slotEl.dataset.itemId);
    if (!item) return;
    if (attacks?.attacksOf(item)?.length) return ring(slotEl, item, a, tab, key);
    // The one right-click menu (board 34 B), opened beside the slot.
    const rarity = readPlayedRules(item._source.flags?.[MODULE_ID])?.rarity ?? "common";
    const pick = await openItemMenu({
      doc, anchor: slotEl, title: item.name, subtitle: L(`BUXA.Rarity.${rarity}`), color: rarityColorVar(rarity),
      entries: [
        { key: "use", label: L("BUXA.Inv.Menu.Use"), icon: "use", kbd: slotEl.querySelector(".bxf-hb__num")?.textContent ?? "" },
        { key: "open", label: L("BUXA.Inv.Menu.Open"), icon: "open" },
        store.view().locked ? null : "-",
        store.view().locked ? null : { key: "remove", label: L("BUXA.Hotbar.Remove"), icon: "unhotbar", danger: true }
      ]
    });
    if (pick === "use") use(slotEl);
    if (pick === "open") item.sheet?.render({ force: true });
    if (pick === "remove") report(await store.act({ type: "remove", actor: keyOf(a), tab, key }));
  }

  /** Board 113 A: the item's attacks on a half circle; Roll dice only; Remove. An attack slot shows only its attack. */
  function ring(slotEl, item, a, tab, key) {
    const all = attacks.attacksOf(item);
    const own = all.find((x) => x.id === slotEl.dataset.attack);
    const list = own ? [own] : all;
    openAttackRing({
      doc, anchor: slotEl, L, canRemove: !store.view().locked, diceOnly: list.some((x) => x.test),
      attacks: list.map((x) => ({ id: x.id, name: x.name, lit: x.test?.rollMode ?? "normal" })),
      onPick: async ({ kind, attack, mode, bonus }) => {
        if (kind === "remove") return report(await store.act({ type: "remove", actor: keyOf(a), tab, key }));
        if (kind === "dice") return attacks.start(item, list[0].id, { skipTest: true });
        return attacks.start(item, attack, { rollMode: mode, bonus });
      },
      onDrop: own || store.view().locked ? null : async (attackId, x, y) => {
        const to = doc.elementFromPoint(x, y)?.closest?.("[data-hb-slot]");
        if (!to) return;
        const value = attackSlot(item.id, attackId);
        if (placesOf(store.view(), keyOf(a), value, { exact: true }).length) await store.act({ type: "remove", actor: keyOf(a), itemId: value });
        report(await store.act({ type: "assign", actor: keyOf(a), tab: store.view().active, key: to.dataset.hbSlot, itemId: value }));
      }
    });
  }

  async function roll(attrId, mode, event) {
    const a = actor();
    if (!a?.isOwner) return;
    const st = progression.state(a);
    const src = st.attributes[attrId];
    if (!src) return;
    const entries = rollMenu(src.dice, src.modifier, { localize: L });
    let entry = entries[0];
    if (mode === "menu") {
      const k = await openItemMenu({ doc, anchor: event.target.closest("[data-hb-roll]") ?? { left: event.clientX, right: event.clientX, top: event.clientY, bottom: event.clientY }, title: src.label, subtitle: `${src.dice}d20 ${src.modifier < 0 ? "−" : "+"}${Math.abs(src.modifier)}`, entries: entries.slice(1).map((x) => ({ key: x.mode, label: x.label, detail: x.detail, icon: x.mode === "advantage" ? "up" : "down" })) });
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

  // ---- GM Select (R7, R47) ------------------------------------------------------------------------
  function startSelect() {
    if (!env.canvas?.scene) return notices.warn(L("BUXA.Hotbar.Why.no-scene"));
    selecting = !selecting;
    refresh();
  }
  function pickToken(e) {
    if (!selecting || e.button !== 0) return;
    const board = doc.getElementById("board");
    if (!board?.contains(e.target)) return;
    const p = env.canvas.canvasCoordinatesFromClient({ x: e.clientX, y: e.clientY });
    const hits = env.canvas.tokens.placeables.filter((t) => t.visible && t.actor?.isOwner && t.bounds.contains(p.x, p.y)).sort((a, b) => b.zIndex - a.zIndex);
    if (!hits.length) return; // empty space: stay in the mode
    e.stopPropagation();
    e.preventDefault();
    const t = hits[0];
    selecting = false;
    store.act({ type: "gm", actor: t.actor.uuid, token: t.document.id, scene: env.canvas.scene.id });
  }

  // ---- Drag within the bar, and drops onto it (R12) -------------------------------------------------
  function startDrag(slotEl, e) {
    const start = { x: e.clientX, y: e.clientY };
    const move = (ev) => {
      if (!dragging) {
        if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return;
        const g = doc.createElement("div");
        g.className = "bxf bxf-hb-ghost";
        g.style.setProperty("--c", slotEl.style.getPropertyValue("--c"));
        g.innerHTML = slotEl.querySelector("img")?.outerHTML ?? "";
        doc.body.append(g);
        dragging = { from: slotEl.dataset.hbSlot, ghost: g, el: slotEl };
        slotEl.classList.add("is-dragged");
      }
      dragging.ghost.style.transform = `translate(${ev.clientX - 22}px, ${ev.clientY - 22}px)`;
      root.querySelectorAll(".is-target").forEach((x) => x.classList.remove("is-target"));
      doc.elementFromPoint(ev.clientX, ev.clientY)?.closest?.("[data-hb-slot]")?.classList.add("is-target");
    };
    const up = async (ev) => {
      doc.removeEventListener("pointermove", move);
      doc.removeEventListener("pointerup", up);
      if (!dragging) return use(slotEl);
      const d = dragging;
      dragging = null;
      d.ghost.remove();
      d.el.classList.remove("is-dragged");
      busyUse = Date.now() + 300;
      const target = doc.elementFromPoint(ev.clientX, ev.clientY)?.closest?.("[data-hb-slot]");
      const a = actor();
      const tab = store.view().active;
      if (target && a && target.dataset.hbSlot !== d.from) report(await store.act({ type: "move", actor: keyOf(a), from: { tab, key: d.from }, to: { tab, key: target.dataset.hbSlot } }));
      else if (renderQueued) { renderQueued = false; refresh(); }
    };
    doc.addEventListener("pointermove", move);
    doc.addEventListener("pointerup", up);
  }

  /** Put one of the bar's actor's items in a slot (sheet drag, Foundry drag, menu). Other actors' items are refused. */
  async function bind(itemActor, itemId, slotKey = null) {
    const a = actor();
    if (!a) return report({ ok: false, reason: "no-actor" });
    // The same character whether its sheet came from the Actors list or from its token (an unlinked token's actor
    // has another uuid but the same id).
    if (!itemActor || (itemActor.uuid !== a.uuid && itemActor.id !== a.id)) return report({ ok: false, reason: "other-actor" });
    if (!a.items.get(itemId)) return report({ ok: false, reason: "other-actor" });
    if (!slotKey) return report(await store.act({ type: "add", actor: keyOf(a), itemId }));
    const h = store.view();
    // One place per item (R13): clear it from every tab first, not only the open one.
    if (placesOf(h, keyOf(a), itemId).length) await store.act({ type: "remove", actor: keyOf(a), itemId });
    return report(await store.act({ type: "assign", actor: keyOf(a), tab: h.active, key: slotKey, itemId }));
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

  function wire() {
    root.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const slot = e.target.closest("[data-hb-slot]");
      if (slot?.dataset.itemId && !slot.classList.contains("is-missing")) { e.preventDefault(); if (store.view().locked) { const up = () => { doc.removeEventListener("pointerup", up); use(slot); }; doc.addEventListener("pointerup", up); } else startDrag(slot, e); }
    });
    root.addEventListener("click", (e) => {
      const tab = e.target.closest("[data-hb-tab]");
      if (tab) return store.act({ type: "tab", tab: tab.dataset.hbTab });
      const rollEl = e.target.closest("[data-hb-roll]");
      if (rollEl) return roll(rollEl.dataset.hbRoll, "normal", e);
      const act = e.target.closest("[data-hb-act]")?.dataset.hbAct;
      if (act === "drawer") {
        drawer = !drawer;
        root.querySelector(".bxf-hb__tray")?.classList.toggle("is-open", drawer);
        root.querySelector(".bxf-hb__chev")?.classList.toggle("is-open", drawer);
        root.querySelector("[data-hb-act=drawer]")?.setAttribute("aria-expanded", String(drawer));
      }
      if (act === "lock") {
        const on = !store.view().locked;
        store.act({ type: "lock", on }).then((r) => {
          if (!r.ok) return;
          notices.info(L(on ? "BUXA.Hotbar.Locked" : "BUXA.Hotbar.Unlocked"));
          const key = root.querySelector("[data-hb-act=lock]");
          key?.classList.add("is-flash");
        });
      }
      if (act === "settings") openSettings();
      if (act === "endTurn") endTurn(e.target.closest("[data-hb-act]"));
      if (act === "off") store.act({ type: "toggle", on: false });
      if (act === "select") startSelect();
    });
    root.addEventListener("contextmenu", (e) => {
      const rollEl = e.target.closest("[data-hb-roll]");
      const slot = e.target.closest("[data-hb-slot]");
      if (rollEl || slot?.dataset.itemId) e.preventDefault();
      if (rollEl) roll(rollEl.dataset.hbRoll, "menu", e);
      else if (slot?.dataset.itemId) menu(slot);
    });
    // Foundry item drags (an item of this actor from its sheet or the sidebar): bound to that slot (R12).
    root.addEventListener("dragover", (e) => { if (e.target.closest("[data-hb-slot]")) e.preventDefault(); });
    root.addEventListener("drop", async (e) => {
      const slot = e.target.closest("[data-hb-slot]");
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
    doc.addEventListener("pointerdown", pickToken, true);
    doc.addEventListener("keydown", (e) => { if (selecting && e.key === "Escape") { e.stopPropagation(); selecting = false; refresh(); } }, true);
  }

  /** Number keys 1–0 (owner Q1): use slot n of the open tab's first row. Returns true when it handled the key. */
  function useNumber(n) {
    const h = store.view();
    if (!h.enabled || !root) return false;
    const slot = root.querySelectorAll("[data-hb-slot]")[n];
    if (!slot?.dataset.itemId) return false;
    use(slot);
    return true;
  }

  /** Inventory menu entry: Add to hotbar / Remove shortcut (R13, R36). */
  function menuEntry(a, itemId) {
    const h = store.view();
    const bound = Object.values(h.bindings[keyOf(a)] ?? {}).some((m) => Object.values(m).includes(itemId));
    return bound ? { key: "hotbar-remove", label: L("BUXA.Hotbar.Remove"), detail: L("BUXA.Hotbar.RemoveDetail") } : { key: "hotbar-add", label: L("BUXA.Hotbar.Add"), detail: L("BUXA.Hotbar.AddDetail") };
  }
  async function onMenu(key, a, itemId) {
    if (key === "hotbar-add") { const r = await bind(a, itemId); if (r.ok) notices.info(L("BUXA.Hotbar.Added")); return true; }
    if (key === "hotbar-remove") { report(await store.act({ type: "remove", actor: keyOf(a), itemId })); return true; }
    return false;
  }

  /** A sheet item dropped on the bar (inventory drag "outside" target). */
  /** While an inventory item is carried over the bar, the slot under it lights up (a drop target you can see). */
  function hover(el) {
    root?.querySelectorAll(".is-target").forEach((x) => x.classList.remove("is-target"));
    el?.closest?.("[data-hb-slot]")?.classList.add("is-target");
  }

  /** A sheet item dropped on the bar; every outcome is reported (a silent drop is a bug). */
  async function dropFromSheet(sheet, drop) {
    const slot = drop.target?.closest?.("[data-hb-slot]");
    if (!slot) { notices.warn(L("BUXA.Hotbar.Why.no-slot")); return false; }
    const r = await bind(sheet.actor, drop.id, slot.dataset.hbSlot);
    if (r.ok) notices.info(L("BUXA.Hotbar.Added"));
    return r.ok;
  }

  return { render: refresh, useNumber, menuEntry, onMenu, dropFromSheet, hover, actor, cancelSelect: () => { if (selecting) { selecting = false; refresh(); } } };
}
