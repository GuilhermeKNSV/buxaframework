import { describe, it, expect, vi } from "vitest";
vi.mock("../src/ui/base/notices.mjs", () => ({ notices: { info: () => {}, warn: () => {} } }));
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { createQuestTracker } from "../src/ui/evolutions/quest-tracker.mjs";
import { createQuestPins } from "../src/ui/journal/quest-pins-ui.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

const M = "buxaframework";
const tick = () => new Promise((r) => setTimeout(r, 1));

describe("quest pins: two quick toggles both land", () => {
  it("item-quest tracker: each toggle reads the flag as the one before left it", async () => {
    const user = makeDoc({ flags: {} }, { uuid: "User.u" });
    const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger: silentLogger() });
    const env = { game: { user, i18n: { localize: (k) => k, format: (k) => k } }, document: {}, Hooks: { on: () => {}, once: () => {} } };
    const tracker = createQuestTracker({ env, gateway, act: () => {} });
    const [a, b] = await Promise.all([tracker.toggle("Item.a", "e", "q1"), tracker.toggle("Item.a", "e", "q2")]);
    expect(a.ok && b.ok).toBe(true);
    expect(user._source.flags[M].questPins.pins.map((p) => p.quest)).toEqual(["q1", "q2"]);
  });
  it("journal quest pins: the second toggle waits for the first", async () => {
    let flag = [];
    const user = {
      id: "u",
      getFlag: () => flag,
      setFlag: async (_m, _k, v) => { await tick(); flag = v; }
    };
    const env = { game: { user, journal: { get: () => null }, i18n: { localize: (k) => k } }, document: {} };
    const pins = createQuestPins({ env, open: () => {} });
    await Promise.all([pins.toggle("j1"), pins.toggle("j2")]);
    expect(flag).toEqual(["j1", "j2"]);
  });
});
