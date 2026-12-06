import { describe, it, expect, vi } from "vitest";
import { savedOver } from "../src/core/trees/edit.mjs";
import { defaultTree } from "../src/core/trees/tree.mjs";
import { createForms } from "../src/services/forms.mjs";
import { formOf } from "../src/core/forms/forms.mjs";
import { defaultItemRules, ITEM_RULES_VERSION } from "../src/core/items/rules.mjs";

describe("a form item deleted while on", () => {
  it("puts the old look back and takes back the skills it lent", async () => {
    const items = new Map();
    const actor = { uuid: "Actor.a", name: "Goku", img: "me.png", prototypeToken: { texture: { src: "me-token.png" } }, items: { get: (id) => items.get(id) }, _source: { flags: { buxaframework: {} } } };
    const rules = { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, kind: "form", form: { ...formOf({}), look: { token: "ssj.png" }, on: ["Item.kame"] } };
    items.set("ssj", { id: "ssj", name: "ssj", uuid: "Actor.a.Item.ssj", actor, _source: { flags: { buxaframework: { item: rules } } } });
    const gateway = { updateFlag: vi.fn(async (doc, key, produce) => { doc._source.flags.buxaframework[key] = produce(doc._source.flags.buxaframework[key]); return { ok: true }; }) };
    const skills = { teach: vi.fn(async () => { items.set("kame1", { id: "kame1" }); return { ok: true, ids: ["kame1"] }; }) };
    const paint = vi.fn(async () => ({ ok: true }));
    const removeItems = vi.fn(async (_a, ids) => { for (const id of ids) items.delete(id); });
    const svc = createForms({ gateway, moduleId: "buxaframework", resources: { get: () => null, change: vi.fn() }, skills, paint, removeItems, logger: { warn: () => {} } });
    await svc.start(items.get("ssj"));
    expect(items.has("kame1")).toBe(true);
    items.delete("ssj");
    await svc.check(actor);
    expect(svc.view(actor)).toEqual([]);
    expect(paint).toHaveBeenLastCalledWith(actor, { token: "me-token.png", art: "me.png" });
    expect(removeItems).toHaveBeenCalledWith(actor, ["kame1"]);
  });
});

// Bug hunt (2026-12-06): each test failed before its fix.
describe("tree editor Save keeps what the editor does not own", () => {
  it("keeps who has the tree and its progress mode as stored now, not as they were when the editor opened", () => {
    const opened = { ...defaultTree(), name: "Old", assigned: ["a1"], progress: "individual" };
    const draft = { ...opened, name: "Renamed" };
    const stored = { ...opened, assigned: ["a1", "a2"], progress: "shared" };
    const out = savedOver(draft, stored);
    expect(out.name).toBe("Renamed");
    expect(out.assigned).toEqual(["a1", "a2"]);
    expect(out.progress).toBe("shared");
  });
});
