import { newAttachment, ATTACH_LIMIT } from "./attach.mjs";
import { GROUP_LIMITS, TRIGGER_ON, actionChances } from "../items/groups.mjs";
import { newRow, ROW_LIMIT } from "../items/stack-rows.mjs";

/**
 * Configure → Effects (owner pick board 128, 2026-12-23): every effect of an item once, with every way the item gives
 * it. The ways live where they always did (attached rows, a dice group's Apply and triggers, stack rows, "gives" rows);
 * this file only gathers them by effect and edits them in place, so an effect is never set up in two places. Pure.
 *
 * way: { id, kind: "use" | "worn" | "show" (attached.i) | "dice" (groups.gi, on: "always" | a trigger's moment, ti, k, chance)
 *        | "stack" (stacks.i) | "thing" (things.i) }
 */
export const DICE_ON = Object.freeze(["always", ...TRIGGER_ON]);
const listOf = (v) => (Array.isArray(v) ? v : []);

/** → [{ uuid, ways }] in the item's order. */
export function itemWays(draft) {
  const out = new Map();
  const put = (uuid, way) => out.set(uuid, [...(out.get(uuid) ?? []), way]);
  listOf(draft?.attached).forEach((a, i) => {
    if (a.when === "equipped") return put(a.uuid, { id: `att:${a.id}`, kind: "worn", i, att: a.id });
    if (a.when === "use" && !covered(draft, a.id)) put(a.uuid, { id: `att:${a.id}`, kind: "use", i, att: a.id });
    const dice = diceOf(draft, a.id);
    for (const w of dice) put(a.uuid, w);
    if (a.when !== "use" && !dice.length) put(a.uuid, { id: `att:${a.id}`, kind: "show", i, att: a.id });
    return undefined;
  });
  listOf(draft?.stacks).forEach((r, i) => { if (r?.kind === "give" && r.uuid) put(r.uuid, { id: `stack:${r.id}`, kind: "stack", i }); });
  listOf(draft?.things).forEach((t, i) => { if (t?.kind === "effect" && t.uuid) put(t.uuid, { id: `thing:${t.id}`, kind: "thing", i }); });
  return [...out].map(([uuid, ways]) => ({ uuid, ways }));
}

/** Every dice group already lands it each time: its own "on use" says nothing more, so it is not a way of its own. */
export const covered = (draft, att) => listOf(draft?.groups).length > 0 && draft.groups.every((g) => g.apply?.effects?.includes(att));

/** Where the dice groups land this attachment. */
function diceOf(draft, att) {
  return listOf(draft?.groups).flatMap((g, gi) => [
    ...(g.apply?.effects?.includes(att) ? [{ id: `dice:${gi}:${att}`, kind: "dice", gi, att, on: "always" }] : []),
    ...listOf(g.triggers).flatMap((t, ti) => listOf(t.do).flatMap((a, k) => (a.kind === "effect" && a.attachment === att ? [{ id: `dice:${gi}:${ti}:${k}`, kind: "dice", gi, ti, k, att, on: t.on, chance: actionChances(t)[k], ...(a.self ? { self: true } : {}) }] : [])))
  ]);
}

export const findWay = (draft, id) => itemWays(draft).flatMap((e) => e.ways.map((w) => ({ ...w, uuid: e.uuid }))).find((w) => w.id === id) ?? null;

const setGroup = (draft, gi, fn) => ({ ...draft, groups: draft.groups.map((g, i) => (i === gi ? fn(g) : g)) });
const setAtt = (draft, id, fn) => ({ ...draft, attached: draft.attached.map((a) => (a.id === id ? fn(a) : a)) });

/** Attachments that only served a dice way which is gone leave with it; an empty list leaves the item. */
function tidy(draft, att) {
  const a = listOf(draft.attached).find((x) => x.id === att);
  let attached = listOf(draft.attached);
  if (a && (a.when === "show" || a.when === "trigger") && !diceOf(draft, att).length) attached = attached.filter((x) => x.id !== att);
  const { attached: _a, ...rest } = draft;
  return attached.length ? { ...rest, attached } : rest;
}

