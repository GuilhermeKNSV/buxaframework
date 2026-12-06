import { describe, it, expect } from "vitest";
import { createWallet } from "../src/ui/economy/wallet.mjs";
import { MODULE_ID } from "../src/data/module.mjs";

const econ = (per) => ({ schemaVersion: 2, mode: "numbers", currencies: [
  { id: "cp", name: "Copper", group: "coins", per: 1 },
  { id: "sp", name: "Silver", group: "coins", per }
] });

describe("wallet exchange", () => {
  it("uses the rates current at confirm, not the ones captured when the dialog opened", async () => {
    let setting = econ(10);
    const writes = [];
    const actor = { type: "character", isOwner: true, _source: { flags: { [MODULE_ID]: { wallet: { schemaVersion: 1, balances: { cp: 100 } } } } } };
    const env = {
      game: { i18n: { localize: (k) => k, format: (k) => k }, settings: { get: () => setting } },
      ui: { notifications: { warn: () => {} } },
      foundry: { applications: { api: { DialogV2: { prompt: async () => {
        setting = econ(20); // GM changes the rate while the dialog is open
        return { amount: 100, from: "cp", to: "sp" };
      } } } } }
    };
    const gateway = { update: async (_a, data) => writes.push(data) };
    const w = createWallet({ env, gateway });
    let click;
    w.wire({ document: actor, element: { querySelector: () => ({ dataset: {}, addEventListener: (_t, fn) => { click = fn; } }) } });
    await click();
    expect(writes).toHaveLength(1);
    expect(writes[0][`flags.${MODULE_ID}.wallet`].balances).toEqual({ cp: 0, sp: 5 });
  });
});
