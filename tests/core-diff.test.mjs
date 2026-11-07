import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { diffObject, applyDiff, DELETE, mapDeletes } from "../src/core/diff.mjs";
import { deepEqual } from "../src/core/deep.mjs";

const json = fc.letrec((tie) => ({
  value: fc.oneof({ depthSize: "small" }, fc.integer(), fc.string(), fc.boolean(), fc.constant(null), tie("arr"), tie("obj")),
  arr: fc.array(tie("value"), { maxLength: 3 }),
  obj: fc.dictionary(fc.constantFrom("a", "b", "c", "d"), tie("value"), { maxKeys: 4 })
}));

describe("diffObject / applyDiff", () => {
  it("applying the diff of a→b to a gives b (property)", () => {
    fc.assert(
      fc.property(json.obj, json.obj, (a, b) => {
        const d = diffObject(a, b);
        return deepEqual(d ? applyDiff(a, d) : a, b);
      })
    );
  });

  it("returns null when nothing changed (property)", () => {
    fc.assert(fc.property(json.obj, (a) => diffObject(a, structuredClone(a)) === null));
  });

  it("marks removed keys and replaces arrays whole", () => {
    const d = diffObject({ keep: 1, gone: 2, list: [1, 2] }, { keep: 1, list: [1, 3] });
    expect(d).toEqual({ gone: DELETE, list: [1, 3] });
  });

  it("maps DELETE to a Foundry operator", () => {
    const op = { op: "del" };
    expect(mapDeletes({ a: DELETE, b: { c: DELETE, d: 1 } }, () => op)).toEqual({ a: op, b: { c: op, d: 1 } });
  });
});
