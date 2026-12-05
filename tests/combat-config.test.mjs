import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import Handlebars from "handlebars";
import { combatConfigView, combatEdit, wireCombatConfig } from "../src/ui/apps/combat-config.mjs";
import { combatRulesRow, combatRulesValue } from "../src/ui/apps/combat-defaults-row.mjs";
import { buildConfigNav } from "../src/ui/apps/config-nav.mjs";
import { defaultCombatDefaults } from "../src/core/attacks/defaults.mjs";
import { defaultItemRules, validateItemRules } from "../src/core/items/rules.mjs";

const L = (k) => k;
const F = (k, d) => `${k}:${JSON.stringify(d)}`;
const env = { L, F, defaults: defaultCombatDefaults(), attributes: [{ key: "str", label: "Strength" }], resources: [{ id: "mp", label: "MP" }],
  effects: [{ uuid: "Item.burn", name: "Burn" }], stacks: [{ uuid: "Item.bleed", name: "Bleed" }], cats: [{ id: "c1", name: "Fire" }] };

function wired(start) {
  let draft = start;
  let sel = 0;
  const handlers = {};
  let n = 0;
  wireCombatConfig({ contains: () => true }, { scope: { listen: (_t, type, fn) => { handlers[type] = fn; } }, get: () => draft, set: (next) => { draft = next; },
    select: (i) => { sel = i; }, newId: () => `id${(n += 1)}`, L });
  const click = (data) => handlers.click({ preventDefault() {}, target: { closest: () => ({ dataset: data }) } });
  return { click, get draft() { return draft; }, set draft(d) { draft = d; }, get sel() { return sel; } };
}

