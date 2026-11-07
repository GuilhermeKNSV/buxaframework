// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { createTabMemory, applyTabs, handleTabClick } from "../src/ui/base/tab-state.mjs";
import { createBuxaAppMixin } from "../src/ui/base/buxa-app.mjs";
import { createLifecycle } from "../src/services/lifecycle.mjs";
import { createEventBus } from "../src/services/events.mjs";
import { RARITIES, resolveRarity, rarityColorVar, compareRarity } from "../src/core/rarity.mjs";

const markup = `
  <nav class="bxf-tabs" data-bxf-tab-group="main">
    <button class="bxf-tab" role="tab" data-bxf-tab="basic">Basic</button>
    <button class="bxf-tab" role="tab" data-bxf-tab="inv">Inventory<span class="bxf-tab__count">3</span></button>
  </nav>
  <section class="bxf-tab-panel" data-bxf-tab-group="main" data-bxf-tab="basic"><input id="name"></section>
  <section class="bxf-tab-panel" data-bxf-tab-group="main" data-bxf-tab="inv"></section>`;

describe("tab state", () => {
  it("defaults to the first tab and marks panel and button", () => {
    const root = document.createElement("div");
    root.innerHTML = markup;
    applyTabs(root, createTabMemory(), "Actor.a");
    expect(root.querySelector('nav [data-bxf-tab="basic"]').classList.contains("is-active")).toBe(true);
    expect(root.querySelector('section[data-bxf-tab="basic"]').classList.contains("is-active")).toBe(true);
    expect(root.querySelector('section[data-bxf-tab="inv"]').classList.contains("is-active")).toBe(false);
  });

  it("a click on an inner span selects the tab (core ignores these) and survives a re-render", () => {
    const memory = createTabMemory();
    const root = document.createElement("div");
    root.innerHTML = markup;
    applyTabs(root, memory, "Actor.a");
    root.querySelector('input#name').value = "unsaved";
    const span = root.querySelector(".bxf-tab__count");
    expect(handleTabClick({ target: span }, root, memory, "Actor.a")).toBe(true);
    expect(root.querySelector('section[data-bxf-tab="inv"]').classList.contains("is-active")).toBe(true);
    expect(root.querySelector("input#name").value).toBe("unsaved");
    root.innerHTML = markup; // simulated re-render
    applyTabs(root, memory, "Actor.a");
    expect(root.querySelector('section[data-bxf-tab="inv"]').classList.contains("is-active")).toBe(true);
    expect(root.querySelector('nav [data-bxf-tab="inv"]').getAttribute("aria-selected")).toBe("true");
  });

  it("remembers per document", () => {
    const memory = createTabMemory();
    memory.set("Actor.a", "main", "inv");
    expect(memory.get("Actor.b", "main", "basic")).toBe("basic");
  });
});

describe("Buxa app mixin", () => {
  class FakeApplication {
    constructor() { this.id = "app1"; this.element = document.createElement("div"); this.element.innerHTML = markup; this.renders = []; }
    async _onFirstRender() {}
    async _onRender() {}
    _onClose() {}
    render(options) { this.renders.push(options); }
  }

  const setup = () => {
    const lifecycle = createLifecycle();
    const events = createEventBus();
    const Mixin = createBuxaAppMixin({ lifecycle, events, tabMemory: createTabMemory() });
    class Sheet extends Mixin(FakeApplication) {
      static BXF_SUBSCRIPTIONS = [{ event: "actor.inventoryChanged", parts: ["inventory"], filter: (app, p) => p.uuid === "Actor.a" }];
      get document() { return { uuid: "Actor.a" }; }
    }
    return { lifecycle, events, app: new Sheet() };
  };

  it("re-renders only the subscribed parts, only for its own document", async () => {
    const { events, app } = setup();
    await app._onFirstRender({}, {});
    events.emit("actor.inventoryChanged", { uuid: "Actor.other" });
    events.emit("actor.inventoryChanged", { uuid: "Actor.a" });
    expect(app.renders).toEqual([{ parts: ["inventory"] }]);
  });

  it("releases its listeners and subscriptions when closed (leak test)", async () => {
    const { lifecycle, events, app } = setup();
    const spy = vi.spyOn(app.element, "removeEventListener");
    await app._onFirstRender({}, {});
    expect(lifecycle.report()).toHaveLength(1);
    app._onClose({});
    expect(lifecycle.report()).toEqual([]);
    expect(events.count()).toBe(0);
    expect(spy).toHaveBeenCalledWith("click", expect.any(Function), undefined);
    events.emit("actor.inventoryChanged", { uuid: "Actor.a" });
    expect(app.renders).toEqual([]);
  });

  it("opening and closing 50 windows leaves nothing behind", async () => {
    const { lifecycle, events, app } = setup();
    for (let i = 0; i < 50; i++) { await app._onFirstRender({}, {}); app._onClose({}); }
    expect(lifecycle.report()).toEqual([]);
    expect(events.count()).toBe(0);
  });
});

describe("rarities (ADR 0002)", () => {
  it("has exactly 12 tiers in rank order", () => {
    expect(RARITIES).toHaveLength(12);
    expect(compareRarity("junk", "special")).toBeLessThan(0);
  });
  it("unknown ids fall back to the lowest tier and say so", () => {
    expect(resolveRarity("homebrew")).toEqual({ id: "junk", rank: 0, known: false });
  });
  it("secret shows its edge color, others their own", () => {
    expect(rarityColorVar("secret")).toBe("var(--bxf-rarity-secret-edge)");
    expect(rarityColorVar("epic")).toBe("var(--bxf-rarity-epic)");
  });
});
