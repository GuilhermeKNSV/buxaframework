import { describe, it, expect } from "vitest";
import { withManyEdit } from "../src/ui/apps/item-config-many.mjs";

describe("many-items Configure: kept draft", () => {
  it("reopening after Clear item restores the Clear state", () => {
    const drafts = new Map();
    // Like BuxaItemConfig: a kept draft is put back in the constructor.
    class Base {
      constructor(options) {
        this.options = options;
        const saved = drafts.get(this.draftKey);
        if (saved) Object.assign(this, saved, { errors: {} });
      }
      render() { return this; }
    }
    const env = { game: { i18n: { localize: (k) => k, format: (k) => k }, user: { isGM: true } }, CONFIG: { Item: { documentClass: { DEFAULT_ICON: "x.svg" } } } };
    const Many = withManyEdit(Base, { env, gateway: {}, itemDisplay: () => ({ newItem: {} }), saveForAll: async () => ({}), drafts });
    const items = [1, 2].map((n) => ({ id: `i${n}`, uuid: `Item.i${n}`, img: "a.png", name: `I${n}`, _source: { flags: {} } }));
    const a = new Many({ items });
    a.clearDraft("keep");
    expect(drafts.get(a.draftKey)?.manyClear).toBe("keep");
    const b = new Many({ items });
    expect(b.dirty).toBe(true);
    expect(b.manyClear).toBe("keep");
    expect(b.clearBase).toEqual(a.clearBase);
  });
});