function unlink(from, w) {
  // What the dice covered goes with them: no "on use" shows up by itself when one is taken off.
  const draft = covered(from, w.att) ? setAtt(from, w.att, (a) => ({ id: a.id, uuid: a.uuid, when: "show", target: a.target })) : from;
  return setGroup(draft, w.gi, (g) => {
    if (w.on === "always") {
      const effects = g.apply.effects.filter((x) => x !== w.att);
      return { ...g, apply: effects.length ? { ...g.apply, effects } : null };
    }
    const triggers = g.triggers.map((t, j) => (j === w.ti ? { ...t, do: t.do.filter((_, k) => k !== w.k) } : t)).filter((t, j) => j !== w.ti || t.do.length);
    return { ...g, triggers };
  });
}

/** Lands an attachment from a dice group. → { draft, reason: null | "full" | "already" } */
function link(draft, gi, att, on, { chance = 100, self = false, newId }) {
  const g = draft.groups[gi];
  const have = listOf(g.apply?.effects);
  if (on === "always") {
    if (have.includes(att)) return { draft, reason: "already" };
    if (have.length >= GROUP_LIMITS.applyEffects) return { draft, reason: "full" };
    return { draft: setGroup(draft, gi, () => ({ ...g, apply: { ...(g.apply ?? {}), count: g.apply?.count ?? 1, effects: [...have, att] } })), reason: null };
  }
  const act = { kind: "effect", attachment: att, ...(chance < 100 ? { chance } : {}), ...(self ? { self: true } : {}) };
  const triggers = listOf(g.triggers);
  // The same moment is one block on the Dice page: join it, unless it picks one of its actions or watches a number.
  const at = triggers.findIndex((t) => t.on === on && t.pick !== "one" && on !== "range" && on !== "exact" && listOf(t.do).length < GROUP_LIMITS.actions);
  if (at < 0 && triggers.length >= GROUP_LIMITS.triggers) return { draft, reason: "full" };
  const next = at >= 0 ? triggers.map((t, j) => (j === at ? { ...t, do: [...t.do, act] } : t))
    : [...triggers, { id: newId(), on, basis: "raw", ...(on === "range" ? { from: 1, to: 5 } : on === "exact" ? { from: 1 } : {}), do: [act] }];
  return { draft: setGroup(draft, gi, () => ({ ...g, triggers: next })), reason: null };
}

/** Takes one way off the item; the others stay. */
export function dropWay(draft, id) {
  const w = findWay(draft, id);
  if (!w) return draft;
  if (w.kind === "stack") return { ...draft, stacks: draft.stacks.filter((_, i) => i !== w.i) };
  if (w.kind === "thing") return { ...draft, things: draft.things.filter((_, i) => i !== w.i) };
  if (w.kind === "dice") return tidy(unlink(draft, w), w.att);
  // The dice still use it: only its "on use" goes.
  if (w.kind === "use" && diceOf(draft, w.att).length) return setAtt(draft, w.att, (a) => ({ id: a.id, uuid: a.uuid, when: "show", target: a.target }));
  const { attached, ...rest } = draft;
  const left = attached.filter((a) => a.id !== w.att);
  return left.length ? { ...rest, attached: left } : rest;
}

/** Takes an effect off the item, with every way it had. */
export function dropEffect(draft, uuid) {
  let d = draft;
  for (let i = 0; i < 200; i += 1) {
    const w = itemWays(d).find((e) => e.uuid === uuid)?.ways[0];
    if (!w) return d;
    d = dropWay(d, w.id);
  }
  return d;
}

/**
 * Changes when a way happens. on: attached rows "use" | "win" | "equipped" | "show"; dice DICE_ON; stack rows "use" | "hit" | "win";
 * "gives" rows "equipped" | "passive". → { draft, reason }
 */
export function setWayOn(draft, id, on, { newId }) {
  const w = findWay(draft, id);
  if (!w) return { draft, reason: null };
  if (w.kind === "stack") return { draft: { ...draft, stacks: draft.stacks.map((r, i) => (i === w.i ? { ...r, on } : r)) }, reason: null };
  if (w.kind === "thing") return { draft: { ...draft, things: draft.things.map((t, i) => (i === w.i ? { ...t, activation: on } : t)) }, reason: null };
  if (w.kind === "dice") {
    if (w.on === on) return { draft, reason: null };
    const r = link(unlink(draft, w), w.gi, w.att, on, { chance: w.chance, self: w.self, newId });
    return r.reason ? { draft, reason: r.reason } : r;
  }
  if (on === "equipped" && diceOf(draft, w.att).length) {
    // Worn effects never land from the dice: the dice keep theirs, the worn one is its own row.
    const r = addWay(dropWay(draft, id), w.uuid, "equipped", { newId });
    return r.reason ? { draft, reason: r.reason } : r;
  }
  return { draft: setAtt(draft, w.att, (a) => {
    if (on === "use" || on === "win") { const { win: _w, ...rest } = a; return { ...rest, when: "use", ...(on === "win" ? { win: true } : {}) }; }
    return { id: a.id, uuid: a.uuid, when: on, target: on === "equipped" ? "self" : a.target };
  }), reason: null };
}

