import { describe, it, expect } from "vitest";
import { createDocEditorClass } from "../src/ui/apps/doc-editor.mjs";

describe("doc editor: one actor, categories write fails", () => {
  it("puts the field update back (no half edit)", async () => {
    class App { constructor(o) { this.options = o; } close() { this.closed = true; } render() { return this; } }
    const id = (B) => B;
    const env = { game: { user: { isGM: true }, i18n: { localize: (k) => k, format: (k) => k }, actors: { get: () => true }, settings: { get: () => ({}) } } };
    const calls = [];
    const gateway = {
      update: async (doc, data, opts) => { calls.push(["update", data, opts.context.action]); return { ok: true }; },
      updateFlag: async (doc, key) => { calls.push(["flag", key]); return { ok: false, reason: "nope" }; }
    };
    const DocEditor = createDocEditorClass({ api: { HandlebarsApplicationMixin: id, ApplicationV2: App } }, id, { env, gateway });
    const actor = { id: "a1", name: "Old", documentName: "Actor", _source: { name: "Old", type: "npc", flags: {} } };
    const ed = new DocEditor([actor]);
    ed.raw.name = "New"; ed.checked.add("name");
    ed.cats = ["x"]; ed.catsAt = [];
    const err = console.error; console.error = () => {};
    try { await DocEditor.DEFAULT_OPTIONS.actions.bxfDocApply.call(ed); } finally { console.error = err; }
    expect(calls).toEqual([
      ["update", { name: "New" }, "doc-edit"],
      ["flag", "categories"],
      ["update", { name: "Old" }, "doc-edit-undo"]
    ]);
    expect(ed.closed).toBeUndefined();
  });
  it("a field that had no value before is deleted on undo (an undefined would be ignored and stay)", async () => {
    class App { constructor(o) { this.options = o; } close() { this.closed = true; } render() { return this; } }
    class ForcedDeletion {}
    const id = (B) => B;
    const env = { foundry: { data: { operators: { ForcedDeletion } } }, game: { user: { isGM: true }, i18n: { localize: (k) => k, format: (k) => k }, actors: { get: () => true }, settings: { get: () => ({}) } } };
    const calls = [];
    const gateway = {
      update: async (doc, data, opts) => { calls.push([data, opts.context.action]); return { ok: true }; },
      updateFlag: async () => ({ ok: false, reason: "nope" })
    };
    const DocEditor = createDocEditorClass({ api: { HandlebarsApplicationMixin: id, ApplicationV2: App } }, id, { env, gateway });
    const actor = { id: "a1", name: "Wolf", documentName: "Actor", _source: { name: "Wolf", type: "npc", flags: {} } };
    const ed = new DocEditor([actor]);
    ed.raw.npcKind = "boss"; ed.checked.add("npcKind");
    ed.cats = ["x"]; ed.catsAt = [];
    const err = console.error; console.error = () => {};
    try { await DocEditor.DEFAULT_OPTIONS.actions.bxfDocApply.call(ed); } finally { console.error = err; }
    const [undo, action] = calls.at(-1);
    expect(action).toBe("doc-edit-undo");
    expect(undo.flags.buxaframework.npc.kind).toBeInstanceOf(ForcedDeletion);
    expect(undo.flags.buxaframework.npc.schemaVersion).toBeInstanceOf(ForcedDeletion);
  });
});
