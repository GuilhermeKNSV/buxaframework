import { unscopeGroup } from "./scope.mjs";
import { isPlainObject } from "../deep.mjs";
import { spendErrors } from "./charge-rules.mjs";
import { flowErrors } from "./flows.mjs";
import { parseFormula, FORMULA_MAX } from "../formula/formula.mjs";
import { costErrors, paysSomething } from "./roll-plan.mjs";

/**
 * Dice groups (board 119 A, owner 2026-12-12). Pure.
 * An item or skill has groups; a group is what one use rolls:
 *   { id, name,
 *     dice: [diceRowId]            — rows of rules.dice (they keep their look, discovery and per-die behaviour)
 *     combine: sum | each | best | worst | hits | keep,  hitOn (hits: a die at or above it counts as one hit),
 *              keepN (keep: only the best N dice of each row count, 2026-12-24)
 *     flows, more, floor, cap — resources it moves, dice it adds by itself, the total held (core/items/flows)
 *     post: "" — one equation added after the dice ({a:str.mod} + {a:agi} / 2 + {p:swords} + {l:total}…)
 *     triggers: [{ id, on: max | min | range | exact | wins | loses | beats | fails (by `from` or more) | match (`from` dice alike), basis: raw | total, from, to,
 *                  pick: all | one (owner 2026-12-13: each action on its own chance, or one of them by chance),
 *                  do: [{ kind: offer | effect | resource | double | chat, group, attachment, resource, amount, text, chance: 1..100, self?: true (an effect lands on the user) }] }]
 *     costs: [cost], useItem: { uuid, amount, consume } | null, perTurn: 0 (no limit) | n, charge: true,
 *     upTo: null | { resource, max, per, dice } — spend 0..max more points, each one adds `dice`
 *     rollMode: normal | advantage | disadvantage,
 *     against: { kind: none } | { kind: number, value } | { kind: target, count, faces, post, tie: target | user },
 *     then: [{ group, when: always | wins | loses | trigger, lasts: turn | roll | close }] }
 * A group another group's `then` (or an "offer" trigger) points at is a follow-up: it is not in the Use menu and is
 * offered above the hotbar once the first one is rolled.
 * Old items (rules.dice + rollUse + useCost + useItem + each row's cost) read as groups: upgradeGroups.
 */
// applyEffects / applyTargets: board 121 A, "Apply effect" (g.apply = { effects: [attachment id], count: 1..20 }).
export const GROUP_LIMITS = Object.freeze({ groups: 12, triggers: 8, actions: 6, then: 4, costs: 6, name: 40, text: 200, applyEffects: 4, applyTargets: 20 });
export const COMBINES = Object.freeze(["sum", "each", "best", "worst", "hits", "keep"]);
export const TRIGGER_ON = Object.freeze(["max", "min", "range", "exact", "wins", "loses", "beats", "fails", "match"]);
export const TRIGGER_BASIS = Object.freeze(["raw", "total"]);
export const TRIGGER_DO = Object.freeze(["offer", "effect", "resource", "double", "chat"]);
export const THEN_WHEN = Object.freeze(["always", "wins", "loses", "trigger"]);
export const LASTS = Object.freeze(["turn", "roll", "close"]);
export const AGAINST = Object.freeze(["none", "number", "target"]);
const ROLL_MODES = ["normal", "advantage", "disadvantage"];

const isInt = (v) => Number.isInteger(v);
const intIn = (v, lo, hi) => isInt(v) && v >= lo && v <= hi;
const text = (v, max) => typeof v === "string" && v.length <= max;

export function newGroup(id, name = "Roll", dice = []) {
  return { id, name, dice, combine: "sum", post: "", triggers: [], costs: [], useItem: null, perTurn: 0, charge: true, upTo: null, rollMode: "normal", against: { kind: "none" }, then: [] };
}

