// Browser preview (NOT Foundry) of the attack half circle over the hotbar (board 113 A): the real ring code runs in
// Chromium over the real hotbar template, a slot holding one attack shows its tag. Hovering "Flame attack" shows the
// roll modes. Usage: node tools/preview-attack-ring.mjs → design/previews/attack-ring.png. Exit 1 on layout problems.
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
let h = applyAction(defaultHotbar(), { type: "toggle", on: true }).value;
for (const [k, id] of [["0,2", "pot"], ["0,3", "sword"], ["0,4", "wand"], ["0,6", "sword~flame"]]) h = applyAction(h, { type: "assign", actor: A, tab: "t1", key: k, itemId: id }).value;
const attacks = [{ id: "normal", name: "Normal attack" }, { id: "flame", name: "Flame attack" }];
const items = new Map([
  ["sword", { name: "Stormcaller", img: icon("weapons/swords/sword-guard-blue.webp"), rarity: "epic", quantity: 1, attacks }],
  ["pot", { name: "Healing Potion", img: icon("consumables/potions/bottle-round-corked-red.webp"), rarity: "uncommon", quantity: 4 }],
  ["wand", { name: "Fire Wand", img: icon("weapons/wands/wand-gem-violet.webp"), rarity: "rare", quantity: 1 }]
]);
const resources = [{ id: "hp", label: "Health", value: 41, max: 64, color: "#c0434a" }, { id: "mana", label: "Mana", value: 18, max: 25, color: "#3b6fd1" }];
const bar = tpl(buildHotbarView(h, { uuid: A, name: "Aria Vel", img: "", level: 12 }, { items, resources, attributes: [], localize, format }));
const ring = readFileSync(`${root}src/ui/hotbar/attack-ring.mjs`, "utf8").replace(/^export /gm, "");
const L = JSON.stringify({ "BUXA.Atk.DiceOnly": localize("BUXA.Atk.DiceOnly"), "BUXA.Hotbar.Remove": localize("BUXA.Hotbar.Remove"), "BUXA.Atk.Bonus": localize("BUXA.Atk.Bonus"),
  "BUXA.Cmb.Mode.normal": localize("BUXA.Cmb.Mode.normal"), "BUXA.Cmb.Mode.advantage": localize("BUXA.Cmb.Mode.advantage"), "BUXA.Cmb.Mode.disadvantage": localize("BUXA.Cmb.Mode.disadvantage") });

mkdirSync(`${root}design/previews`, { recursive: true });
const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;background:#30343b;height:520px}</style></head>
<body class="${BODY_CLASSES}"><div id="bxf-hotbar" class="bxf bxf-hotbar">${bar}</div></body></html>`;
const file = `${root}design/previews/attack-ring.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 520 } });
await page.goto(pathToFileURL(file).href);
await page.addScriptTag({ content: `${ring}\nconst T = ${L};\nwindow.openRing = () => openAttackRing({ doc: document, anchor: document.querySelector('[data-hb-slot="0,3"]'), L: (k) => T[k] ?? k, onPick() {}, attacks: [{ id: "normal", name: "Normal attack", lit: "normal" }, { id: "flame", name: "Flame attack", lit: "advantage" }] });` });
await page.evaluate(() => window.openRing());
await page.waitForTimeout(400);
const flame = page.locator(".bxf-ring__opt", { hasText: "Flame attack" });
await flame.hover();
await page.waitForTimeout(200);
await page.screenshot({ path: `${root}design/previews/attack-ring.png` });
const problems = await lintLayout(page, ".bxf-ring");
for (const x of problems) console.log(`attack-ring: ${x}`);
await browser.close();
console.log(problems.length ? `${problems.length} layout problem(s).` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(problems.length ? 1 : 0);
