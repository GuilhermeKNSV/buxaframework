// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { notices } from "../src/ui/base/notices.mjs";

// A damaged loot flag reports "damaged" on every loot sync (each scene load and loot change): the sticky errors
// (they stay until clicked) must not pile up one copy per sync.
describe("notices: sticky errors", () => {
  it("shows one copy of an error that is already on screen", () => {
    notices.install(globalThis);
    notices.error("Loot data on this scene is damaged");
    notices.error("Loot data on this scene is damaged");
    notices.error("Loot data on this scene is damaged");
    notices.error("Something else");
    const shown = [...document.querySelectorAll(".bxf-notice-error span")].map((s) => s.textContent);
    expect(shown).toEqual(["Loot data on this scene is damaged", "Something else"]);
  });

  it("shows it again after the first copy was clicked away", () => {
    for (const el of document.querySelectorAll(".bxf-notice-error")) el.click();
    notices.error("Loot data on this scene is damaged");
    expect(document.querySelectorAll(".bxf-notice-error").length).toBe(1);
  });
});
