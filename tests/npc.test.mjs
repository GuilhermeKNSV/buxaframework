import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { readNpc, parseOverride, withOverride, withKind, applyOverride, OVERRIDE_LIMITS } from "../src/core/npc/npc.mjs";

const attr = { modifier: { enabled: true, every: 5 } };
const st = { value: 16, modifier: 3, dice: 1, invested: 12, base: 12 };

describe("NPC kind and overrides (M7, sheets R16, R22–R28; kinds owner 2026-11-14)", () => {
  it("missing or unknown kind reads as NPC; the old Quick/Visual mode is dropped on write", () => {
    expect(readNpc(undefined).kind).toBe("npc");
    expect(readNpc({ schemaVersion: 1, kind: "odd" }).kind).toBe("npc");
    expect(readNpc({ schemaVersion: 1, mode: "visual" }).kind).toBe("npc");
    expect(withKind(undefined, "boss")).toEqual({ schemaVersion: 1, kind: "boss", overrides: {} });
    expect(withKind({ schemaVersion: 1, kind: "mob", mode: "visual", overrides: { str: { value: 3 } } }, "nope")).toEqual({ schemaVersion: 1, kind: "mob", overrides: { str: { value: 3 } } });
    expect(withOverride({ schemaVersion: 1, kind: "boss" }, "str", { value: 9 }).kind).toBe("boss");
  });

  it("blank clears, zero is valid, any bad field rejects the whole save naming it (R24)", () => {
    expect(parseOverride({ value: "", modifier: "0", dice: "" })).toEqual({ ok: true, value: { modifier: 0 } });
    expect(parseOverride({ value: "22", dice: "2" })).toEqual({ ok: true, value: { value: 22, dice: 2 } });
    expect(parseOverride({ value: "abc" })).toEqual({ ok: false, field: "value" });
    expect(parseOverride({ dice: "101" })).toEqual({ ok: false, field: "dice" });
    expect(parseOverride({ modifier: "−5" }).value.modifier).toBe(-5);
  });

  it("an override replaces the result and never touches invested points (R22, R23)", () => {
    const o = applyOverride(st, { value: 22 }, attr);
    expect(o).toMatchObject({ value: 22, modifier: 4, dice: 1, invested: 12, overridden: { value: true, modifier: false, dice: false } });
    expect(applyOverride(st, { value: 22, modifier: 9, dice: 3 }, attr)).toMatchObject({ value: 22, modifier: 9, dice: 3 });
    expect(applyOverride(st, undefined, attr).overridden).toBeNull();
  });

  it("clearing removes only that attribute; bad stored data is dropped", () => {
    let f = withOverride(undefined, "str", { value: 5 });
    f = withOverride(f, "dex", { dice: 2 });
    f = withOverride(f, "str", {});
    expect(readNpc(f).overrides).toEqual({ dex: { dice: 2 } });
    expect(readNpc({ schemaVersion: 1, overrides: { a: { value: -1, dice: 2 } } }).overrides).toEqual({ a: { dice: 2 } });
  });

  it("property: an override applied twice gives the same result (never stacks)", () => {
    fc.assert(fc.property(fc.integer({ min: OVERRIDE_LIMITS.value[0], max: OVERRIDE_LIMITS.value[1] }), (v) => {
      const once = applyOverride(st, { value: v }, attr);
      const twice = applyOverride(once, { value: v }, attr);
      return once.value === twice.value && once.modifier === twice.modifier && twice.invested === st.invested;
    }));
  });
});

import { createNpc } from "../src/services/npc.mjs";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

describe("NPC service writes", () => {
  it("overlapping GM edits build on the latest flag: none is lost", async () => {
    const gateway = createWriteGateway({ moduleId: "buxaframework", deleteOperator: () => new ForcedDeletion(), logger: silentLogger() });
    const npc = createNpc({ gateway, isGM: () => true });
    const actor = makeDoc({ type: "npc", flags: {} });
    actor.type = "npc";
    await Promise.all([npc.setKind(actor, "boss"), npc.setOverride(actor, "str", { value: "12" }), npc.setOverride(actor, "dex", { dice: "2" })]);
    expect(npc.read(actor)).toEqual({ kind: "boss", overrides: { str: { value: 12 }, dex: { dice: 2 } } });
  });
});
