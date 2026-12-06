import { describe, it, expect } from "vitest";
import { readEconomy, economyEdit } from "../src/core/economy/economy.mjs";

describe("readEconomy v1 coin ids", () => {
  const name = "abcdefghijabcdefghijabcdefghij"; // slugs to 30 characters
  const v1 = { schemaVersion: 1, coins: Array.from({ length: 8 }, (_, i) => ({ uuid: `Item.c${i}`, name, per: 10 })) };

  it("keeps every id inside 40 characters and unique", () => {
    const ids = readEconomy(v1).currencies.map((c) => c.id);
    expect(ids).toHaveLength(8);
    expect(new Set(ids).size).toBe(8);
    for (const id of ids) expect(id.length).toBeLessThanOrEqual(40);
  });

  it("editing one currency of a v1 economy keeps all the others", () => {
    const econ = readEconomy(v1);
    const next = economyEdit(econ, { kind: "set", id: econ.currencies[0].id, patch: { color: "#000000" } });
    expect(next.currencies).toHaveLength(8);
  });

  it("ids that already fit stay as they were (wallets keyed by them)", () => {
    const ids = readEconomy({ schemaVersion: 1, coins: [1, 2, 3].map((i) => ({ uuid: `Item.${i}`, name: "Gold" })) }).currencies.map((c) => c.id);
    expect(ids).toEqual(["gold", "gold-2", "gold-2-2"]);
  });
});
