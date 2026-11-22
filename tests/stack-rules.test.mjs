import { describe, it, expect } from "vitest";
import { rulesFor, validateRules, describeRule, newRule, newAction } from "../src/core/effects/rules.mjs";
import { createRuleRunner } from "../src/services/effect-rules.mjs";

const reach = (id, n, mode) => ({ id, when: { kind: "reaches", n, mode }, do: [] });
const ev = (before, after) => ({ kind: "reaches", before, after });

describe("stack rules: when (board 68)", () => {
  it("count reaches n: once, every time, while at or above (undone below), drops below", () => {
    const rules = [reach("once", 3, "once"), reach("every", 3, "every"), reach("while", 3, "while"), reach("below", 3, "below")];
    expect(rulesFor(rules, ev(2, 3)).map((r) => [r.rule.id, r.undo])).toEqual([["once", false], ["every", false], ["while", false]]);
    expect(rulesFor(rules, ev(2, 3), ["once"]).map((r) => r.rule.id)).toEqual(["every", "while"]);
    expect(rulesFor(rules, ev(3, 1)).map((r) => [r.rule.id, r.undo])).toEqual([["while", true], ["below", false]]);
    expect(rulesFor(rules, ev(3, 4))).toEqual([]);
    expect(rulesFor(rules, { kind: "added", before: 2, after: 3 })).toEqual([]);
  });

  it("any change at or above n: every count change at n or more, down too; nothing below", () => {
    const rules = [reach("chg", 3, "change")];
    expect(rulesFor(rules, ev(2, 3)).length).toBe(1);
    expect(rulesFor(rules, ev(4, 5)).length).toBe(1);
    expect(rulesFor(rules, ev(5, 4)).length).toBe(1);
    expect(rulesFor(rules, ev(3, 2))).toEqual([]);
    expect(rulesFor(rules, ev(1, 2))).toEqual([]);
  });

  it("'uses an item or skill' matches the used event", () => {
    expect(rulesFor([{ id: "u", when: { kind: "used" }, do: [] }], { kind: "used" }).length).toBe(1);
  });

  it("other moments match their kind", () => {
    const rules = [{ id: "a", when: { kind: "damaged" }, do: [] }, { id: "b", when: { kind: "turnEnd" }, do: [] }];
    expect(rulesFor(rules, { kind: "damaged" }).map((r) => r.rule.id)).toEqual(["a"]);
    expect(rulesFor(rules, { kind: "turnStart" })).toEqual([]);
  });

  it("validates rules and actions; no rules is fine", () => {
    const errs = (rules) => { const out = []; validateRules(rules, (f, m) => out.push(`${f}: ${m}`), "effect"); return out; };
    expect(errs(undefined)).toEqual([]);
    expect(errs([{ ...newRule("r"), do: [newAction("resource"), newAction("roll"), newAction("take"), newAction("burst")] }])).toEqual([]);
    expect(errs([{ id: "r", when: { kind: "reaches", n: 0, mode: "sometimes" }, do: [{ kind: "give", uuid: "", count: 1 }] }]).length).toBe(3);
  });

  it("reads back in words", () => {
    const L = (k) => k.split(".").pop();
    const F = (k, d) => `${L(k)}${JSON.stringify(d)}`;
    const parts = describeRule({ id: "r", when: { kind: "reaches", n: 3, mode: "while" }, do: [{ kind: "give", uuid: "Item.x", count: 2 }] }, { L, F, resource: (x) => x, nameOf: () => "Rage Buff" });
    const text = parts.map((p) => p.text).join("");
    expect(text).toMatch(/while/);
    expect(text).toMatch(/Rage Buff/);
  });
});

describe("stack rules: the runner", () => {
  function runner() {
    const log = [];
    const r = createRuleRunner({
      moduleId: "buxaframework",
      docs: { update: async (_ae, data) => { log.push(["update", Object.keys(data)[0]]); } },
      runSteps: async (_a, steps) => { log.push(["steps", steps[0].value, steps[0].times]); return { lines: [{ kind: "resource", delta: -5, name: "Health" }] }; },
      give: async (_a, uuid, count) => log.push(["give", uuid, count]),
      takeOff: async (_a, uuid, n) => log.push(["takeOff", uuid, n]),
      take: async (_a, id, n) => log.push(["take", id, n]),
      removeByTemplate: async (_a, uuid) => log.push(["remove", uuid]),
      now: () => 7, announce: (name) => log.push(["announce", name])
    });
    return { r, log };
  }
  const stack = (rules, stacks = 3, fired) => ({ id: "ae1", ae: {}, instance: { name: "Bleed", stacks, fired, effect: { rules } } });

  it("at 3: damage that grows with the count, a burst, and only the first time remembered", async () => {
    const { r, log } = runner();
    const rules = [{ id: "r1", when: { kind: "reaches", n: 3, mode: "once" }, do: [{ kind: "resource", op: "drain", resource: "hp", amount: { mode: "dice", value: "1d6" }, scale: "dice" }, { kind: "burst" }] }];
    await r.run({}, stack(rules), r.countEvents(2, 3, 3));
    expect(log).toEqual([["steps", "3d6", 1], ["update", "flags.buxaframework.effect.burst"], ["announce", "effectRule"], ["update", "flags.buxaframework.effect.fired"]]);
  });

  it("while at or above gives a buff, and takes it off when the count drops below", async () => {
    const { r, log } = runner();
    const rules = [{ id: "rage", when: { kind: "reaches", n: 3, mode: "while" }, do: [{ kind: "give", uuid: "Item.buff", count: 1 }] }];
    await r.run({}, stack(rules), r.countEvents(2, 3, 5));
    await r.run({}, stack(rules, 1), r.countEvents(3, 1, 5));
    expect(log.filter(([k]) => k === "give" || k === "takeOff")).toEqual([["give", "Item.buff", 1], ["takeOff", "Item.buff", 1]]);
  });

  it("use up all, remove another, and stop after 3 steps of a chain", async () => {
    const { r, log } = runner();
    const rules = [{ id: "x", when: { kind: "overMax" }, do: [{ kind: "take", n: 0 }, { kind: "remove", uuid: "Item.y" }] }];
    await r.run({}, stack(rules, 3), [{ kind: "overMax" }]);
    expect(log.slice(0, 2)).toEqual([["take", "ae1", 3], ["remove", "Item.y"]]);
    expect(await r.run({}, stack(rules, 3), [{ kind: "overMax" }], 3)).toEqual([]);
  });

  it("count events: first, added, at max, taken off, gone", () => {
    const { r } = runner();
    expect(r.countEvents(0, 3, 3).map((e) => e.kind)).toEqual(["reaches", "applied", "added", "atMax"]);
    expect(r.countEvents(3, 0, 3).map((e) => e.kind)).toEqual(["reaches", "removed", "zero"]);
  });
});
