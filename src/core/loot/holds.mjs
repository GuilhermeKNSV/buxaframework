/**
 * Shared drag of ground items (owner 2026-11-14). Pure. Who is holding which item, from the messages clients send each
 * other while dragging (never saved: the GM's pickup check stays the real guard against taking an item twice).
 * message = { kind: "loot-hold", op: "hold" | "move" | "release", sceneId, recordId, at, x, y, onBoard, name, color }
 * hold    = { userId, name, color, at, x, y, onBoard, seen }  (seen: when the last message arrived)
 * A hold not heard from for HOLD_TTL ms is over (the holder left or lost the connection).
 */
export const HOLD_TTL = 3000;
export const MOVE_EVERY = 66;

const isNum = (n) => typeof n === "number" && Number.isFinite(n);

/** Two claims on one item: the earlier one wins; a tie goes to the lower user id. */
export function firstClaim(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (a.at !== b.at) return a.at < b.at ? a : b;
  return String(a.userId) <= String(b.userId) ? a : b;
}

/** holds (Map recordId → hold) after one message from userId, received at `now`. Unknown messages change nothing. */
export function applyHold(holds, msg, userId, now) {
  const next = new Map(holds);
  if (msg?.kind !== "loot-hold" || typeof msg.recordId !== "string" || !userId) return next;
  const cur = next.get(msg.recordId);
  if (msg.op === "release") {
    if (cur?.userId === userId) next.delete(msg.recordId);
    return next;
  }
  if (msg.op !== "hold" && msg.op !== "move") return next;
  const claim = {
    userId, name: String(msg.name ?? "").slice(0, 60), color: typeof msg.color === "string" ? msg.color : "",
    at: isNum(msg.at) ? msg.at : now, x: isNum(msg.x) ? msg.x : cur?.x ?? null, y: isNum(msg.y) ? msg.y : cur?.y ?? null,
    onBoard: msg.onBoard !== false, seen: now
  };
  // A move from someone who is not the holder (a lost race) changes nothing.
  if (cur && cur.userId !== userId && now - cur.seen <= HOLD_TTL) {
    if (msg.op === "move" || firstClaim(cur, claim) === cur) return next;
  }
  if (cur && cur.userId === userId) claim.at = cur.at;
  next.set(msg.recordId, claim);
  return next;
}

/** The live hold on an item (null when free or when its holder went quiet). */
export function liveHold(holds, recordId, now) {
  const h = holds.get(recordId);
  return h && now - h.seen <= HOLD_TTL ? h : null;
}
