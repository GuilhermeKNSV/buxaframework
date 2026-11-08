import { describe, it, expect } from "vitest";
import { defaultProgressionConfig, normalizeProgressionConfig, newProficiency } from "../src/core/progression/config.mjs";
import { addEntry, removeEntry, moveEntry, canRemove, configImpact } from "../src/core/progression/config-edit.mjs";
import { prepareSettingsView } from "../src/ui/apps/progression-settings-context.mjs";
import { emptyLedger, addSpend } from "../src/core/progression/ledger.mjs";

describe("settings edits (R44-R64)", () => {
  it("new entries validate as created, with the documented defaults", () => {
    let cfg = defaultProgressionConfig();
    for (const key of ["fields", "resources", "attributes", "proficiencies", "tiers"]) cfg = addEntry(cfg, key);
    expect(normalizeProgressionConfig(cfg).errors).toEqual([]);
    expect(cfg.fields.at(-1).width).toBe(6);
    expect(cfg.attributes.at(-1).decoration).toBe("◆");
    expect(cfg.rebirthTiers).toHaveLength(21);
  });
  it("built-ins cannot be removed; the last tier stays", () => {
    const cfg = defaultProgressionConfig();
    expect([canRemove(cfg, "fields", "name"), canRemove(cfg, "resources", "hp"), canRemove(cfg, "resources", "mp")]).toEqual([false, false, false]);
    expect(removeEntry(cfg, "resources", "hp")).toBe(cfg);
    const one = { ...cfg, rebirthTiers: [cfg.rebirthTiers[0]] };
    expect(canRemove(one, "tiers", "0")).toBe(false);
  });
  it("removing an attribute clears links to it (R64)", () => {
    let cfg = defaultProgressionConfig();
    cfg.proficiencies.entries = [newProficiency("archery", "Archery", "dex")];
    cfg.otherStats.initiative.attributeId = "dex";
    cfg = removeEntry(cfg, "attributes", "dex");
    expect(cfg.proficiencies.entries[0].attributeId).toBe("");
    expect(cfg.otherStats.initiative.attributeId).toBe("");
    expect(normalizeProgressionConfig(cfg).errors).toEqual([]);
  });
  it("moving swaps neighbours and ignores the edges", () => {
    const cfg = defaultProgressionConfig();
    expect(moveEntry(cfg, "attributes", "dex", -1).attributes.map((a) => a.id).slice(0, 2)).toEqual(["dex", "str"]);
    expect(moveEntry(cfg, "attributes", "str", -1).attributes[0].id).toBe("str");
  });
  it("taken dnd5e links are offered disabled (R56)", () => {
    const cfg = addEntry(defaultProgressionConfig(), "resources");
    const view = prepareSettingsView({ draft: cfg, localize: (k) => k });
    const primary = view.resources.at(-1).links.find((o) => o.value === "primary");
    expect(primary.disabled).toBe(true);
  });
  it("shows which characters a change affects before saving (R54)", () => {
    const old = defaultProgressionConfig();
    old.attributePoints = { ...old.attributePoints, enabled: true, starting: 10 };
    const next = { ...old, attributePoints: { ...old.attributePoints, starting: 4 } };
    const ledger = addSpend(emptyLedger(), { pool: "attribute", target: "str", amount: 8, at: 0 });
    expect(configImpact(next, [{ name: "Aria", ledger, bonusFor: () => [] }])).toEqual([{ name: "Aria", refunded: 4, revoked: 0 }]);
  });
});
