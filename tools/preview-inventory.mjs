// Preview + layout check of the Inventory tab (Complex and Simple), plus a real driven drag with the physics ghost.
// Usage: node tools/preview-inventory.mjs → design/previews/inventory-*.png. Exit 1 on layout problems or a failed drag.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { defaultInventoryConfig, readBoard, emptyPlacements } from "../src/core/inventory/board.mjs";
import { buildInventoryContext } from "../src/ui/sheets/inventory-context.mjs";
import { buildSkillsPanelView } from "../src/ui/skills/skills-panel-context.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
Handlebars.registerHelper("localize", localize);
Handlebars.registerPartial("bxf-inv-grid", readFileSync(`${root}templates/actor/inventory-grid.hbs`, "utf8"));
Handlebars.registerPartial("bxf-inv-eq", readFileSync(`${root}templates/actor/inventory-eq.hbs`, "utf8"));
Handlebars.registerPartial("bxf-skills-panel", readFileSync(`${root}templates/actor/skills-panel.hbs`, "utf8"));
Handlebars.registerPartial("bxf-inv-bags", readFileSync(`${root}templates/actor/inventory-bags.hbs`, "utf8"));
const icon = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;

const items = [
  { id: "sword", name: "Longsword", img: icon("weapons/swords/sword-guard-blue.webp"), quantity: 1, rarity: "rare", shape: [[0, 0], [0, 1], [0, 2]] },
  { id: "shield", name: "Tower Shield", img: icon("equipment/shield/heater-steel-worn.webp"), quantity: 1, rarity: "epic", shape: [[0, 0], [1, 0], [0, 1], [1, 1]] },
  { id: "pot", name: "Healing Potion", img: icon("consumables/potions/bottle-round-corked-red.webp"), quantity: 3, rarity: "uncommon", stackKey: "pot1", maxStack: 10 },
  { id: "gem", name: "Sunstone", img: icon("commodities/gems/gem-amber-insect-orange.webp"), quantity: 1, rarity: "legendary" },
  { id: "bow", name: "Hunting Bow", img: icon("weapons/bows/longbow-recurve.webp"), quantity: 1, rarity: "common", shape: [[0, 0], [0, 1], [0, 2], [1, 2]] },
  { id: "arrows", name: "Arrows", img: icon("weapons/ammunition/arrow-broadhead-glowing-orange.webp"), quantity: 24, rarity: "common", stackKey: "arr1", maxStack: 50, stackArt: [{ min: 10, layers: [{ x: -16, y: 8, size: 66, rot: -20, opacity: 100 }, { x: 14, y: 6, size: 66, rot: 16, opacity: 100 }, { x: 0, y: -10, size: 70, rot: 0, opacity: 100 }] }] },
  { id: "ring", name: "Ring of Mist", img: icon("equipment/finger/ring-ball-gold.webp"), quantity: 1, rarity: "rare" },
  { id: "lute", name: "Lute of Echoes", img: icon("tools/instruments/lute-gold-brown.webp"), quantity: 1, rarity: "legendary", shape: [[0, 0], [1, 0], [2, 0], [1, 1]] },
  { id: "zig", name: "Coiled Chain", img: icon("weapons/swords/sword-guard-blue.webp"), quantity: 1, rarity: "uncommon", shape: [[1, 0], [2, 0], [0, 1], [1, 1]] },
  { id: "new", name: "Strange Key", img: icon("sundries/misc/key-brass.webp"), quantity: 1, rarity: "common" }
];
const cells = { sword: { x: 0, y: 0, rot: 0 }, shield: { x: 1, y: 0, rot: 0 }, pot: { x: 3, y: 0, rot: 0 }, gem: { x: 4, y: 0, rot: 0 }, bow: { x: 5, y: 0, rot: 0 }, arrows: { x: 0, y: 3, rot: 0 }, ring: { x: 1, y: 2, rot: 0 }, lute: { x: 7, y: 0, rot: 0 }, zig: { x: 2, y: 3, rot: 0 } };
const slots = { sword: 0, shield: 1, pot: 2, gem: 3, bow: 4, arrows: 5, ring: 6, lute: 7, zig: 8 };
const views = {
  complex: buildInventoryContext(readBoard({ ...defaultInventoryConfig(), mode: "complex", columns: 10, rows: 5, weight: { enabled: true, capacity: 100 } }, items.map((i) => ({ ...i, weight: 2 })), { ...emptyPlacements(), cells }), { editable: true, localize, format }),
  simple: buildInventoryContext(readBoard({ ...defaultInventoryConfig(), slots: 30 }, items, { ...emptyPlacements(), slots }), { editable: true, localize, format })
};
// M6 (board 24 A): one worn bag with two compartments under the inventory, one with a hole and an item that no longer fits.
import("../src/core/storage/storage.mjs").then(() => {});
const { defaultCompartment, compartmentBoard } = await import("../src/core/storage/storage.mjs");
const { buildBagsContext } = await import("../src/ui/sheets/bags-context.mjs");
const vials = defaultCompartment("v", "Vials", 6, 1);
const pocket = { ...defaultCompartment("p", "Bottom pocket", 3, 2), mode: "complex", mask: [[1, 0], [2, 0], [0, 1], [1, 1], [2, 1]] };
const bagItems = [{ id: "b1", name: "Potion", img: icon("consumables/potions/bottle-round-corked-red.webp"), quantity: 2, rarity: "uncommon" }, { id: "b2", name: "Dagger", img: icon("weapons/swords/sword-guard-blue.webp"), quantity: 1, rarity: "epic", shape: [[0, 0], [0, 1]] }, { id: "b3", name: "Old map", img: icon("sundries/misc/key-brass.webp"), quantity: 1, rarity: "common" }];
const bagPl = { b1: { bag: "belt", comp: "v", x: 0, y: 0, rot: 0 }, b2: { bag: "belt", comp: "p", x: 2, y: 0, rot: 0 }, b3: { bag: "belt", comp: "p", x: 0, y: 0, rot: 0 } };
const belt = { id: "belt", name: "Alchemist's Belt of the Long Road", img: icon("equipment/waist/belt-buckle-gold.webp"), rarity: "uncommon", storage: true };
const bagsView = buildBagsContext([{ bag: belt, boards: [compartmentBoard(vials, "simple", [bagItems[0]], bagPl), compartmentBoard(pocket, "complex", [bagItems[1], bagItems[2]], bagPl)] }],
  { shown: () => true, folded: new Set(), bagParent: () => null, editable: true, localize, format });
