import { describe as group, it, expect } from "vitest";
import { parseFormula, evaluate, describe, formulaProblem, evaluateCalculated, usesItself, refsOf } from "../src/core/formula/formula.mjs";

const vals = { "a:for": 12, "a:vel": 6, "a:ki": 40, "a:controle": 20, "r:ki.max": 80, "a:for.mod": 2, lv: 3 };
const key = (r) => (r.kind === "lv" ? "lv" : `${r.kind}:${r.id}${r.field ? `.${r.field}` : ""}`);
const resolve = (r) => vals[key(r)];
const names = { "a:for": "FOR", "a:vel": "VEL", "a:ki": "Ki", "a:controle": "Controle", "c:kie": "Ki Efetivo" };
const nameOf = (r) => names[key(r)] ?? key(r);
const run = (t) => evaluate(parseFormula(t).ast, resolve);

group("formula engine (ADR 0018)", () => {
  it("does the maths with the usual order", () => {
    expect(run("{a:for} × 2 + 5")).toBe(29);
    expect(run("({a:vel} + {a:for}) * 2")).toBe(36);
    expect(run("10 - 2 - 3")).toBe(5);
    expect(run("-{a:vel} + 1")).toBe(-5);
    expect(run("max({a:vel}, 10) + floor(7 / 2)")).toBe(13);
    expect(run("{a:ki} × ({a:controle} ÷ 100)")).toBe(8);
    expect(run("5 / 0")).toBe(0);
    expect(run("{r:ki.max} + {a:for.mod} + {lv}")).toBe(85);
    expect(run("0,5 * 4")).toBe(2);
    expect(parseFormula("").ast).toBeNull();
  });
  it("says what is wrong in words", () => {
    expect(parseFormula("{a:for} +").message).toBe("the formula ends too early");
    expect(parseFormula("({a:for} + 2").message).toBe("a ) is missing");
    expect(parseFormula("2 3").message).toBe("two values with no sign between them");
    expect(parseFormula("FOR + 2").message).toBe('"FOR" is not a known name');
    expect(formulaProblem("{a:gone} + 1", (r) => r.id !== "gone", () => "Gone")).toBe("Gone no longer exists");
  });
  it("writes the formula for people, with numbers when asked", () => {
    const ast = parseFormula("{a:for} + ({c:kie} / 2)").ast;
    expect(describe(ast, nameOf)).toBe("FOR + Ki Efetivo ÷ 2");
    expect(describe(parseFormula("({a:for} + {a:vel}) * 2").ast, nameOf)).toBe("(FOR + VEL) × 2");
    expect(describe(parseFormula("10 - (2 - 3)").ast, nameOf)).toBe("10 − (2 − 3)");
    expect(describe(ast, nameOf, (r) => (r.kind === "c" ? 8 : resolve(r)))).toBe("FOR 12 + Ki Efetivo 8 ÷ 2");
    expect(refsOf(ast).map(key)).toEqual(["a:for", "c:kie"]);
  });
  it("calculated values use each other, and a loop is caught", () => {
    const list = [{ id: "kie", formula: "{a:ki} * ({a:controle} / 100)" }, { id: "soco", formula: "{a:for} + {c:kie} / 2" }, { id: "x", formula: "{c:y} + 1" }, { id: "y", formula: "{c:x}" }];
    const r = evaluateCalculated(list, resolve);
    expect(r.values.kie).toBe(8);
    expect(r.values.soco).toBe(16);
    expect(r.problems.x ?? r.problems.y).toBe("uses itself");
    expect(usesItself(list, "x")).toBe(true);
    expect(usesItself(list, "soco")).toBe(false);
  });
});

import { defaultProgressionConfig, normalizeProgressionConfig } from "../src/core/progression/config.mjs";
import { formulaNames, resolverFor, formulaLabel } from "../src/core/progression/calculated.mjs";
import { addEntry } from "../src/core/progression/config-edit.mjs";
group("calculated values and Buxa-only attributes (ADR 0018)", () => {
  const cfg = () => {
    const c = defaultProgressionConfig();
    c.attributes[0] = { ...c.attributes[0], id: "ki", label: "Ki", tag: "KI", ability: "none" };
    c.calculated = [{ id: "kie", label: "Ki Efetivo", tag: "KIE", formula: "{a:ki} * ({a:dex} / 100)", show: true }];
    return c;
  };
  it("accepts a Buxa-only attribute and a good formula", () => {
    expect(normalizeProgressionConfig(cfg()).errors).toEqual([]);
  });
  it("names the problem: unknown names, a loop, a broken formula", () => {
    const c = cfg();
    c.calculated.push({ id: "a", label: "A", formula: "{c:b}" }, { id: "b", label: "B", formula: "{c:a} + 1" }, { id: "x", label: "X", formula: "{a:gone} +" });
    const errs = normalizeProgressionConfig(c).errors;
    expect(errs).toContain("calculated[1].formula: uses itself (through the other values)");
    expect(errs).toContain("calculated[3].formula: the formula ends too early");
  });
  it("lists the names a formula may use and reads a character's numbers", () => {
    const names = formulaNames(cfg()).map((n) => n.label);
    expect(names).toEqual(expect.arrayContaining(["KI", "Health", "Health max", "Ki Efetivo", "Level"]));
    const st = { attributes: { ki: { value: 40, modifier: 8 } }, resources: [{ id: "hp", value: 5, max: 20 }], proficiencies: [], level: 3 };
    const r = resolverFor(st, { kie: 8 });
    expect([r({ kind: "a", id: "ki" }), r({ kind: "a", id: "ki", field: "mod" }), r({ kind: "r", id: "hp", field: "max" }), r({ kind: "c", id: "kie" }), r({ kind: "lv" })]).toEqual([40, 8, 20, 8, 3]);
    expect(formulaLabel(cfg(), "{a:ki} * 2")).toBe("KI × 2");
  });
  it("adds a calculated value with a free id", () => {
    const c = addEntry(addEntry(defaultProgressionConfig(), "calculated"), "calculated");
    expect(c.calculated.map((x) => x.id)).toEqual(["calc1", "calc2"]);
  });
});

