// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from "vitest";
import { createGmDrawer } from "../src/ui/gm/gm-drawer.mjs";

// "Reveal every item" shows while held; releasing outside the window (no pointerup) must still turn it off.
function setup() {
  document.body.innerHTML = "";
  const calls = [];
  const target = new EventTarget();
  const env = {
    document, game: { user: { isGM: true }, i18n: { localize: (k) => k, format: (k) => k } },
    addEventListener: (...a) => target.addEventListener(...a), removeEventListener: (...a) => target.removeEventListener(...a),
    dispatch: (ev) => target.dispatchEvent(ev)
  };
  const drawer = createGmDrawer({ env, tools: {}, reveal: { show: () => calls.push("show"), hide: () => calls.push("hide") } });
  drawer.mount();
  const hold = () => document.querySelector("[data-gmt='reveal']").dispatchEvent(new Event("pointerdown", { bubbles: true }));
  return { env, calls, hold };
}

describe("GM drawer: reveal every item while held", () => {
  let s;
  beforeEach(() => { s = setup(); });
  for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) {
    it(`turns off on ${t}`, () => {
      s.hold();
      document.dispatchEvent(new Event(t));
      expect(s.calls).toEqual(["show", "hide"]);
    });
  }
  it("turns off when the window loses focus, and only once", () => {
    s.hold();
    s.env.dispatch(new Event("blur"));
    expect(s.calls).toEqual(["show", "hide"]);
    document.dispatchEvent(new Event("pointerup"));
    expect(s.calls).toEqual(["show", "hide"]);
  });
});
