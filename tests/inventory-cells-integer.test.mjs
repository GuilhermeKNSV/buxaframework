import { describe, it, expect } from "vitest";
import { cellsFree } from "../src/core/inventory/geometry.mjs";
import { planMove } from "../src/core/inventory/plans.mjs";
import { readBoard, normalizeInventoryConfig, emptyPlacements } from "../src/core/inventory/board.mjs";

const board = () => readBoard(normalizeInventoryConfig({ mode: "complex" }).value, [], emptyPlacements());

describe("cellsFree refuses cells that are not whole numbers", () => {
  it("NaN and fractions are outside", () => {
    expect(cellsFree(board(), [[NaN, 0]])).toEqual({ ok: false, reason: "outside" });
    expect(cellsFree(board(), [[0, NaN]])).toEqual({ ok: false, reason: "outside" });
    expect(cellsFree(board(), [[1.5, 0]])).toEqual({ ok: false, reason: "outside" });
  });
  it("planMove never stores a position readBoard would reject", () => {
    expect(planMove(board(), emptyPlacements(), { id: "a", shape: [[0, 0]] }, { x: NaN, y: 0, rot: 0 }).ok).toBe(false);
    expect(planMove(board(), emptyPlacements(), { id: "a", shape: [[0, 0]] }, { x: 0.5, y: 0, rot: 0 }).ok).toBe(false);
    expect(planMove(board(), emptyPlacements(), { id: "a", shape: [[0, 0]] }, { x: 1, y: 0, rot: 0 }).ok).toBe(true);
  });
});
