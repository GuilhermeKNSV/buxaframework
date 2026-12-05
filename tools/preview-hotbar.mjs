// Preview + layout check of the Buxa hotbar (M8, board 31 A): at rest, drawer open, GM selecting, no actor.
// Usage: node tools/preview-hotbar.mjs → design/previews/hotbar-*.png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { defaultHotbar, applyAction } from "../src/core/hotbar/hotbar.mjs";
import { buildHotbarView } from "../src/ui/hotbar/hotbar-context.mjs";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
Handlebars.registerHelper("localize", localize);
Handlebars.registerPartial("bxf-hb-orb", readFileSync(`${root}templates/hotbar/orb.hbs`, "utf8"));
const tpl = Handlebars.compile(readFileSync(`${root}templates/hotbar/hotbar.hbs`, "utf8"));
const icon = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;

const A = "Actor.a";
let h = defaultHotbar();
for (const [k, id] of [["0,0", "sword"], ["0,1", "pot"], ["0,2", "ring"], ["0,3", "wand"], ["0,5", "gone"]]) h = applyAction(h, { type: "assign", actor: A, tab: "t1", key: k, itemId: id }).value;
h = applyAction(h, { type: "orb", index: 0, resource: "hp", show: true }).value;
h = applyAction(h, { type: "orb", index: 1, resource: "mana", show: true }).value;
h = applyAction(h, { type: "renameTab", tab: "t1", name: "Combat" }).value;
const items = new Map([
  ["sword", { name: "Stormcaller", img: icon("weapons/swords/sword-guard-blue.webp"), rarity: "epic", quantity: 1, uses: { remaining: 2, max: 3 } }],
  ["pot", { name: "Healing Potion", img: icon("consumables/potions/bottle-round-corked-red.webp"), rarity: "uncommon", quantity: 4 }],
  ["ring", { name: "Ring of Mist", img: icon("equipment/finger/ring-ball-gold.webp"), rarity: "legendary", quantity: 1 }],
  ["wand", { name: "Old Wand", img: icon("weapons/wands/wand-gem-violet.webp"), rarity: "rare", quantity: 1, uses: { remaining: 0, max: 2 }, exhausted: true }]
]);
const resources = [{ id: "hp", label: "Health", value: 41, max: 64, color: "#c0434a" }, { id: "mana", label: "Mana of the Deep Woods", value: 18, max: 25, color: "#3b6fd1" }];
const MORE = [{ id: "spin", label: "Spin Power", value: 2, max: 6, color: "#3fa66b" }, { id: "rage", label: "Rage", value: 1, max: 3, color: "#c8792a" }];
const attributes = [["str", "Strength", 2, 1, null], ["dex", "Dexterity", 4, 2, "rare"], ["con", "Constitution", 3, 1, null], ["int", "Intelligence", -1, 1, null], ["wis", "Wisdom", 3, 2, "epic"], ["cha", "Charisma", 2, 1, null]]
  .map(([id, label, modifier, dice, rarity]) => ({ id, label, modifier, dice, rarity }));
const view = (o = {}) => tpl({ ...buildHotbarView(h, o.none ? null : { uuid: A, name: "Aria Vel", img: pathToFileURL("D:/Foundrydata/Data/systems/dnd5e/tokens/humanoid/Acolyte.webp").href, level: 12 }, { items, resources: o.more ? [...resources, ...MORE] : resources, attributes, isGM: true, localize, format, ...o }), endTurn: o.endTurn === true });

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [label, width, opts] of [["rest", 1400, {}], ["bars", 1400, { more: true }], ["drawer", 1400, { drawer: true }], ["select", 1400, { selecting: true }], ["none", 1400, { none: true }], ["narrow", 1000, {}], ["turn", 1400, { endTurn: true, drawer: true }], ["turn-narrow", 1000, { endTurn: true }]]) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;background:#30343b;height:340px}</style></head>
<body class="${BODY_CLASSES}"><div id="bxf-hotbar" class="bxf bxf-hotbar">${view(opts)}</div></body></html>`;
  const file = `${root}design/previews/hotbar-${label}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width, height: 340 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${root}design/previews/hotbar-${label}.png` });
  const problems = await lintLayout(page, ".bxf-hb");
  failures += problems.length;
  console.log(`${label}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const p of problems) console.log(`   - ${p}`);
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
