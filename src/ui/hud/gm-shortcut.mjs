import { readPlayedRules } from "../../core/items/played.mjs";
import { notices } from "../base/notices.mjs";
import { spreadBars } from "./gm-toolbox-context.mjs";

/**
 * GM Shortcut (board 67 A, owner 2026-11-21). GM only; players never see any of it.
 * - A quick tap of Alt on its own turns it on or off (Alt held with another key or a click does nothing, so Foundry's
 *   own "hold Alt to highlight" and Alt+Tab keep working). It is a Foundry keybinding: Configure Controls can change it.
 * - On: a gold frame on the scene and a chip; a bar under each token, framed in a colour of its own with its name:
 *   an NPC's actions first (owner 2026-12-05, board 110: no pinning needed; click rolls, right-click for advantage,
 *   disadvantage, a bonus or Edit), then the actor's pinned items and skills (click: use as from the sheet; right-click:
 *   unpin).
 * - On: right-clicking a token opens the toolbox (gm-toolbox) instead of Foundry's token HUD.
 * Pins: the actor flag `gmPins` (item ids), pinned from the item's right-click menu on a sheet.
 * deps: { env, moduleId, layer, toolbox, gateway, itemUse, explainUse(res), badgesUnder(tokenId) → bool, actions (actions-tab) }
 */
const COLORS = ["#e07a7a", "#7cc8ff", "#5fd08a", "#d9b25a", "#c8a0ff", "#ff9ec8", "#e0a35a", "#78ddff"];
const TAP_MS = 600;

const MAX_ACTIONS = 6;

