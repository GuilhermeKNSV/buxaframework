import { describe, it, expect } from "vitest";
import { isMark, installDeathMarks } from "../src/integrations/death-marks.mjs";

describe("death marks (owner 2026-11-14)", () => {
  it("knows dnd5e's Bloodied and automatic downed effects, nothing else", () => {
    expect(isMark({ statuses: new Set(["bloodied"]) })).toBe(true);
    expect(isMark({ statuses: ["bloodied"] })).toBe(true);
    expect(isMark({ statuses: ["dead"], flags: { dnd5e: { autoDowned: true } } })).toBe(true);
    expect(isMark({ statuses: ["dead"] })).toBe(false);
    expect(isMark({ statuses: ["poisoned"] })).toBe(false);
    expect(isMark(null)).toBe(false);
  });
  it("off: the marks are never created and a kill clears them; on: nothing is touched", async () => {
    let wanted = false;
    let hook = null;
    const env = { Hooks: { on: (_n, fn) => { hook = fn; } } };
    const marks = installDeathMarks({ env, enabled: () => wanted });
    expect(hook({ statuses: new Set(["bloodied"]) }, {})).toBe(false);
    expect(hook({ statuses: new Set(["poisoned"]) }, {})).toBe(true);
    const deleted = [];
    const actor = { effects: [{ id: "b", statuses: new Set(["bloodied"]) }, { id: "d", statuses: new Set(["defeated"]) }, { id: "p", statuses: new Set(["poisoned"]) }],
      deleteEmbeddedDocuments: async (_t, ids) => { deleted.push(...ids); } };
    await marks.clear(actor, "defeated");
    expect(deleted).toEqual(["b", "d"]);
    wanted = true;
    expect(hook({ statuses: new Set(["bloodied"]) }, {})).toBe(true);
    deleted.length = 0;
    await marks.clear(actor, "defeated");
    expect(deleted).toEqual([]);
  });
});
