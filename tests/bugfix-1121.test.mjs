import { describe, it, expect } from "vitest";
import { setGives, catalog, invalidateGives } from "../src/ui/base/gives.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";
import { readGiveIcons } from "../src/core/gives/catalog.mjs";
import { createLibraryIo } from "../src/ui/apps/image-library-io.mjs";

describe("bug fixes 2026-11-21", () => {
  it("the give catalog is built once and again only after invalidateGives", () => {
    let reads = 0;
    let icons = readGiveIcons(null);
    setGives(() => { reads++; return { cfg: defaultProgressionConfig(), icons, L: (k) => k }; });
    const a = catalog();
    expect(catalog()).toBe(a);
    expect(reads).toBe(1);
    icons = readGiveIcons({ stats: { speed: "x.svg" } });
    invalidateGives();
    expect(catalog().find({ kind: "stat", key: "speed", field: "value" }).icon).toBe("x.svg");
    expect(reads).toBe(2);
  });

  it("a folder read again stays in the library cache (the open folder is never the one dropped)", async () => {
    let calls = 0;
    const env = { foundry: { applications: { apps: { FilePicker: { implementation: { browse: async (_s, t) => { calls++; return { dirs: [], files: [`${t}/a.png`] }; } } } } } } };
    const io = createLibraryIo(env);
    await io.list("data", "keep-me-1121");
    for (let i = 0; i < 2100; i++) {
      await io.list("data", `peek-1121-${i}`);
      if (i % 500 === 0) await io.list("data", "keep-me-1121");
    }
    const before = calls;
    await io.list("data", "keep-me-1121");
    expect(calls).toBe(before);
  });
});
