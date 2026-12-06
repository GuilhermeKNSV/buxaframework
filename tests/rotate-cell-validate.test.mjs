import { describe, it, expect } from "vitest";
import { rotateCell, rotateShape } from "../src/core/inventory/geometry.mjs";

describe("rotateCell refuses a rotation rotateShape refuses", () => {
  const L = [[0, 0], [0, 1], [1, 1]];
  it("throws for 45, -90, NaN like rotateShape", () => {
    for (const rot of [45, -90, Number.NaN, "90"]) {
      expect(() => rotateShape(L, rot)).toThrow(RangeError);
      expect(() => rotateCell(L, [0, 0], rot)).toThrow(RangeError);
    }
  });
  it("still turns valid rotations", () => {
    expect(rotateCell(L, [0, 0], 0)).toEqual([0, 0]);
    expect(rotateCell(L, [0, 0], 90)).toEqual([1, 0]);
  });
});
