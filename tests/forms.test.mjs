import { describe, it, expect, vi } from "vitest";
import { readForms, startPlan, endPlan, tickEnd, upkeepPlan, belowEnded, blockedBy, formTags, validateForm, formOf } from "../src/core/forms/forms.mjs";
import { wantedHeld } from "../src/core/dna/grants.mjs";
import { formEdit, formConfigView } from "../src/ui/apps/form-config.mjs";
import { formBarView } from "../src/ui/forms/form-bar.mjs";
import { createForms } from "../src/services/forms.mjs";
import { newItemData } from "../src/core/creation/new-document.mjs";
import { defaultItemRules, ITEM_RULES_VERSION } from "../src/core/items/rules.mjs";

const L = (k) => k.split(".").at(-1);
const F = (k, d) => `${k.split(".").at(-1)}:${JSON.stringify(d)}`;
const form = (f = {}, extra = {}) => ({ kind: "form", form: { ...formOf({}), ...f }, ...extra });

describe("forms core (board 95 A)", () => {
  const rules = { ssj: form({ upkeep: { resource: "sta", amount: 10 }, look: { token: "ssj.png", art: "ssj-art.png" } }), god: form({ lasts: "turns", turns: 5, look: { art: "god.png" } }), stance: form({ stacks: true }) };
  const rulesOf = (id) => rules[id];
  const empty = readForms(null);

  it("starting one ends the other forms that don't stack, and remembers the look before", () => {
    let p = startPlan(empty, "ssj", rules.ssj, { rulesOf, current: { token: "me.png", art: "me-art.png" } });
    expect(p.state.base).toEqual({ token: "me.png", art: "me-art.png" });
    expect(p.paint).toMatchObject({ token: "ssj.png" });
    p = startPlan(p.state, "stance", rules.stance, { rulesOf, current: {} });
    expect(p.replaced).toEqual([]);
    p = startPlan(p.state, "god", rules.god, { rulesOf, current: {} });
    expect(p.replaced).toEqual(["ssj"]);
    expect(p.state.active.at(-1)).toEqual({ id: "god", left: 5, lent: [] });
  });

  it("ending puts the look back: the next form's look, or the one before any form", () => {
    let s = startPlan(empty, "ssj", rules.ssj, { rulesOf, current: { token: "me.png", art: "me-art.png" } }).state;
    s = startPlan(s, "stance", rules.stance, { rulesOf, current: {} }).state;
    // A form without a look ending leaves the look alone.
    let e = endPlan(s, "stance", { rulesOf });
    expect(e.paint).toBeNull();
    e = endPlan(e.state, "ssj", { rulesOf });
    expect(e.paint).toEqual({ token: "me.png", art: "me-art.png" });
    expect(e.state).toMatchObject({ active: [], base: null });
  });

  it("turns count at the end of own turns; keep-up and 'below' end forms at the start", () => {
    const s = { ...empty, active: [{ id: "god", left: 1, lent: [] }, { id: "ssj", left: null, lent: [] }] };
    expect(tickEnd(s).ended).toEqual(["god"]);
    const res = { sta: { value: 15, max: 100 } };
    expect(upkeepPlan(s, { rulesOf, resource: (id) => res[id] })).toEqual({ pay: [{ id: "ssj", resource: "sta", amount: 10 }], ended: [] });
    expect(upkeepPlan(s, { rulesOf, resource: () => ({ value: 5, max: 100 }) }).ended).toEqual([{ id: "ssj", reason: "upkeep" }]);
    const low = { ...rules, ssj: form({ below: { resource: "hp", pct: 25 } }) };
    expect(belowEnded(s, { rulesOf: (id) => low[id], resource: () => ({ value: 10, max: 100 }) })).toEqual(["ssj"]);
  });

  it("turns off items by uuid or category, and gives its categories to the character", () => {
    const r = { stance: form({ off: ["Item.bow"], offCats: ["ranged"] }, { categories: ["martial"] }) };
    const s = { ...empty, active: [{ id: "stance", left: null, lent: [] }] };
    expect(blockedBy(s, { rulesOf: (id) => r[id], itemId: "x", itemRules: {}, origin: "Item.bow" })).toBe("stance");
    expect(blockedBy(s, { rulesOf: (id) => r[id], itemId: "x", itemRules: { categories: ["ranged"] }, origin: null })).toBe("stance");
    expect(blockedBy(s, { rulesOf: (id) => r[id], itemId: "x", itemRules: {}, origin: "Item.sword" })).toBeNull();
    expect(formTags(s, (id) => r[id])).toEqual(["martial"]);
  });

  it("validates, and DNA 'while the form is on' follows the form", () => {
    const errs = [];
    validateForm({ kind: "form", form: { lasts: "turns", turns: 0, upkeep: { resource: "", amount: 0 }, on: ["a", "a"] } }, (f) => errs.push(f));
    expect(errs).toEqual(["form.turns", "form.upkeep.resource", "form.upkeep.amount", "form.on"]);
    const grant = { id: "g", dna: "Item.god", mode: "give", lasts: "form", activate: "replace" };
    expect(wantedHeld([{ id: "f", rules: { dnaGrants: [grant] }, quantity: 1, formOn: false }])).toEqual([]);
    expect(wantedHeld([{ id: "f", rules: { dnaGrants: [grant] }, quantity: 1, formOn: true }])).toHaveLength(1);
    expect(newItemData({ name: "Super", skill: "form" }).data.flags.buxaframework.item.form.lasts).toBe("ended");
  });
});

