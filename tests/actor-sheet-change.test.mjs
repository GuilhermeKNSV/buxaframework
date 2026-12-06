// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { createActorSheetClass } from "../src/ui/sheets/actor-sheet.mjs";

function rig() {
  const progression = {
    state: () => ({ resources: [{ id: "hp", value: 10, max: 20 }] }),
    editResource: vi.fn(async () => ({ ok: true, changed: true }))
  };
  const env = { game: { user: { isGM: false }, settings: { get: () => true }, i18n: { localize: (k) => k, format: (k) => k } }, document };
  class Base { async _onFirstRender() {} render() {} get document() { return this._doc; } }
  const Sheet = createActorSheetClass({ api: { HandlebarsApplicationMixin: (C) => C }, sheets: { ActorSheetV2: Base } }, (C) => C, { progression, gateway: null, uiState: {}, invTab: null, env });
  const sheet = new Sheet();
  sheet._doc = { type: "character", applyDamage: vi.fn(async () => {}) };
  sheet.element = document.createElement("form");
  sheet.element.innerHTML = `<input data-bxf-resource="hp" data-field="value" value="10"><input data-bxf-resource="hp" data-field="max" value="20">`;
  sheet.bxfScope = { listen: (el, type, fn) => el.addEventListener(type, fn) };
  sheet.render = vi.fn();
  return { sheet, progression };
}

const change = async (input, value) => {
  input.value = value;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 0));
};

describe("player sheet resource fields", () => {
  it("a cleared value or max field changes nothing (not 0 HP, not a hit for the whole bar)", async () => {
    const { sheet, progression } = rig();
    await sheet._onFirstRender({}, {});
    const [value, max] = sheet.element.querySelectorAll("input");
    await change(value, "  ");
    await change(max, "");
    expect(sheet._doc.applyDamage).not.toHaveBeenCalled();
    expect(progression.editResource).not.toHaveBeenCalled();
    expect(sheet.render).toHaveBeenCalledWith({ parts: ["basic"] });
  });

  it("a typed number is still saved", async () => {
    const { sheet, progression } = rig();
    await sheet._onFirstRender({}, {});
    await change(sheet.element.querySelector("input"), "15");
    expect(progression.editResource).toHaveBeenCalledWith(sheet._doc, "hp", "value", 15);
  });
});
