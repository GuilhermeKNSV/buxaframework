import { describe, it, expect, vi } from "vitest";
import { createWallet } from "../src/ui/economy/wallet.mjs";

describe("wallet exchange button", () => {
  it("is wired once even when the sheet redraws other parts many times", () => {
    const button = { dataset: {}, addEventListener: vi.fn() };
    const sheet = { element: { querySelector: (s) => (s === "[data-wallet-exchange]" ? button : null) }, document: {} };
    const env = { game: { i18n: { localize: (k) => k, format: (k) => k }, settings: { get: () => ({}) } } };
    const wallet = createWallet({ env, gateway: {} });
    wallet.wire(sheet);
    wallet.wire(sheet);
    wallet.wire(sheet);
    expect(button.addEventListener).toHaveBeenCalledTimes(1);
  });
});
