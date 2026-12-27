import { makeCarry } from "./loot-carry.mjs";
import { createDragMark } from "./loot-drag-mark.mjs";
import { createLootShare } from "./loot-share.mjs";
import { arrivedIn, lightPort, portAt } from "../services/item-ports.mjs";

/**
 * Dragging ground items (owner feedback M4; spec scene-items R20, R40). Left-press an item on the map
 * (Token controls active, no token on top) and drag: the item itself lifts and follows the pointer on the map,
 * tilting with its speed (no box, no copy). Off the map it is carried (loot-carry.mjs): over a character's
 * inventory grid as the inventory tile with the cells it will take, elsewhere as its icon; the map spot is empty
 * while it is carried and the item slides back in only if the drop is cancelled or fails. Release:
 * - on a token: it goes into that character's inventory, flying into the token (GM: any token with a character;
 *   players: their own characters, pick-up distance). Board 47 A: the token under the pointer gets square corner
 *   brackets (gold: it will work; red: it won't) and a chip under it that says who gets it and if it fits, or why
 *   not; on release a square flash in the item's rarity colour;
 * - on the map: it stays there (GM; players see it slide back);
 * - on a character sheet: picked up into the cell under the pointer (players: own characters, pick-up distance);
 * - on a name in a list or a city's warehouse (services/item-ports): to that character, or through yours to the city;
 * - on the Items sidebar: becomes a world item and leaves the map (needs permission to create items, GM by default);
 * - anywhere else, or Escape: it slides back.
 *
 * deps: { env, loot, inventory, reduced(), hit(clientX, clientY) → record, spriteOf(id) → { box, art, shadow, fit, rec }, rules(), notify, pickupNotice, L, F, colorOf(rarity) }
 */
export const DROP_LIMIT_MS = 15000;

