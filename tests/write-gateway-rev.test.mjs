import { describe, it, expect } from "vitest";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

const M = "buxaframework";
const setup = (rev) => {
  const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger: silentLogger() });
  return { gateway, doc: makeDoc({ flags: { [M]: { inv: { schemaVersion: 1, a: 1, rev } } } }) };
};
const flag = (doc) => doc._source.flags[M].inv;

describe("write gateway: a damaged stored rev", () => {
  it("a valid integer string counts as that number", async () => {
    const { gateway, doc } = setup("3");
    const res = await gateway.updateFlag(doc, "inv", (cur) => ({ ...cur, a: 2 }), { expectedRev: 3 });
    expect(res.ok).toBe(true);
    expect(flag(doc).rev).toBe(4);
  });

  it("the raw string rev as expectedRev still matches", async () => {
    const { gateway, doc } = setup("3");
    const res = await gateway.updateFlag(doc, "inv", (cur) => ({ ...cur, a: 2 }), { expectedRev: "3" });
    expect(res.ok).toBe(true);
    expect(flag(doc).rev).toBe(4);
  });

  for (const bad of ["x", -2, 1.5, NaN, Infinity, null, {}]) {
    it(`${String(bad)} counts as 0`, async () => {
      const { gateway, doc } = setup(bad);
      const res = await gateway.updateFlag(doc, "inv", (cur) => ({ ...cur, a: 2 }), { expectedRev: 0 });
      expect(res.ok).toBe(true);
      expect(flag(doc).rev).toBe(1);
    });
  }

  it("a sound rev still goes stale on mismatch", async () => {
    const { gateway, doc } = setup(5);
    const res = await gateway.updateFlag(doc, "inv", (cur) => ({ ...cur, a: 2 }), { expectedRev: 4 });
    expect(res).toMatchObject({ ok: false, reason: "stale" });
  });
});
