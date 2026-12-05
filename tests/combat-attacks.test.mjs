import { describe, it, expect } from "vitest";
import { defaultCombatDefaults, readCombatDefaults, ruleOf, isCombatMode } from "../src/core/attacks/defaults.mjs";
import { newAttack, newResult, overlappingRanges, rangeGaps, attacksOf } from "../src/core/attacks/attacks.mjs";
import { resolveTest, pickResults, critRow, costsDue, momentOf, combineRollMode, animFor, stealFrom, critFumble } from "../src/core/attacks/engine.mjs";
import { defaultItemRules, validateItemRules } from "../src/core/items/rules.mjs";

const D = defaultCombatDefaults();
const die = (o = {}) => ({ id: "d1", name: "Hit", label: "Slashing", mode: "fixed", count: 2, faces: 2, modifier: { kind: "none" }, bonus: 0, rollMode: "normal", purpose: "damage", ...o });
const sword = () => {
  const a = newAttack("normal", "Normal attack", "r1");
  a.test.modifier = { kind: "attribute", key: "str" };
  a.test.counter.modifier = { kind: "attribute", key: "dex" };
  a.results = [newResult("sweep", "range", { from: 1, to: 15, name: "Sweep", dice: [die()] }),
    newResult("strong", "range", { from: 16, to: null, name: "Strong", dice: [die({ id: "d2", count: 1, faces: 10 })] }),
    newResult("miss", "miss")];
  return a;
};
const withCombat = (attacks) => ({ ...defaultItemRules(), combat: { attacks } });
const r = (face, bonus = 0) => ({ faces: [face], total: face + bonus });

describe("combat defaults (module setting)", () => {
  it("reads safely: unknown versions and bad fields fall back; Basic by default", () => {
    expect(readCombatDefaults(null)).toEqual(D);
    expect(D).toMatchObject({ mode: "basic", crit: "max", fumble: "note", tie: "attacker", dodged: "none", rangeBasis: "natural", autoRoll: "off" });
    expect(readCombatDefaults({ schemaVersion: 2, mode: "combat" }).mode).toBe("basic");
    const s = readCombatDefaults({ schemaVersion: 1, mode: "combat", crit: "double", tie: "nope", linger: 9999 });
    expect([s.mode, s.crit, s.tie, s.linger, isCombatMode(s)]).toEqual(["combat", "double", "attacker", 30, true]);
  });
  it("a test's own rule wins over the world's; 'default' means the world's", () => {
    expect(ruleOf({ crit: "default" }, "crit", { ...D, crit: "double" })).toBe("double");
    expect(ruleOf({ crit: "note" }, "crit", { ...D, crit: "double" })).toBe("note");
    expect(ruleOf({}, "tie", null)).toBe("attacker");
  });
});

describe("attacks on items (validation)", () => {
  it("items without combat stay valid; a new attack is valid", () => {
    expect(validateItemRules(defaultItemRules())).toEqual([]);
    expect(validateItemRules(withCombat([sword(), newAttack("flame", "Flame attack", "h")]))).toEqual([]);
    expect(attacksOf(withCombat([sword()])).map((a) => a.id)).toEqual(["normal"]);
  });
  it("dice rows in results are checked like item dice; costs need a moment", () => {
    const a = sword();
    a.results[0].dice[0].faces = 1;
    a.costs = [{ id: "c1", resource: "mp", amount: 5, when: "later" }];
    const errs = validateItemRules(withCombat([a]));
    expect(errs.some((e) => e.startsWith("combat.attacks[0].results[0].dice[0].faces"))).toBe(true);
    expect(errs.some((e) => e.startsWith("combat.attacks[0].costs[0].when"))).toBe(true);
  });
  it("overlapping ranges are refused; gaps are found for the warning", () => {
    const a = sword();
    a.results[1].from = 15;
    expect(overlappingRanges(a.results)).toEqual([[0, 1]]);
    expect(validateItemRules(withCombat([a])).some((e) => e.includes("overlaps the range in row 1"))).toBe(true);
    const b = sword();
    b.results[1].from = 18;
    expect(rangeGaps(b.results, 1, 20)).toEqual([{ from: 16, to: 17 }]);
    expect(rangeGaps(sword().results, 1, 20)).toEqual([]);
  });
  it("bad rule overrides, CD and animations name their field", () => {
    const a = sword();
    Object.assign(a.test, { tie: "coin", against: "cd", cd: { op: "between", value: 10, max: 5 } });
    a.anims = [{ id: "x", basis: "natural", op: "is", value: 20, preset: "confetti" }];
    const errs = validateItemRules(withCombat([a]));
    for (const f of ["test.tie", "test.cd.max", "anims[0].preset"]) expect(errs.some((e) => e.includes(f))).toBe(true);
  });
});

