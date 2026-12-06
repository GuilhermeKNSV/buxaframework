import { describe, it, expect, vi } from "vitest";
vi.mock("../src/ui/base/notices.mjs", () => ({ notices: { info: () => {}, warn: () => {} } }));
import { createGmActions } from "../src/ui/gm/gm-actions.mjs";

/** A GM drawer form left blank submits "" — Number("") is 0, which must not be saved as a real value. */
function setup() {
  const settings = { lootRules: { looting: true, lootDistance: 3 }, progression: { attributes: [{ id: "str", label: "Str" }], level: { custom: { enabled: true, source: "gm", label: "PL" } } }, economy: null };
  const registry = { get: (k) => settings[k], set: vi.fn(async (k, v) => { settings[k] = v; }) };
  const actor = { uuid: "Actor.a", name: "A", _source: { flags: {} }, update: vi.fn(async () => ({})) };
  const progression = { award: vi.fn(), gmAttribute: vi.fn(), setPower: vi.fn(), state: () => ({ power: { value: 4 } }) };
  const env = {
    game: { i18n: { localize: (k) => k, format: (k) => k }, user: { id: "u" } },
    canvas: { tokens: { controlled: [{ actor }] } }
  };
  const acts = createGmActions({ env, progression, effects: null, effectRuntime: null, registry, open: {} });
  return { acts, registry, progression, actor, settings };
}

describe("GM drawer: blank amounts are refused, not saved as 0", () => {
  it("a blank loot distance keeps the old one", async () => {
    const { acts, registry, settings } = setup();
    expect(await acts.act("distance", { d: "" })).toBe(false);
    expect(await acts.act("distance", { d: "  " })).toBe(false);
    expect(registry.set).not.toHaveBeenCalled();
    expect(settings.lootRules.lootDistance).toBe(3);
  });
  it("a blank 'set attribute' does not set it to 0", async () => {
    const { acts, progression } = setup();
    expect(await acts.act("attr", { attr: "str", mode: "set", amount: "" })).toBe(false);
    expect(progression.gmAttribute).not.toHaveBeenCalled();
  });
  it("a blank power level does not set it to 0", async () => {
    const { acts, progression } = setup();
    expect(await acts.act("powerSet", { amount: "" })).toBe(false);
    expect(progression.setPower).not.toHaveBeenCalled();
  });
  it("0 typed on purpose still works", async () => {
    const { acts, registry, progression } = setup();
    await acts.act("distance", { d: "0" });
    expect(registry.set).toHaveBeenCalledWith("lootRules", expect.objectContaining({ lootDistance: 0 }));
    await acts.act("attr", { attr: "str", mode: "set", amount: "0" });
    expect(progression.gmAttribute).toHaveBeenCalledWith(expect.anything(), { attrId: "str", mode: "set", amount: 0 });
    await acts.act("powerSet", { amount: "0" });
    expect(progression.setPower).toHaveBeenCalledWith(expect.anything(), 0);
  });
});
