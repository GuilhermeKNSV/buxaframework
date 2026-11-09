// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { createBuxaAppMixin } from "../src/ui/base/buxa-app.mjs";

// A stand-in for ApplicationV2: render() = _preRender → replace the HTML → _onRender (like Foundry's order).
class FakeApp {
  constructor() { this.element = document.createElement("div"); document.body.append(this.element); }
  async _preRender() {}
  async _onRender() {}
  async _onFirstRender() {}
  async render(html) { await this._preRender({}, {}); this.element.innerHTML = html; await this._onRender({}, {}); }
}
const memory = { get: (_k, _g, def) => "inventory", set() {} };
const Mixed = createBuxaAppMixin({ lifecycle: { scope: () => ({ listen() {}, add() {}, dispose() {} }) }, events: { on: () => () => {} }, tabMemory: memory })(FakeApp);
const page = `<nav data-bxf-tab-group="sheet"><button data-bxf-tab="basic"></button><button data-bxf-tab="inventory"></button></nav>
<section class="bxf-tab-panel" data-bxf-tab-group="sheet" data-bxf-tab="inventory"><div style="height:2000px"></div></section>`;

describe("Buxa windows keep their tab scroll", () => {
  it("a redraw puts the open tab back where it was scrolled (owner 2026-11-09)", async () => {
    const app = new Mixed();
    await app.render(page);
    const panel = () => app.element.querySelector("section[data-bxf-tab=inventory]");
    panel().scrollTop = 420;
    await app.render(page);
    expect(panel().classList.contains("is-active")).toBe(true);
    expect(panel().scrollTop).toBe(420);
  });
});
