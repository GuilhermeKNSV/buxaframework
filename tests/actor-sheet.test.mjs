import { describe, it, expect } from "vitest";
import { buildActorSheetContext, rollMenu, attributeBreakdown, portraitTokenTargets } from "../src/ui/sheets/actor-sheet-context.mjs";
import { createProgression } from "../src/services/progression.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";
import { emptyLedger, addSpend } from "../src/core/progression/ledger.mjs";

const L = (k) => k;
const F = (k, d) => `${k}:${JSON.stringify(d)}`;
function stateWith(mutate = () => {}, spends = []) {
  const cfg = defaultProgressionConfig();
  cfg.attributePoints = { ...cfg.attributePoints, enabled: true, starting: 10 };
  mutate(cfg);
  let l = emptyLedger();
  for (const [t, n] of spends) l = addSpend(l, { pool: "attribute", target: t, amount: n, at: 0 });
  const actor = { _source: { flags: { buxaframework: { progression: l } }, system: {} }, items: [] };
  return createProgression({ gateway: {}, getConfig: () => cfg, getUser: () => ({}), logger: {} }).state(actor);
}

describe("player sheet context", () => {
  it("orders attributes by the user's own order, then config order (sheets R42)", () => {
    const ctx = buildActorSheetContext({ state: stateWith(), actor: { name: "A" }, ui: { order: ["wis", "str"] }, isOwner: true, localize: L, format: F });
    // Looks button (board 43): from the sheet's ownership flag; the actor passed in is plain data.
    expect(ctx.looksButton).toBe(true);
    expect(buildActorSheetContext({ state: stateWith(), actor: { name: "A" }, isOwner: false, localize: L, format: F }).looksButton).toBe(false);
    expect(ctx.attributes.map((a) => a.id)).toEqual(["wis", "str", "dex", "con", "int", "cha"]);
  });
  it("players refund only when allowed", () => {
    const st = stateWith(() => {}, [["str", 4]]);
    const ctx = buildActorSheetContext({ state: st, actor: { name: "A" }, isOwner: true, localize: L, format: F });
    const str = ctx.attributes.find((a) => a.id === "str");
    expect([str.canSpend, str.canRefund]).toEqual([true, false]);
  });
  it("an opened row explains value, modifier and dice by source", () => {
    const st = stateWith(() => {}, [["str", 12]]);
    st.attributes.str.sources = [{ name: "Ring of Might", img: "ring.webp", value: 2, mode: "flat", passive: false }];
    const ctx = buildActorSheetContext({ state: st, actor: { name: "A" }, isOwner: true, localize: L, format: F });
    const groups = ctx.attributes.find((a) => a.id === "str").breakdown.groups;
    expect(groups.map((g) => g.title)).toEqual(["BUXA.Sheet.BD.Value", "BUXA.Sheet.BD.Modifier", "BUXA.Sheet.BD.Dice"]);
    expect(groups[0].rows.map((r) => [r.label, r.value])).toEqual([["BUXA.Sheet.BD.Points", "12"], ["Ring of Might", "+2"]]);
    expect(groups[2].total).toBe("1d20");
  });
  it("viewers who do not own the actor get no controls", () => {
    const ctx = buildActorSheetContext({ state: stateWith(), actor: { name: "A" }, isOwner: false, localize: L, format: F });
    expect(ctx.editable).toBe(false);
    expect(ctx.attributes.every((a) => !a.canSpend)).toBe(true);
    expect(ctx.level.canChange).toBe(false);
  });
  it("name field shows the actor name; other fields come from the profile", () => {
    const ctx = buildActorSheetContext({ state: stateWith((c) => c.fields.push({ id: "race", label: "Race", width: 6 })), actor: { name: "Aria", fields: { race: "Elf" } }, isOwner: true, localize: L, format: F });
    expect(ctx.fields.map((f) => f.value)).toEqual(["Aria", "Elf"]);
  });
  it("roll menu lists formulas; breakdown lists item sources", () => {
    expect(rollMenu(2, 3, { localize: L }).map((e) => e.formula)).toEqual(["2d20kh + 3", "3d20kh + 3", "2d20kl + 3"]);
    const b = attributeBreakdown(stateWith(() => {}, [["str", 6]]), "str", [{ name: "Ring", amount: 2, passive: true }], L);
    expect(b.rows.map((r) => r.label)).toEqual(["BUXA.Sheet.Invested", "Ring", "BUXA.Sheet.Modifier"]);
  });
});

import { linkedOwnership } from "../src/core/ownership.mjs";
describe("linking players (sheets R47)", () => {
  it("linked players own it, everyone else and the default lose access, GMs untouched", () => {
    const users = [{ id: "m", name: "Marina" }, { id: "r", name: "Ravi" }, { id: "g", name: "GM", isGM: true }];
    const { ownership, summary } = linkedOwnership(users, ["m"], { default: 2, r: 3, g: 3 });
    expect(ownership).toEqual({ default: 0, m: 3, r: 0, g: 3 });
    expect(summary).toEqual({ owners: ["Marina"], removed: ["Ravi"] });
  });
});

describe("token picture targets", () => {
  const linked = { actorId: "a", actorLink: true };
  const other = { actorId: "a", actorLink: false };
  it("an unlinked token's sheet changes only that token, not the prototype or other tokens", () => {
    const own = { actorId: "a", actorLink: false };
    expect(portraitTokenTargets({ id: "a", isToken: true, token: own }, [linked, other, own])).toEqual({ prototype: false, tokens: [own] });
  });
  it("a world actor changes its prototype and its linked tokens", () => {
    expect(portraitTokenTargets({ id: "a", isToken: false }, [linked, other, { actorId: "b", actorLink: true }])).toEqual({ prototype: true, tokens: [linked] });
  });
});

describe("attribute breakdown guard", () => {
  it("modifier.every of 0 means no modifier steps, not a divide by zero", () => {
    const st = stateWith((cfg) => { cfg.attributes[0].modifier = { ...cfg.attributes[0].modifier, enabled: true, every: 0 }; });
    const id = st.cfg.attributes[0].id;
    st.attributes[id].value = 7;
    const ctx = buildActorSheetContext({ state: st, actor: { name: "A" }, isOwner: true, localize: L, format: F });
    const rows = ctx.attributes.find((a) => a.id === id).breakdown.groups[1].rows;
    expect(rows[0]).toMatchObject({ label: "BUXA.Sheet.BD.NoModifier", value: "+0" });
  });
});
