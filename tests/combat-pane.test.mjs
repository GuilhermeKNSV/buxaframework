import { describe, it, expect } from "vitest";
import { buildPaneView } from "../src/ui/combat/pane-context.mjs";
import { deleteEncounterAsk } from "../src/ui/combat/combat-pane.mjs";

const L = (k) => k;
const F = (k, d) => `${k}:${Object.values(d ?? {}).join(",")}`;
const turn = (o) => ({ id: "c1", name: "Goblin", img: "", initiative: null, actorType: "npc", hp: null, defeated: false, current: false, owner: false, ...o });
const input = (isGM, turns) => ({ isGM, sceneId: "S", combats: [], combat: { id: "x", name: "Fight", started: true, round: 1, sceneId: "S" }, turns, open: { dead: false, picker: false, row: null }, picker: { query: "", actors: [], shown: 0 } });

describe("combat pane: initiative (owner 2026-12-05)", () => {
  it("the GM can change anyone's initiative from its number; players cannot", () => {
    const gm = buildPaneView(input(true, [turn({ initiative: 12 }), turn({ id: "c2", name: "Aria", actorType: "character" })]), { localize: L, format: F });
    const r = JSON.stringify(gm);
    expect(r).toContain('"iniEdit":true');
    expect(r).toContain("BUXA.Cp.IniOf:Goblin");
    const pl = buildPaneView(input(false, [turn({ id: "c2", name: "Aria", actorType: "character", owner: true })]), { localize: L, format: F });
    expect(JSON.stringify(pl)).not.toContain('"iniEdit":true');
    expect(JSON.stringify(pl)).toContain('"canRollIni":true');
  });
});

describe("combat pane: delete encounter", () => {
  const fmt = (k, d) => `${k} ${d.name}${d.n ? ` ${d.n}` : ""}`;
  it("escapes the encounter's name in the confirm (no HTML from a name)", () => {
    for (const n of [0, 3]) {
      const html = deleteEncounterAsk(fmt, `<img src=x onerror=alert(1)>`, n);
      expect(html).not.toContain("<img");
      expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
      expect(html.startsWith("<p>")).toBe(true);
    }
    expect(deleteEncounterAsk(fmt, "Fight", 2)).toBe("<p>BUXA.Cp.DeleteTokens Fight 2</p>");
  });
});