export function createLootDrag({ env, loot, inventory, reduced, hit, forSale = () => false, spriteOf, rules, notify, pickupNotice, L, F, colorOf, plainDefault, equip = null, stowInto = null, onLift = null, onSettle = null, myActor = null }) {
  // A missing translation comes back as its key: fall back to the reason itself.
  const tr = (k, fallback) => (env.game.i18n.has?.(k) ? L(k) : fallback);
  const carryOf = makeCarry({ env, inventory, reduced, plainDefault });
  const doc = env.document;
  let press = null;
  let drag = null;
  // The pickup card's picture: the item's own image, else what the map shows for it (look, stack art), else a bag.
  const picOf = (rec) => rec.img || rec.data?.img || rec.look?.img || rec.stack?.img || "icons/svg/item-bag.svg";
  // Owner 2026-11-14: everyone sees an item someone is dragging, and only one player holds it at a time.
  const share = createLootShare({
    env, channel: "module.buxaframework", spriteOf,
    onLost: (id, name) => { if (drag?.rec.id === id) { notify("info", F("BUXA.Loot.HeldBy", { name })); goHome(); } }
  });

  const board = () => doc.getElementById("board");
  const onBoard = (el) => Boolean(el) && (el === board() || board()?.contains(el));
  const sidebarAt = (el) => el?.closest?.("#items, .directory.items-sidebar, [data-tab='items']") ?? null;
  const toCanvas = (x, y) => env.canvas.canvasCoordinatesFromClient({ x, y });

  /** A visible token under the point wins: dragging there is Foundry's token drag. */
  function tokenAt(clientX, clientY) {
    const p = toCanvas(clientX, clientY);
    return (env.canvas.tokens?.placeables ?? []).some((t) => t.visible && t.bounds?.contains?.(p.x, p.y));
  }

  /** The topmost visible token with a character under a client point, if any. */
  function targetAt(clientX, clientY) {
    const p = toCanvas(clientX, clientY);
    const all = env.canvas.tokens?.placeables ?? [];
    for (let i = all.length - 1; i >= 0; i--) {
      const t = all[i];
      if (t.visible && t.actor && t.bounds?.contains?.(p.x, p.y)) return t;
    }
    return null;
  }

  const { verdictFor, markOn, pulse } = createDragMark({ env, inventory, rules, reduced, L, F });

  /** The item drops into the token: it flies to the token's centre and shrinks away; a ring pulses out. */
  function intoToken(s, token) {
    return new Promise((resolve) => {
      const c = token.center;
      const from = { x: s.box.x, y: s.box.y };
      const to = { x: c.x - s.rec.size / 2, y: c.y - s.rec.size / 2 };
      const ms = reduced() ? 1 : 320;
      const t0 = performance.now();
      const ticker = env.canvas.app.ticker;
      const fn = () => {
        const t = Math.min(1, (performance.now() - t0) / ms);
        const e = t * t * (3 - 2 * t);
        if (!s.box.destroyed) {
          s.box.position.set(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e - Math.sin(t * Math.PI) * s.rec.size * 0.4);
          s.art.rotation *= 0.85;
          s.art.scale.set(s.fit * (1 - e * 0.75));
          s.art.alpha = 1 - e * 0.9;
          s.shadow.alpha = 1 - e;
        }
        if (t >= 1) { ticker.remove(fn); resolve(); }
      };
      ticker.add(fn);
    });
  }

  function begin(e) {
    const { rec } = press;
    const s = spriteOf(rec.id);
    if (!s) { press = null; return; }
    // Owner 2026-11-29: the GM can lock an item in place for players.
    if (rec.locked && !env.game.user.isGM) { press = null; notify("info", L("BUXA.Loot.Locked")); return; }
    if (rec.invisible && !env.game.user.isGM) { press = null; return; }
    // Board 98: an item for sale stays where it is until bought (right-click → Buy).
    if (!env.game.user.isGM && forSale(rec)) { press = null; notify("info", L("BUXA.Shop.BuyFirst")); return; }
    const claim = share.hold(rec);
    if (!claim.ok) { press = null; notify("info", F("BUXA.Loot.HeldBy", { name: claim.name })); return; }
    // An invisible item shows while it is carried.
    if (rec.invisible) s.box.alpha = 1;
    const p = toCanvas(press.x, press.y);
    // Bring it above the other ground items while it is held.
    const parent = s.box.parent;
    parent?.removeChild(s.box);
    parent?.addChild(s.box);
    drag = {
      rec, s, sceneId: env.canvas.scene?.id, start: { x: s.box.x, y: s.box.y }, grab: { x: p.x - s.box.x, y: p.y - s.box.y },
      pos: { x: s.box.x, y: s.box.y }, ptr: { x: e.clientX, y: e.clientY }, last: { x: e.clientX, y: e.clientY },
      angle: 0, lift: 0, onBoard: true, carry: carryOf(rec), under: null, raf: 0, busy: false
    };
    // Its name, beam and menu step aside while it is held (a fast drag left them behind, owner 2026-11-12).
    onLift?.(rec.id);
    tick();
  }

  /** Every frame: spring follow, speed tilt and lift; on the map the sprite moves, over windows the icon does. */
  function tick() {
    const d = drag;
    if (!d) return;
    const still = reduced();
    const follow = still ? 1 : 0.32;
    const vx = d.ptr.x - d.last.x;
    d.last = { ...d.ptr };
    d.angle += ((still ? 0 : Math.max(-18, Math.min(18, vx * 1.4))) - d.angle) * 0.2;
    const { s } = d;
    // Someone else picked it up (or the GM changed its look) while it was carried: the drag ends quietly.
    if (s.box.destroyed) { stop(); d.carry.vanish?.(); return; }
    if (d.onBoard) {
      const p = toCanvas(d.ptr.x, d.ptr.y);
      d.pos.x += (p.x - d.grab.x - d.pos.x) * follow;
      d.pos.y += (p.y - d.grab.y - d.pos.y) * follow;
      d.lift += ((still ? 0 : 1) - d.lift) * 0.25;
      s.box.position.set(d.pos.x, d.pos.y);
      s.box.alpha = 1;
      s.box.visible = true;
      pose(s, d.lift, d.angle);
      d.carry.hide();
      markOn(d, targetAt(d.ptr.x, d.ptr.y));
      share.move(d.rec, d.pos.x, d.pos.y, true);
    } else {
      markOn(d, null);
      share.move(d.rec, d.start.x, d.start.y, false);
      d.carry.update(d.ptr, d.under, d.angle);
      // It is in your hand: the map spot stays empty until it lands or comes back.
      s.box.visible = false;
      s.box.position.set(d.start.x, d.start.y);
      pose(s, 0, 0);
      d.lift = 0;
    }
    d.raf = requestAnimationFrame(tick);
  }

  /** Lifted look: art raised and slightly larger, turned with the speed; shadow smaller and lighter below. */
  function pose(s, lift, angle) {
    const size = s.rec.size;
    s.art.y = (s.ay ?? size / 2) - lift * size * 0.14;
    s.art.rotation = (angle * Math.PI) / 180;
    s.art.scale.set(s.fit * (1 + lift * 0.08));
    s.shadow.scale.set(1 - lift * 0.2);
    s.shadow.alpha = 1 - lift * 0.35;
  }

  /** Animate the sprite from where it is to a canvas point and set it down with a small squash. */
  function settle(s, to) {
    return new Promise((resolve) => {
      if (s.box.destroyed) { resolve(); return; }
      const from = { x: s.box.x, y: s.box.y };
      const angle0 = (s.art.rotation * 180) / Math.PI;
      const fadeIn = !s.box.visible;
      s.box.visible = true;
      const ms = reduced() ? 1 : 260;
      const t0 = performance.now();
      const ticker = env.canvas.app.ticker;
      const fn = () => {
        const t = Math.min(1, (performance.now() - t0) / ms);
        const e = 1 - (1 - t) ** 3;
        if (!s.box.destroyed) {
          s.box.position.set(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e);
          s.box.alpha = fadeIn ? e : 1;
          pose(s, 1 - e, angle0 * (1 - e));
          const squash = t > 0.6 ? Math.sin(((t - 0.6) / 0.4) * Math.PI) * 0.08 : 0;
          s.art.scale.set(s.fit * (1 + squash), s.fit * (1 - squash));
        }
        // Back at rest an invisible item fades out again (grey and faint for the GM).
        if (t >= 1) { if (!s.box.destroyed && s.rec.invisible) s.box.alpha = env.game.user.isGM ? 0.45 : 0; ticker.remove(fn); resolve(); }
      };
      ticker.add(fn);
    });
  }

  function stop() {
    const d = drag;
    drag = null;
    if (!d) return null;
    cancelAnimationFrame(d.raf);
    markOn(d, null);
    lightPort(null);
    share.release(d.rec);
    onSettle?.(d.rec.id);
    return d;
  }

  async function goHome() {
    const d = stop();
    if (!d) return;
    d.carry.vanish();
    await settle(d.s, d.start);
  }

  /** The Buxa character sheet (and inventory cell) under a client point, if any. */
  function sheetAt(under, clientX, clientY) {
    const el = under?.closest?.(".bxf-player-sheet");
    const app = el && env.foundry.applications.instances.get(el.id);
    if (!app?.actor) return null;
    const grid = el.querySelector("[data-bxf-grid]:not([data-bag])");
    let prefer = null;
    if (grid) {
      const r = grid.getBoundingClientRect();
      const c = Number(grid.dataset.cell) || 48;
      if (clientX >= r.left && clientY >= r.top && clientX < r.right && clientY < r.bottom) {
        prefer = { x: Math.floor((clientX - r.left) / c), y: Math.floor((clientY - r.top) / c) };
      }
    }
    return { app, el, prefer };
  }

  const why = (res) => tr(`BUXA.Loot.Why.${res.reason}`, res.reason);

  async function drop(e) {
    const d = drag;
    if (d.busy) return;
    d.busy = true;
    const under = doc.elementFromPoint(e.clientX, e.clientY);
    const sheet = d.carry.target() ?? sheetAt(under, e.clientX, e.clientY);
    if (sheet) {
      if (!sheet.app.actor.isOwner) { notify("warn", L("BUXA.Loot.Why.not-allowed")); return goHome(); }
      const s = d.s;
      s.silent = true; // carried into the sheet; no second "collected" animation on the map
      const res = await loot.pickup({ sceneId: d.sceneId, actorUuid: sheet.app.actor.uuid, recordId: d.rec.id, expectQuantity: d.rec.quantity, prefer: sheet.prefer });
      if (!res.ok) { s.silent = false; notify("warn", why(res)); return goHome(); }
      pickupNotice({ actor: sheet.app.actor, name: res.name, quantity: res.quantity, rarity: d.rec.rarity, img: picOf(d.rec) });
      // Released over an equipment slot: picked up, then worn there (it stays in the inventory if it can't be).
      if (sheet.slot && equip) {
        const worn = await equip(sheet.app.actor, res.itemId, sheet.slot, sheet.pos);
        stop();
        if (worn?.ok) { await d.carry.settleInSlot(); return undefined; }
        notify("warn", L(`BUXA.Equip.Refuse.${worn?.reason}`) || worn?.reason || "");
        await d.carry.flyIntoTile(sheet.el, res.itemId);
        return undefined;
      }
      // Released over a bag's compartment (board 26): into that bag, where the footprint showed (first fit if taken).
      if (sheet.into) {
        let moved = await inventory.moveToBag(sheet.app.actor, res.itemId, sheet.into.bag, sheet.into.comp, sheet.into.target);
        if (!moved.ok) moved = await inventory.moveToBag(sheet.app.actor, res.itemId, sheet.into.bag);
        if (!moved.ok) notify("warn", tr(`BUXA.Bag.Why.${moved.reason}`, moved.reason));
      }
      stop();
      await d.carry.flyIntoTile(sheet.el, res.itemId);
      return undefined;
    }
    // Onto a bag lying on the map, open in its window: stowed in it.
    const bagWin = under?.closest?.(".bxf-bag-win.is-ground");
    if (bagWin && stowInto) {
      d.s.silent = true;
      const ok = await stowInto(bagWin, d.rec.id, e.clientX, e.clientY, under);
      if (!ok) { d.s.silent = false; return goHome(); }
      stop();
      await d.carry.vanish();
      return undefined;
    }
    const port = portAt(under);
    if (port) {
      const who = port.actor ?? myActor?.();
      if (!who?.isOwner) { notify("warn", tr(`BUXA.Loot.Why.${who ? "not-allowed" : "no-character"}`)); return goHome(); }
      d.s.silent = true;
      const { res, id } = await arrivedIn(who, () => loot.pickup({ sceneId: d.sceneId, actorUuid: who.uuid, recordId: d.rec.id, expectQuantity: d.rec.quantity }));
      if (!res.ok) { d.s.silent = false; notify("warn", why(res)); return goHome(); }
      pickupNotice({ actor: who, name: res.name, quantity: res.quantity, rarity: d.rec.rarity, img: picOf(d.rec) });
      stop();
      await d.carry.vanish();
      if (port.put && (res.itemId ?? id)) await port.put(who.items.get(res.itemId ?? id), { x: e.clientX, y: e.clientY });
      return undefined;
    }
    if (sidebarAt(under)) {
      d.s.silent = true;
      const res = await loot.toWorld({ sceneId: d.sceneId, recordId: d.rec.id });
      if (!res.ok) { d.s.silent = false; notify("warn", why(res)); return goHome(); }
      notify("info", F("BUXA.Loot.ToWorld", { item: res.quantity > 1 ? `${res.name} ×${res.quantity}` : res.name }));
      stop();
      await d.carry.vanish();
      return undefined;
    }
    const token = onBoard(under) ? targetAt(e.clientX, e.clientY) : null;
    // Released on a token that can't take it: say why (the chip already did) and slide back.
    if (token && !(d.verdict ?? verdictFor(d.rec, token)).ok) {
      const v = d.verdict ?? verdictFor(d.rec, token);
      notify("warn", v.reason === "too-far" ? L("BUXA.Loot.Why.too-far") : v.reason === "looting-off" ? L("BUXA.Loot.Why.looting-off") : L("BUXA.Loot.Why.not-allowed"));
      return goHome();
    }
    if (token) {
      const s = d.s;
      const actor = token.actor;
      stop()?.carry.remove();
      s.silent = true; // the map copy is already flying into the token; no second "collected" animation
      const [res] = await Promise.all([
        loot.pickup({ sceneId: d.sceneId, actorUuid: actor.uuid, recordId: d.rec.id, expectQuantity: d.rec.quantity }),
        intoToken(s, token)
      ]);
      if (!res.ok) {
        notify("warn", why(res));
        s.silent = false;
        if (!s.box.destroyed) { s.art.alpha = 1; s.shadow.alpha = 1; await settle(s, d.start); }
        return undefined;
      }
      pulse(token, colorOf(d.rec.rarity));
      pickupNotice({ actor, token, name: res.name, quantity: res.quantity, rarity: d.rec.rarity, img: picOf(d.rec) });
      return undefined;
    }
    if (onBoard(under)) {
      if (!env.game.user.isGM) { notify("warn", L("BUXA.Loot.Why.move-gm")); return goHome(); }
      const s = d.s;
      const to = { x: d.pos.x, y: d.pos.y };
      stop()?.carry.remove();
      await settle(s, to);
      const res = await loot.move({ sceneId: d.sceneId, recordId: d.rec.id, point: { x: to.x + d.rec.size / 2, y: to.y + d.rec.size / 2 } });
      if (!res.ok) {
        notify("warn", why(res));
        if (!s.box.destroyed) await settle(s, d.start);
      }
      return undefined;
    }
    return goHome();
  }

  /**
   * Owner 2026-12-13: a player's drop that failed (or whose answer from the GM never came) left the item hanging as a
   * ghost and every later drag refused until a reload. Any error, or no end after 15 s, puts the item back and frees
   * the drag.
   */
  async function safeDrop(e) {
    const d = drag;
    let timer = 0;
    const late = new Promise((resolve) => { timer = (env.setTimeout ?? setTimeout)(() => resolve("late"), DROP_LIMIT_MS); });
    try {
      if ((await Promise.race([drop(e).then(() => "done"), late])) === "late") throw new Error("drop got no answer");
    } catch (error) {
      console.error("Buxa | ground item drop failed; the item goes back", error);
      if (drag === d) await goHome().catch(() => {});
      try { d?.carry?.remove?.(); } catch { /* already gone */ }
      if (d?.s?.box && !d.s.box.destroyed) { d.s.silent = false; d.s.art.alpha = 1; d.s.shadow.alpha = 1; }
    } finally {
      (env.clearTimeout ?? clearTimeout)(timer);
    }
  }

  function start() {
    share.start();
    doc.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || drag || !env.canvas?.ready || !board()?.contains(e.target)) return;
      if (env.document.body.classList.contains("bxf-gm-tool")) return; // a GM drawer tool owns the clicks
      if (env.canvas.activeLayer !== env.canvas.tokens) return;
      const rec = hit(e.clientX, e.clientY);
      if (!rec || tokenAt(e.clientX, e.clientY)) return;
      // Fixed storage is never carried; the click stays here, or the map would let go of the token that opens it.
      if (rec.pinned) { e.stopPropagation(); return; }
      if (!env.game.user.isGM && !rules().looting) return;
      // Ours: keep Foundry from starting a box selection.
      e.stopPropagation();
      press = { rec, x: e.clientX, y: e.clientY };
    }, true);
    doc.addEventListener("pointermove", (e) => {
      if (press && !drag) {
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 5) return;
        begin(e);
      }
      if (drag && !drag.busy) {
        drag.ptr = { x: e.clientX, y: e.clientY };
        drag.under = doc.elementFromPoint(e.clientX, e.clientY);
        drag.onBoard = onBoard(drag.under);
        lightPort(drag.under);
      }
    }, true);
    // The button let go outside the window (no pointerup ever comes): the item goes back.
    env.addEventListener?.("blur", () => { press = null; if (drag && !drag.busy) goHome(); });
    doc.addEventListener("pointerup", (e) => {
      press = null;
      if (drag && e.button === 0) { e.stopPropagation(); safeDrop(e); }
    }, true);
    doc.addEventListener("keydown", (e) => {
      if (drag && !drag.busy && e.key === "Escape") { e.stopPropagation(); e.preventDefault(); goHome(); }
    }, true);
  }

  return { start, active: () => Boolean(drag) };
}