views.complex.bags = bagsView;
views.simple.bags = bagsView;
// Board 57 A: the Skills panel (a branch with 3 moves, 4 of 6 slots, 2 passives, 3 not equipped).
const skInfo = {
  fm: ["Flame Manipulation of the Old Ember Court", "svg/fire.svg", "epic"], b1: ["Flame Ball", "svg/explosion.svg", "rare"], b2: ["Flame Cyclone", "svg/sun.svg", "epic"], b3: ["Wall of Embers", "svg/fire-shield.svg", "uncommon"],
  sb: ["Sunbeam", "svg/sun.svg", "rare"], wd: ["Ward", "svg/shield.svg", "uncommon"], ff: ["Fleet Foot", "svg/wingfoot.svg", "uncommon"], sw: ["Second Wind", "svg/regen.svg", "rare"],
  es: ["Ember Step", "svg/fire.svg", "common"], st: ["Storm Branch", "svg/lightning.svg", "legendary"], gs: ["Giant's Strength That Never Ends", "svg/combat.svg", "rare"]
};
const skKinds = { fm: "branch", st: "branch", ff: "passive", sw: "passive", gs: "passive" };
const skView = {
  skills: Object.keys(skInfo).map((id) => ({ id, kind: skKinds[id] ?? "magic", branchOf: ["b1", "b2", "b3"].includes(id) ? "fm" : null })),
  equipped: ["fm", "sb", "wd"], passive: ["ff", "sw"], unequipped: ["es", "st", "gs"], moves: { fm: ["b1", "b2", "b3"] }, cap: { skill: 6, passive: null }, open: new Set(["fm"])
};
const sk = buildSkillsPanelView({ view: skView, info: (id) => skInfo[id] && { name: skInfo[id][0], img: icon(skInfo[id][1]), rarity: skInfo[id][2], uuid: `Actor.a.Item.${id}` }, open: false, localize });
const tpl = Handlebars.compile(readFileSync(`${root}templates/actor/inventory.hbs`, "utf8"));
const strip = (f) => readFileSync(`${root}${f}`, "utf8").replace(/^import .*$/gm, "").replace(/^export \{[^}]*\};?$/gm, "").replace(/^export /gm, "");
const dragCode = strip("src/core/inventory/geometry.mjs") + "\nconst cellKey = (x, y) => `${x},${y}`;\n" + strip("src/ui/base/item-drag.mjs");

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const mode of ["complex", "simple"]) {
  for (const [label, width, height] of [["", 860, 620], ["-narrow", 640, 700]]) {
    const body = `<section class="bxf-tab-panel bxf-ps__panel is-active" style="display:flex">${tpl({ inv: views[mode] }).replace(/<div class="bxf-ps__part">|<\/div>\s*$/g, "")}</section>`;
    const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;overflow:auto}</style></head>
<body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-player-sheet", title: "Aria Vel", body: tpl({ inv: views[mode], sk: mode === "complex" ? sk : null }), width, height })}
<script>document.querySelector('[data-bxf-tab="inventory"]').classList.add('is-active');</script></body></html>`;
    void body;
    const file = `${root}design/previews/inventory-${mode}${label}.html`;
    writeFileSync(file, html);
    const page = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
    await page.goto(pathToFileURL(file).href);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${root}design/previews/inventory-${mode}${label}.png` });
    const problems = await lintLayout(page, ".window-content");
    failures += problems.length;
    console.log(`${mode}${label || " (default)"}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const p of problems) console.log(`   - ${p}`);
    if (mode === "complex") {
      // Opening grows the window by the panel when there is no room beside the inventory (as the sheet does).
      await page.evaluate(() => { const w = document.querySelector(".application"); w.style.width = `${w.offsetWidth + 300}px`; document.querySelector("[data-sk-wrap]").classList.add("is-open"); });
      await page.setViewportSize({ width: width + 340, height: height + 40 });
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${root}design/previews/skills-open${label}.png` });
      const skp = await lintLayout(page, ".bxf-sk");
      failures += skp.length;
      console.log(`skills-open${label || " (default)"}: ${skp.length ? skp.length + " problem(s)" : "ok"}`);
      for (const p of skp) console.log(`   - ${p}`);
      await page.evaluate(() => { const w = document.querySelector(".application"); w.style.width = `${w.offsetWidth - 300}px`; document.querySelector("[data-sk-wrap]").classList.remove("is-open"); });
      await page.setViewportSize({ width: width + 40, height: height + 40 });
      await page.waitForTimeout(600);
    }
    if (mode === "complex" && !label) {
      await page.addScriptTag({ content: `${dragCode}
// Stands in for Foundry's keybinding system: the "rotateItem" keybinding (R) calls rotateActiveDrag.
        document.addEventListener("keydown", (e) => { if (e.key === "r" || e.key === "R") rotateActiveDrag(1); });
                window.dropped = null;
        const scope = { listen: (t, type, fn, o) => t.addEventListener(type, fn, o) };
        makeItemDrag(document.querySelector('.application'), { scope,
          modelOf: (id) => ({ shape: JSON.parse(document.querySelector('[data-item-id="'+id+'"]').dataset.shape), rot: 0, stackKey: document.querySelector('[data-item-id="'+id+'"]').dataset.stack || null }),
          check: (id, t) => (t.x >= 6 && t.y >= 1 ? { ok: true } : { ok: false, reason: 'occupied' }),
          explain: () => 'Something is already there',
          onDrop: async (d) => { window.dropped = d; setTimeout(() => document.querySelector('[data-item-id="'+d.id+'"]')?.remove(), 650); return true; }, onDropOutside: async () => false, onOpen() {}, onMenu() {} });` });
      const box = await page.locator('[data-item-id="shield"]').boundingBox();
      const x0 = box.x + 20, y0 = box.y + 20;
      await page.mouse.move(x0, y0);
      await page.mouse.down();
      for (let i = 1; i <= 24; i++) await page.mouse.move(x0 + i * 14, y0 + i * 4);
      await page.waitForTimeout(60);
      await page.screenshot({ path: `${root}design/previews/inventory-drag-mid.png` });
      await page.keyboard.press("r");
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${root}design/previews/inventory-drag-rotated.png` });
      await page.mouse.up();
      await page.waitForTimeout(560);
      // The settled ghost must cover the target footprint exactly (rotated landing).
      const fit = await page.evaluate(() => {
        const g = document.querySelector(".bxf-inv-ghost")?.getBoundingClientRect();
        const grid = document.querySelector("[data-bxf-grid]").getBoundingClientRect();
        const c = Number(document.querySelector("[data-bxf-grid]").dataset.cell) || 52;
        const t = window.dropped?.target;
        return g && t ? { dx: Math.round(g.left - (grid.left + t.x * c)), dy: Math.round(g.top - (grid.top + t.y * c)) } : null;
      });
      console.log("landing offset:", JSON.stringify(fit));
      if (!fit || Math.abs(fit.dx) > 2 || Math.abs(fit.dy) > 2) { failures += 1; console.log("   - rotated landing is off target"); }
      await page.screenshot({ path: `${root}design/previews/inventory-drag-landed.png` });
      await page.waitForTimeout(900);
      const dropped = await page.evaluate(() => window.dropped);
      const left = await page.evaluate(() => document.querySelectorAll(".bxf-inv-ghost").length);
      console.log("drop:", JSON.stringify(dropped), "ghosts left:", left);
      if (!dropped?.target || dropped.target.rot !== 90 || left) { failures += 1; console.log("   - drag check failed"); }
      // A shaped item (L) while dragged: the copy keeps the L, no filled box over its empty corner.
      const bow = await page.locator('[data-item-id="bow"]').boundingBox();
      await page.mouse.move(bow.x + 20, bow.y + 20);
      await page.mouse.down();
      for (let i = 1; i <= 10; i++) await page.mouse.move(bow.x + 20 - i * 12, bow.y + 20 + i * 14);
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${root}design/previews/inventory-drag-shaped.png` });
      const shaped = await page.evaluate(() => document.querySelector(".bxf-inv-ghost")?.classList.contains("is-shaped"));
      if (!shaped) { failures += 1; console.log("   - shaped drag copy lost its shape"); }
      await page.keyboard.press("Escape");
      await page.mouse.up();
      await page.waitForTimeout(500);
    }
    await page.close();
  }
}
await browser.close();
console.log(failures ? `Inventory check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Inventory check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
