import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import fc from "fast-check";
import { readVersioned } from "../src/core/versioned.mjs";
import { checkArchitecture } from "../tools/check-architecture.mjs";
import { tokensToCss } from "../tools/build-tokens.mjs";

describe("readVersioned (ADR 0001)", () => {
  it("accepts supported versions", () => {
    expect(readVersioned({ schemaVersion: 1, a: 2 }, [1])).toMatchObject({ ok: true, version: 1 });
  });
  it("ignores legacy and unknown data", () => {
    expect(readVersioned(undefined, [1]).reason).toBe("missing");
    expect(readVersioned({ inventory: [] }, [1]).reason).toBe("unversioned");
    expect(readVersioned({ schemaVersion: "1" }, [1]).reason).toBe("unversioned");
    expect(readVersioned({ schemaVersion: 4 }, [1]).reason).toBe("unknown-version");
  });
  it("never accepts anything without a supported integer version (property)", () => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        const r = readVersioned(value, [1]);
        return !r.ok || (value?.schemaVersion === 1);
      })
    );
  });
  it("never mutates its input", () => {
    const input = Object.freeze({ schemaVersion: 1, nested: Object.freeze({ x: 1 }) });
    expect(() => readVersioned(input, [1])).not.toThrow();
  });
});

describe("tooling", () => {
  it("architecture check passes on the repo", () => {
    const { errors } = checkArchitecture();
    expect(errors).toEqual([]);
  });

  it("tokens.css is generated from the design system and maps every color", () => {
    const tokens = JSON.parse(readFileSync(new URL("../design/system/project/tokens.json", import.meta.url), "utf8"));
    const css = tokensToCss(tokens);
    for (const t of tokens.color.tokens) expect(css).toContain(`--bxf-${t.name}:`);
    const rarities = tokens.color.tokens.filter((t) => t.name.startsWith("rarity-") && !t.name.endsWith("-edge") && !t.name.endsWith("-name"));
    expect(rarities).toHaveLength(12);
  });

  it("every localize key used in templates exists in lang/en.json", () => {
    const en = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
    const has = (key) => key.split(".").reduce((o, k) => o?.[k], en) !== undefined;
    const names = readdirSync(new URL("../templates/", import.meta.url), { recursive: true }).filter((n) => String(n).endsWith(".hbs"));
    expect(names.length).toBeGreaterThan(10);
    for (const name of names) {
      const hbs = readFileSync(new URL(`../templates/${String(name).replaceAll("\\", "/")}`, import.meta.url), "utf8");
      for (const [, key] of hbs.matchAll(/localize\s+"([^"]+)"/g)) expect(has(key), key).toBe(true);
    }
  });
});
