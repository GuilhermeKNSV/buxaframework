import { describe, it, expect } from "vitest";
import { defaultEffect, validateEffect, describeEffect, newPayload, effectOf } from "../src/core/effects/template.mjs";
import { validateItemRules, defaultItemRules } from "../src/core/items/rules.mjs";

const errs = (e) => { const out = []; validateEffect(e, (f, m) => out.push(`${f}: ${m}`)); return out; };
const searing = () => {
  const e = defaultEffect();
  e.turns = 3; e.stack = { rule: "stack", max: 3 }; e.tickLabel = "Burning";
  e.triggers.apply = { on: true, payloads: [{ ...newPayload("resource", "hp"), amount: { mode: "dice", value: "2d6" }, label: "fire" }] };
  e.triggers.end = { on: true, payloads: [{ ...newPayload("resource", "hp"), label: "fire" }] };
  e.modifiers = [{ target: { kind: "attribute", key: "dex", field: "mod" }, mode: "flat", value: -1 }];
  return e;
};

describe("effect templates (M5-5)", () => {
  it("defaults are valid (R44) and live inside item rules of kind effect", () => {
    expect(errs(defaultEffect())).toEqual([]);
    const rules = { ...defaultItemRules(), kind: "effect", effect: searing() };
    expect(validateItemRules(rules)).toEqual([]);
    expect(effectOf(rules).turns).toBe(3);
    expect(effectOf({ ...rules, kind: "item" })).toBeNull();
  });
  it("names every bad field, never truncates", () => {
    const e = searing();
    e.turns = 0; e.stack.max = 20000; e.tickLabel = "x".repeat(81);
    e.triggers.end.payloads[0].amount = { mode: "percent", value: 150 };
    e.triggers.apply.payloads.push({ kind: "roll", formula: "banana" });
    e.modifiers[0].target.field = "size";
    const out = errs(e).map((x) => x.split(":")[0]);
    expect(out).toEqual(expect.arrayContaining(["effect.turns", "effect.stack.max", "effect.tickLabel", "effect.triggers.end.payloads.0.amount.value", "effect.triggers.apply.payloads.1.formula", "effect.modifiers.0.target"]));
    const passive = { ...defaultEffect(), mode: "passive", turns: 0 };
    expect(errs(passive)).toEqual([]);
  });
  it("the summary says what it does in plain words", () => {
    const say = (k) => k.split(".").pop();
    const lines = describeEffect(searing(), { L: say, F: (k, d) => `${say(k)}${JSON.stringify(d)}`, resource: () => "Health", attribute: () => "Dexterity", field: () => "modifier" });
    const text = lines.map((l) => l.parts.map((p) => p.text).join("")).join(" | ");
    expect(text).toContain('timedOwn{"n":3}');
    expect(text).toContain("Burning");
    expect(text).toContain("-1 Dexterity modifier");
    expect(lines.some((l) => l.parts.some((p) => p.tone === "dmg"))).toBe(true);
    const empty = describeEffect(defaultEffect(), { L: say, F: (k) => say(k), resource: () => "", attribute: () => "", field: () => "" });
    expect(empty.map((l) => l.parts.map((p) => p.text).join("")).join("|")).toContain("nothing");
  });
});

describe("modifiers change any given stat (board 68 spec)", () => {
  it("combat stats and resource maxima are valid targets; flat-only stats refuse percent", () => {
    const e = defaultEffect();
    e.modifiers = [{ target: { kind: "stat", key: "damageDealt", field: "value" }, mode: "flat", value: 5 }, { target: { kind: "resource", key: "mana", field: "value" }, mode: "percent", value: 10 }];
    expect(errs(e)).toEqual([]);
    e.modifiers[0].mode = "percent";
    expect(errs(e).join()).toMatch(/modifiers\.0\.mode/);
    e.modifiers[0] = { target: { kind: "stat", key: "luck", field: "value" }, mode: "flat", value: 1 };
    expect(errs(e).join()).toMatch(/modifiers\.0\.target/);
  });
  it("reads as a percent for damage dealt", () => {
    const e = defaultEffect();
    e.modifiers = [{ target: { kind: "stat", key: "damageDealt", field: "value" }, mode: "flat", value: 5 }];
    const L = (k) => (k === "BUXA.Gives.Stat.damageDealt" ? "Damage dealt" : k);
    const d = describeEffect(e, { L, F: (k) => k, resource: (r) => r, attribute: (a) => a, field: (f) => f });
    expect(JSON.stringify(d)).toContain("+5% Damage dealt");
  });
});
