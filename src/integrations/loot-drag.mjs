/**
 * Dragging ground items (owner feedback M4; spec scene-items R20, R40). Left-press an item on the map
 * (Token controls active, no token on top) and drag: the item itself lifts and follows the pointer on the map,
 * tilting with its speed (no box, no copy). Over a window (a character sheet, the Items sidebar) it becomes just
 * its icon, following the pointer. Release:
 * - on a token: it goes into that character's inventory, flying into the token (GM: any token with a character;
 *   players: their own characters, pick-up distance); the token under the pointer is ringed while dragging;
 * - on the map: it stays there (GM; players see it slide back);
 * - on a character sheet: picked up into the cell under the pointer (players: own characters, pick-up distance);
 * - on the Items sidebar: becomes a world item and leaves the map (needs permission to create items, GM by default);
 * - anywhere else, or Escape: it slides back.
 *
 * deps: { env, loot, reduced(), hit(clientX, clientY) → record, spriteOf(id) → { box, art, shadow, fit, rec }, rules(), notify, L, F, colorOf(rarity) }
 */
export function createLootDrag({ env, loot, reduced, hit, spriteOf, rules, notify, L, F, colorOf }) {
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
      angle: 0, lift: 0, onBoard: true, icon: null, iconPos: null, raf: 0, busy: false
    };
    tick();
  }

  function makeIcon(d) {
    const size = Math.max(40, Math.min(72, d.rec.size * env.canvas.stage.scale.x * 0.8));
    const img = doc.createElement("img");
    img.className = "bxf bxf-loot-icon";
    img.src = d.rec.img;
    img.alt = "";
    img.style.width = `${size}px`;
    img.style.height = `${size}px`;
    doc.body.append(img);
    d.icon = img;
    d.iconSize = size;
    d.iconPos = { x: d.ptr.x - size / 2, y: d.ptr.y - size / 2 };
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
    if (d.onBoard) {
      const p = toCanvas(d.ptr.x, d.ptr.y);
      d.pos.x += (p.x - d.grab.x - d.pos.x) * follow;
      d.pos.y += (p.y - d.grab.y - d.pos.y) * follow;
      d.lift += ((still ? 0 : 1) - d.lift) * 0.25;
      s.box.position.set(d.pos.x, d.pos.y);
      s.box.alpha = 1;
      pose(s, d.lift, d.angle);
      if (d.icon) d.icon.style.opacity = "0";
      ringOn(d, receiverAt(d.ptr.x, d.ptr.y));
    } else {
      ringOn(d, null);
      if (!d.icon) makeIcon(d);
      d.iconPos.x += (d.ptr.x - d.iconSize / 2 - d.iconPos.x) * follow;
      d.iconPos.y += (d.ptr.y - d.iconSize / 2 - d.iconPos.y) * follow;
      d.icon.style.opacity = "1";
      d.icon.style.transform = `translate(${d.iconPos.x}px, ${d.iconPos.y}px) rotate(${d.angle}deg)`;
      // The map item waits, faint, where it was picked up.
      s.box.position.set(d.start.x, d.start.y);
      s.box.alpha = 0.3;
      pose(s, 0, 0);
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
      const from = { x: s.box.x, y: s.box.y };
      const angle0 = (s.art.rotation * 180) / Math.PI;
      const ms = reduced() ? 1 : 260;
      const t0 = performance.now();
      const ticker = env.canvas.app.ticker;
      const fn = () => {
        const t = Math.min(1, (performance.now() - t0) / ms);
        const e = 1 - (1 - t) ** 3;
        if (!s.box.destroyed) {
          s.box.position.set(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e);
          s.box.alpha = 1;
          pose(s, 1 - e, angle0 * (1 - e));
          const squash = t > 0.6 ? Math.sin(((t - 0.6) / 0.4) * Math.PI) * 0.08 : 0;
          s.art.scale.set(s.fit * (1 + squash), s.fit * (1 - squash));
        }
        if (t >= 1) { ticker.remove(fn); resolve(); }
      };
      ticker.add(fn);
    });
  }

  async function flyIcon(x, y, { opacity = 1, size = null } = {}) {
    const d = drag;
    if (!d.icon) return;
    const scale = size ? size / d.iconSize : 1;
    await d.icon.animate([{ transform: d.icon.style.transform, opacity: 1 }, { transform: `translate(${x}px, ${y}px) rotate(0deg) scale(${scale})`, opacity }],
      { duration: reduced() ? 60 : 220, easing: "cubic-bezier(.2,.9,.25,1)", fill: "forwards" }).finished.catch(() => {});
  }

  function stop() {
    const d = drag;
    drag = null;
    if (!d) return null;
    cancelAnimationFrame(d.raf);
    ringOn(d, null);
    return d;
  }

  async function goHome() {
    const d = stop();
    if (!d) return;
    d.icon?.remove();
    await settle(d.s, d.start);
  }

  /** The Buxa character sheet (and inventory cell) under a client point, if any. */
  function sheetAt(under, clientX, clientY) {
    const el = under?.closest?.(".bxf-player-sheet");
    const app = el && env.foundry.applications.instances.get(el.id);
    if (!app?.actor) return null;
    const grid = el.querySelector("[data-bxf-grid]");
    let prefer = null;
    if (grid) {
      const r = grid.getBoundingClientRect();
      const c = Number(grid.dataset.cell) || 52;
      if (clientX >= r.left && clientY >= r.top && clientX < r.right && clientY < r.bottom) {
        prefer = { x: Math.floor((clientX - r.left) / c), y: Math.floor((clientY - r.top) / c) };
      }
    }
    return { app, el, prefer };
  }

  const why = (res) => L(`BUXA.Loot.Why.${res.reason}`) || res.reason;

  async function drop(e) {
    const d = drag;
    if (d.busy) return;
    d.busy = true;
    const under = doc.elementFromPoint(e.clientX, e.clientY);
    const sheet = sheetAt(under, e.clientX, e.clientY);
    if (sheet) {
      if (!sheet.app.actor.isOwner) { notify("warn", L("BUXA.Loot.Why.not-allowed")); return goHome(); }
      const res = await loot.pickup({ sceneId: env.canvas.scene.id, actorUuid: sheet.app.actor.uuid, recordId: d.rec.id, expectQuantity: d.rec.quantity, prefer: sheet.prefer });
      if (!res.ok) { notify("warn", why(res)); return goHome(); }
      notify("info", F("BUXA.Loot.Added", { item: res.quantity > 1 ? `${res.name} ×${res.quantity}` : res.name, actor: res.actorName }));
      let tile = null;
      for (let i = 0; i < 45 && !tile; i++) {
        tile = sheet.el.querySelector(`.bxf-inv__grid [data-item-id="${res.itemId}"]`);
        if (!tile) await new Promise((r) => requestAnimationFrame(r));
      }
      if (tile) {
        const r = tile.getBoundingClientRect();
        const size = Math.min(r.width, r.height) - 10;
        tile.style.visibility = "hidden";
        await flyIcon(r.left + (r.width - size) / 2, r.top + (r.height - size) / 2, { size });
        tile.style.visibility = "";
      } else await flyIcon(d.iconPos.x, d.iconPos.y + 16, { opacity: 0 });
      stop()?.icon?.remove();
      return undefined;
    }
    if (sidebarAt(under)) {
      const res = await loot.toWorld({ sceneId: env.canvas.scene.id, recordId: d.rec.id });
      if (!res.ok) { notify("warn", why(res)); return goHome(); }
      notify("info", F("BUXA.Loot.ToWorld", { item: res.quantity > 1 ? `${res.name} ×${res.quantity}` : res.name }));
      await flyIcon(d.iconPos.x, d.iconPos.y + 16, { opacity: 0, size: d.iconSize * 0.6 });
      stop()?.icon?.remove();
      return undefined;
    }
    const token = onBoard(under) ? receiverAt(e.clientX, e.clientY) : null;
    if (token) {
      const s = d.s;
      const actor = token.actor;
      stop()?.icon?.remove();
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
      notify("info", F("BUXA.Loot.Added", { item: res.quantity > 1 ? `${res.name} ×${res.quantity}` : res.name, actor: res.actorName }));
      return undefined;
    }
    if (onBoard(under)) {
      if (!env.game.user.isGM) { notify("warn", L("BUXA.Loot.Why.move-gm")); return goHome(); }
      const s = d.s;
      const to = { x: d.pos.x, y: d.pos.y };
      stop()?.icon?.remove();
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
        drag.onBoard = onBoard(doc.elementFromPoint(e.clientX, e.clientY));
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
