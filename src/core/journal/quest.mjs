import { isPlainObject } from "../deep.mjs";
import { RARITIES } from "../rarity.mjs";

/**
 * Quest journals (board 99, owner 2026-11-29). Pure. Real player quests ("kill 10 goblins"), not item quests.
 * flag journal.quest = {
 *   img, rarity, level, giver, text,
 *   objectives: [{ id, text, kind: "tick" | "counter", need, have, hidden }],
 *   rewards: [{ id, kind: "item" | "skill" | "coins" | "unknown", uuid?, amount?, coin?, hidden }],
 *   advance: "gm" | "players" (who may tick / count objectives), acceptBy: "player" | "party",
 *   status: "open" | "accepted" | "done" | "failed", accepted: [userId], given: bool (rewards handed out)
 * }
 * Progress is shared by the table. Hidden objectives and rewards read "???" for players until revealed.
 */
export const QUEST_STATUS = Object.freeze(["open", "accepted", "done", "failed"]);
export const REWARD_KINDS = Object.freeze(["item", "skill", "coins", "unknown"]);
export const QUEST_LIMITS = Object.freeze({ objectives: 20, rewards: 12, need: 9999, text: 200, body: 4000, level: 99 });
const ID = /^[A-Za-z0-9]{1,24}$/;
const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
const int = (v, lo, hi, d) => (Number.isInteger(v) ? Math.min(hi, Math.max(lo, v)) : d);

export function readQuest(raw) {
  const q = isPlainObject(raw) ? raw : {};
  const objectives = (Array.isArray(q.objectives) ? q.objectives : []).filter((o) => isPlainObject(o) && ID.test(o.id ?? "")).slice(0, QUEST_LIMITS.objectives).map((o) => {
    const kind = o.kind === "counter" ? "counter" : "tick";
    const need = kind === "counter" ? int(o.need, 1, QUEST_LIMITS.need, 1) : 1;
    return { id: o.id, text: str(o.text, QUEST_LIMITS.text), kind, need, have: int(o.have, 0, need, 0), hidden: o.hidden === true };
  });
  const rewards = (Array.isArray(q.rewards) ? q.rewards : []).filter((r) => isPlainObject(r) && ID.test(r.id ?? "") && REWARD_KINDS.includes(r.kind)).slice(0, QUEST_LIMITS.rewards).map((r) => ({
    id: r.id, kind: r.kind, uuid: str(r.uuid, 300), amount: int(r.amount, 1, 1000000000, 1), coin: str(r.coin, 300), hidden: r.hidden === true || r.kind === "unknown"
  }));
  return {
    img: str(q.img, 500), rarity: RARITIES.includes(q.rarity) ? q.rarity : "common", level: int(q.level, 0, QUEST_LIMITS.level, 0),
    giver: str(q.giver, 80), text: str(q.text, QUEST_LIMITS.body), objectives, rewards,
    advance: q.advance === "players" ? "players" : "gm", acceptBy: q.acceptBy === "party" ? "party" : "player",
    status: QUEST_STATUS.includes(q.status) ? q.status : "open",
    accepted: Array.isArray(q.accepted) ? [...new Set(q.accepted.filter((x) => typeof x === "string"))].slice(0, 50) : [],
    given: q.given === true
  };
}

/** Whether this user has accepted (a party quest counts as accepted by everyone once anyone did). */
export const hasAccepted = (q, userId) => (q.acceptBy === "party" ? q.accepted.length > 0 : q.accepted.includes(userId));

/** A player accepts. → next quest (status becomes "accepted" with the first one). */
export function accept(q, userId) {
  if (q.status === "done" || q.status === "failed" || hasAccepted(q, userId)) return q;
  return { ...q, accepted: [...q.accepted, userId], status: "accepted" };
}

/** Tick an objective or move its counter. delta: +1 / -1 (counter) or toggle (tick). → next quest */
export function step(q, id, delta = 1) {
  return { ...q, objectives: q.objectives.map((o) => {
    if (o.id !== id) return o;
    if (o.kind === "tick") return { ...o, have: o.have ? 0 : 1 };
    return { ...o, have: Math.min(o.need, Math.max(0, o.have + delta)) };
  }) };
}

export const objectiveDone = (o) => o.have >= o.need;
export const progressOf = (q) => {
  const list = q.objectives.filter((o) => !o.hidden);
  return list.length ? list.filter(objectiveDone).length / list.length : 0;
};

/** GM edits of the quest page. op: { kind, ... } → next quest */
export function questEdit(q, op) {
  const list = op.list === "rewards" ? "rewards" : "objectives";
  switch (op.kind) {
    case "field": {
      const f = op.field;
      if (f === "level") return { ...q, level: int(Number.parseInt(op.value, 10), 0, QUEST_LIMITS.level, q.level) };
      if (f === "rarity") return RARITIES.includes(op.value) ? { ...q, rarity: op.value } : q;
      if (f === "advance" || f === "acceptBy" || f === "status") return { ...q, [f]: op.value };
      if (f === "img" || f === "giver" || f === "text") return { ...q, [f]: String(op.value ?? "") };
      return q;
    }
    case "add": {
      if (q[list].length >= QUEST_LIMITS[list]) return q;
      const item = list === "objectives" ? { id: op.id, text: "", kind: "tick", need: 1, have: 0, hidden: false } : { id: op.id, kind: "unknown", uuid: "", amount: 1, coin: "", hidden: true };
      return { ...q, [list]: [...q[list], item] };
    }
    case "set": return { ...q, [list]: q[list].map((x) => (x.id === op.id ? { ...x, ...op.patch } : x)) };
    case "remove": return { ...q, [list]: q[list].filter((x) => x.id !== op.id) };
    default: return q;
  }
}

/** What players see: hidden objectives and rewards become "???" entries (no text, no item). */
export function questView(q, isGM) {
  if (isGM) return q;
  return {
    ...q,
    objectives: q.objectives.map((o) => (o.hidden ? { id: o.id, text: "", kind: "tick", need: 1, have: 0, hidden: true } : o)),
    rewards: q.rewards.map((r) => (r.hidden ? { id: r.id, kind: "unknown", uuid: "", amount: 1, coin: "", hidden: true } : r))
  };
}

/** The rewards to hand out (known ones). → [{ kind, uuid, amount }] (coins: uuid = the coin item) */
export const rewardsToGive = (q) => q.rewards.filter((r) => r.kind !== "unknown").map((r) => ({ kind: r.kind, uuid: r.kind === "coins" ? r.coin : r.uuid, amount: r.kind === "coins" ? r.amount : 1 })).filter((r) => r.uuid);
