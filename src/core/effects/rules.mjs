/**
 * Stack rules: "When … → Do …" (board 68 A, owner 2026-11-21). Pure. Optional: a stack with no rules does only what
 * its counter and its triggers say. Nothing here guesses a story moment; every rule was set up by the GM.
 *
 * effect.rules = [{ id, when, do: [action] }]
 * when = { kind, n?, mode? }
 *   kind: "applied" (first one) | "added" | "reaches" | "atMax" | "overMax" (one more at the max) | "removed" (stacks
 *         taken off) | "expires" (a timer ran out) | "zero" (the last one is gone) | "turnStart" | "turnEnd"
 *         | "damaged" | "healed"
 *   reaches: n (1..9999) and mode "once" (the first time only) | "every" (each time it gets there) |
 *            "while" (on getting there; undone when it drops below) | "below" (when it drops below n) |
 *            "change" (every time the count changes while it is at n or more)
 *   used: the actor with the stack used an item or skill (Buxa's use); when.cat: only one in that category (board 95 A)
 * action =
 *   { kind: "resource", op: "fill" | "drain", resource, amount: { mode, value }, scale?, pct? }   (as effect payloads)
 *   { kind: "roll", formula } · { kind: "give", uuid, count } (another effect or stack, on the same actor)
 *   { kind: "remove", uuid } (another effect or stack goes) · { kind: "take", n } (stacks of this one; 0 = all)
 *   { kind: "burst" } (a short burst on the token, for everyone)
 */
export const RULE_WHEN = Object.freeze(["applied", "added", "reaches", "atMax", "overMax", "removed", "expires", "zero", "turnStart", "turnEnd", "damaged", "healed", "used"]);
export const REACH_MODES = Object.freeze(["once", "every", "while", "below", "change"]);
export const RULE_DO = Object.freeze(["resource", "roll", "give", "remove", "take", "burst", "cleanse"]);
export const RULE_LIMITS = Object.freeze({ rules: 12, actions: 6 });
const DICE = /^\s*\d{0,3}d\d{1,4}(\s*[+-]\s*\d{1,4})?\s*$/i;
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

export const newRule = (id, kind = "reaches") => ({ id, when: kind === "reaches" ? { kind, n: 3, mode: "every" } : { kind }, do: [] });
export function newAction(kind, resource = "hp") {
  if (kind === "resource") return { kind, op: "drain", resource, amount: { mode: "dice", value: "1d6" } };
  if (kind === "roll") return { kind, formula: "1d20" };
  if (kind === "give") return { kind, uuid: "", count: 1 };
  if (kind === "remove") return { kind, uuid: "" };
  if (kind === "take") return { kind, n: 0 };
  if (kind === "cleanse") return { kind, tag: "" };
  return { kind: "burst" };
}

/** A ready-made rule: at the max, deal the stacks as damage and use them all up (Bleed → burst). */
export const detonateRule = (id, resource = "hp") => ({
  id, when: { kind: "atMax" },
  do: [{ kind: "resource", op: "drain", resource, amount: { mode: "dice", value: "1d6" }, scale: "times" }, { kind: "take", n: 0 }, { kind: "burst" }]
});

/** Problems through err (the effect validator). Missing list = no rules. */
export function validateRules(rules, err, f) {
  if (rules === undefined) return;
  if (!Array.isArray(rules)) return err(`${f}.rules`, "a list");
  if (rules.length > RULE_LIMITS.rules) err(`${f}.rules`, `at most ${RULE_LIMITS.rules}`);
  rules.forEach((r, i) => {
    const rf = `${f}.rules.${i}`;
    if (!(typeof r?.id === "string" && r.id)) err(`${rf}.id`, "missing");
    const w = r?.when;
    if (!RULE_WHEN.includes(w?.kind)) err(`${rf}.when`, "pick when it happens");
    if (w?.cat !== undefined && !(typeof w.cat === "string" && w.cat.length <= 40)) err(`${rf}.when.cat`, "pick a category");
    if (w?.kind === "reaches") {
      if (!isInt(w.n, 1, 9999)) err(`${rf}.when.n`, "1 to 9999");
      if (!REACH_MODES.includes(w.mode)) err(`${rf}.when.mode`, "once, every time, while at or above, drops below, or any change at or above");
    }
    if (!Array.isArray(r?.do) || r.do.length > RULE_LIMITS.actions) return err(`${rf}.do`, `up to ${RULE_LIMITS.actions} actions`);
    r.do.forEach((a, j) => {
      const af = `${rf}.do.${j}`;
      if (!RULE_DO.includes(a?.kind)) return err(`${af}.kind`, "pick what it does");
      if (a.kind === "resource") {
        if (!["fill", "drain"].includes(a.op)) err(`${af}.op`, "fill or drain");
        if (!(typeof a.resource === "string" && a.resource)) err(`${af}.resource`, "pick a resource");
        const m = a.amount?.mode;
        if (!["flat", "percent", "dice"].includes(m)) err(`${af}.amount`, "flat, % or dice");
        else if (m === "dice" ? !DICE.test(String(a.amount.value ?? "")) : !(typeof a.amount.value === "number" && a.amount.value >= 0 && (m === "flat" || a.amount.value <= 100))) err(`${af}.amount.value`, m === "dice" ? "dice like 2d6" : "a number of at least 0");
      }
      if (a.kind === "roll" && !DICE.test(a.formula ?? "")) err(`${af}.formula`, "dice like 1d20");
      if ((a.kind === "give" || a.kind === "remove") && !(typeof a.uuid === "string" && a.uuid)) err(`${af}.uuid`, "pick an effect or stack");
      if (a.kind === "give" && !isInt(a.count, 1, 9999)) err(`${af}.count`, "1 to 9999");
      if (a.kind === "take" && !isInt(a.n, 0, 9999)) err(`${af}.n`, "0 (all) to 9999");
      if (a.kind === "cleanse" && !(typeof a.tag === "string" && a.tag.trim() && a.tag.length <= 24)) err(`${af}.tag`, "a tag");
    });
  });
}