import { resolveDice } from "../src/core/items/dice.mjs";
import { validateItemRules, defaultItemRules } from "../src/core/items/rules.mjs";
group("damage rows: Range and Fixed (ADR 0018)", () => {
  const stats = { attributes: { for: { value: 12, mod: 3 } }, proficiencies: {}, formula: { resolve: (r) => ({ "a:for": 12, "c:kie": 8 })[`${r.kind}:${r.id}`], nameOf: (r) => ({ for: "FOR", kie: "Ki Efetivo" })[r.id] } };
  const base = { id: "d", name: "", label: "Damage", mode: "fixed", count: 1, faces: 6, modifier: { kind: "attribute", key: "for" }, bonus: 0, rollMode: "normal" };
  it("range rolls a real roll between the numbers, plus the modifier", () => {
    const r = resolveDice({ ...base, kind: "range", min: 15, max: 35 }, stats);
    expect(r).toMatchObject({ formula: "15–35 + 3", min: 18, max: 38, roll: "1d21+17" });
    const none = resolveDice({ ...base, kind: "range", min: 15, max: 35 }, null, { modifierName: "STR" });
    expect(none).toMatchObject({ known: false, formula: "15–35 + STR", base: "15–35" });
  });
  it("fixed is a number plus the modifier, or a formula with its steps", () => {
    expect(resolveDice({ ...base, kind: "fixed", amount: 5 }, stats)).toMatchObject({ formula: "8", roll: "8", min: 8, max: 8 });
    const f = resolveDice({ ...base, kind: "fixed", useFormula: true, formula: "{a:for} + ({c:kie} / 2)" }, stats);
    expect(f).toMatchObject({ formula: "16", roll: "16", steps: "FOR 12 + Ki Efetivo 8 ÷ 2" });
    const words = resolveDice({ ...base, kind: "fixed", useFormula: true, formula: "{a:for} * 2" }, null, { formulaWords: () => "FOR × 2" });
    expect(words).toMatchObject({ known: false, formula: "FOR × 2" });
  });
  it("checks the new rows", () => {
    const rules = (d) => ({ ...defaultItemRules(), dice: [{ ...base, ...d }] });
    expect(validateItemRules(rules({ kind: "range", min: 15, max: 35 }))).toEqual([]);
    expect(validateItemRules(rules({ kind: "range", min: 40, max: 35 })).join()).toContain("dice[0].max");
    expect(validateItemRules(rules({ kind: "fixed", useFormula: true, formula: "{a:for} +" })).join()).toContain("the formula ends too early");
    expect(validateItemRules(rules({ kind: "spell" })).join()).toContain("dice, range or fixed");
  });
});

group("formulas for resource max, initiative and DR (ADR 0018 phase 3)", () => {
  it("checks each Number / Formula choice on its own", () => {
    const c = defaultProgressionConfig();
    c.resources[0] = { ...c.resources[0], maxSource: "formula", maxFormula: "10 + ({a:con} * 2)" };
    c.otherStats.initiative = { ...c.otherStats.initiative, enabled: true, source: "formula", formula: "{a:dex} + {a:wis} - {a:str}" };
    c.otherStats.damageReduction = { ...c.otherStats.damageReduction, source: "formula", formula: "" };
    expect(normalizeProgressionConfig(c).errors).toEqual(["otherStats.damageReduction.Formula: write the formula"]);
    c.otherStats.damageReduction.formula = "{a:nope}";
    expect(normalizeProgressionConfig(c).errors[0]).toContain("no longer exists");
    c.otherStats.damageReduction.source = "magic";
    expect(normalizeProgressionConfig(c).errors).toEqual(["otherStats.damageReduction.Source: character or formula"]);
  });
});

