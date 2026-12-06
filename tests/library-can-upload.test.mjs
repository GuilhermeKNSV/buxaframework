import { describe, it, expect } from "vitest";
import { createLibraryIo } from "../src/ui/apps/image-library-io.mjs";

const io = createLibraryIo({ game: { user: { can: () => true }, world: { id: "w1" } }, foundry: {} });

describe("canUpload", () => {
  it("a leading or trailing slash names the same folder", () => {
    expect(io.canUpload("data", "/modules/x")).toBe(false);
    expect(io.canUpload("data", "/systems")).toBe(false);
    expect(io.canUpload("data", "worlds/")).toBe(false);
    expect(io.canUpload("data", "/worlds/other/art")).toBe(false);
    expect(io.canUpload("data", "/")).toBe(false);
    expect(io.canUpload("data", "/worlds/w1/art")).toBe(true);
    expect(io.canUpload("data", "/assets/art/")).toBe(true);
  });
  it("plain paths keep Foundry's rule", () => {
    expect(io.canUpload("data", "assets")).toBe(true);
    expect(io.canUpload("data", "modules")).toBe(false);
    expect(io.canUpload("public", "assets")).toBe(false);
    expect(io.canUpload("data", "")).toBe(false);
  });
});
