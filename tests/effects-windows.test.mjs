import { describe, it, expect, vi } from "vitest";
import { defaultEffect } from "../src/core/effects/template.mjs";
import { buildEffectListView, buildEffectEditorView, shortLine } from "../src/ui/apps/effects-context.mjs";
import { createEffects } from "../src/services/effects.mjs";

const L = (k) => k.split(".").pop();
const F = (k, d) => `${L(k)}${JSON.stringify(d)}`;
const o = { L, F, resources: [{ id: "hp", label: "Health" }], attributes: [{ key: "dex", label: "Dexterity" }] };
const row = (id, name, mode) => ({ id, uuid: `Item.${id}`, name, img: "x.webp", rarity: "epic", effect: { ...defaultEffect(), mode } });

describe("effects windows (M5-5)", () => {
  it("list filters, searches and sorts", () => {
    const rows = [row("a", "Searing Mark", "timed"), row("b", "Keen Senses", "passive"), row("c", "Rested", "permanent")];
    expect(buildEffectListView(rows, { filter: "all", search: "" }, o).rows.map((r) => r.name)).toEqual(["Keen Senses", "Rested", "Searing Mark"]);
    expect(buildEffectListView(rows, { filter: "passive", search: "" }, o).rows.map((r) => r.id)).toEqual(["b"]);
    const none = buildEffectListView(rows, { filter: "all", search: "zzz" }, o);
    expect(none.noMatch).toBe(true);
    expect(buildEffectListView([], { filter: "all" }, o).empty).toBe(true);
    expect(shortLine(defaultEffect(), o)).toContain("timed");
  });
  it("editor view: timed fields only when timed, errors by path, summary present", () => {
    const d = { name: "Searing Mark", img: "x", rarity: "epic", effect: defaultEffect(), description: "", dirty: true };
    d.effect.triggers.end = { on: true, payloads: [{ kind: "resource", op: "drain", resource: "hp", amount: { mode: "dice", value: "1d4" }, label: "" }] };
    const v = buildEffectEditorView(d, { "effect.turns": "1 to 100,000 turns" }, o);
    expect(v.timed).toBe(true);
    expect(v.err.turns).toMatch(/turns/);
    expect(v.triggers.find((t) => t.id === "end").payloads[0].dice).toBe(true);
    expect(v.summary.lines.length).toBeGreaterThan(1);
    const passive = buildEffectEditorView({ ...d, effect: { ...d.effect, mode: "passive" } }, {}, o);
    expect(passive.timed).toBe(false);
  });
  it("service: creates in the Buxa Effects folder, saves valid drafts only", async () => {
    const created = [];
    const gateway = { updateFlag: vi.fn(async () => ({ ok: true })), update: vi.fn(async () => ({ ok: true })) };
    const fx = createEffects({ moduleId: "buxaframework", gateway, logger: { error: vi.fn() }, docs: {
      items: () => [], folder: async () => "F1", create: async (data) => { created.push(data); return data; }, remove: vi.fn() } });
    await fx.create("New effect");
    expect(created[0]).toMatchObject({ type: "loot", folder: "F1", flags: { buxaframework: { item: { kind: "effect" } } } });
    const item = { name: "Old", img: "a", _source: { flags: { buxaframework: { item: created[0].flags.buxaframework.item } } } };
    const bad = await fx.save(item, { name: " ", img: "a", rarity: "epic", effect: { ...defaultEffect(), turns: 0 }, description: "" });
    expect(bad.ok).toBe(false);
    expect(bad.problems.map((p) => p.split(":")[0])).toEqual(expect.arrayContaining(["name", "effect.turns"]));
    expect(gateway.updateFlag).not.toHaveBeenCalled();
    const good = await fx.save(item, { name: "Searing Mark", img: "b", rarity: "epic", effect: defaultEffect(), description: "Hot." });
    expect(good.ok).toBe(true);
    expect(gateway.update).toHaveBeenCalledWith(item, { name: "Searing Mark", img: "b" }, expect.anything());
  });
});
