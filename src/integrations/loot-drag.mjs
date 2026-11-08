/**
 * Dragging ground items (owner feedback M4; spec scene-items R20, R40). Left-press an item on the map
 * (Token controls active, no token on top) and drag: the item lifts off the map as the same tilting ghost
 * used by the inventory. Release over a character sheet's inventory to pick it up there (players: their own
 * characters, within pick-up distance; checked by the GM's client). Release on the map to move it (GM only).
 * Anything else, or Escape, flies it back. The item on the map stays faint while it is lifted.
 *
 * deps: { env, loot, reduced(), hit(clientX, clientY) → record, spriteOf(id), rules(), notify, L, F, afterPickup(res) }
 */
export function createLootDrag({ env, loot, reduced, hit, spriteOf, rules, notify, L, F }) {
  const doc = env.document;
  let press = null;
  let drag = null;

  const board = () => doc.getElementById("board");

  /** A visible token under the point wins: dragging there is Foundry's token drag. */
  function tokenAt(clientX, clientY) {
    const p = env.canvas.canvasCoordinatesFromClient({ x: clientX, y: clientY });
    return (env.canvas.tokens?.placeables ?? []).some((t) => t.visible && t.bounds?.contains?.(p.x, p.y));
  }

  function begin(e) {
    const { rec } = press;
    const s = spriteOf(rec.id);
    if (!s) { press = null; return; }
    const scale = env.canvas.stage.scale.x;
    const size = Math.max(36, rec.size * scale * 0.8);
    const ghost = doc.createElement("div");
    ghost.className = "bxf bxf-inv-ghost bxf-inv-ghost--loot";
    ghost.style.setProperty("--c", `var(--bxf-rarity-${rec.rarity})`);
    ghost.style.width = `${size}px`;
    ghost.style.height = `${size}px`;
    ghost.style.transformOrigin = "50% 50%";
    const img = doc.createElement("img");
    img.src = rec.img;
    img.alt = "";
    img.style.width = `${size - 8}px`;
    img.style.height = `${size - 8}px`;
    ghost.append(img);
    doc.body.append(ghost);
    s.box.alpha = 0.3;
    const home = env.canvas.clientCoordinatesFromCanvas({ x: rec.x + rec.size / 2, y: rec.y + rec.size / 2 });
    const start = { x: home.x - size / 2, y: home.y - size / 2 };
    drag = { rec, s, ghost, size, home: start, pos: { ...start }, ptr: { x: e.clientX, y: e.clientY }, last: { x: e.clientX, y: e.clientY }, angle: 0, scale: 1, raf: 0, busy: false };
    tick();
  }

  function tick() {
    const d = drag;
    if (!d) return;
    const still = reduced();
    d.pos.x += (d.ptr.x - d.size / 2 - d.pos.x) * (still ? 1 : 0.3);
    d.pos.y += (d.ptr.y - d.size / 2 - d.pos.y) * (still ? 1 : 0.3);
    const vx = d.ptr.x - d.last.x;
    d.last = { ...d.ptr };
    d.angle += ((still ? 0 : Math.max(-20, Math.min(20, vx * 1.6))) - d.angle) * 0.18;
    d.scale += ((still ? 1 : 1.1) - d.scale) * 0.3;
    d.ghost.style.transform = `translate(${d.pos.x}px, ${d.pos.y}px) rotate(${d.angle}deg) scale(${d.scale})`;
    d.raf = requestAnimationFrame(tick);
  }

  async function fly(x, y, { opacity = 1, scale = 1, ms = 220 } = {}) {
    const d = drag;
    cancelAnimationFrame(d.raf);
    await d.ghost.animate([{ transform: d.ghost.style.transform, opacity: 1 }, { transform: `translate(${x}px, ${y}px) rotate(0deg) scale(${scale})`, opacity }],
      { duration: reduced() ? 60 : ms, easing: "cubic-bezier(.2,.9,.25,1)", fill: "forwards" }).finished.catch(() => {});
  }

  function finish() {
    const d = drag;
    drag = null;
    if (!d) return;
    cancelAnimationFrame(d.raf);
    d.ghost.remove();
    if (!d.s.box.destroyed) d.s.box.alpha = 1;
  }

  async function goHome() {
    if (!drag) return;
    drag.busy = true;
    await fly(drag.home.x, drag.home.y);
    finish();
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

  async function drop(e) {
    const d = drag;
    if (d.busy) return;
    d.busy = true;
    const under = doc.elementFromPoint(e.clientX, e.clientY);
    const sheet = sheetAt(under, e.clientX, e.clientY);
    if (sheet) {
      if (!sheet.app.actor.isOwner) { notify("warn", L("BUXA.Loot.Why.not-allowed")); return goHome(); }
      const res = await loot.pickup({ sceneId: env.canvas.scene.id, actorUuid: sheet.app.actor.uuid, recordId: d.rec.id, expectQuantity: d.rec.quantity, prefer: sheet.prefer });
      if (!res.ok) { notify("warn", L(`BUXA.Loot.Why.${res.reason}`) || res.reason); return goHome(); }
      notify("info", F("BUXA.Loot.Added", { item: res.quantity > 1 ? `${res.name} ×${res.quantity}` : res.name, actor: res.actorName }));
      // Fly into the new tile once the sheet has redrawn; else shrink into the sheet.
      let tile = null;
      for (let i = 0; i < 45 && !tile; i++) {
        tile = sheet.el.querySelector(`.bxf-inv__grid [data-item-id="${res.itemId}"]`);
        if (!tile) await new Promise((r) => requestAnimationFrame(r));
      }
      if (tile) {
        const r = tile.getBoundingClientRect();
        tile.style.visibility = "hidden";
        await fly(r.left + r.width / 2 - d.size / 2, r.top + r.height / 2 - d.size / 2, { scale: Math.min(r.width, r.height) / d.size });
        tile.style.visibility = "";
      } else await fly(d.pos.x, d.pos.y + 20, { opacity: 0, scale: 0.6 });
      return finish();
    }
    if (under && (under === board() || board()?.contains(under))) {
      if (!env.game.user.isGM) { notify("warn", L("BUXA.Loot.Why.move-gm")); return goHome(); }
      const point = env.canvas.canvasCoordinatesFromClient({ x: e.clientX, y: e.clientY });
      const target = { x: d.pos.x, y: d.pos.y };
      await fly(target.x, target.y);
      // Show it at the new spot right away; the scene update confirms (or the sprite goes back).
      d.s.box.position.set(point.x - d.rec.size / 2, point.y - d.rec.size / 2);
      finish();
      const res = await loot.move({ sceneId: env.canvas.scene.id, recordId: d.rec.id, point });
      if (!res.ok) {
        notify("warn", L(`BUXA.Loot.Why.${res.reason}`) || res.reason);
        if (!d.s.box.destroyed) d.s.box.position.set(d.rec.x, d.rec.y);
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
      if (drag && !drag.busy) drag.ptr = { x: e.clientX, y: e.clientY };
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
