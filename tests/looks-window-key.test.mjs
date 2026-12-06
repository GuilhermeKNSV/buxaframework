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
});
