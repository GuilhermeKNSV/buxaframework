// Preview + layout check of the equipment panel on top of the Inventory tab (M5; design m5/Sheet) with Foundry's CSS.
// Usage: node tools/preview-equipment.mjs → design/previews/equipment-<state>[-narrow].png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { defaultInventoryConfig, emptyPlacements } from "../src/core/inventory/board.mjs";
import { defaultEquipmentLayout } from "../src/core/equipment/layout.mjs";
import { equipModelOf } from "../src/core/equipment/item-rules.mjs";
import { evaluate } from "../src/core/equipment/plans.mjs";
import { buildInventoryContext } from "../src/ui/sheets/inventory-context.mjs";
import { buildEquipmentContext } from "../src/ui/sheets/equipment-context.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
Handlebars.registerHelper("localize", localize);
Handlebars.registerPartial("bxf-inv-grid", readFileSync(`${root}templates/actor/inventory-grid.hbs`, "utf8"));
Handlebars.registerPartial("bxf-inv-eq", readFileSync(`${root}templates/actor/inventory-eq.hbs`, "utf8"));
Handlebars.registerPartial("bxf-inv-bags", readFileSync(`${root}templates/actor/inventory-bags.hbs`, "utf8"));
const icon = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;
const eq = (types, extra = {}) => equipModelOf({ equip: { enabled: true, any: false, types }, ...extra });

const items = [
  { id: "staff", name: "Stormcaller's Staff of the Endless Tempest", img: icon("weapons/staves/staff-ornate-purple.webp"), rarity: "epic", shape: [[0, 0], [0, 1], [0, 2]], weaponLike: true, ...eq(["weapon"]) },
  { id: "bow", name: "Ashen Bow", img: icon("weapons/bows/longbow-recurve.webp"), rarity: "rare", ...eq(["weapon"]) },
  { id: "shield", name: "Tower Shield", img: icon("equipment/shield/heater-steel-worn.webp"), rarity: "rare", ...eq(["offhand"]) },
  { id: "armor", name: "Gilded Cuirass", img: icon("equipment/chest/breastplate-banded-steel-gold.webp"), rarity: "legendary", ...eq(["chestplate"]) },
  { id: "amulet", name: "Sun Amulet", img: icon("equipment/neck/amulet-round-engraved-gold.webp"), rarity: "legendary", ...eq(["necklace"]) },
  { id: "ring1", name: "Ring of Mist", img: icon("equipment/finger/ring-ball-gold.webp"), rarity: "mythical", ...eq(["ring"]) },
  { id: "gloves", name: "Hunter Gloves", img: icon("equipment/hand/gauntlet-armored-steel-grey.webp"), rarity: "uncommon", ...eq(["gloves"]) },
  { id: "boots", name: "Old Boots", img: icon("equipment/feet/boots-leather-brown.webp"), rarity: "common", ...eq(["boots"]) },
  { id: "belt", name: "Belt of Holding", img: icon("equipment/waist/belt-buckle-ornate-steel.webp"), rarity: "uncommon", ...eq(["belt"], { grants: { cells: 5, unlocks: [] } }) },
  { id: "pot1", name: "Healing Potion", img: icon("consumables/potions/bottle-round-corked-red.webp"), rarity: "rare", quantity: 3, ...eq(["potion"]) },
  { id: "pot2", name: "Mana Potion", img: icon("consumables/potions/bottle-round-corked-blue.webp"), rarity: "epic", ...eq(["potion"]) },
  { id: "scrolls", name: "Scroll of Return", img: icon("sundries/scrolls/scroll-bound-sealed-red.webp"), rarity: "common", quantity: 27, ...eq(["misc"]) },
  { id: "gem", name: "Sunstone", img: icon("commodities/gems/gem-amber-insect-orange.webp"), rarity: "legendary" },
  { id: "key", name: "Strange Key", img: icon("sundries/misc/key-brass.webp"), rarity: "common" }
].map((i) => ({ quantity: 1, shape: [[0, 0]], nativeEquipped: false, weaponLike: false, ...i }));
const layout = defaultEquipmentLayout();
const cfg = { ...defaultInventoryConfig(), mode: "complex", columns: Number(process.env.BXF_COLS ?? 10), rows: Number(process.env.BXF_ROWS ?? 4) };
const full = { ...emptyPlacements(), cells: { gem: { x: 0, y: 0, rot: 0 }, key: { x: 1, y: 0, rot: 0 }, bow: { x: 3, y: 0, rot: 0 } }, equip: {
  staff: { slot: "weapon-1", pos: 0 }, shield: { slot: "offhand-1", pos: 0 }, armor: { slot: "chestplate-1", pos: 0 }, amulet: { slot: "necklace-1", pos: 0 },
  ring1: { slot: "ring-1", pos: 0 }, gloves: { slot: "gloves-1", pos: 0 }, boots: { slot: "boots-1", pos: 0 }, belt: { slot: "belt-1", pos: 0 },
  pot1: { slot: "potion-1", pos: 0 }, pot2: { slot: "potion-2", pos: 0 }, scrolls: { slot: "misc-1", pos: 0 } } };
