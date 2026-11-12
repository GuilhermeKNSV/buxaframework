import { describe, it, expect } from "vitest";
import { frontWindow } from "../src/ui/base/escape-stack.mjs";

describe("Escape closes one window at a time (owner 2026-11-12)", () => {
  const app = (name, z, o = {}) => ({ name, rendered: true, hasFrame: true, minimized: false, element: { style: { zIndex: String(z) } }, ...o });
  it("picks the front-most open window; skips closed, frameless and minimised ones", () => {
    expect(frontWindow([app("item", 101), app("effect", 103), app("scene", 102)]).name).toBe("effect");
    expect(frontWindow([app("item", 101), app("top", 200, { minimized: true }), app("hud", 300, { hasFrame: false })]).name).toBe("item");
    expect(frontWindow([app("gone", 900, { rendered: false })])).toBeNull();
    expect(frontWindow([])).toBeNull();
  });
});