/** A group with every field present (old or partial data read safely). */
export function readGroup(g) {
  const base = newGroup(String(g?.id ?? ""), String(g?.name ?? ""));
  if (!isPlainObject(g)) return base;
  return { ...base, ...g, dice: Array.isArray(g.dice) ? g.dice : [], triggers: Array.isArray(g.triggers) ? g.triggers : [], costs: Array.isArray(g.costs) ? g.costs : [],
    then: Array.isArray(g.then) ? g.then : [], against: isPlainObject(g.against) ? g.against : { kind: "none" } };
}

/**
 * Old items as groups (owner: "every item keeps working"). rollUse pick (or unset): one group per row, each paying
 * the item's cost (unless the row replaces it) and its own; sum / each: one group with every row.
 * → the rules with groups, and without rollUse, useCost, useItem and row costs. Rules that have groups come back as they are.
 */
export function upgradeGroups(rules) {
  if (!isPlainObject(rules)) return rules;
  if (Array.isArray(rules.groups)) return adoptLoose(rules);
  const dice = Array.isArray(rules.dice) ? rules.dice : [];
  const useCost = paysSomething(rules.useCost) ? strip(rules.useCost) : null;
  const useItem = isPlainObject(rules.useItem) && rules.useItem.uuid ? rules.useItem : null;
  const legacy = ["rollUse", "useCost", "useItem"].some((k) => k in rules) || dice.some((d) => "cost" in d);
  if (!dice.length && !useCost && !useItem && !legacy) return rules;
  const { rollUse, useCost: _c, useItem: _i, ...rest } = rules;
  const rows = dice.map(({ cost: _x, ...d }) => d);
  const label = (d, i) => String(d?.style?.label ?? "").trim() || d.label || d.name || `Roll ${i + 1}`;
  let groups;
  if (!dice.length) groups = [{ ...newGroup("g0", "Use"), costs: useCost ? [useCost] : [], useItem }];
  else if (rollUse === "sum" || rollUse === "each") groups = [{ ...newGroup("g0", label(dice[0], 0), dice.map((d) => d.id)), combine: rollUse, costs: [useCost, ...dice.map((d) => (paysSomething(d.cost) ? strip(d.cost) : null))].filter(Boolean), useItem }];
  else groups = dice.map((d, i) => {
    const own = paysSomething(d.cost) ? strip(d.cost) : null;
    const costs = own?.mode === "replace" ? [own] : [useCost, own].filter(Boolean);
    return { ...newGroup(`g${i}`, label(d, i), [d.id]), costs: costs.map(({ mode: _m, ...c }) => c), useItem };
  });
  return { ...rest, dice: rows, groups };
}
const strip = (c) => ({ ...c });

/**
 * Owner 2026-12-13: "old items with dice from before the update are all broken; i dont want to lose my progress".
 * Some items were saved with a group list (often empty) while their dice rows sat in no group, so the Dice page showed
 * nothing. Removing a group removes its rows, so a row in no group is always old data: each one becomes a group again
 * (read as the old rules said: one per row, or one for all with "sum" / "each"). Nothing is dropped.
 */
function adoptLoose(rules) {
  const used = new Set(rules.groups.flatMap((g) => (isPlainObject(g) && Array.isArray(g.dice) ? g.dice : [])));
  const loose = (Array.isArray(rules.dice) ? rules.dice : []).filter((d) => isPlainObject(d) && d.id && !used.has(d.id));
  if (!loose.length) return rules;
  const { groups: had, ...rest } = rules;
  const up = upgradeGroups({ ...rest, dice: loose });
  const taken = new Set(had.map((g) => g?.id));
  let n = 0;
  const fresh = () => { while (taken.has(`old${n}`)) n += 1; taken.add(`old${n}`); return `old${n}`; };
  const ids = new Map((up.groups ?? []).map((g) => [g.id, fresh()]));
  const adopted = (up.groups ?? []).map((g) => ({ ...g, id: ids.get(g.id) }));
  const byId = new Map(up.dice.map((d) => [d.id, d]));
  return { ...up, dice: (rules.dice ?? []).map((d) => byId.get(d?.id) ?? d), groups: [...had, ...adopted] };
}

