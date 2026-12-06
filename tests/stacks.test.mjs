import { describe, it, expect } from "vitest";
import { defaultEffect, validateEffect, describeEffect } from "../src/core/effects/template.mjs";
import { defaultCounter, addStacks, scaleDice, payloadScale, modifierValue, maxOf, doesSomething } from "../src/core/effects/stacks.mjs";
import { makeInstance, planApply, triggerSteps, instanceIncreases, resourceDelta } from "../src/core/effects/instances.mjs";
import { tickOf, passOf } from "../src/core/combat/turns.mjs";

const stack = (counter = {}, extra = {}) => ({ ...defaultEffect(), kind: "stack", mode: "timed", turns: 2, countAt: "end", turnRule: "own", counter: { ...defaultCounter(), ...counter }, ...extra });
const tpl = (effect) => ({ uuid: "Item.bleed", name: "Bleed", img: "", rarity: "rare", effect });
const errs = (e) => { const out = []; validateEffect(e, (f, m) => out.push(`${f}: ${m}`)); return out; };

describe("stack settings (board 68)", () => {
  it("a plain effect needs no counter; a stack checks its counter, timers and what it turns into", () => {
    expect(errs(defaultEffect())).toEqual([]);
    expect(errs(stack())).toEqual([]);
    expect(errs(stack({ timers: "sometimes" })).join()).toMatch(/counter.timers/);
    expect(errs(stack({ atMax: "turn", into: null })).join()).toMatch(/counter.into/);
    expect(errs({ ...stack(), triggers: { ...defaultEffect().triggers, end: { on: true, payloads: [{ kind: "resource", op: "drain", resource: "hp", amount: { mode: "dice", value: "1d1" }, scale: "wobble" }] } } }).join()).toMatch(/scale/);
  });

  it("max 0 means no max; a counter does nothing until switched on", () => {
    expect(maxOf(stack({ max: 0 }))).toBe(9999);
    expect(doesSomething(stack())).toBe(false);
    expect(doesSomething(stack({ does: true }))).toBe(true);
    expect(doesSomething(defaultEffect())).toBe(true);
  });
});

describe("adding stacks", () => {
  it("each stack its own timer: new ones get fresh timers, the others keep theirs", () => {
    const e = stack({ max: 3, timers: "each", again: "keep" });
    const cur = { ...makeInstance(tpl(e), { via: "api" }), timers: [1], remaining: 1, stacks: 1 };
    const r = addStacks(cur, makeInstance(tpl(e), { via: "api" }), 1);
    expect(r).toMatchObject({ action: "update", added: 1 });
    expect(r.instance.timers).toEqual([1, 2]);
    expect(r.instance.stacks).toBe(2);
  });

  it("shared timers refresh or add turns when one more arrives", () => {
    const cur = (e) => ({ ...makeInstance(tpl(e), { via: "api" }), remaining: 1 });
    const refresh = stack({ timers: "shared", again: "refresh" });
    expect(addStacks(cur(refresh), makeInstance(tpl(refresh), { via: "api" }), 1).instance.remaining).toBe(2);
    const extend = stack({ timers: "shared", again: "extend" });
    expect(addStacks(cur(extend), makeInstance(tpl(extend), { via: "api" }), 1).instance.remaining).toBe(3);
    const keep = stack({ timers: "shared", again: "keep" });
    expect(addStacks(cur(keep), makeInstance(tpl(keep), { via: "api" }), 1).instance.remaining).toBe(1);
  });

  it("at the max: ignore, refresh, or turn into another (Bleed → Severe Blood Loss)", () => {
    const at = (c) => { const e = stack({ max: 3, timers: "shared", ...c }); return [{ ...makeInstance(tpl(e), { via: "api" }), stacks: 3, remaining: 1 }, makeInstance(tpl(e), { via: "api" })]; };
    expect(addStacks(...at({ atMax: "ignore" }), 1).action).toBe("same");
    expect(addStacks(...at({ atMax: "refresh" }), 1)).toMatchObject({ action: "update", capped: true, instance: { remaining: 2 } });
    expect(addStacks(...at({ atMax: "turn", into: { uuid: "Item.sbl", count: 1 }, consume: true }), 1)).toMatchObject({ action: "turn", into: { uuid: "Item.sbl", count: 1 }, consume: true });
  });

  it("several at once fill up to the max; the rest follow the at-max rule", () => {
    const e = stack({ max: 3, atMax: "turn", into: { uuid: "Item.sbl", count: 2 }, consume: true });
    const cur = { ...makeInstance(tpl(e), { via: "api" }), stacks: 2 };
    expect(addStacks(cur, makeInstance(tpl(e), { via: "api" }), 2)).toMatchObject({ action: "turn", instance: { stacks: 3 } });
    const plan = planApply([], makeInstance(tpl(e), { via: "api", count: 5 }), 5);
    expect(plan).toMatchObject({ action: "create", instance: { stacks: 3 }, turn: { into: { uuid: "Item.sbl", count: 2 } } });
  });

  it("a new stack starts with its count and its timers", () => {
    const i = makeInstance(tpl(stack({ max: 5, timers: "each" })), { via: "api", count: 3 });
    expect(i).toMatchObject({ stacks: 3, timers: [2, 2, 2], remaining: 2 });
    expect(makeInstance(tpl(stack({ timers: "none" })), { via: "api" })).toMatchObject({ remaining: null, timers: null });
  });

  it("plain effects keep their old stacking", () => {
    const e = { ...defaultEffect(), stack: { rule: "stack", max: 2 } };
    const cur = [{ id: "a", instance: makeInstance(tpl(e), { via: "api" }) }];
    expect(planApply(cur, makeInstance(tpl(e), { via: "api" })).instance.stacks).toBe(2);
  });
});

