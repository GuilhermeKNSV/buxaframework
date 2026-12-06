import { describe, it, expect, vi } from "vitest";
import { defaultItemRules, ITEM_RULES_VERSION } from "../src/core/items/rules.mjs";
import { formOf } from "../src/core/forms/forms.mjs";
import { createForms } from "../src/services/forms.mjs";

function setup() {
  const items = new Map();
  const actor = { uuid: "Actor.a", name: "Goku", img: "me.png", prototypeToken: { texture: { src: "me-token.png" } }, items: { get: (id) => items.get(id), [Symbol.iterator]: () => items.values() }, _source: { flags: { buxaframework: {} } } };
  const add = (id, rules) => { const it = { id, name: id, img: "", uuid: `Actor.a.Item.${id}`, actor, _source: { flags: { buxaframework: { item: rules } } } }; items.set(id, it); return it; };
  const gateway = { updateFlag: vi.fn(async (doc, key, produce) => { doc._source.flags.buxaframework[key] = produce(doc._source.flags.buxaframework[key]); return { ok: true }; }) };
  let n = 0;
  const skills = { teach: vi.fn(async () => { const id = `lent${++n}`; add(id, { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION }); return { ok: true, ids: [id] }; }) };
  const removeItems = vi.fn(async (_a, ids) => { for (const id of ids) items.delete(id); });
  const svc = createForms({ gateway, moduleId: "buxaframework", resources: { get: () => null, change: async () => ({ ok: true }) }, skills, paint: async () => ({ ok: true }), removeItems, logger: { warn: () => {} } });
  return { add, items, actor, svc, skills, removeItems };
}

describe("forms: starting a form that is already on", () => {
  it("two starts that both passed the gate (double click) leave no lent skill behind when the form ends", async () => {
    const t = setup();
    const item = t.add("ssj", { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, kind: "form", form: { ...formOf({}), on: ["Item.kame"] } });
    await Promise.all([t.svc.start(item), t.svc.start(item)]);
    await t.svc.end(t.actor, "ssj");
    const left = [...t.items.keys()].filter((id) => id.startsWith("lent"));
    expect(left).toEqual([]);
    expect(t.skills.teach).toHaveBeenCalledTimes(1);
  });
});