/** The groups of read rules (upgraded on read, so always an array). */
export const groupsOf = (rules) => (upgradeGroups(rules)?.groups ?? []).map(readGroup);

/**
 * Each action's chance in %. pick "all": its own chance (100 when not set). pick "one": an action with no chance set
 * shares what the set ones leave ("One of these" on two plain actions is 50% / 50%). → [number]
 */
export function actionChances(t) {
  const acts = t?.do ?? [];
  if (t?.pick !== "one") return acts.map((a) => a?.chance ?? 100);
  const set = acts.reduce((n, a) => n + (a?.chance ?? 0), 0);
  const free = acts.filter((a) => a?.chance === undefined).length;
  return acts.map((a) => a?.chance ?? Math.max(0, Math.floor((100 - set) / free)));
}

/** Ids of groups something else leads to (a `then` or an "offer" trigger): these are follow-ups. */
export function followUpIds(groups) {
  const out = new Set();
  for (const g of groups) {
    for (const t of g.then ?? []) if (t.group && t.group !== g.id) out.add(t.group);
    for (const tr of g.triggers ?? []) for (const a of tr.do ?? []) if (a.kind === "offer" && a.group && a.group !== g.id) out.add(a.group);
  }
  return out;
}

/** Groups the Use menu lists: the ones nothing leads to. */
export const starterGroups = (groups) => { const f = followUpIds(groups); return groups.filter((g) => !f.has(g.id)); };

/** Which group leads to this one (for "after Command"). */
export const leaderOf = (groups, id) => groups.find((g) => (g.then ?? []).some((t) => t.group === id) || (g.triggers ?? []).some((tr) => (tr.do ?? []).some((a) => a.kind === "offer" && a.group === id))) ?? null;

/** The dice rows of a group, in its order (rows that are gone are skipped). */
export const rowsOf = (rules, g) => (g.dice ?? []).map((id) => (rules.dice ?? []).find((d) => d.id === id)).filter(Boolean);

/** Ready shapes for "＋ Group" (idea: group presets). newId() → id; row(id, purpose, count, faces) → a dice row. */
export function groupPreset(kind, { newId, row, L = (k) => k, resource = "" }) {
  const g = (name, rows, more = {}) => ({ group: { ...newGroup(newId(), name, rows.map((r) => r.id)), ...more }, rows });
  if (kind === "attack") {
    const test = row(newId(), "check", 1, 20); const dmg = row(newId(), "damage", 1, 8);
    const hit = g(L("BUXA.Grp.Preset.damage"), [dmg]);
    // Owner 2026-12-13: target rolls are gone and a test rolls against nothing; the damage is offered after every roll.
    const atk = g(L("BUXA.Grp.Preset.attack"), [test], { then: [{ group: hit.group.id, when: "always", lasts: "turn" }] });
    return [atk, hit];
  }
  // Owner 2026-12-13: a Test (a d20; against nothing unless a number is picked).
  if (kind === "test") return [g(L("BUXA.Grp.Preset.test"), [row(newId(), "check", 1, 20)])];
  if (kind === "heal") return [g(L("BUXA.Grp.Preset.heal"), [row(newId(), "healing", 2, 8)])];
  if (kind === "drain") return [g(L("BUXA.Grp.Preset.drain"), [row(newId(), "damage", 2, 6)], { flows: [{ id: newId(), kind: "heal", resource: resource || "hp", by: "roll", amount: 50 }] })];
  if (kind === "multi") return [g(L("BUXA.Grp.Preset.multi"), [row(newId(), "damage", 1, 6), row(newId(), "damage", 1, 6), row(newId(), "damage", 1, 6)], { combine: "each" })];
  if (kind === "buff") return [g(L("BUXA.Grp.Preset.buff"), [])];
  // Owner 2026-12-13: a use that is pure roleplay, no dice; using the item still pays its cost. The cost starts on the
  // first resource (an empty resource with an amount is a problem that blocked saving: "it bugs out and wont work").
  if (kind === "cost") return [g(L("BUXA.Grp.Preset.cost"), [], { costs: [{ resource, amount: resource ? 1 : 0 }] })];
  return [g(L("BUXA.Grp.New"), [row(newId(), "damage", 1, 6)])];
}
export const PRESETS = Object.freeze(["blank", "attack", "test", "heal", "drain", "multi", "buff", "cost"]); // "contest" (target rolls) removed 2026-12-13