describe("Form page and sheet bar", () => {
  it("edits each part and keeps lists unique", () => {
    let d = { kind: "form" };
    d = formEdit(d, "form.lasts", "turns");
    d = formEdit(d, "form.turns", "500");
    expect(d.form).toMatchObject({ lasts: "turns", turns: 99 });
    d = formEdit(d, "form.upkeep.resource", "sta");
    d = formEdit(d, "form.upkeep.amount", "10");
    expect(d.form.upkeep).toEqual({ resource: "sta", amount: 10 });
    expect(formEdit(d, "form.upkeep.resource", "").form.upkeep).toBeNull();
    d = formEdit(formEdit(d, "form.after.add", "Item.tired"), "form.after.add", "Item.tired");
    expect(d.form.after).toEqual(["Item.tired"]);
    expect(formEdit(d, "form.after.remove", "Item.tired").form.after).toEqual([]);
    expect(formEdit({ kind: "magic" }, "form.lasts", "turns")).toBeNull();
    expect(formEdit(d, "name", "x")).toBeNull();
  });
  it("the page lists what can be picked, the bar says turns and cost", () => {
    const v = formConfigView({ kind: "form", form: { ...formOf({}), lasts: "turns", turns: 5, upkeep: { resource: "sta", amount: 10 } } }, { L, F, resources: [{ id: "sta", label: "Stamina" }], cats: [{ id: "ranged", name: "Ranged", color: "#5fd08a" }], errors: {}, nameOf: () => "X", choices: { skills: [{ value: "Item.k", label: "Kamehameha" }], things: [], effects: [] } });
    expect(v.summary).toBe('sumTurns:{"n":5} · upkeep:{"n":10,"res":"Stamina"}');
    expect(v.lists.map((l) => l.path)).toEqual(["form.on", "form.off", "form.after"]);
    expect(v.lists[1].catAdd.map((o) => o.value)).toEqual(["", "ranged"]);
    expect(formConfigView({ kind: "magic" }, {})).toBeNull();
    expect(formBarView([{ id: "a", name: "SSJ", img: "", rarity: "rare", left: 3, total: 5, upkeep: { amount: 10, label: "Stamina" } }], { L, F, canEnd: true })[0].line).toBe('left:{"n":3,"total":5} · upkeep:{"n":10,"res":"Stamina"}');
  });
});

