// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { wireItemTooltip } from "../src/ui/base/item-tooltip.mjs";

describe("item tooltip", () => {
  it("does not appear when the pointer left while its content was still being built", async () => {
    document.body.innerHTML = `<section id="root"><div class="tile">A</div></section><div id="away"></div>`;
    const root = document.getElementById("root");
    const tile = root.querySelector(".tile");
    let resolve;
    const build = () => new Promise((r) => { resolve = r; });
    const listen = (el, type, fn, opt) => el.addEventListener(type, fn, opt);
    wireItemTooltip(root, { scope: { listen }, selector: ".tile", build, delay: 0 });
    tile.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
    await new Promise((r) => setTimeout(r, 5));
    expect(resolve).toBeTypeOf("function");
    tile.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, relatedTarget: document.getElementById("away") }));
    resolve("<p>tip</p>");
    await new Promise((r) => setTimeout(r, 5));
    expect(document.querySelector(".bxf-itip")).toBeNull();
  });
});
