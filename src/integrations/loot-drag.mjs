import { makeCarry } from "./loot-carry.mjs";

/**
 * Dragging ground items (owner feedback M4; spec scene-items R20, R40). Left-press an item on the map
 * (Token controls active, no token on top) and drag: the item itself lifts and follows the pointer on the map,
 * tilting with its speed (no box, no copy). Off the map it is carried (loot-carry.mjs): over a character's
 * inventory grid as the inventory tile with the cells it will take, elsewhere as its icon; the map spot is empty
 * while it is carried and the item slides back in only if the drop is cancelled or fails. Release:
 * - on a token: it goes into that character's inventory, flying into the token (GM: any token with a character;
 *   players: their own characters, pick-up distance); the token under the pointer is ringed while dragging;
 * - on the map: it stays there (GM; players see it slide back);
 * - on a character sheet: picked up into the cell under the pointer (players: own characters, pick-up distance);
 * - on the Items sidebar: becomes a world item and leaves the map (needs permission to create items, GM by default);
 * - anywhere else, or Escape: it slides back.
 *
 * deps: { env, loot, inventory, reduced(), hit(clientX, clientY) → record, spriteOf(id) → { box, art, shadow, fit, rec }, rules(), notify, pickupNotice, L, F, colorOf(rarity) }
 */
