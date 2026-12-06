import { describe, it, expect } from "vitest";
import { diffObject, applyDiff, mapDeletes, DELETE } from "../src/core/diff.mjs";

// JSON.parse makes "__proto__" an own data key, as stored data could carry it.
const withProto = (json) => JSON.parse(json);

describe("diff helpers treat a \"__proto__\" key as data", () => {
  it("diffObject reports a change under __proto__ as an own key (never swaps the prototype)", () => {
    const d = diffObject({}, withProto('{"__proto__":{"x":1}}'));
    expect(d).not.toBeNull();
    expect(Object.hasOwn(d, "__proto__")).toBe(true);
    expect(Object.getPrototypeOf(d)).toBe(Object.prototype);
  });
  it("applyDiff writes it as an own key", () => {
    const out = applyDiff({}, withProto('{"__proto__":{"polluted":true}}'));
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(out.polluted).toBeUndefined();
    expect(Object.hasOwn(out, "__proto__")).toBe(true);
  });
  it("mapDeletes keeps it as an own key", () => {
    const out = mapDeletes(withProto('{"__proto__":{"a":1}}'), () => "DEL");
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(Object.hasOwn(out, "__proto__")).toBe(true);
  });
  it("round trip still works for normal keys", () => {
    const a = { x: 1, y: { z: 2 } };
    const b = { y: { z: 3 }, w: [1] };
    expect(applyDiff(a, diffObject(a, b))).toEqual(b);
    expect(diffObject(a, b).x).toBe(DELETE);
  });
});
