// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { createPartySheetClass } from "../src/ui/party/party-sheet.mjs";

function rig() {
  let data = { name: "Party", color: "#000000", storage: { columns: 10, rows: 8 } };
  const party = { read: () => data, actor: () => null, edit: vi.fn(async (fn) => { data = fn(data); }) };
  const env = { game: { user: { isGM: true }, i18n: { localize: (k) => k, format: (k) => k } } };
  class Base { async _onFirstRender() {} }
  const invTab = { wire() {}, wireNativeDrop() {} };
  const Sheet = createPartySheetClass({ api: { ApplicationV2: Base, HandlebarsApplicationMixin: (C) => C } }, (C) => C, { env, party, invTab, floating: null });
  const sheet = new Sheet();
  sheet.element = document.createElement("form");
  sheet.element.innerHTML = `<input data-party-set="columns" value="10"><input data-party-set="rows" value="8">`;
  return { sheet, party, data: () => data };
}

const change = (input, value) => { input.value = value; input.dispatchEvent(new Event("change", { bubbles: true })); };

describe("party settings", () => {
  it("a cleared storage size field keeps the size (does not shrink the storage to its minimum)", async () => {
    const r = rig();
    await r.sheet._onFirstRender({}, {});
    const [cols, rows] = r.sheet.element.querySelectorAll("input");
    change(cols, "");
    change(rows, "   ");
    await new Promise((res) => setTimeout(res, 0));
    expect(r.data().storage).toEqual({ columns: 10, rows: 8 });
  });

  it("a typed size is still saved", async () => {
    const r = rig();
    await r.sheet._onFirstRender({}, {});
    change(r.sheet.element.querySelector("input"), "12");
    await new Promise((res) => setTimeout(res, 0));
    expect(r.data().storage.columns).toBe(12);
  });
});