export function createLootDrag({ env, loot, inventory, reduced, hit, spriteOf, rules, notify, pickupNotice, L, F, colorOf, plainDefault, equip = null, stowInto = null, onLift = null, onSettle = null }) {
  // A missing translation comes back as its key: fall back to the reason itself.
  const tr = (k, fallback) => (env.game.i18n.has?.(k) ? L(k) : fallback);
  const carryOf = makeCarry({ env, inventory, reduced, plainDefault });
  const doc = env.document;
  let press = null;
  let drag = null;

  const board = () => doc.getElementById("board");
  const onBoard = (el) => Boolean(el) && (el === board() || board()?.contains(el));
  const sidebarAt = (el) => el?.closest?.("#items, .directory.items-sidebar, [data-tab='items']") ?? null;
  const toCanvas = (x, y) => env.canvas.canvasCoordinatesFromClient({ x, y });

  /** A visible token under the point wins: dragging there is Foundry's token drag. */
  function tokenAt(clientX, clientY) {
    const p = toCanvas(clientX, clientY);
    return (env.canvas.tokens?.placeables ?? []).some((t) => t.visible && t.bounds?.contains?.(p.x, p.y));
  }

  /** The token under a client point that can receive this item (has a character the user owns), if any. */
  function receiverAt(clientX, clientY) {
    const p = toCanvas(clientX, clientY);
    const all = env.canvas.tokens?.placeables ?? [];
    for (let i = all.length - 1; i >= 0; i--) {
      const t = all[i];
      if (t.visible && t.actor?.isOwner && t.bounds?.contains?.(p.x, p.y)) return t;
    }
    return null;
  }

  /** Gold ring around the token that would receive the item (drawn in the interface group, above tokens). */
  function ringOn(d, token) {
    if (d.ringFor === token) return;
    d.ringFor = token;
    d.ring?.destroy();
    d.ring = null;
    if (!token || !env.canvas.interface) return;
    const g = new env.PIXI.Graphics();
    const c = token.center;
    const r = Math.max(token.w, token.h) / 2 + 6;
    const gold = colorOf(d.rec.rarity);
    g.lineStyle(4, gold, 0.95).drawCircle(0, 0, r);
    g.lineStyle(10, gold, 0.25).drawCircle(0, 0, r + 4);
    g.position.set(c.x, c.y);
    g.eventMode = "none";
    env.canvas.interface.addChild(g);
    d.ring = g;
  }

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

  function pulse(token, color) {
    if (!env.canvas.interface || reduced()) return;
    const g = new env.PIXI.Graphics();
    g.position.set(token.center.x, token.center.y);
    g.eventMode = "none";
    env.canvas.interface.addChild(g);
    const r0 = Math.max(token.w, token.h) / 2;
    const t0 = performance.now();
    const ticker = env.canvas.app.ticker;
    const fn = () => {
      const t = Math.min(1, (performance.now() - t0) / 520);
      g.clear().lineStyle(6 * (1 - t) + 1, color, 1 - t).drawCircle(0, 0, r0 * (0.8 + t * 0.7));
      if (t >= 1) { ticker.remove(fn); g.destroy(); }
    };
    ticker.add(fn);
  }

  function begin(e) {
    const { rec } = press;
    const s = spriteOf(rec.id);
    if (!s) { press = null; return; }
    const p = toCanvas(press.x, press.y);
    // Bring it above the other ground items while it is held.
    const parent = s.box.parent;
    parent?.removeChild(s.box);
    parent?.addChild(s.box);
    drag = {
      rec, s, start: { x: s.box.x, y: s.box.y }, grab: { x: p.x - s.box.x, y: p.y - s.box.y },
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
      ringOn(d, receiverAt(d.ptr.x, d.ptr.y));
    } else {
      ringOn(d, null);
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
    s.art.y = size / 2 - lift * size * 0.14;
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
        if (t >= 1) { ticker.remove(fn); resolve(); }
      };
      ticker.add(fn);
    });
  }

  function stop() {
    const d = drag;
    drag = null;
    if (!d) return null;
    cancelAnimationFrame(d.raf);
    ringOn(d, null);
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
      const res = await loot.pickup({ sceneId: env.canvas.scene.id, actorUuid: sheet.app.actor.uuid, recordId: d.rec.id, expectQuantity: d.rec.quantity, prefer: sheet.prefer });
      if (!res.ok) { s.silent = false; notify("warn", why(res)); return goHome(); }
      pickupNotice({ actor: sheet.app.actor, name: res.name, quantity: res.quantity, rarity: d.rec.rarity });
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
    if (sidebarAt(under)) {
      d.s.silent = true;
      const res = await loot.toWorld({ sceneId: env.canvas.scene.id, recordId: d.rec.id });
      if (!res.ok) { d.s.silent = false; notify("warn", why(res)); return goHome(); }
      notify("info", F("BUXA.Loot.ToWorld", { item: res.quantity > 1 ? `${res.name} ×${res.quantity}` : res.name }));
      stop();
      await d.carry.vanish();
      return undefined;
    }
    const token = onBoard(under) ? receiverAt(e.clientX, e.clientY) : null;
    if (token) {
      const s = d.s;
      const actor = token.actor;
      stop()?.carry.remove();
      s.silent = true; // the map copy is already flying into the token; no second "collected" animation
      const [res] = await Promise.all([
        loot.pickup({ sceneId: env.canvas.scene.id, actorUuid: actor.uuid, recordId: d.rec.id, expectQuantity: d.rec.quantity }),
        intoToken(s, token)
      ]);
      if (!res.ok) {
        notify("warn", why(res));
        s.silent = false;
        if (!s.box.destroyed) { s.art.alpha = 1; s.shadow.alpha = 1; await settle(s, d.start); }
        return undefined;
      }
      pulse(token, colorOf(d.rec.rarity));
      pickupNotice({ actor, token, name: res.name, quantity: res.quantity, rarity: d.rec.rarity });
      return undefined;
    }
    if (onBoard(under)) {
      if (!env.game.user.isGM) { notify("warn", L("BUXA.Loot.Why.move-gm")); return goHome(); }
      const s = d.s;
      const to = { x: d.pos.x, y: d.pos.y };
      stop()?.carry.remove();
      await settle(s, to);
      const res = await loot.move({ sceneId: env.canvas.scene.id, recordId: d.rec.id, point: { x: to.x + d.rec.size / 2, y: to.y + d.rec.size / 2 } });
      if (!res.ok) {
        notify("warn", why(res));
        if (!s.box.destroyed) await settle(s, d.start);
      }
      return undefined;
    }
    return goHome();
  }

  function start() {
    doc.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || drag || !env.canvas?.ready || !board()?.contains(e.target)) return;
      if (env.document.body.classList.contains("bxf-gm-tool")) return; // a GM drawer tool owns the clicks
      if (env.canvas.activeLayer !== env.canvas.tokens) return;
      const rec = hit(e.clientX, e.clientY);
      if (!rec || tokenAt(e.clientX, e.clientY)) return;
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
      }
    }, true);
    doc.addEventListener("pointerup", (e) => {
      press = null;
      if (drag && e.button === 0) { e.stopPropagation(); drop(e); }
    }, true);
    doc.addEventListener("keydown", (e) => {
      if (drag && !drag.busy && e.key === "Escape") { e.stopPropagation(); e.preventDefault(); goHome(); }
    }, true);
  }

  return { start, active: () => Boolean(drag) };
}
