import { describe, it, expect } from "vitest";
import { createDevTools } from "../src/services/dev-samples.mjs";

describe("dev samples: a failed create leaves nothing behind", () => {
  it("removes the folder it made when the items cannot be created", async () => {
    const folders = [];
    const CONFIG = {
      Folder: { documentClass: { create: async (d) => { const f = { id: "f1", ...d, deleted: false, delete: async () => { f.deleted = true; } }; folders.push(f); return f; } } },
      Item: { documentClass: { createDocuments: async () => { throw new Error("denied"); } } }
    };
    const dev = createDevTools({ game: { user: { isGM: true } }, CONFIG });
    await expect(dev.createSampleItems()).rejects.toThrow("denied");
    expect(folders.length).toBe(1);
    expect(folders[0].deleted).toBe(true);
  });
});