/**
 * Owner 2026-12-13 ("let me move the dice group on top"): a group moved to another place. The order is the order on
 * the sheet and in the Use menu; links between groups are by id, so they stay. → { draft, at } (at: where it went)
 */
export function moveGroup(draft, from, to) {
  const list = [...(draft.groups ?? [])];
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from >= list.length) return { draft, at: from };
  const at = Math.max(0, Math.min(list.length - 1, to));
  if (at === from) return { draft, at };
  const [g] = list.splice(from, 1);
  list.splice(at, 0, g);
  return { draft: { ...draft, groups: list }, at };
}

/** Checks rules.groups. err(path, message) */
export function validateGroups(rules, err) {
  const list = rules.groups;
  if (list === undefined) return;
  if (!Array.isArray(list)) return err("groups", "a list");
  if (list.length > GROUP_LIMITS.groups) err("groups", `at most ${GROUP_LIMITS.groups}`);
  const ids = new Set(list.map((g) => g?.id));
  const rows = new Set((rules.dice ?? []).map((d) => d.id));
  list.forEach((g, i) => {
    const f = `groups.${i}`;
    if (!isPlainObject(g)) return err(f, "a group");
    if (typeof g.id !== "string" || !g.id) err(`${f}.id`, "an id");
    if (!text(g.name, GROUP_LIMITS.name)) err(`${f}.name`, `text up to ${GROUP_LIMITS.name} characters`);
    if (!Array.isArray(g.dice) || g.dice.some((id) => !rows.has(id))) err(`${f}.dice`, "dice rows of this item");
    if (g.combine !== undefined && !COMBINES.includes(g.combine)) err(`${f}.combine`, "add up, each, best, worst or count hits");
    if (g.hitOn !== undefined && !intIn(g.hitOn, 1, 1000)) err(`${f}.hitOn`, "1 to 1000");
    if (g.post !== undefined && g.post !== "") {
      if (!text(g.post, FORMULA_MAX)) err(`${f}.post`, `at most ${FORMULA_MAX} characters`);
      else { const p = parseFormula(g.post); if (!p.ok) err(`${f}.post`, p.message); }
    }
    if (g.rollMode !== undefined && !ROLL_MODES.includes(g.rollMode)) err(`${f}.rollMode`, "normal, advantage or disadvantage");
    if (g.perTurn !== undefined && !intIn(g.perTurn, 0, 99)) err(`${f}.perTurn`, "0 (no limit) to 99");
    if (g.charge !== undefined && typeof g.charge !== "boolean") err(`${f}.charge`, "on or off");
    spendErrors(g, f, err);
    flowErrors(g, f, err);
    if (g.combine === "keep" && !intIn(g.keepN ?? 1, 1, 99)) err(`${f}.keepN`, "1 to 99 dice");
    (Array.isArray(g.costs) ? g.costs : []).slice(0, GROUP_LIMITS.costs + 1).forEach((c, j) => costErrors(c, `${f}.costs.${j}`, err));
    if (Array.isArray(g.costs) && g.costs.length > GROUP_LIMITS.costs) err(`${f}.costs`, `at most ${GROUP_LIMITS.costs}`);
    if (g.apply !== undefined && g.apply !== null) {
      const ap = g.apply;
      const atts = new Set((rules.attached ?? []).filter((x) => x?.when !== "equipped").map((x) => x?.id));
      if (!isPlainObject(ap) || !Array.isArray(ap.effects) || !ap.effects.length || ap.effects.some((id) => !atts.has(id))) err(`${f}.apply.effects`, "effects of this item");
      else if (ap.effects.length > GROUP_LIMITS.applyEffects) err(`${f}.apply.effects`, `at most ${GROUP_LIMITS.applyEffects}`);
      if (isPlainObject(ap) && !intIn(ap.count, 1, GROUP_LIMITS.applyTargets)) err(`${f}.apply.count`, `1 to ${GROUP_LIMITS.applyTargets}`);
    }
    if (g.useItem !== undefined && g.useItem !== null && !(isPlainObject(g.useItem) && typeof g.useItem.uuid === "string")) err(`${f}.useItem`, "pick an item");
    if (g.upTo !== undefined && g.upTo !== null) {
      const u = g.upTo;
      if (!isPlainObject(u) || typeof u.resource !== "string" || !u.resource) err(`${f}.upTo.resource`, "pick a resource");
      else {
        if (!intIn(u.max, 1, 10)) err(`${f}.upTo.max`, "1 to 10");
        if (u.per !== undefined && !intIn(u.per, 1, 9999)) err(`${f}.upTo.per`, "1 to 9999");
        if (u.dice !== undefined && !/^\d{1,2}d\d{1,4}$/.test(String(u.dice))) err(`${f}.upTo.dice`, "dice like 1d6");
      }
    }
    const a = g.against;
    if (a !== undefined) {
      if (!isPlainObject(a) || !AGAINST.includes(a.kind)) err(`${f}.against`, "nothing, a number or the target");
      else if (a.kind === "number" && !intIn(a.value, -9999, 99999)) err(`${f}.against.value`, "a whole number");
      else if (a.kind === "target") {
        if (!intIn(a.count, 0, 100)) err(`${f}.against.count`, "0 to 100");
        if (!intIn(a.faces, 2, 1000)) err(`${f}.against.faces`, "2 to 1000");
        if (a.post && !parseFormula(a.post).ok) err(`${f}.against.post`, parseFormula(a.post).message);
        if (a.tie !== undefined && !["target", "user"].includes(a.tie)) err(`${f}.against.tie`, "the target or the user");
      }
    }
    const trs = Array.isArray(g.triggers) ? g.triggers : [];
    if (g.triggers !== undefined && !Array.isArray(g.triggers)) err(`${f}.triggers`, "a list");
    if (trs.length > GROUP_LIMITS.triggers) err(`${f}.triggers`, `at most ${GROUP_LIMITS.triggers}`);
    trs.forEach((t, j) => triggerErrors(t, `${f}.triggers.${j}`, err, ids));
    const then = Array.isArray(g.then) ? g.then : [];
    if (then.length > GROUP_LIMITS.then) err(`${f}.then`, `at most ${GROUP_LIMITS.then}`);
    then.forEach((t, j) => {
      const p = `${f}.then.${j}`;
      if (!isPlainObject(t) || !ids.has(t.group) || t.group === g.id) err(`${p}.group`, "another group of this item");
      else {
        if (!THEN_WHEN.includes(t.when)) err(`${p}.when`, "always, on a win, on a loss or when a trigger fires");
        if (t.lasts !== undefined && !LASTS.includes(t.lasts)) err(`${p}.lasts`, "this turn, until the next roll or until closed");
      }
    });
  });
  if (chainLoops(list)) err("groups", "a group cannot lead back to itself");
}

