import { describe, it, expect, vi } from "vitest";
import { skillUseBlock } from "../src/core/skills/skills.mjs";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { createItemUse } from "../src/services/item-use.mjs";
import { defaultItemRules } from "../src/core/items/rules.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";
import { readFileSync } from "node:fs";

const en = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));

const lo = (equipped = []) => ({ equipped, passive: [], open: [] });

describe("skill must be equipped, on every use path", () => {
  it("blocks an unequipped magic skill; equipped, its branch, items, passives, branches and NPCs pass", () => {
    expect(skillUseBlock({ id: "s", kind: "magic", branchOf: null }, lo())).toEqual({ ok: false, reason: "skill-unequipped" });
    expect(skillUseBlock({ id: "s", kind: "magic", branchOf: null }, lo(["s"]))).toBeNull();
    expect(skillUseBlock({ id: "m", kind: "magic", branchOf: "b" }, lo(["b"]))).toBeNull();
    expect(skillUseBlock({ id: "i", kind: "item" }, lo())).toBeNull();
    expect(skillUseBlock({ id: "p", kind: "passive" }, lo())).toBeNull();
    expect(skillUseBlock({ id: "b", kind: "branch" }, lo())).toBeNull();
    expect(skillUseBlock({ id: "s", kind: "magic", npc: true }, lo())).toBeNull();
  });
  it("a gate stops itemUse.use before anything is spent, and the reason has a text", async () => {
    const logger = silentLogger();
    const gateway = createWriteGateway({ moduleId: "buxaframework", deleteOperator: () => new ForcedDeletion(), logger });
    const roll = vi.fn(async (f) => ({ total: 1, formula: f }));
    const uses = createItemUse({ gateway, roll, postChat: async () => {}, deleteItem: vi.fn(), createTransformed: vi.fn(), logger });
    uses.addUseGate((item, rules) => skillUseBlock({ id: item.id, kind: rules.kind, branchOf: null }, lo()));
    const doc = makeDoc({ system: { quantity: 1 } }, { uuid: "Actor.a.Item.s" });
    doc.isOwner = true;
    const res = await uses.use(doc, { ...defaultItemRules(), kind: "magic" });
    expect(res).toEqual({ ok: false, reason: "skill-unequipped" });
    expect(roll).not.toHaveBeenCalled();
    expect(en.BUXA.Item.Why["skill-unequipped"]).toBe(en.BUXA.Hotbar.Why["skill-unequipped"]);
  });
});
