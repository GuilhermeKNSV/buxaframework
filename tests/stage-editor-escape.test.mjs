import { describe, it, expect } from "vitest";
import { createStageEditorClass } from "../src/ui/roleplay/stage-editor.mjs";

describe("stage editor: deleting a scene", () => {
  it("escapes the scene's name in the confirm dialog", async () => {
    const asked = [];
    const env = {
      game: { i18n: { localize: (k) => k, format: (k, d) => `${k} ${d?.name ?? ""}` } },
      foundry: { applications: { api: { DialogV2: { confirm: async (o) => { asked.push(o.content); return false; } } } } },
      document: {}
    };
    class Base { constructor(o) { this.options = o; } async _onFirstRender() {} render() {} }
    const handlers = {};
    const Mixin = (B) => class extends B { bxfScope = { listen: (_el, type, fn) => { handlers[type] = fn; } }; };
    const Editor = createStageEditorClass({ api: { HandlebarsApplicationMixin: (B) => B, ApplicationV2: Base } }, Mixin, { env, gateway: {} });
    const region = { id: "r1", name: "Zone", _source: { flags: { buxaframework: { stage: { schemaVersion: 1, scenes: [{ id: "s1", name: "<img src=x onerror=alert(1)>", els: [] }] } } } } };
    const app = new Editor({ id: "x", region });
    expect(app.scene?.name).toContain("<img");
    app.element = { addEventListener() {} };
    await app._onFirstRender({}, {});
    const btn = { dataset: { se: "sceneDel" }, disabled: false };
    await handlers.click({ target: { closest: () => btn } });
    expect(asked.length).toBe(1);
    expect(asked[0]).not.toContain("<img");
    expect(asked[0]).toMatch(/&(lt|#60);img/);
  });
});
