import { describe, it, expect } from "vitest";
import { createLooksWindowClass } from "../src/ui/apps/looks-window.mjs";

describe("Looks window: one per actor document", () => {
  it("two unlinked tokens of one actor get their own windows", () => {
    class ApplicationV2 { constructor(o) { this.options = o; } render() { return this; } }
    const api = { ApplicationV2, HandlebarsApplicationMixin: (B) => B };
    const env = { game: { i18n: { localize: (k) => k, format: (k) => k, has: () => true } }, Hooks: { on: () => 1, off: () => {} } };
    const looks = { read: () => ({ cards: [], worn: null, base: null }) };
    const W = createLooksWindowClass({ api }, (B) => B, { env, looks });
    const goblin = (uuid) => ({ id: "goblin", uuid, isOwner: true });
    const a = W.open(goblin("Scene.s.Token.a.Actor.goblin"));
    const b = W.open(goblin("Scene.s.Token.b.Actor.goblin"));
    expect(a).not.toBe(b);
    expect(b.actor.uuid).toBe("Scene.s.Token.b.Actor.goblin");
    expect(a.options.id).not.toBe(b.options.id);
    expect(a.options.id).toMatch(/^[\w-]+$/);
    expect(W.open(goblin("Scene.s.Token.a.Actor.goblin"))).toBe(a);
  });

  it("the updateActor hook is added on first render, not in the constructor, and removed on close", async () => {
    class ApplicationV2 { constructor(o) { this.options = o; } render() { return this; } async _onFirstRender() {} }
    const api = { ApplicationV2, HandlebarsApplicationMixin: (B) => B };
    const hooks = new Set();
    let next = 1;
    const env = { game: { i18n: { localize: (k) => k, format: (k) => k, has: () => true } },
      Hooks: { on: () => { hooks.add(next); return next++; }, off: (_n, id) => hooks.delete(id) } };
    const looks = { read: () => ({ cards: [], worn: null, base: null }) };
    const W = createLooksWindowClass({ api }, (B) => B, { env, looks });
    const w = W.open({ id: "a", uuid: "Actor.a", isOwner: true });
    expect(hooks.size).toBe(0);
    w.element = { querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} };
    await w._onFirstRender({}, {}).catch(() => {});
    expect(hooks.size).toBe(1);
    w._onClose({});
    expect(hooks.size).toBe(0);
  });
});
