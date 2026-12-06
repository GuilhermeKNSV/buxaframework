import { applyHold, liveHold, firstClaim, HOLD_TTL, MOVE_EVERY } from "../core/loot/holds.mjs";

/**
 * Shared drag of ground items (owner 2026-11-14). While a player drags an item, everyone on the scene sees it lifted
 * and following that player's pointer with their name; nobody else can grab it until it is let go. Messages go over
 * the module's socket channel to the other clients (V14: the socket relays to the others only), never saved. If two
 * grab at once, the earlier claim wins and the other drag ends. The GM's pickup check still decides the pickup.
 *
 * deps: { env, channel, spriteOf(recordId) → { box, rec } | null, onLost(recordId, name) }
 * → { start(), hold(rec) → { ok } | { ok: false, name }, move(rec, x, y, onBoard), release(rec) }
 */
export function createLootShare({ env, channel, spriteOf, onLost = () => {} }) {
  let holds = new Map();
  const mine = new Map();
  const tags = new Map();
  let lastMove = 0;
  let raf = 0;
  const me = () => env.game.user;
  const sceneId = () => env.canvas?.scene?.id ?? null;
  const myName = () => me().character?.name ?? me().name ?? "";
  const myColor = () => me().color?.css ?? String(me().color ?? "");
  const send = (op, rec, extra = {}) => env.game.socket?.emit?.(channel, { kind: "loot-hold", op, sceneId: sceneId(), recordId: rec.id, name: myName(), color: myColor(), ...extra });

  function hold(rec) {
    const h = liveHold(holds, rec.id, Date.now());
    if (h && h.userId !== me().id) return { ok: false, name: h.name };
    const at = Date.now();
    mine.set(rec.id, { userId: me().id, at });
    send("hold", rec, { at, x: rec.x, y: rec.y, onBoard: true });
    return { ok: true };
  }

  function move(rec, x, y, onBoard) {
    const now = Date.now();
    if (now - lastMove < MOVE_EVERY) return;
    lastMove = now;
    send("move", rec, { at: mine.get(rec.id)?.at, x, y, onBoard });
  }

  function release(rec) {
    if (!mine.delete(rec.id)) return;
    send("release", rec);
  }

  function onMessage(msg, userId) {
    if (msg?.kind !== "loot-hold" || msg.sceneId !== sceneId() || userId === me().id) return;
    const before = liveHold(holds, msg.recordId, Date.now());
    holds = applyHold(holds, msg, userId, Date.now());
    const now = liveHold(holds, msg.recordId, Date.now());
    // Someone else grabbed what I am holding first: my drag ends.
    const my = mine.get(msg.recordId);
    if (my && msg.op === "hold" && firstClaim(my, { userId, at: msg.at }).userId !== my.userId) {
      mine.delete(msg.recordId);
      onLost(msg.recordId, now?.name ?? msg.name ?? "");
    }
    // Let go without a pickup: back home a moment later (a move or pickup on the scene may land first).
    if (before && !now) env.setTimeout?.(() => { if (!liveHold(holds, msg.recordId, Date.now())) homeOf(msg.recordId); }, 1500);
    if (!raf) raf = env.requestAnimationFrame(frame);
  }

  /** Every frame while someone else holds something: their item follows them, with their name over it. */
  function frame() {
    raf = 0;
    const t = Date.now();
    let any = false;
    for (const [id, h] of holds) {
      const s = spriteOf(id);
      if (!liveHold(holds, id, t) || !s || s.box.destroyed) {
        holds.delete(id);
        homeOf(id);
        continue;
      }
      any = true;
      s.box.visible = h.onBoard;
      if (h.onBoard && h.x !== null) {
        s.box.position.set(s.box.x + (h.x - s.box.x) * 0.35, s.box.y + (h.y - s.box.y) * 0.35);
        s.box.alpha = 0.9;
      }
      tagOf(id, h, s);
    }
    if (any) raf = env.requestAnimationFrame(frame);
  }

  function tagOf(id, h, s) {
    let el = tags.get(id);
    if (!el) {
      el = env.document.createElement("div");
      el.className = "bxf bxf-loot-held";
      env.document.body.append(el);
      tags.set(id, el);
    }
    el.textContent = h.name;
    el.style.setProperty("--u", h.color || "var(--bxf-accent)");
    el.hidden = !h.onBoard;
    const p = env.canvas.clientCoordinatesFromCanvas({ x: s.box.x + s.rec.size / 2, y: s.box.y });
    el.style.left = `${Math.round(p.x)}px`;
    el.style.top = `${Math.round(p.y - 6)}px`;
  }

  /** The hold ended without a pickup: the item goes back where it lies and the name goes. */
  function homeOf(id) {
    tags.get(id)?.remove();
    tags.delete(id);
    const s = spriteOf(id);
    if (!s || s.box.destroyed) return;
    s.box.visible = true;
    // An invisible item goes back to how it rests (grey and faint for the GM, not drawn for players), not fully shown.
    s.box.alpha = s.rec.invisible ? (me().isGM ? 0.45 : 0) : 1;
    s.box.position.set(s.rec.x, s.rec.y);
  }

  function start() {
    env.game.socket?.on?.(channel, onMessage);
    // Leaving the scene: nothing held there is shown any more.
    env.Hooks?.on?.("canvasTearDown", () => { for (const id of [...tags.keys()]) homeOf(id); holds = new Map(); mine.clear(); });
  }

  return { start, hold, move, release, heldBy: (id) => liveHold(holds, id, Date.now()), ttl: HOLD_TTL };
}
