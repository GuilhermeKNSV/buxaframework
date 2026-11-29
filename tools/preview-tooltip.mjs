// Preview + checks of the item tooltip (items R96-R98) and the right-click menu (R99), with Foundry's CSS.
// - content and order from the real item sheet context; - timing (opens after the delay, hides on pointerdown);
// - placement (right of the tile, flips left near the right edge, never taller than the viewport).
// Usage: node tools/preview-tooltip.mjs → design/previews/tooltip-*.png (exit 1 on failure). Browser preview, not Foundry itself.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { prepareItemSheetContext } from "../src/ui/sheets/item-sheet-context.mjs";
import { buildTooltipContext } from "../src/ui/sheets/item-tooltip-context.mjs";
import { SAMPLES, sampleRules } from "../src/services/dev-samples.mjs";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { setGives } from "../src/ui/base/gives.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";
import { readGiveIcons } from "../src/core/gives/catalog.mjs";
// Stat colours, as in Foundry (board 80: names take the colour of what they give).
setGives(() => ({ cfg: defaultProgressionConfig(), icons: readGiveIcons(null), L: (k) => k.split(".").pop() }));

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, d) => localize(key).replace(/\{(\w+)\}/g, (_, k) => d[k]);
Handlebars.registerHelper("or", (...a) => a.slice(0, -1).some(Boolean));
Handlebars.registerPartial("bxf-rich", readFileSync(`${root}templates/rich-text.hbs`, "utf8"));
Handlebars.registerHelper("eq", (a, b) => a === b);
Handlebars.registerHelper("localize", localize);
const icon = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;

const rules = sampleRules(SAMPLES[4]);
rules.kind = "magic";
rules.onUse = [{ id: "u", resource: "hp", amount: "2d4" }];
rules.increases[0] = { ...rules.increases[0], activation: "passive" };
const sheet = prepareItemSheetContext({
  item: { name: SAMPLES[4].name, img: icon("equipment/hand/gauntlet-armored-blue.webp"), typeName: "Loot", weight: 1.5, flagRules: rules, usageFlag: { schemaVersion: 1, used: 1 }, owned: true, actor: { abilities: { dex: { value: 16, mod: 3 } }, level: 5 } },
  isGM: false, localize, format, targetLabel: (t) => ({ dex: "Dexterity", int: "Intelligence", con: "Constitution", wis: "Wisdom" }[t.key] ?? t.key) + (t.field === "mod" ? " Modifier" : ""),
  resourceLabel: (id) => ({ hp: "HP", mp: "Mana" }[id] ?? id)
});
const tip = Handlebars.compile(readFileSync(`${root}templates/item-tooltip.hbs`, "utf8"))(buildTooltipContext(sheet, { quantity: 2, weight: 1.5, rarityLabel: "Epic", localize, format }));
const menu = Handlebars.compile(readFileSync(`${root}templates/actor/inv-menu.hbs`, "utf8"))({ empty: "No actions", entries: [
  { key: "use", label: "Use", detail: "Roll its dice and spend a charge" },
  { key: "recharge", label: "Recharge (5 Mana)", detail: "Already full", disabled: true },
  { key: "drop", label: "Drop on the scene", detail: "Open a scene first", disabled: true },
  { key: "open", label: "Open sheet", detail: "" },
  { key: "delete", label: "Delete", detail: "Removes it from Aria", danger: true }
] });
const code = readFileSync(`${root}src/ui/base/item-tooltip.mjs`, "utf8").replace(/^export /m, "");
mkdirSync(`${root}design/previews`, { recursive: true });
const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;background:#0b0f1a}
.tile{position:fixed;width:52px;height:52px;border:1px solid #9a68e8;background:#2a1d44}.l{left:40px;top:60px}.r{right:20px;top:60px}
.menuhost{position:fixed;left:40px;top:330px;width:260px}</style></head>
<body class="${BODY_CLASSES}"><div class="bxf" id="root"><div class="tile l bxf-inv__item" data-item-id="a" tabindex="0"></div><div class="tile r bxf-inv__item" data-item-id="b" tabindex="0"></div>
<div class="menuhost bxf"><div class="window-content"><div class="bxf-pop bxf-pop--menu" style="position:static">${menu}</div></div></div></div>
<script>${code}
const scope = { listen: (t, ty, fn, o) => t.addEventListener(ty, fn, o), add() {} };
window.tipHtml = ${JSON.stringify(tip)};
wireItemTooltip(document.getElementById("root"), { scope, selector: ".bxf-inv__item", delay: 300, build: async () => window.tipHtml });
</script></body></html>`;
const file = `${root}design/previews/tooltip.html`;
writeFileSync(file, html);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 620 } });
let failures = 0;
const fail = (m) => { failures += 1; console.log(`FAIL: ${m}`); };
await page.goto(pathToFileURL(file).href);
await page.hover(".tile.l");
await page.waitForTimeout(120);
if (await page.locator(".bxf-itip").count()) fail("tooltip opened before the delay");
await page.waitForTimeout(400);
const a = await page.locator(".bxf-itip").boundingBox();
const t = await page.locator(".tile.l").boundingBox();
if (!a) fail("tooltip did not open after the delay");
else if (a.x < t.x + t.width) fail("tooltip is not to the right of the tile");
await page.screenshot({ path: `${root}design/previews/tooltip-right.png` });
const problems = await lintLayout(page, ".bxf-itip");
for (const p of problems) fail(`layout: ${p}`);
await page.mouse.move(450, 600);
await page.mouse.down(); await page.mouse.up();
await page.waitForTimeout(250);
if (await page.locator(".bxf-itip").count()) fail("tooltip did not hide on pointerdown");
await page.hover(".tile.r");
await page.waitForTimeout(500);
const b = await page.locator(".bxf-itip").boundingBox();
const tr = await page.locator(".tile.r").boundingBox();
if (!b || b.x + b.width > tr.x) fail("tooltip did not flip left near the right edge");
if (b && b.height > 620) fail("tooltip taller than the viewport");
await page.screenshot({ path: `${root}design/previews/tooltip-left.png` });
await browser.close();
console.log(failures ? `Tooltip check: ${failures} problem(s).` : "Tooltip check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
