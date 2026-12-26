import { isPlainObject } from "../deep.mjs";

/**
 * Tournament journals (board 97, owner 2026-11-29). Pure. A single-elimination bracket.
 * flag journal.bracket = { slots: [actorUuid | null], winners: { "r:m": 0 | 1 }, hiddenSlots: [i], hiddenMatches: ["r:m"],
 *   draft: [actorUuid] (the participants picked before it starts) }
 *   slots: the first round, two per match, length a power of two (empty slots are byes: the other one goes through).
 *   winners["r:m"]: which side of match m in round r won (0 top, 1 bottom).
 * A hidden participant or match reads "???" for players until the GM reveals it.
 */
export const BRACKET_MAX = 64;
const okUuid = (v) => typeof v === "string" && v.length > 0 && v.length <= 300;

/** The bracket size for n participants: the next power of two (at least 2). */
export const sizeFor = (n) => { let s = 2; while (s < n && s < BRACKET_MAX) s *= 2; return s; };

export function readBracket(raw) {
  const b = isPlainObject(raw) ? raw : {};
  let slots = Array.isArray(b.slots) ? b.slots.slice(0, BRACKET_MAX).map((s) => (okUuid(s) ? s : null)) : [];
  if (slots.length && slots.length !== sizeFor(slots.length)) slots = [...slots, ...Array(sizeFor(slots.length) - slots.length).fill(null)];
  const winners = {};
  for (const [k, v] of Object.entries(isPlainObject(b.winners) ? b.winners : {})) if (/^\d+:\d+$/.test(k) && (v === 0 || v === 1)) winners[k] = v;
  return {
    slots, winners,
    hiddenSlots: Array.isArray(b.hiddenSlots) ? b.hiddenSlots.filter((i) => Number.isInteger(i) && i >= 0 && i < slots.length) : [],
    hiddenMatches: Array.isArray(b.hiddenMatches) ? b.hiddenMatches.filter((k) => typeof k === "string" && /^\d+:\d+$/.test(k)) : [],
    draft: Array.isArray(b.draft) ? [...new Set(b.draft.filter(okUuid))].slice(0, BRACKET_MAX) : []
  };
}

export const roundCount = (b) => (b.slots.length >= 2 ? Math.log2(b.slots.length) : 0);

/**
 * Every round's matches. → [[{ key, round, index, sides: [side, side], winner: 0 | 1 | null }]]
 * side = { uuid | null, slot: first-round slot index | null (where this participant started), bye: no one there }
 * A match with one side empty (a bye) is won by the other side without a click.
 */
export function rounds(b) {
  const out = [];
  let prev = null;
  for (let r = 0; r < roundCount(b); r++) {
    const n = b.slots.length / 2 ** (r + 1);
    const list = [];
    for (let m = 0; m < n; m++) {
      const sides = r === 0
        ? [0, 1].map((k) => ({ uuid: b.slots[m * 2 + k], slot: b.slots[m * 2 + k] ? m * 2 + k : null }))
        : [0, 1].map((k) => { const p = prev[m * 2 + k]; return p.winner === null ? { uuid: null, slot: null, pending: true } : { ...p.sides[p.winner], pending: false }; });
      for (const s of sides) s.bye = !s.uuid && !s.pending;
      const key = `${r}:${m}`;
      let winner = b.winners[key] ?? null;
      if (winner !== null && !sides[winner].uuid) winner = null;
      if (winner === null && sides[0].uuid && sides[1].bye) winner = 0;
      if (winner === null && sides[1].uuid && sides[0].bye) winner = 1;
      list.push({ key, round: r, index: m, sides, winner });
    }
    out.push(list);
    prev = list;
  }
  return out;
}

/** The champion's uuid, or null while the final is undecided. */
export function champion(b) {
  const rs = rounds(b);
  const final = rs.at(-1)?.[0];
  return final && final.winner !== null ? final.sides[final.winner].uuid : null;
}

/** Fill the first round from actors (in order, or shuffled with rand()). */
export function seed(uuids, rand = null) {
  const list = [...new Set(uuids.filter(okUuid))].slice(0, BRACKET_MAX);
  if (rand) for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  const size = sizeFor(list.length);
  // Byes spread out: every other slot of the second half stays empty first, so two byes never meet.
  const slots = Array(size).fill(null);
  let next = 0;
  for (let i = 0; i < size && next < list.length; i += 2) slots[i] = list[next++];
  for (let i = 1; i < size && next < list.length; i += 2) slots[i] = list[next++];
  return { slots, winners: {}, hiddenSlots: [], hiddenMatches: [] };
}

/**
 * Choose (or undo) a match winner. Changing a result clears the later results that depended on it.
 * → next bracket
 */
export function setWinner(b, key, side) {
  const [r, m] = key.split(":").map(Number);
  const winners = { ...b.winners };
  const same = winners[key] === side;
  if (same) delete winners[key]; else winners[key] = side;
  // Later rounds that this match feeds lose their result.
  let mm = m;
  for (let rr = r + 1; rr < roundCount(b); rr++) { mm = Math.floor(mm / 2); delete winners[`${rr}:${mm}`]; }
  return { ...b, winners };
}

const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
export const toggleSlot = (b, i) => ({ ...b, hiddenSlots: toggle(b.hiddenSlots, i) });
export const toggleMatch = (b, key) => ({ ...b, hiddenMatches: toggle(b.hiddenMatches, key) });

/** Whether a side is hidden from players (its participant, or the whole match). */
export const sideHidden = (b, match, side) => b.hiddenMatches.includes(match.key) || (side.slot !== null && b.hiddenSlots.includes(side.slot));