describe("timers per stack", () => {
  it("each turn every timer counts down; stacks fall off one by one, the effect ends at zero", () => {
    const e = stack({ timers: "each" });
    const i = { ...makeInstance(tpl(e), { via: "api" }), stacks: 2, timers: [1, 2], remaining: 2 };
    expect(tickOf(i, "end", true)).toMatchObject({ timers: [1], stacks: 1, expires: false });
    expect(tickOf({ ...i, stacks: 1, timers: [1] }, "end", true)).toMatchObject({ stacks: 0, expires: true });
    expect(passOf(i, 1, 3)).toMatchObject({ timers: [1], stacks: 1 });
  });
});

describe("scaling with the count", () => {
  it("dice: +1 die each, or a bigger die", () => {
    expect(scaleDice("1d1", "dice", 3)).toBe("3d1");
    expect(scaleDice("1d1", "die", 3)).toBe("1d3");
    expect(scaleDice("2d6+1", "dice", 2)).toBe("4d6+1");
    expect(scaleDice("1d4", "dice", 1)).toBe("1d4");
  });

  it("× stacks, +% per extra stack, once", () => {
    expect(payloadScale({ amount: { mode: "flat", value: 5 }, scale: "times" }, 3, false).factor).toBe(3);
    expect(payloadScale({ amount: { mode: "flat", value: 5 }, scale: "percent", pct: 10 }, 3, false).factor).toBeCloseTo(1.2);
    expect(payloadScale({ amount: { mode: "flat", value: 5 } }, 3, false).factor).toBe(1);
    expect(payloadScale({ amount: { mode: "flat", value: 5 } }, 3, true).factor).toBe(3);
    expect(modifierValue({ value: 1 }, 5)).toBe(5);
    expect(modifierValue({ value: 2, scale: "once" }, 5)).toBe(2);
  });

  it("turn ticks use the scaled dice; a counter-only stack does nothing", () => {
    const pay = { kind: "resource", op: "drain", resource: "hp", amount: { mode: "dice", value: "1d1" }, scale: "dice" };
    const e = stack({ does: true }, { triggers: { ...defaultEffect().triggers, end: { on: true, payloads: [pay] } }, modifiers: [{ target: { kind: "attribute", key: "str", field: "value" }, mode: "flat", value: 1 }] });
    const i = { ...makeInstance(tpl(e), { via: "api" }), stacks: 3 };
    expect(triggerSteps(i, "end")).toEqual([expect.objectContaining({ value: "3d1", times: 1, sign: -1 })]);
    expect(instanceIncreases(i)[0].value).toBe(3);
    const off = { ...i, effect: { ...e, counter: { ...e.counter, does: false } } };
    expect(triggerSteps(off, "end")).toEqual([]);
    expect(instanceIncreases(off)).toEqual([]);
    expect(resourceDelta({ sign: -1, mode: "flat", value: 5, times: 1.2 }, 0, { value: 20, max: 20 }).delta).toBe(-6);
    // Above max (temp boost): a drain takes only its amount, a gain changes nothing.
    expect(resourceDelta({ sign: -1, mode: "flat", value: 3, times: 1 }, 0, { value: 30, max: 20 }).delta).toBe(-3);
    expect(resourceDelta({ sign: 1, mode: "flat", value: 3, times: 1 }, 0, { value: 30, max: 20 }).delta).toBe(0);
  });
});

describe("summary", () => {
  it("reads a stack back in words", () => {
    const L = (k) => k.split(".").slice(-2).join(".");
    const F = (k, d) => `${L(k)}${JSON.stringify(d)}`;
    const e = stack({ max: 3, timers: "each", atMax: "turn", into: { uuid: "Item.sbl", count: 1 }, consume: true });
    const lines = describeEffect(e, { L, F, resource: (x) => x, attribute: (x) => x, field: (x) => x, nameOf: () => "Severe Blood Loss" });
    const text = lines.map((l) => l.parts.map((p) => p.text).join("")).join(" / ");
    expect(text).toMatch(/stackUpTo/);
    expect(text).toMatch(/timers.each/);
    expect(text).toMatch(/Severe Blood Loss/);
    expect(text).toMatch(/onlyCounts/);
  });
});
