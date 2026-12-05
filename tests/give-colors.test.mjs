// Owner 2026-11-27: every attribute, proficiency, resource and combat stat colour is changeable (Buxa settings → Icons).
import { describe, it, expect } from "vitest";
import { withColor } from "../src/ui/apps/give-icons-context.mjs";
import { giveCatalog, readGiveIcons } from "../src/core/gives/catalog.mjs";
import { defaultProgressionConfig, newProficiency } from "../src/core/progression/config.mjs";

const L = (k) => k;
describe("colours per thing", () => {
  it("writes each colour where that thing keeps it", () => {
    const prog = defaultProgressionConfig();
    const icons = readGiveIcons(null);
    const a = withColor({ prog, icons }, `attribute:${prog.attributes[0].id}`, "#112233");
    expect(a.prog.attributes[0].accent).toBe("#112233");
    expect(a.icons).toBe(icons);
    const s = withColor({ prog, icons }, "stat:ac", "#445566");
    expect(s.icons.colors.ac).toBe("#445566");
    expect(s.prog).toBe(prog);
    expect(withColor({ prog, icons }, "stat:ac", "red").icons).toBe(icons);
  });
  it("the catalog uses them; a missing or bad one falls back to the built-in colour", () => {
    const base = defaultProgressionConfig();
    const prog = { ...base, proficiencies: { ...base.proficiencies, enabled: true, entries: [newProficiency("stealth", "Stealth")] } };
    const p0 = prog.proficiencies.entries[0];
    const cfg = withColor({ prog, icons: null }, `proficiency:${p0.id}`, "#abcdef").prog;
    const cat = giveCatalog(cfg, readGiveIcons({ colors: { speed: "#010203", initiative: "nope" } }), L);
    expect(cat.find({ kind: "proficiency", key: p0.id, field: "value" }).color).toBe("#abcdef");
    expect(cat.find({ kind: "stat", key: "speed", field: "value" }).color).toBe("#010203");
    expect(cat.find({ kind: "stat", key: "ac", field: "value" })).toBeNull(); // armor class retired 2026-12-05
  });
});
