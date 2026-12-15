import { notices } from "../base/notices.mjs";

/**
 * Drag a roll's total onto a creature (board 55 B, owner 2026-11-14; GM only). The number follows the pointer.
 * Over a token on the map (or a row of the combat pane) the creature gets red corners and "−17 damage · Name";
 * letting go there deals the damage; with Shift held it heals instead (green). Anywhere else, or Escape: nothing. Damage goes through dnd5e's applyDamage (negative = healing),
 * so temp HP and Buxa's damage reduction apply and the numbers over the token show.
 * deps: { env } → { start(event, amount, fromEl) }
 */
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

  /** noDrFor: the actor (uuid) whose DR the GM already took off in chat (board 120 A): dropped on it, DR is skipped. */
  function start(e, amount, fromEl, message = null, { noDrFor = null } = {}) {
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
    let target = null;
    let shift = false;
    let last = { x: sx, y: sy };

    // Owner 2026-12-13: no green heal slot popping up beside the creature (it showed on every damage drag). Holding
    // Shift turns the drop into a heal: the corners and the label go green.
    function paint(x, y) {
      const heal = shift && Boolean(target);
      if (!target) { mark.hidden = true; label.hidden = true; return; }
      const r = target.rect;
      Object.assign(mark.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      mark.classList.toggle("is-heal", heal);
      mark.hidden = false;
      label.innerHTML = "";
      label.append(heal ? F("BUXA.Roll.HealWho", { n: amount, name: target.name }) : F("BUXA.Roll.DamageWho", { n: amount, name: target.name }));
      if (!heal) { const hint = doc.createElement("small"); hint.textContent = L("BUXA.Roll.ShiftHeals"); label.append(hint); }
      label.classList.toggle("is-heal", heal);
      Object.assign(label.style, { left: `${r.left + r.width / 2}px`, top: `${r.top - 8}px` });
      label.hidden = false;
    }
    function move(ev) {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
      if (!moved) { moved = true; doc.body.append(ghost, mark, label); fromEl?.classList.add("is-dragging"); }
      ghost.style.left = `${ev.clientX}px`;
      ghost.style.top = `${ev.clientY}px`;
      last = { x: ev.clientX, y: ev.clientY };
      shift = ev.shiftKey === true;
      target = targetAt(ev.clientX, ev.clientY);
      paint(ev.clientX, ev.clientY);
    }
    function stop() {
      doc.removeEventListener("pointermove", move, true);
      doc.removeEventListener("keyup", keys, true);
      doc.removeEventListener("pointerup", up, true);
      doc.removeEventListener("keydown", keys, true);
      doc.removeEventListener("pointercancel", stop, true);
      env.removeEventListener?.("blur", stop);
      for (const el of [ghost, mark, label]) el.remove();
      fromEl?.classList.remove("is-dragging");
      active = null;
    }
    async function up(ev) {
      const heal = ev.shiftKey === true;
      const who = targetAt(ev.clientX, ev.clientY);
      const wasDrag = moved;
      stop();
      if (!wasDrag || !who) return;
      // The click that ends a drag does not open the dice details.
      const eat = (c) => { c.stopPropagation(); c.preventDefault(); };
      doc.addEventListener("click", eat, { capture: true, once: true });
      env.setTimeout(() => doc.removeEventListener("click", eat, { capture: true }), 0);
      try {
        // The card goes along so dnd5e hooks (Buxa damage dealt %) know who dealt it.
        const opts = message ? { originatingMessage: message } : {};
        if (noDrFor && who.actor.uuid === noDrFor) opts.bxfNoDr = true;
        const hp = () => { const h = hpOf(who.actor); return (h?.value ?? 0) + (h?.temp ?? 0); };
        const before = hp();
        await who.actor.applyDamage(heal ? -amount : amount, opts);
        // Owner 2026-12-13: damage that DR took all of used to look like nothing happened.
        if (!heal && hp() === before) notices.info(F("BUXA.Roll.Blocked", { name: who.name }));
      } catch (err) {
        console.error(err);
        notices.warn(L("BUXA.Roll.Failed"));
      }
    }
    function keys(ev) {
      if (ev.key === "Escape" && ev.type === "keydown") { ev.preventDefault(); ev.stopPropagation(); return stop(); }
      if (ev.key === "Shift" && moved) { shift = ev.type === "keydown"; paint(last.x, last.y); }
    }
    doc.addEventListener("pointermove", move, true);
    doc.addEventListener("pointerup", up, true);
    doc.addEventListener("keydown", keys, true);
    doc.addEventListener("keyup", keys, true);
    // A lost pointerup (touch cancelled, window switched) ends the drag like letting go nowhere.
    doc.addEventListener("pointercancel", stop, true);
    env.addEventListener?.("blur", stop);
    active = { stop };
  }

  return { start };
}