/**
 * Which rules a change sets off. event = { kind, before, after } (counts before and after; for "reaches" any count change).
 * fired: rule ids that already ran once ("once" mode). → [{ rule, undo: bool }]
 * A count change checks every "reaches" rule: getting to n (once / every / while) or dropping below it (while → undo,
 * below → run). The other kinds match their event.
 */
export function rulesFor(rules, event, fired = []) {
  const out = [];
  for (const rule of Array.isArray(rules) ? rules : []) {
    const w = rule.when ?? {};
    if (w.kind === "reaches") {
      if (event.kind !== "reaches") continue;
      const { before = 0, after = 0 } = event;
      if (before === after) continue;
      const up = before < w.n && after >= w.n;
      const down = before >= w.n && after < w.n;
      if (up && (w.mode === "every" || w.mode === "while" || (w.mode === "once" && !fired.includes(rule.id)))) out.push({ rule, undo: false });
      else if (down && w.mode === "while") out.push({ rule, undo: true });
      else if (down && w.mode === "below") out.push({ rule, undo: false });
      else if (w.mode === "change" && after >= w.n) out.push({ rule, undo: false });
      continue;
    }
    // Board 95 A: "uses an item or skill" in one category (when.cat) matches only that category.
    if (w.kind === event.kind && !(w.kind === "used" && w.cat && !(event.cats ?? []).includes(w.cat))) out.push({ rule, undo: false });
  }
  return out;
}

/** The plain words of one rule, for the live summary. o: { L, F, resource(id), nameOf(uuid) } → parts */
export function describeRule(rule, o) {
  const { L, F } = o;
  const w = rule.when ?? {};
  const when = w.kind === "reaches" ? F(`BUXA.Fx.Rule.Reaches.${w.mode}`, { n: w.n }) : L(`BUXA.Fx.Rule.When.${w.kind}`);
  const does = (rule.do ?? []).map((a) => {
    if (a.kind === "resource") return { text: F(`BUXA.Fx.Say.${a.op}`, { amount: a.amount.mode === "percent" ? `${a.amount.value}%` : String(a.amount.value), resource: o.resource(a.resource) }), tone: a.op === "fill" ? "heal" : "dmg" };
    if (a.kind === "roll") return { text: F("BUXA.Fx.Say.roll", { formula: a.formula }), tone: "strong" };
    if (a.kind === "give") return { text: F("BUXA.Fx.Rule.Says.give", { n: a.count, name: o.nameOf(a.uuid) }), tone: "strong" };
    if (a.kind === "remove") return { text: F("BUXA.Fx.Rule.Says.remove", { name: o.nameOf(a.uuid) }) };
    if (a.kind === "take") return { text: a.n ? F("BUXA.Fx.Rule.Says.take", { n: a.n }) : L("BUXA.Fx.Rule.Says.takeAll") };
    if (a.kind === "cleanse") return { text: F("BUXA.Fx.X.Say.cleanse", { tag: a.tag }) };
    return { text: L("BUXA.Fx.Rule.Says.burst") };
  });
  const parts = [{ text: `${when}: ` }];
  does.forEach((d, i) => { if (i) parts.push({ text: ", " }); parts.push(d); });
  if (!does.length) parts.push({ text: L("BUXA.Fx.Rule.Says.nothing") });
  return parts;
}
