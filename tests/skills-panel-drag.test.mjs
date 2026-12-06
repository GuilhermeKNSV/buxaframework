import { describe, it, expect, vi } from "vitest";
import { createSkillsPanel } from "../src/ui/skills/skills-panel.mjs";

function setup() {
  const listeners = [];
  const doc = { name: "document" };
  const root = { querySelector: () => null, querySelectorAll: () => [] };
  const env = { document: doc, game: { i18n: { localize: (k) => k, format: (k) => k } } };
  const skills = { move: vi.fn(async () => ({ ok: true })), view: () => { throw new Error("stop"); } };
  const sheet = { element: root, actor: { items: { get: () => null } }, bxfScope: { listen: (target, type, fn) => listeners.push({ target, type, fn }) } };
  const panel = createSkillsPanel({ env, skills });
  panel.wire(sheet);
  const fire = (target, type, e) => listeners.filter((l) => l.target === target && l.type === type).forEach((l) => l.fn(e));
  const tile = { dataset: { skId: "s1", skUuid: "Item.s1" }, hasAttribute: () => false, classList: { add: () => {} } };
  const start = () => fire(root, "dragstart", { target: { closest: () => tile }, dataTransfer: { setData: () => {} } });
  return { sheet, root, doc, fire, start, panel, skills };
}

describe("skills panel drag state", () => {
  it("a dragend reaching the document clears the drag", () => {
    const { sheet, doc, fire, start } = setup();
    start();
    expect(sheet.bxfSkillDrag).toMatchObject({ id: "s1" });
    fire(doc, "dragend", {});
    expect(sheet.bxfSkillDrag).toBeNull();
  });
  it("any drop clears the drag, even outside a zone", () => {
    const { sheet, root, fire, start } = setup();
    start();
    fire(root, "drop", { target: { closest: () => null } });
    expect(sheet.bxfSkillDrag).toBeNull();
  });
  it("a new render clears a drag left over from a detached tile", () => {
    const { sheet, start, panel } = setup();
    start();
    expect(() => panel.context({ type: "character" }, sheet)).toThrow("stop");
    expect(sheet.bxfSkillDrag).toBeNull();
  });
});