describe("forms service", () => {
  function setup() {
    const items = new Map();
    const add = (id, rules, name = id) => items.set(id, { id, name, img: `${id}.png`, uuid: `Actor.a.Item.${id}`, _source: { flags: { buxaframework: { item: rules } } } });
    const actor = { uuid: "Actor.a", name: "Goku", img: "me.png", prototypeToken: { texture: { src: "me-token.png" } }, items: { get: (id) => items.get(id), [Symbol.iterator]: () => items.values() }, _source: { flags: { buxaframework: {} } } };
    for (const it of items.values()) it.actor = actor;
    const gateway = { updateFlag: vi.fn(async (doc, key, produce) => { doc._source.flags.buxaframework[key] = produce(doc._source.flags.buxaframework[key]); return { ok: true }; }) };
    const res = { sta: { value: 15, max: 100, label: "Stamina" } };
    const resources = { get: (_a, id) => res[id] ?? null, change: vi.fn(async (_a, id, d) => { res[id].value += d; return { ok: true }; }) };
    const effects = { apply: vi.fn(async () => ({ ok: true })) };
    const paint = vi.fn(async () => ({ ok: true }));
    const said = [];
    const svc = createForms({ gateway, moduleId: "buxaframework", resources, effects, paint, removeItems: vi.fn(async () => {}), announce: (_a, k, d) => said.push(`${k}:${d.reason ?? d.name}`), logger: { warn: () => {} } });
    return { add, items, actor, svc, res, resources, effects, paint, said, gateway };
  }
  const base = { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION };

  it("start → keep-up each turn → ends when it can't be paid, look back, after-effect lands", async () => {
    const t = setup();
    t.add("ssj", { ...base, kind: "form", form: { ...formOf({}), upkeep: { resource: "sta", amount: 10 }, look: { token: "ssj.png" }, after: ["Item.tired"] } });
    const item = t.items.get("ssj"); item.actor = t.actor;
    await t.svc.start(item);
    expect(t.svc.view(t.actor)[0]).toMatchObject({ name: "ssj", left: null, upkeep: { amount: 10, label: "Stamina" } });
    expect(t.paint).toHaveBeenLastCalledWith(t.actor, { token: "ssj.png" });
    await t.svc.turnStart(t.actor);
    expect(t.res.sta.value).toBe(5);
    await t.svc.turnStart(t.actor);
    expect(t.svc.view(t.actor)).toEqual([]);
    expect(t.paint).toHaveBeenLastCalledWith(t.actor, { token: "me-token.png", art: "me.png" });
    expect(t.effects.apply).toHaveBeenCalledWith(t.actor, "Item.tired", expect.objectContaining({ via: "form" }));
    expect(t.said).toEqual(["start:ssj", "end:upkeep"]);
  });

  it("a timed form ends after its turns; using an active form ends it; a turned-off item is refused", async () => {
    const t = setup();
    t.add("god", { ...base, kind: "form", form: { ...formOf({}), lasts: "turns", turns: 2, offCats: ["ranged"] } });
    t.add("bow", { ...base, kind: "item", categories: ["ranged"] });
    const god = t.items.get("god"); god.actor = t.actor;
    const bow = t.items.get("bow"); bow.actor = t.actor;
    await t.svc.start(god);
    expect(await t.svc.gate(bow, { categories: ["ranged"] })).toMatchObject({ ok: false, reason: "form-blocked", form: "god" });
    await t.svc.turnEnd(t.actor);
    expect(t.svc.view(t.actor)[0].left).toBe(1);
    await t.svc.turnEnd(t.actor);
    expect(t.svc.view(t.actor)).toEqual([]);
    await t.svc.start(god);
    expect(await t.svc.gate(god, { kind: "form" })).toEqual({ ok: true, formEnded: true });
    expect(t.said.at(-1)).toBe("end:manual");
  });

  it("a timed form whose end write failed never reads as 'until ended': it ends on the next check or turn end", async () => {
    expect(readForms({ schemaVersion: 1, active: [{ id: "god", left: 0, lent: [] }] }).active[0].left).toBe(0);
    const t = setup();
    t.add("god", { ...base, kind: "form", form: { ...formOf({}), lasts: "turns", turns: 1 } });
    const god = t.items.get("god"); god.actor = t.actor;
    await t.svc.start(god);
    // The end write fails once (interrupted): the tick wrote left 0.
    let failEnd = true;
    t.gateway.updateFlag.mockImplementation(async (doc, key, produce, o) => {
      if (o?.context?.action === "form-end" && failEnd) { failEnd = false; return { ok: false, reason: "offline" }; }
      doc._source.flags.buxaframework[key] = produce(doc._source.flags.buxaframework[key]);
      return { ok: true };
    });
    await t.svc.turnEnd(t.actor);
    expect(t.svc.view(t.actor)[0].left).toBe(0);
    await t.svc.check(t.actor);
    expect(t.svc.view(t.actor)).toEqual([]);
    expect(t.said.at(-1)).toBe("end:turns");
  });
});