function triggerErrors(t, f, err, ids) {
  if (!isPlainObject(t)) return err(f, "a trigger");
  if (!TRIGGER_ON.includes(t.on)) err(`${f}.on`, "max, min, a range, a number, a win or a loss");
  if (t.basis !== undefined && !TRIGGER_BASIS.includes(t.basis)) err(`${f}.basis`, "raw die or with modifiers");
  if (["beats", "fails", "match"].includes(t.on) && !intIn(t.from, t.on === "match" ? 2 : 1, 9999)) err(`${f}.from`, t.on === "match" ? "2 dice or more" : "1 or more");
  if (t.on === "range" || t.on === "exact") {
    if (!intIn(t.from, -99999, 99999)) err(`${f}.from`, "a whole number");
    if (t.on === "range" && !(intIn(t.to, -99999, 99999) && t.to >= t.from)) err(`${f}.to`, "a whole number at least the first");
  }
  const acts = Array.isArray(t.do) ? t.do : [];
  if (t.pick !== undefined && !["all", "one"].includes(t.pick)) err(`${f}.pick`, "all of them or one of them");
  if (t.pick === "one" && actionChances(t).reduce((n, c) => n + c, 0) > 100) err(`${f}.pick`, "the chances add up to more than 100%");
  if (acts.length > GROUP_LIMITS.actions) err(`${f}.do`, `at most ${GROUP_LIMITS.actions}`);
  acts.forEach((a, k) => {
    const p = `${f}.do.${k}`;
    if (!isPlainObject(a) || !TRIGGER_DO.includes(a.kind)) return err(p, "offer, effect, resource, double or chat");
    if (a.chance !== undefined && !intIn(a.chance, 1, 100)) err(`${p}.chance`, "1 to 100%");
    if (a.kind === "offer" && !ids.has(a.group)) err(`${p}.group`, "a group of this item");
    if (a.kind === "effect" && !(typeof a.attachment === "string" && a.attachment)) err(`${p}.attachment`, "pick an effect");
    if (a.self !== undefined && a.self !== true) err(`${p}.self`, "true or nothing");
    if (a.kind === "resource") {
      if (!(typeof a.resource === "string" && a.resource)) err(`${p}.resource`, "pick a resource");
      if (!intIn(a.amount, -999999, 999999)) err(`${p}.amount`, "a whole number");
    }
    if (a.kind === "chat" && !text(a.text, GROUP_LIMITS.text)) err(`${p}.text`, `text up to ${GROUP_LIMITS.text} characters`);
  });
}

