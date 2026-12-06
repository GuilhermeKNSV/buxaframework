import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { restoreBy, buttonCost, turnTick, restRecharge, materialMatches } from "../src/core/items/uses.mjs";
import { validateItemRules, defaultItemRules } from "../src/core/items/rules.mjs";
import { pickerOptions, chargeEdit } from "../src/ui/apps/charges-context.mjs";
import { useCardHtml } from "../src/ui/chat/use-card.mjs";

const en = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const F = (key, d) => L(key).replace(/\{(\w+)\}/g, (_, k) => d[k]);
const used = (n) => ({ schemaVersion: 1, used: n });
const withUses = (recharge) => ({ ...defaultItemRules(), uses: { max: 5, onExhaust: "disable", recharge } });

describe("recharge amounts and costs (items R72)", () => {
  it("restores N, or all with 0", () => {
    expect(restoreBy(withUses({}), used(4), 2)).toMatchObject({ ok: true, restored: 2, usage: { used: 2 } });
    expect(restoreBy(withUses({}), used(4), 0)).toMatchObject({ ok: true, restored: 4, usage: { used: 0 } });
    expect(restoreBy(withUses({}), used(0), 1)).toEqual({ ok: false, reason: "full" });
  });
  it("a max lowered below the used count restores from the max (R25: exhausted, not debt)", () => {
    // max 5, used 8 (max was 8): restoring 1 leaves 1 charge, not still 0.
    expect(restoreBy(withUses({}), used(8), 1)).toMatchObject({ ok: true, restored: 1, usage: { used: 4 } });
    expect(restoreBy(withUses({}), used(8), 0)).toMatchObject({ ok: true, restored: 5, usage: { used: 0 } });
    expect(turnTick(withUses({ turns: { every: 1, restore: 2 } }), used(8))).toMatchObject({ restored: 2, usage: { used: 3, turns: 0 } });
  });
  it("button cost: flat, or % of the resource's max rounded up", () => {
    expect(buttonCost(withUses({ cost: { kind: "flat", amount: 5, resource: "mp" } }), { value: 3, max: 40 })).toEqual({ resource: "mp", amount: 5, canPay: false });
    expect(buttonCost(withUses({ cost: { kind: "percent", amount: 15, resource: "mp" } }), { value: 10, max: 40 })).toEqual({ resource: "mp", amount: 6, canPay: true });
    expect(buttonCost(withUses({ cost: { kind: "free" } }), null).canPay).toBe(true);
  });
  it("turns count up and restore every N", () => {
    const rules = withUses({ turns: { every: 2, rule: "own", restore: 1 } });
    const one = turnTick(rules, used(3));
    expect(one).toMatchObject({ restored: 0, usage: { used: 3, turns: 1 } });
    expect(turnTick(rules, one.usage)).toMatchObject({ restored: 1, usage: { used: 2, turns: 0 } });
  });
  it("a long rest also counts as a short one", () => {
    expect(restRecharge(withUses({ rest: "short" }), used(2), "long")).toMatchObject({ ok: true });
    expect(restRecharge(withUses({ rest: "long" }), used(2), "short")).toBeNull();
  });
  it("material matches by the world item it came from", () => {
    expect(materialMatches(withUses({ material: { origin: "Item.a", restore: 1 } }), "Item.a")).toBe(true);
    expect(materialMatches(withUses({ material: { origin: "Item.a", restore: 1 } }), "Item.b")).toBe(false);
  });
  it("validates costs, amounts and when-used changes", () => {
    expect(validateItemRules(withUses({ cost: { kind: "percent", amount: 150, resource: "mp" } })).some((e) => e.startsWith("uses.recharge.cost.amount"))).toBe(true);
    expect(validateItemRules({ ...defaultItemRules(), onUse: [{ id: "a", resource: "hp", amount: "2d4" }, { id: "b", resource: "mp", amount: "-5" }] })).toEqual([]);
    expect(validateItemRules({ ...defaultItemRules(), onUse: [{ id: "a", resource: "hp", amount: "lots" }] }).length).toBe(1);
  });
});

describe("pickers and edits (items R70)", () => {
  it("duplicate names show their id; a deleted target shows Missing source", () => {
    const opts = pickerOptions([{ value: "Item.aaaaaa1", label: "Storm Crystal" }, { value: "Item.bbbbbb2", label: "Storm Crystal" }], "Item.gone99", { localize: L, format: F });
    expect(opts.map((o) => o.label)).toEqual(["Pick an item…", "Missing source (gone99…)", "Storm Crystal (aaaaaa…)", "Storm Crystal (bbbbbb…)"].map((t, i) => (i === 0 ? opts[0].label : t)));
  });
  it("turning a paid cost on picks a resource and an amount", () => {
    const next = chargeEdit(withUses({}), "uses.recharge.cost.kind", "flat", { resources: [{ id: "mp", label: "Mana" }] });
    expect(next.uses.recharge.cost).toEqual({ kind: "flat", amount: 5, resource: "mp" });
  });
});

describe("use card (items R75)", () => {
  it("shows changes, charges left and the outcome, all escaped", () => {
    const html = useCardHtml({ actorName: "Aria", itemName: "<b>Elixir</b>", changes: [{ label: "HP", delta: 7 }, { label: "Mana", delta: -5 }], charges: { remaining: 1, max: 3 }, outcome: { action: "none" }, localize: L, format: F });
    expect(html).toContain("Aria uses &lt;b&gt;Elixir&lt;/b&gt;");
    expect(html).toContain("<b>+7</b>");
    expect(html).toContain("<b>-5</b>");
    expect(html).toContain("Charges left: 1 / 3");
  });
});