group("custom progression (ADR 0018 phase 4)", () => {
  it("names the progression in formulas and refuses a formula that uses itself", () => {
    const c = defaultProgressionConfig();
    c.level.custom = { enabled: true, label: "Power Level", source: "formula", formula: "({a:str} + {a:dex}) / 100" };
    expect(normalizeProgressionConfig(c).errors).toEqual([]);
    expect(formulaNames(c).find((n) => n.ref === "lv").label).toBe("Power Level");
    c.level.custom.formula = "{lv} + 1";
    expect(normalizeProgressionConfig(c).errors).toContain("level.custom.Formula: uses itself");
    expect(resolverFor({ level: 3, progression: 12 })({ kind: "lv" })).toBe(12);
  });
  it("old worlds get the custom progression switched off", () => {
    expect(normalizeProgressionConfig({ level: { enabled: true, label: "Level", startingLevel: 1, permission: "gm" } }).value.level.custom).toMatchObject({ enabled: false, source: "gm" });
  });
});

import { planRolls, rollCosts, rollText, validateRollPlan } from "../src/core/items/roll-plan.mjs";
group("several rolls on one item (board 92)", () => {
  const cut = { id: "c", name: "Cut", label: "Damage", mode: "fixed", count: 1, faces: 8, modifier: { kind: "none" }, bonus: 3, rollMode: "normal" };
  const sweep = { ...cut, id: "s", name: "Sweep", count: 2, faces: 4, cost: { resource: "st", amount: 5 } };
  it("plans each, all added, or asks; a chosen roll is made alone", () => {
    // Owner 2026-12-05: not set → ask which one; "each" when the item says so.
    expect(planRolls({}, [cut, sweep])).toMatchObject({ mode: "pick", chosen: [], ask: true });
    expect(planRolls({ rollUse: "each" }, [cut, sweep])).toMatchObject({ mode: "each", chosen: [cut, sweep], ask: false });
    expect(planRolls({ rollUse: "sum" }, [cut, sweep]).mode).toBe("sum");
    expect(planRolls({ rollUse: "pick" }, [cut, sweep])).toMatchObject({ ask: true, chosen: [] });
    expect(planRolls({ rollUse: "pick" }, [cut, sweep], 1)).toMatchObject({ chosen: [sweep], ask: false });
    expect(planRolls({ rollUse: "pick" }, [cut, sweep], "all")).toMatchObject({ mode: "each", chosen: [cut, sweep] });
    expect(planRolls({ rollUse: "pick" }, [cut])).toMatchObject({ chosen: [cut], ask: false });
  });
  it("adds up costs and names each roll in its dice text", () => {
    expect(rollCosts([cut, sweep, sweep])).toEqual([{ resource: "st", amount: 10 }]);
    expect(rollText(cut, { known: true, count: 1, faces: 8, flat: 3 })).toBe("1d8[Cut]+3");
    expect(rollText({ ...cut, kind: "range" }, { known: true, roll: "1d21+17" })).toBe("1d21[Cut]+17");
    const errs = []; validateRollPlan({ rollUse: "x", dice: [{ cost: { amount: 3 } }] }, (f, m) => errs.push(`${f}: ${m}`));
    expect(errs).toEqual(["rollUse: each, sum or pick", "dice[0].cost.resource: pick a resource"]);
  });
});

import { fieldsFor, patchFor } from "../src/core/editor/doc-edit.mjs";
group("quick edit fits what is selected (board 92)", () => {
  const ids = (type, docs) => fieldsFor(type, docs).map((f) => f.id);
  it("kind-only fields show only when every selected thing is that kind", () => {
    const npc = { source: { type: "npc" } };
    const pc = { source: { type: "character" } };
    expect(ids("Actor", [npc, npc])).toEqual(expect.arrayContaining(["hpMax", "cr", "npcKind"]));
    expect(ids("Actor", [npc, pc])).toEqual(expect.arrayContaining(["hpMax", "walk"]));
    expect(ids("Actor", [npc, pc])).not.toContain("cr");
    const sword = { source: {}, rules: { kind: "item" } };
    const spell = { source: {}, rules: { kind: "magic" } };
    expect(ids("Item", [sword])).toEqual(expect.arrayContaining(["weight", "price", "quantity", "typeLabel"]));
    expect(ids("Item", [sword, spell])).not.toContain("weight");
    expect(ids("Item", [sword, spell])).toContain("typeLabel");
  });
  it("an NPC's kind writes the flag with its version; a type label goes into the rules", () => {
    expect(patchFor("Actor", { npcKind: "boss" }, { type: "npc" }, null).update).toEqual({ "flags.buxaframework.npc.kind": "boss", "flags.buxaframework.npc.schemaVersion": 1 });
    expect(patchFor("Item", { typeLabel: "Sword" }, {}, { rarity: "rare" }).rules).toEqual({ rarity: "rare", typeLabel: "Sword" });
  });
});