export function setupGmShortcut({ env, moduleId, layer, toolbox, gateway, itemUse, explainUse = () => {}, badgesUnder = () => false, actions = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const isGM = () => env.game.user?.isGM === true;
  const state = { on: false, down: 0, dirty: false };
  const bars = new Map(); // token id → element

  // ---- the key: a clean tap of Alt ---------------------------------------------------------------------------
  env.game.keybindings.register(moduleId, "gmShortcut", {
    name: "BUXA.GmShortcut.Key", hint: "BUXA.GmShortcut.KeyHint",
    editable: [{ key: "AltLeft" }, { key: "AltRight" }],
    restricted: true,
    onDown: (ctx) => { if (!ctx.repeat) { state.down = Date.now(); state.dirty = false; } return false; },
    onUp: () => {
      const tap = state.down && !state.dirty && Date.now() - state.down < TAP_MS;
      state.down = 0;
      if (tap && isGM()) toggle();
      return false;
    }
  });
  // Anything else while Alt is held (a key, a click, leaving the window) means it was not a tap.
  const spoil = () => { if (state.down) state.dirty = true; };
  document.addEventListener("keydown", (e) => { if (e.key !== "Alt") spoil(); }, true);
  document.addEventListener("pointerdown", spoil, true);
  document.addEventListener("wheel", spoil, { capture: true, passive: true });
  window.addEventListener("blur", spoil);

  // ---- on / off ----------------------------------------------------------------------------------------------
  const chip = document.createElement("div");
  chip.className = "bxf bxf-gms-chip";
  chip.hidden = true;
  const frame = document.createElement("div");
  frame.className = "bxf bxf-gms-frame";
  frame.hidden = true;

  function toggle(on = !state.on) {
    if (!isGM()) return;
    state.on = on;
    if (!chip.parentElement) document.body.append(frame, chip);
    chip.innerHTML = `<i class="fa-solid fa-bolt" inert></i><b></b><small></small>`;
    chip.querySelector("b").textContent = L("BUXA.GmShortcut.Title");
    chip.querySelector("small").textContent = L("BUXA.GmShortcut.TapToClose");
    chip.hidden = !on;
    frame.hidden = !on;
    document.body.classList.toggle("bxf-gms-on", on);
    if (!on) toolbox.close();
    drawPins();
  }

  // ---- pins --------------------------------------------------------------------------------------------------
  const pinsOf = (actor) => (Array.isArray(actor?._source?.flags?.[moduleId]?.gmPins) ? actor._source.flags[moduleId].gmPins : []).filter((id) => actor.items?.get(id));
  const colorOf = (actor) => COLORS[[...String(actor.id)].reduce((n, ch) => n + ch.charCodeAt(0), 0) % COLORS.length];

  async function setPins(actor, ids) {
    const res = await gateway.update(actor, { [`flags.${moduleId}.gmPins`]: ids }, { context: { action: "gm-pin" } });
    if (res?.ok === false) notices.warn(L("BUXA.GmShortcut.PinFailed"));
  }
  const togglePin = (actor, itemId) => {
    const now = pinsOf(actor);
    return setPins(actor, now.includes(itemId) ? now.filter((x) => x !== itemId) : [...now, itemId].slice(0, 12));
  };

  function barFor(token) {
    const actor = token.actor;
    const acts = actions?.shows(actor) ? actions.rows(actor).filter((a) => a.usable).slice(0, MAX_ACTIONS) : [];
    const ids = pinsOf(actor).filter((id) => !acts.some((a) => a.id === id));
    if ((!ids.length && !acts.length) || !token.visible) return null;
    const el = bars.get(token.id) ?? document.createElement("div");
    el.className = `bxf-gmpins${badgesUnder(token.id) ? " has-badges" : ""}`;
    el.style.setProperty("--c", colorOf(actor));
    const sig = `${actor.name}|${acts.map((a) => `${a.id}:${a.name}:${a.dice}`).join(",")}|${ids.map((id) => `${id}:${actor.items.get(id).img}`).join(",")}`;
    if (el.dataset.sig !== sig) {
      el.dataset.sig = sig;
      el.dataset.token = token.id;
      const nm = document.createElement("span");
      nm.className = "bxf-gmpins__nm";
      nm.textContent = actor.name;
      const buttons = ids.map((id) => {
        const item = actor.items.get(id);
        const b = document.createElement("button");
        b.type = "button";
        b.className = "bxf-gmpins__p";
        b.dataset.pin = id;
        b.dataset.tooltip = item.name;
        b.setAttribute("aria-label", item.name);
        b.innerHTML = `<img src="${encodeURI(item.img)}" alt="">`;
        return b;
      });
      const actButtons = acts.map((a) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "bxf-gmpins__a";
        b.dataset.act = a.id;
        b.textContent = a.name;
        return b;
      });
      el.replaceChildren(nm, ...actButtons, ...buttons);
    }
    bars.set(token.id, el);
    return el;
  }

  /** Every bar again: placed under its token, then bars that would cover each other slide apart. */
  function drawPins() {
    for (const el of bars.values()) el.remove();
    bars.clear();
    if (!state.on || !isGM() || !env.canvas?.ready) return;
    const placed = [];
    for (const t of env.canvas.tokens.placeables) {
      const el = barFor(t);
      if (!el) continue;
      el.style.translate = "";
      layer.place(el, t, "below");
      placed.push({ el, t });
    }
    const boxes = placed.map(({ el, t }) => ({ id: t.id, x: t.x + t.w / 2 - el.offsetWidth / 2, y: t.y + t.h + (badgesUnder(t.id) ? 34 : 6), w: el.offsetWidth, h: el.offsetHeight + 14 }));
    const shift = spreadBars(boxes);
    for (const { el, t } of placed) el.style.translate = `0 ${shift.get(t.id) ?? 0}px`;
  }

  async function usePin(token, itemId) {
    const item = token.actor?.items.get(itemId);
    if (!item) return;
    const rules = readPlayedRules(item._source?.flags?.[moduleId]);
    // Exactly as from the sheet: Buxa's use (charges, dice, effects, chat card), or the system's own.
    if (rules) { const res = await itemUse.use(item, rules); const why = res?.ok ? null : explainUse(res); if (why) notices.warn(why); return; }
    await item.use?.({ legacy: false });
  }

  // An NPC action in the bar: click rolls it, right-click opens its menu (advantage, disadvantage, a bonus, Edit).
  const tokenOf = (b) => env.canvas.tokens.get(b.closest(".bxf-gmpins").dataset.token);
  layer.root.addEventListener("click", (e) => {
    const a = e.target.closest?.(".bxf-gmpins__a");
    if (!a || !state.on) return;
    const token = tokenOf(a);
    if (token?.actor) actions?.use(token.actor, a.dataset.act);
  });
  layer.root.addEventListener("contextmenu", (e) => {
    const a = e.target.closest?.(".bxf-gmpins__a");
    if (!a || !state.on) return;
    e.preventDefault();
    e.stopPropagation();
    const token = tokenOf(a);
    if (token?.actor) actions?.menuRun(token.actor, a.dataset.act, a);
  });
  layer.root.addEventListener("click", (e) => {
    const b = e.target.closest?.(".bxf-gmpins__p");
    if (!b || !state.on) return;
    const token = env.canvas.tokens.get(b.closest(".bxf-gmpins").dataset.token);
    if (token) usePin(token, b.dataset.pin);
  });
  layer.root.addEventListener("contextmenu", (e) => {
    const b = e.target.closest?.(".bxf-gmpins__p");
    if (!b || !state.on) return;
    e.preventDefault();
    const token = env.canvas.tokens.get(b.closest(".bxf-gmpins").dataset.token);
    if (token?.actor) togglePin(token.actor, b.dataset.pin);
  });

  // ---- right-clicking a token opens the toolbox (only while on) -----------------------------------------------
  const proto = env.CONFIG?.Token?.objectClass?.prototype;
  if (proto?._onClickRight && !proto._onClickRight.bxfGms) {
    const original = proto._onClickRight;
    const wrapped = function (event, ...rest) {
      if (state.on && isGM() && this.actor) { event?.stopPropagation?.(); toolbox.openMenu(this); return undefined; }
      return original.call(this, event, ...rest);
    };
    wrapped.bxfGms = true;
    proto._onClickRight = wrapped;
  }

  const redraw = () => { if (state.on) drawPins(); };
  env.Hooks.on("canvasReady", redraw);
  env.Hooks.on("refreshToken", (t, flags) => {
    if (!state.on) return;
    if (flags?.refreshVisibility) return drawPins();
    const el = bars.get(t.id);
    if (el) layer.place(el, t, "below");
  });
  env.Hooks.on("updateActor", (actor, changes) => { if (changes?.flags?.[moduleId]?.gmPins !== undefined || changes?.name) redraw(); });
  for (const h of ["createItem", "updateItem", "deleteItem", "createToken", "deleteToken", "createActiveEffect", "deleteActiveEffect"]) env.Hooks.on(h, redraw);

  /** The item's right-click menu on a sheet (GM): Pin / Unpin. Skills too (the Skills panel). */
  const menu = {
    skills: true,
    entries: (sheet, doc) => {
      // Board 72: players pin their own items and skills too (the token card's Pins); the GM pins anyone's.
      if (!sheet?.actor || sheet.actor.documentName !== "Actor" || !(isGM() || sheet.actor.isOwner)) return [];
      const pinned = pinsOf(sheet.actor).includes(doc.id);
      return [{ key: pinned ? "gms-unpin" : "gms-pin", label: L(pinned ? "BUXA.GmShortcut.Unpin" : "BUXA.GmShortcut.Pin"), detail: L(pinned ? "BUXA.GmShortcut.UnpinDetail" : "BUXA.GmShortcut.PinDetail") }];
    },
    run: async (sheet, key, doc) => {
      if (key !== "gms-pin" && key !== "gms-unpin") return;
      await togglePin(sheet.actor, doc.id);
      notices.info(F(key === "gms-pin" ? "BUXA.GmShortcut.Pinned" : "BUXA.GmShortcut.Unpinned", { item: doc.name, actor: sheet.actor.name }));
    }
  };

  return { toggle, isOn: () => state.on, menu, pinsOf, togglePin, drawPins };
}
