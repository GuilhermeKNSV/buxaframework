// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { createTokenMenu } from "../src/ui/hud/token-menu.mjs";

describe("token card closed while its template renders", () => {
  it("does not crash or reappear", async () => {
    let finish;
    const hooks = {};
    const env = {
      document, localStorage: null, innerWidth: 1000, innerHeight: 800,
      game: { user: { isGM: true }, i18n: { localize: (k) => k, format: (k) => k } },
      canvas: { ready: false, tokens: { controlled: [] } },
      foundry: { applications: { handlebars: { renderTemplate: () => new Promise((r) => { finish = r; }) } } },
      Hooks: { on: (n, f) => { hooks[n] = f; } }
    };
    const progression = { state: () => ({ level: 1, cfg: { resources: [] }, resources: [] }) };
    const menu = createTokenMenu({ env, progression });
    const token = { id: "T1", name: "Wolf", document: { name: "Wolf" }, actor: { uuid: "A1", type: "npc", isOwner: true } };
    expect(menu.open(token)).toBe(true);
    const pending = menu.render();
    menu.close();
    finish("<div>card</div>");
    await expect(pending).resolves.toBeUndefined();
    expect(menu.box.hidden).toBe(true);
    expect(menu.box.innerHTML).toBe("");
  });
});