const states = {
  full: { placements: full, level: 5 },
  empty: { placements: { ...emptyPlacements(), cells: { gem: { x: 0, y: 0, rot: 0 } } }, level: 5 },
  recovery: { placements: { ...full, equip: { ...full.equip, armor: { slot: "gone-1", pos: 0 } } }, level: 5 },
  docked: { placements: full, level: 5, floating: true }
};
const tpl = Handlebars.compile(readFileSync(`${root}templates/actor/inventory.hbs`, "utf8"));

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [label, width, height] of [["", 620, 940], ["-narrow", 600, 900]]) {
  for (const [name, s] of Object.entries(states)) {
    const ctx = { layout, cfg, items, placements: s.placements, level: s.level };
    const { state, board } = evaluate(ctx, s.placements);
    const inv = buildInventoryContext(board, { editable: true, localize, format });
    inv.eq = buildEquipmentContext(layout, state, items, { tab: "main", editable: true, localize, format });
    inv.canFloat = true;
    inv.floating = s.floating === true;
    const body = `<div class="bxf-player-sheet" style="padding:16px 20px">${tpl({ inv })}</div>`;
    const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;overflow:auto}.bxf-tab-panel{display:block}</style></head>
<body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-player-sheet-app", title: "Aria Vel", body, width, height })}</body></html>`;
    const file = `${root}design/previews/equipment-${name}${label}.html`;
    writeFileSync(file, html);
    const page = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
    await page.goto(pathToFileURL(file).href);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${root}design/previews/equipment-${name}${label}.png` });
    const problems = await lintLayout(page, ".window-content");
    failures += problems.length;
    console.log(`${name}${label || " (default)"}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const p of problems) console.log(`   - ${p}`);
    await page.close();
  }
}
// The pop-out window itself: grid only, sized to it, with the pin in the header.
{
  const ctx = { layout, cfg, items, placements: full, level: 5 };
  const inv = buildInventoryContext(evaluate(ctx, full).board, { editable: true, localize, format });
  const body = Handlebars.compile(readFileSync(`${root}templates/actor/inventory-float.hbs`, "utf8"))({ inv });
  const win = foundryWindow({ classes: "bxf bxf-player-sheet bxf-inv-float is-pinned", title: "Aria Vel · Inventory", body, width: 560, height: 360 })
    .replace('<button type="button" class="header-control icon fa-solid fa-xmark"', '<button type="button" class="header-control icon fa-solid fa-thumbtack bxf-pin is-on" aria-label="Unpin"></button><button type="button" class="header-control icon fa-solid fa-xmark"');
  const file = `${root}design/previews/equipment-float.html`;
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b}</style></head><body class="${BODY_CLASSES}">${win}</body></html>`);
  const page = await browser.newPage({ viewport: { width: 620, height: 420 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${root}design/previews/equipment-float.png` });
  const problems = await lintLayout(page, ".window-content");
  failures += problems.length;
  console.log(`float: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const p of problems) console.log(`   - ${p}`);
  await page.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
