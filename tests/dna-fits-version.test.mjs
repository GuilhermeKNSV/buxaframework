import { describe, it, expect } from "vitest";
import { dnaFitsView } from "../src/ui/apps/config-nav.mjs";

const fields = [{ id: "blood", label: "Blood", type: "dna" }];

describe("Configure → DNA fits: the world's progression setting (ADR 0001)", () => {
  it("lists the DNA fields of a current-version setting", () => {
    expect(dnaFitsView({ dna: { fields: ["blood"] } }, { schemaVersion: 1, fields }).chips).toEqual([{ value: "blood", label: "Blood", on: true }]);
  });
  it("ignores legacy or unknown-version data instead of reading its fields", () => {
    expect(dnaFitsView({}, { fields }).none).toBe(true);
    expect(dnaFitsView({}, { schemaVersion: 99, fields }).none).toBe(true);
  });
});