describe("Configure → Combat", () => {
  it("starts empty; + Attack makes a valid attack against their roll, with a Hit result", () => {
    const w = wired(defaultItemRules());
    expect(combatConfigView(w.draft, env)).toMatchObject({ empty: true, firstEffect: "Item.burn", firstStack: "Item.bleed", firstCat: "c1" });
    w.click({ cmb: "add-attack" });
    expect(w.draft.combat.attacks).toHaveLength(1);
    expect(validateItemRules(w.draft)).toEqual([]);
    const v = combatConfigView(w.draft, env);
    expect(v.attacks).toEqual([{ k: 0, name: "BUXA.Cmb.FirstAttack", on: true }]);
    expect(v.a.test).toMatchObject({ isActor: true, isCd: false, top: 20, low: 1 });
    expect(v.a.test.crit[0]).toMatchObject({ value: "default", selected: true, label: expect.stringContaining("BUXA.Cmb.Rule.crit.max") });
    expect(v.a.results.map((r) => r.on)).toEqual(["hit"]);
    expect(v.a.addable.map((x) => x.on)).toEqual(["miss", "dodged", "crit", "fumble", "maxDamage", "range"]);
  });

  it("builds a Sweep / Strong attack: ranges, dice, effect, stack, steal, costs and an animation stay valid", () => {
    const w = wired(defaultItemRules());
    w.click({ cmb: "add-attack" });
    const base = "combat.attacks.0";
    w.click({ cmb: "del", cmbPath: `${base}.results`, cmbIndex: "0" });
    w.click({ cmb: "add-result", cmbOn: "range", cmbPath: `${base}.results` });
    w.draft = combatEdit(w.draft, `${base}.results.0.to`, "15");
    w.click({ cmb: "add-result", cmbOn: "range", cmbPath: `${base}.results` });
    expect(w.draft.combat.attacks[0].results.map((r) => [r.from, r.to])).toEqual([[1, 15], [16, null]]);
    w.click({ cmb: "add-dice", cmbPath: `${base}.results.0.dice` });
    w.click({ cmb: "add-fx", cmbPath: `${base}.results.1.attached`, cmbFirst: "Item.burn" });
    w.click({ cmb: "add-stack", cmbPath: `${base}.results.1.stacks`, cmbFirst: "Item.bleed" });
    w.click({ cmb: "add-steal", cmbPath: `${base}.results.1.steal` });
    w.click({ cmb: "add-cost", cmbWhen: "1", cmbPath: `${base}.costs` });
    w.click({ cmb: "add-anim", cmbPath: `${base}.anims` });
    let d = w.draft;
    d = { ...d, combat: { attacks: [{ ...d.combat.attacks[0], costs: [{ ...d.combat.attacks[0].costs[0], resource: "mp" }] }] } };
    d.combat.attacks[0].results[1].steal.resource = "mp";
    expect(validateItemRules(d)).toEqual([]);
    const v = combatConfigView(d, env);
    expect(v.a.ranges.gaps).toBe("");
    expect(v.a.ranges.bar).toHaveLength(20);
    expect(v.a.results[1]).toMatchObject({ isRange: true, from: 16, to: "", steal: { damage: true } });
    expect(v.a.results[1].fx[0].opts[0]).toMatchObject({ value: "Item.burn", selected: true });
    expect(v.a.costs[0].when.find((o) => o.selected).value).toBe("use");
    expect(v.a.anims[0]).toMatchObject({ needsValue: false, between: false });
  });

  it("edits that need more than a value: no test, a CD between, crit from, a bad preset", () => {
    const w = wired(defaultItemRules());
    w.click({ cmb: "add-attack" });
    const base = "combat.attacks.0";
    let d = combatEdit(w.draft, `${base}.test.cd.op`, "between");
    expect(d.combat.attacks[0].test.cd).toMatchObject({ op: "between", value: 10, max: 15 });
    d = combatEdit(d, `${base}.test.critAt`, "19");
    expect(d.combat.attacks[0].test.critAt).toBe(19);
    d = combatEdit(d, `${base}.test.critAt`, "");
    expect(d.combat.attacks[0].test.critAt).toBeNull();
    expect(combatEdit(d, `${base}.anims.0.preset`, "nope")).toBe(d);
    expect(combatEdit(d, "dice.0.count", "2")).toBeNull();
    d = combatEdit(d, `${base}.test.on`, false);
    expect(d.combat.attacks[0].test).toBeNull();
    expect(combatConfigView(d, env).a).toMatchObject({ hasTest: false, test: null, ranges: null });
    expect(validateItemRules(d)).toEqual([]);
    d = combatEdit(d, `${base}.test.on`, true);
    expect(d.combat.attacks[0].test.faces).toBe(20);
  });

  it("several attacks: pick, delete; deleting the last one removes combat", () => {
    const w = wired(defaultItemRules());
    w.click({ cmb: "add-attack" });
    w.click({ cmb: "add-attack" });
    expect(w.sel).toBe(1);
    expect(combatConfigView(w.draft, { ...env, sel: 1 }).attacks.map((a) => a.on)).toEqual([false, true]);
    w.click({ cmb: "pick", cmbIndex: "0" });
    expect(w.sel).toBe(0);
    w.click({ cmb: "del-attack", cmbIndex: "1" });
    w.click({ cmb: "del-attack", cmbIndex: "0" });
    expect(w.draft.combat).toBeUndefined();
  });

  it("the left list shows Combat instead of Dice and Usage in combat mode", () => {
    const draft = { ...defaultItemRules(), combat: { attacks: [{ name: "Slash" }] } };
    const tabs = (c) => [...buildConfigNav(c, draft, { L, F }).used, ...buildConfigNav(c, draft, { L, F }).unused].map((e) => e.tab);
    const on = tabs({ cmb: {} });
    expect(on).toContain("combat");
    expect(on).not.toContain("fn-dice");
    expect(on).not.toContain("fn-cost");
    expect(tabs({ cmb: null })).toContain("fn-dice");
  });

  it("the template renders a full attack", () => {
    const hb = Handlebars.create();
    hb.registerHelper("localize", (k) => k);
    const tpl = hb.compile(readFileSync(new URL("../templates/combat/attack-config.hbs", import.meta.url), "utf8"));
    const w = wired(defaultItemRules());
    w.click({ cmb: "add-attack" });
    w.click({ cmb: "add-dice", cmbPath: "combat.attacks.0.results.0.dice" });
    w.click({ cmb: "add-steal", cmbPath: "combat.attacks.0.results.0.steal" });
    w.click({ cmb: "add-cat", cmbPath: "combat.attacks.0.results.0.steal.byCategory", cmbFirst: "c1" });
    const cmb = combatConfigView(w.draft, env);
    const html = tpl(cmb, { data: { root: { cmb } } });
    expect(html).toContain('data-path="combat.attacks.0.name"');
    expect(html).toContain('data-path="combat.attacks.0.test.counter.faces"');
    expect(html).toContain('data-cmb-path="combat.attacks.0.results.0.dice"');
    expect(html).toContain('data-path="combat.attacks.0.results.0.dice.0.faces"');
    expect(html).toContain('data-path="combat.attacks.0.results.0.steal.byCategory.0.cat"');
    expect(html).toContain('data-cmb="del" data-cmb-path="combat.attacks.0.results" data-cmb-index="0"');
    expect(html).toContain('data-cmb-path="combat.attacks.0.costs"');
    expect(html).toContain('data-path="combat.attacks.0.test.crit"');
    expect(html).toContain('data-cmb-first="Item.burn"');
    expect(html).not.toMatch(/data-path="\./);
  });
});

describe("Buxa settings → Combat dice", () => {
  it("shows the mode and, in Combat, every house rule", () => {
    expect(combatRulesRow("combatDefaults", null, L)).toMatchObject({ on: false, modes: [{ id: "basic", on: true }, { id: "combat", on: false }] });
    const row = combatRulesRow("combatDefaults", { ...defaultCombatDefaults(), mode: "combat", tie: "gm" }, L);
    expect(row.on).toBe(true);
    expect(row.rules.find((r) => r.id === "tie").options.find((o) => o.on).id).toBe("gm");
  });
  it("writes one field at a time and refuses bad values", () => {
    const cur = defaultCombatDefaults();
    expect(combatRulesValue({ current: cur, field: "mode", value: "combat" })).toMatchObject({ ok: true, value: { mode: "combat", tie: "attacker" } });
    expect(combatRulesValue({ current: cur, field: "tie", value: "reroll" }).value.tie).toBe("reroll");
    expect(combatRulesValue({ current: cur, field: "diceOverTokens", value: false }).value.diceOverTokens).toBe(false);
    expect(combatRulesValue({ current: cur, field: "linger", value: "45" }).value.linger).toBe(45);
    expect(combatRulesValue({ current: cur, field: "linger", value: "9999" }).ok).toBe(false);
    expect(combatRulesValue({ current: cur, field: "tie", value: "coin" }).ok).toBe(false);
    expect(combatRulesValue({ current: cur, field: "schemaVersion", value: 2 }).ok).toBe(false);
  });
});
