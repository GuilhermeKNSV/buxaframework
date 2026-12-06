import { notices } from "../base/notices.mjs";

/**
 * Drag a roll's total onto a creature (board 55 B, owner 2026-11-14; GM only). The number follows the pointer.
 * Over a token on the map (or a row of the combat pane) the creature gets red corners and "−17 damage · Name";
 * letting go there deals the damage. Holding still over it for HOLD_MS shows a green slot beside it; letting go in the
 * slot heals instead. Anywhere else, or Escape: nothing. Damage goes through dnd5e's applyDamage (negative = healing),
 * so temp HP and Buxa's damage reduction apply and the numbers over the token show.
 * deps: { env } → { start(event, amount, fromEl) }
 */
export const HOLD_MS = 500;

export function createRollDrag({ env }) {
  const doc = env.document;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  let active = null;

  const hpOf = (actor) => actor?.system?.attributes?.hp;

  /** The creature under the pointer: a row of the combat pane, else the top token on the map. → { actor, name, rect } | null */
  function targetAt(x, y) {
    const el = doc.elementFromPoint(x, y);
    const row = el?.closest?.(".bxf-cp [data-cid]");
    if (row) {
      const c = env.game.combat?.combatants?.get(row.dataset.cid) ?? env.game.combats?.contents.flatMap((cb) => cb.combatants.contents).find((cb) => cb.id === row.dataset.cid);
      if (c?.actor && hpOf(c.actor)) return { key: `c:${c.id}`, actor: c.actor, name: c.name, rect: row.getBoundingClientRect() };
    }
    const board = doc.getElementById("board");
    if (!board || !(el === board || board.contains(el)) || !env.canvas?.ready) return null;
    const p = env.canvas.canvasCoordinatesFromClient({ x, y });
    const tokens = [...(env.canvas.tokens?.placeables ?? [])].reverse();
    const t = tokens.find((tk) => tk.visible && hpOf(tk.actor) && p.x >= tk.x && p.x <= tk.x + tk.w && p.y >= tk.y && p.y <= tk.y + tk.h);
    if (!t) return null;
    const a = env.canvas.clientCoordinatesFromCanvas({ x: t.x, y: t.y });
    const b = env.canvas.clientCoordinatesFromCanvas({ x: t.x + t.w, y: t.y + t.h });
    return { key: `t:${t.id}`, actor: t.actor, name: t.document?.name ?? t.name, rect: { left: a.x, top: a.y, right: b.x, bottom: b.y, width: b.x - a.x, height: b.y - a.y } };
  }

  function start(e, amount, fromEl, message = null) {
    if (active || !env.game.user.isGM || !Number.isFinite(amount) || amount <= 0) return;
    e.preventDefault();
    const sx = e.clientX;
    const sy = e.clientY;
    let moved = false;
    const ghost = doc.createElement("div");
    ghost.className = "bxf bxf-roll-ghost";
    ghost.textContent = String(amount);
    const mark = doc.createElement("div");
    mark.className = "bxf bxf-roll-mark";
    mark.hidden = true;
    const label = doc.createElement("div");
    label.className = "bxf bxf-roll-label";
    label.hidden = true;
    const slot = doc.createElement("div");
    slot.className = "bxf bxf-roll-heal";
    slot.innerHTML = `<b>+${amount}</b><span>${L("BUXA.Roll.Heal")}</span>`;
    slot.hidden = true;
    let target = null;
    let healRect = null;
    let holdTimer = 0;
    let still = { x: sx, y: sy };

    const inHeal = (x, y) => healRect && x >= healRect.left && x <= healRect.right && y >= healRect.top && y <= healRect.bottom;
    // Owner 2026-11-14: on the way from the creature to its green slot nothing changes (the slot used to vanish as
    // soon as the pointer left the token). The area covers both and the gap, with a margin.
    const ZONE = 28;
    const inZone = (x, y) => {
      if (!healRect || !target) return false;
      const r = target.rect;
      return x >= Math.min(r.left, healRect.left) - ZONE && x <= Math.max(r.right, healRect.right) + ZONE
        && y >= Math.min(r.top, healRect.top) - ZONE && y <= Math.max(r.bottom, healRect.bottom) + ZONE;
    };
    function showHeal() {
      if (!target) return;
      const r = target.rect;
      const size = Math.max(56, Math.min(r.width, r.height));
      const room = env.innerWidth - r.right;
      const left = room > size + 16 ? r.right + 10 : r.left - size - 10;
      healRect = { left, top: r.top + (r.height - size) / 2, right: left + size, bottom: r.top + (r.height - size) / 2 + size };
      Object.assign(slot.style, { left: `${healRect.left}px`, top: `${healRect.top}px`, width: `${size}px`, height: `${size}px` });
      slot.hidden = false;
    }
    function paint(x, y) {
      const heal = inHeal(x, y);
      // In the gap between the creature and the slot: nothing would happen if let go there.
      const between = inZone(x, y) && !heal && targetAt(x, y)?.key !== target?.key;
      ghost.classList.toggle("is-idle", between);
      slot.classList.toggle("is-on", heal);
      if (!target) { mark.hidden = true; label.hidden = true; return; }
      const r = target.rect;
      Object.assign(mark.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      mark.classList.toggle("is-heal", heal);
      mark.hidden = false;
      label.textContent = heal ? F("BUXA.Roll.HealWho", { n: amount, name: target.name }) : F("BUXA.Roll.DamageWho", { n: amount, name: target.name });
      label.classList.toggle("is-heal", heal);
      Object.assign(label.style, { left: `${r.left + r.width / 2}px`, top: `${r.top - 8}px` });
      label.hidden = false;
    }
    function move(ev) {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
      if (!moved) { moved = true; doc.body.append(ghost, mark, label, slot); fromEl?.classList.add("is-dragging"); }
      ghost.style.left = `${ev.clientX}px`;
      ghost.style.top = `${ev.clientY}px`;
      // Inside the green slot, or between it and the creature, the creature stays the target.
      if (!inZone(ev.clientX, ev.clientY)) {
        const next = targetAt(ev.clientX, ev.clientY);
        if (next?.key !== target?.key) { target = next; healRect = null; slot.hidden = true; }
        else if (next) target = next;
        if (Math.hypot(ev.clientX - still.x, ev.clientY - still.y) > 6) {
          still = { x: ev.clientX, y: ev.clientY };
          env.clearTimeout(holdTimer);
          if (target && !healRect) holdTimer = env.setTimeout(() => { showHeal(); paint(still.x, still.y); }, HOLD_MS);
        }
      }
      paint(ev.clientX, ev.clientY);
    }
    function stop() {
      env.clearTimeout(holdTimer);
      doc.removeEventListener("pointermove", move, true);
      doc.removeEventListener("pointerup", up, true);
      doc.removeEventListener("keydown", keys, true);
      doc.removeEventListener("pointercancel", stop, true);
      env.removeEventListener?.("blur", stop);
      for (const el of [ghost, mark, label, slot]) el.remove();
      fromEl?.classList.remove("is-dragging");
      active = null;
    }
    async function up(ev) {
      const heal = inHeal(ev.clientX, ev.clientY);
      // Damage only when let go on the creature itself (not in the gap on the way to the slot).
      const who = heal ? target : (targetAt(ev.clientX, ev.clientY)?.key === target?.key ? target : null);
      const wasDrag = moved;
      stop();
      if (!wasDrag || !who) return;
      // The click that ends a drag does not open the dice details.
      const eat = (c) => { c.stopPropagation(); c.preventDefault(); };
      doc.addEventListener("click", eat, { capture: true, once: true });
      env.setTimeout(() => doc.removeEventListener("click", eat, { capture: true }), 0);
      try {
        // The card goes along so dnd5e hooks (Buxa damage dealt %) know who dealt it.
        await who.actor.applyDamage(heal ? -amount : amount, message ? { originatingMessage: message } : {});
      } catch (err) {
        console.error(err);
        notices.warn(L("BUXA.Roll.Failed"));
      }
    }
    function keys(ev) { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); stop(); } }
    doc.addEventListener("pointermove", move, true);
    doc.addEventListener("pointerup", up, true);
    doc.addEventListener("keydown", keys, true);
    // A lost pointerup (touch cancelled, window switched) ends the drag like letting go nowhere.
    doc.addEventListener("pointercancel", stop, true);
    env.addEventListener?.("blur", stop);
    active = { stop };
  }

  return { start };
}