/** Does following `then` and "offer" links ever come back to a group already on the path? */
export function chainLoops(list) {
  const next = new Map(list.filter(isPlainObject).map((g) => [g.id, [...(g.then ?? []).map((t) => t?.group), ...(g.triggers ?? []).flatMap((t) => (t?.do ?? []).filter((a) => a?.kind === "offer").map((a) => a.group))]]));
  const state = new Map();
  const visit = (id) => {
    if (state.get(id) === 1) return true;
    if (state.get(id) === 2 || !next.has(id)) return false;
    state.set(id, 1);
    for (const n of next.get(id)) if (visit(n)) return true;
    state.set(id, 2);
    return false;
  };
  return [...next.keys()].some(visit);
}

/** Removes a group and every link to it. */
export function removeGroup(rules, id) {
  const groups = (rules.groups ?? []).filter((g) => g.id !== id).map((g) => ({ ...g,
    then: (g.then ?? []).filter((t) => t.group !== id),
    triggers: (g.triggers ?? []).map((t) => ({ ...t, do: (t.do ?? []).filter((a) => !(a.kind === "offer" && a.group === id)) })) }));
  const gone = new Set((rules.groups ?? []).find((g) => g.id === id)?.dice ?? []);
  const kept = new Set(groups.flatMap((g) => g.dice ?? []));
  return unscopeGroup({ ...rules, groups, dice: (rules.dice ?? []).filter((d) => !gone.has(d.id) || kept.has(d.id)) }, id);
}