/** Who a trigger's effect lands on. Another way using the same attachment keeps its own target. */
export function setDiceTarget(draft, id, target, { newId }) {
  const w = findWay(draft, id);
  if (w?.kind !== "dice" || w.on === "always") return draft;
  const setAct = (d, over) => setGroup(d, w.gi, (g) => ({ ...g, triggers: g.triggers.map((t, j) => (j === w.ti ? { ...t, do: t.do.map((x, k) => { if (k !== w.k) return x; const { self: _s, ...rest } = x; return { ...rest, ...over }; }) } : t)) }));
  // The group aims at its tokens: the effect goes there too, or to the user.
  if (draft.groups[w.gi].apply) return setAct(draft, target === "self" ? { self: true } : {});
  draft = setAct(draft, {});
  const a = draft.attached.find((x) => x.id === w.att);
  if (a.when !== "use" && diceOf(draft, a.id).length === 1) return setAtt(draft, a.id, (x) => ({ ...x, when: "trigger", target }));
  if (draft.attached.length >= ATTACH_LIMIT) return draft;
  const own = { id: newId(), uuid: a.uuid, when: "trigger", target };
  const next = setAct(draft, { attachment: own.id });
  return { ...next, attached: [...next.attached, own] };
}

/**
 * One more way for an effect. kind: "use" | "equipped" | "carried" | "stack" | "dice" (gi).
 * harmful: the effect hurts, so it starts on the target. → { draft, reason: null | "full" | "already" }
 */
export function addWay(draft, uuid, kind, { gi = 0, newId, harmful = false }) {
  const attached = listOf(draft.attached);
  const mine = attached.filter((a) => a.uuid === uuid);
  const push = (over) => (attached.length >= ATTACH_LIMIT ? { draft, reason: "full" } : { draft: { ...draft, attached: [...attached, { ...newAttachment(newId(), uuid), ...over }] }, reason: null });
  const target = harmful ? "targeted" : "self";
  if (kind === "use") {
    if (mine.some((a) => a.when === "use")) return { draft, reason: "already" };
    const idle = mine.find((a) => a.when !== "equipped");
    return idle ? { draft: setAtt(draft, idle.id, (a) => ({ ...a, when: "use", target })), reason: null } : push({ target });
  }
  if (kind === "equipped") return mine.some((a) => a.when === "equipped") ? { draft, reason: "already" } : push({ when: "equipped" });
  if (kind === "carried") return { draft: { ...draft, things: [...listOf(draft.things), { id: newId(), kind: "effect", uuid, activation: "passive" }] }, reason: null };
  if (kind === "stack") {
    if (listOf(draft.stacks).length >= ROW_LIMIT) return { draft, reason: "full" };
    return { draft: { ...draft, stacks: [...listOf(draft.stacks), { ...newRow(newId(), "give"), uuid, who: harmful ? "target" : "user", on: "use" }] }, reason: null };
  }
  const g = draft.groups?.[gi];
  if (!g) return { draft, reason: null };
  let d = draft;
  let att = mine.find((a) => a.when !== "equipped");
  if (!att) {
    const r = push({ when: "show" });
    if (r.reason) return r;
    d = r.draft;
    att = d.attached.at(-1);
  }
  // Always first; when the group already gives it every time, the next one waits for a win or a max roll.
  const used = new Set(diceOf(d, att.id).filter((w) => w.gi === gi).map((w) => w.on));
  const canWin = g.against?.kind && g.against.kind !== "none";
  const on = ["always", ...(canWin ? ["wins"] : []), "max", "min", ...(canWin ? ["loses"] : []), "exact"].find((x) => !used.has(x)) ?? "exact";
  const r = link(d, gi, att.id, on, { newId });
  return r.reason ? { draft, reason: r.reason } : r;
}

/** The effects in this order (uuids); ways keep their own. */
export function orderEffects(draft, uuids) {
  if (!Array.isArray(draft.attached)) return draft;
  const at = (a) => { const i = uuids.indexOf(a.uuid); return i < 0 ? uuids.length : i; };
  return { ...draft, attached: [...draft.attached].sort((a, b) => at(a) - at(b)) };
}
