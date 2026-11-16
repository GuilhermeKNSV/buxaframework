// Preview + layout check of bag windows (M6, board 26): the sheet with a pop-out button and a popped-out bag, a bag
// window on the ground (with a broken key inside), and the scene's Open bag menu.
// Usage: node tools/preview-bag-window.mjs → design/previews/bagwin-*.png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { defaultCompartment, compartmentBoard } from "../src/core/storage/storage.mjs";
import { buildBagsContext } from "../src/ui/sheets/bags-context.mjs";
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

const vials = defaultCompartment("v", "Vials", 6, 1);
const main = { ...defaultCompartment("m", "Main", 5, 3), mode: "complex", mask: defaultCompartment("m", "", 5, 3).mask.filter(([x, y]) => !(x === 0 && y === 0)) };
const things = [
  { id: "p", name: "Potion", img: icon("consumables/potions/bottle-round-corked-red.webp"), quantity: 2, rarity: "uncommon" },
  { id: "k", name: "Rusty Iron Key", img: icon("sundries/misc/key-brass.webp"), quantity: 1, rarity: "common", broken: true },
  { id: "s", name: "Short sword", img: icon("weapons/swords/sword-guard-blue.webp"), quantity: 1, rarity: "rare", shape: [[0, 0], [1, 0]] }
];
const pl = { p: { bag: "belt", comp: "v", x: 0, y: 0, rot: 0 }, k: { bag: "pack", comp: "m", x: 1, y: 0, rot: 0 }, s: { bag: "pack", comp: "m", x: 2, y: 1, rot: 0 } };
const belt = { id: "belt", name: "Alchemist's Belt", img: icon("equipment/waist/belt-buckle-gold.webp"), rarity: "uncommon", storage: true };
const tall = defaultCompartment("t", "", 1, 3);
const backpack = { id: "bp", name: "Backpackis", img: icon("containers/bags/pack-leather-brown.webp"), rarity: "legendary", storage: true };
const pack = { id: "pack", name: "Explorer's Pack of the Long Road", img: icon("containers/bags/pack-leather-brown.webp"), rarity: "rare", storage: true };
const opts = (popped) => ({ shown: () => true, folded: new Set(), bagParent: () => null, editable: true, localize, format, canPop: true, popped: (id) => popped.includes(id) });
const sheetBags = buildBagsContext([{ bag: belt, boards: [compartmentBoard(vials, "simple", [things[0]], pl)] }, { bag: pack, boards: [compartmentBoard(main, "complex", [things[1], things[2]], pl)] }], opts(["pack"]));
const picks = [0, 1].map((i) => ({ id: `pk${i}`, name: "Pickaxe", img: icon("tools/hand/pickaxe-steel-white.webp"), quantity: 1, rarity: "epic" }));
const sheetBags2 = buildBagsContext([{ bag: backpack, boards: [compartmentBoard(tall, "complex", picks, { pk0: { bag: "bp", comp: "t", x: 0, y: 0, rot: 0 }, pk1: { bag: "bp", comp: "t", x: 0, y: 1, rot: 0 } })] }], opts([]));
sheetBags.push(...sheetBags2);
const groundBags = buildBagsContext([{ bag: pack, boards: [compartmentBoard(main, "complex", [things[1], things[2]], pl)] }], opts([])).map((b) => ({ ...b, inWindow: true }));
const smallBags = sheetBags2.map((b) => ({ ...b, inWindow: true }));
// A bag window as Foundry draws it: the app element hugs its content (position width/height "auto").
const bagWin = (title, color, body) => foundryWindow({ classes: "bxf bxf-player-sheet bxf-inv-float bxf-bag-win is-ground", title, body, width: 0, height: 0 }).replace(/style="position:relative;width:0px;height:0px;/, `style="position:relative;width:max-content;--c:${color};`);
const bagsTpl = Handlebars.compile(readFileSync(`${root}templates/actor/inventory-bags.hbs`, "utf8"));
const winTpl = Handlebars.compile(readFileSync(`${root}templates/actor/bag-window.hbs`, "utf8"));
const menu = `<div class="bxf bxf-loot-overlay" style="position:relative;inset:auto;height:120px"><div class="bxf-loot-menu" style="left:20px;top:60px"><span class="bxf-loot-menu__lock"><i class="fa-solid fa-lock" inert></i>${localize("BUXA.Open.Locked")}</span><button type="button">${localize("BUXA.Open.OpenBag")}</button><button type="button">${localize("BUXA.Open.Pickup")}</button></div></div>`;

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [label, width] of [["", 520], ["-narrow", 360]]) {
  const sheet = foundryWindow({ classes: "bxf bxf-player-sheet", title: "Aria Vel", body: `<div style="padding:10px">${bagsTpl({ inv: { bags: sheetBags } })}</div>`, width, height: 360 });
  const win = `<div style="display:flex;gap:30px;align-items:flex-start;flex-wrap:wrap">${bagWin(pack.name, groundBags[0].color, winTpl({ ground: true, inv: { bags: groundBags } }))}${bagWin(backpack.name, smallBags[0].color, winTpl({ inv: { bags: smallBags } }))}</div>`;
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;display:flex;flex-direction:column;gap:20px}</style></head>
<body class="${BODY_CLASSES}"><div id="s">${sheet}</div><div id="w">${win}</div>${menu}</body></html>`;
  const file = `${root}design/previews/bagwin${label}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: width + 60, height: 900 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${root}design/previews/bagwin${label}.png`, fullPage: true });
  for (const sel of ["#s .window-content", "#w .window-content"]) {
    const problems = await lintLayout(page, sel);
    failures += problems.length;
    console.log(`${sel}${label}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const p of problems) console.log(`   - ${p}`);
  }
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
