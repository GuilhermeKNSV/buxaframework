import { describe, it, expect, vi } from "vitest";
import { renameEntry } from "../src/ui/journal/codex.mjs";

describe("codex: the name field", () => {
  it("a viewer who does not own the journal cannot rename it", () => {
    const gateway = { update: vi.fn(async () => ({ ok: true })) };
    renameEntry(gateway, { isOwner: false }, "Hacked");
    expect(gateway.update).not.toHaveBeenCalled();
  });
  it("an owner renames, trimmed and capped; a blank name is ignored", () => {
    const gateway = { update: vi.fn(async () => ({ ok: true })) };
    const entry = { isOwner: true };
    renameEntry(gateway, entry, "   ");
    expect(gateway.update).not.toHaveBeenCalled();
    renameEntry(gateway, entry, `  ${"a".repeat(130)} `);
    expect(gateway.update).toHaveBeenCalledWith(entry, { name: "a".repeat(120) }, { context: { action: "journal-name" } });
  });
});
