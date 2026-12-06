import { describe, it, expect } from "vitest";
import { createStageEditorClass } from "../src/ui/roleplay/stage-editor.mjs";
import { createLifecycle } from "../src/services/lifecycle.mjs";
import { readStage, addScene, addElement } from "../src/core/scene/stage.mjs";

// Closing the scene editor in the middle of a drag must not leave pointer listeners on the document.
const target = () => {
  const on = new Map();
  return {
    on,
    addEventListener: (t, fn) => { if (!on.has(t)) on.set(t, new Set()); on.get(t).add(fn); },
    removeEventListener: (t, fn) => on.get(t)?.delete(fn),
    count: (t) => on.get(t)?.size ?? 0
  };
};

describe("stage editor: drag listeners", () => {
  it("are removed when the window closes mid-drag", async () => {
    let st = addScene(readStage(undefined), "A", "s1");
    st = addElement(st, "s1", { kind: "image", img: "a.webp" }, "e1").stage;
    const region = { id: "r1", name: "Zone", _source: { flags: { buxaframework: { stage: st } } } };
    const doc = target();
    const env = { document: doc, game: { i18n: { localize: (k) => k, format: (k) => k } } };
    const lifecycle = createLifecycle({ env: globalThis });
    class ApplicationV2 { constructor(o) { this.options = o; this.id = o.id; } render() { return this; } async _onFirstRender() {} _onClose() {} }
    const Mixin = (B) => class extends B {
      #scope = null;
      get bxfScope() { return this.#scope; }
      async _onFirstRender(c, o) { await super._onFirstRender(c, o); this.#scope = lifecycle.scope("t"); }
      _onClose(o) { this.#scope?.dispose(); super._onClose(o); }
    };
    const api = { ApplicationV2, HandlebarsApplicationMixin: (B) => B };
    const W = createStageEditorClass({ api }, Mixin, { env, gateway: {} });
    const w = new W({ id: "bxf-stage-r1", region });
    const el = target();
    const stage = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) };
    el.querySelector = (q) => (q === "[data-se-stage]" ? stage : null);
    el.querySelectorAll = () => [];
    w.element = el;
    await w._onFirstRender({}, {});
    const box = { dataset: { stageEl: "e1" } };
    const down = { button: 0, clientX: 10, clientY: 10, preventDefault() {}, target: { closest: (q) => (q === "[data-stage-el]" ? box : null) } };
    w.selId = "e1";
    for (const fn of el.on.get("pointerdown")) fn(down);
    expect(doc.count("pointermove")).toBe(1);
    expect(doc.count("pointerup")).toBe(1);
    w._onClose({});
    expect(doc.count("pointermove")).toBe(0);
    expect(doc.count("pointerup")).toBe(0);
  });
});
