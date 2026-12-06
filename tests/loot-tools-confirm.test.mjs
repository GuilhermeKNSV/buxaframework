// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { createLootTools } from "../src/integrations/loot-tools.mjs";

// A failed Confirm in GM pick mode used to leave the button disabled for good.
const setup = (clear) => {
  const env = { document, canvas: { scene: { id: "s1" } }, game: { i18n: { has: () => false } } };
  const notify = vi.fn();
  const tools = createLootTools({ env, loot: { clear }, sprites: () => [], hit: () => null, notify, L: (k) => k, F: (k) => k });
  tools.startPick("clear");
  const ok = document.querySelector('[data-gm="ok"]');
  ok.disabled = false;
  return { tools, ok, notify };
};
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("GM loot pick mode: Confirm", () => {
  it("comes back after a refused Confirm", async () => {
    const { tools, ok, notify } = setup(async () => ({ ok: false, reason: "busy" }));
    ok.click();
    await tick();
    expect(notify).toHaveBeenCalledWith("warn", "busy");
    expect(ok.disabled).toBe(false);
    tools.stop();
  });
  it("comes back after a Confirm that throws", async () => {
    const { tools, ok, notify } = setup(async () => { throw new Error("socket"); });
    vi.spyOn(console, "error").mockImplementation(() => {});
    ok.click();
    await tick();
    expect(notify).toHaveBeenCalledWith("warn", "write-failed");
    expect(ok.disabled).toBe(false);
    tools.stop();
  });
});