describe("combat engine: the brief's examples", () => {
  it("sword: 1d20+STR beats the goblin's 1d20+AGI; die face 14 → Sweep; 16+ → Strong", () => {
    const a = sword();
    const d = resolveTest(a.test, D, r(14, 3), r(10, 2));
    expect(d).toMatchObject({ outcome: "win", natural: 14, total: 17, margin: 5, why: "beat" });
    expect(pickResults(a, D, d).rows.map((x) => x.result.name)).toEqual(["Sweep"]);
    const strong = resolveTest(a.test, D, r(17, 3), r(3));
    expect(pickResults(a, D, strong).rows.map((x) => x.result.name)).toEqual(["Strong"]);
  });
  it("ranges on the total when set: 14 + 5 = 19 → Strong", () => {
    const a = sword();
    a.test.rangeBasis = "total";
    expect(pickResults(a, D, resolveTest(a.test, D, r(14, 5), r(2))).rows[0].result.name).toBe("Strong");
  });
  it("natural 20 always wins and applies the crit rule; natural 1 stays a note unless the rule says miss", () => {
    const a = sword();
    const crit = resolveTest(a.test, D, r(20, 0), r(19, 9));
    expect(crit).toMatchObject({ outcome: "win", crit: true, why: "crit" });
    expect(pickResults(a, D, crit).crit).toBe("max");
    const fum = resolveTest(a.test, D, r(1, 40), r(2));
    expect(fum).toMatchObject({ outcome: "win", fumble: true });
    expect(resolveTest({ ...a.test, fumble: "miss" }, D, r(1, 40), r(2))).toMatchObject({ outcome: "loss", why: "fumble" });
    expect(critFumble({ ...a.test, critAt: 19 }, r(19)).crit).toBe(true);
  });
  it("ties follow the rule: attacker, defender, reroll or the GM", () => {
    const t = sword().test;
    expect(resolveTest(t, D, r(10), r(10)).outcome).toBe("win");
    expect(resolveTest({ ...t, tie: "defender" }, D, r(10), r(10)).outcome).toBe("loss");
    expect(resolveTest({ ...t, tie: "reroll" }, D, r(10), r(10)).outcome).toBe("reroll");
    expect(resolveTest(t, { ...D, tie: "gm" }, r(10), r(10)).outcome).toBe("ask");
  });
  it("fireball: 5 MP on use; a dodge does half damage when set", () => {
    const f = newAttack("fire", "Fireball", "hit");
    f.results[0].dice = [die({ count: 2, faces: 6 })];
    f.costs = [{ id: "c", resource: "mp", amount: 5, when: "use" }];
    f.test.dodged = "half";
    expect(costsDue(f, "use").map((c) => c.amount)).toEqual([5]);
    const d = resolveTest(f.test, D, r(8), r(15));
    expect(d.outcome).toBe("loss");
    expect(pickResults(f, D, d).rows.map((x) => [x.result.on, x.scale])).toEqual([["hit", 0.5]]);
  });
  it("speed debuff: 5 MP only on a win", () => {
    const s = newAttack("slow", "Slow", "hit");
    s.costs = [{ id: "c", resource: "mp", amount: 5, when: "win" }];
    const win = resolveTest(s.test, D, r(15), r(4)), loss = resolveTest(s.test, D, r(3), r(4));
    expect(costsDue(s, momentOf(win)).length).toBe(1);
    expect(costsDue(s, momentOf(loss)).length).toBe(0);
  });
  it("a CD: at least, exactly, between", () => {
    const t = { ...sword().test, against: "cd", cd: { op: "atLeast", value: 15, max: null } };
    expect(resolveTest(t, D, r(12, 3)).outcome).toBe("win");
    expect(resolveTest({ ...t, cd: { op: "exact", value: 15 } }, D, r(12, 4)).outcome).toBe("loss");
    expect(resolveTest({ ...t, cd: { op: "between", value: 5, max: 8 } }, D, r(6)).outcome).toBe("win");
  });
});

describe("combat engine: crits, roll modes, animations, steal", () => {
  it("double doubles the dice; max maximizes; fixed numbers stay", () => {
    expect(critRow(die(), "double").count).toBe(4);
    expect(critRow(die(), "max").maximize).toBe(true);
    expect(critRow(die({ kind: "fixed", amount: 4 }), "max")).toEqual(die({ kind: "fixed", amount: 4 }));
  });
  it("advantage and disadvantage cancel; the reasons are kept", () => {
    expect(combineRollMode([{ mode: "advantage", why: "Spider-slayer" }])).toEqual({ mode: "advantage", why: ["Spider-slayer"] });
    expect(combineRollMode([{ mode: "advantage" }, { mode: "disadvantage", why: "Blinded" }]).mode).toBe("normal");
    expect(combineRollMode([]).mode).toBe("normal");
  });
  it("the first matching animation plays", () => {
    const anims = [{ id: "a", basis: "natural", op: "max" , preset: "angel" }, { id: "b", basis: "total", op: "atLeast", value: 15, preset: "emerald" }];
    expect(animFor(anims, { natural: 20, total: 23, low: 1, high: 20 }).preset).toBe("angel");
    expect(animFor(anims, { natural: 12, total: 16, low: 1, high: 20 }).preset).toBe("emerald");
    expect(animFor(anims, { natural: 3, total: 5, low: 1, high: 20 })).toBeNull();
  });
  it("steal MP from a Ghoul, HP from anyone else, as much as the damage", () => {
    const steal = { amount: "damage", resource: "hp", byCategory: [{ cat: "ghoul", resource: "mp" }] };
    expect(stealFrom(steal, ["ghoul"], 7)).toEqual({ resource: "mp", amount: 7 });
    expect(stealFrom(steal, ["human"], 7.6)).toEqual({ resource: "hp", amount: 7 });
    expect(stealFrom({ ...steal, amount: 3 }, [], 99)).toEqual({ resource: "hp", amount: 3 });
  });
});
