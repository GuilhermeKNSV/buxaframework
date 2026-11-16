// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Handlebars from "handlebars";

// ApplicationV2 rule: every template PART must render exactly one root element
// (Foundry throws "Template part ... must render a single HTML element").
const PARTS = ["actor/header.hbs", "actor/basic.hbs", "actor/stats.hbs", "actor/inventory.hbs", "actor/inventory-float.hbs", "equipment-designer.hbs", "equip-art-editor.hbs", "progression-settings.hbs", "item-sheet.hbs", "item-config.hbs", "item-config-preview.hbs", "effects/list-head.hbs", "effects/list-rows.hbs", "effects/editor-page.hbs", "effects/editor-summary.hbs", "effects/editor-footer.hbs", "effects/attach-panel.hbs", "effects/attach-picker.hbs", "effects/target-picker.hbs", "effects/chip-tip.hbs", "effects/sheet.hbs"];
const hb = Handlebars.create();
for (const name of ["localize", "or", "and", "eq", "not"]) hb.registerHelper(name, () => "");
hb.registerPartial("bxf-inv-grid", readFileSync(resolve("templates", "actor/inventory-grid.hbs"), "utf8"));
hb.registerPartial("bxf-inv-eq", readFileSync(resolve("templates", "actor/inventory-eq.hbs"), "utf8"));
hb.registerPartial("bxf-storage-panel", readFileSync(resolve("templates", "storage-panel.hbs"), "utf8"));
hb.registerPartial("bxf-npc-quick", readFileSync(resolve("templates", "actor/npc-quick.hbs"), "utf8"));
hb.registerPartial("bxf-inv-bags", readFileSync(resolve("templates", "actor/inventory-bags.hbs"), "utf8"));

describe("template parts", () => {
  it.each(PARTS)("%s renders a single root element", (name) => {
    const html = hb.compile(readFileSync(resolve("templates", name), "utf8"))({});
    const box = document.createElement("div");
    box.innerHTML = html.trim();
    expect(box.children.length).toBe(1);
  });
});
