// Browser preview (NOT Foundry) of the real item sheet template + CSS for all 12 sample items.
// Usage: node tools/preview-items.mjs → design/previews/items.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { prepareItemSheetContext } from "../src/ui/sheets/item-sheet-context.mjs";
import { SAMPLES, sampleRules } from "../src/services/dev-samples.mjs";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const foundryPublic = "D:/Foundry/Foundry Virtual Tabletop/resources/app/public/";
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
Handlebars.registerHelper("localize", localize);
const template = Handlebars.compile(readFileSync(`${root}templates/item-sheet.hbs`, "utf8"));
const abilities = { dex: { value: 16, mod: 3 }, str: { value: 18, mod: 4 } };
const usage = { "Stormcaller's Gauntlet": { schemaVersion: 1, used: 1 }, "Aegis Prism": { schemaVersion: 1, used: 2 } };
const labels = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };

const cards = SAMPLES.map((s, i) => {
  const context = prepareItemSheetContext({
    item: { name: s.name, img: pathToFileURL(foundryPublic + s.img).href, typeName: "Loot", weight: 1, flagRules: sampleRules(s), usageFlag: usage[s.name], owned: true, actor: { abilities, level: 12 } },
    isGM: i === 5, framedArt: i === 1, localize, format,
    targetLabel: (t) => `${labels[t.key] ?? t.key}${t.field === "mod" ? " Modifier" : ""}`
  });
  return `<div class="application bxf bxf-item-sheet themed theme-dark" style="position:relative;left:auto;top:auto;width:360px;max-height:none"><section class="window-content">${template(context)}</section></div>`;
}).join("");

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}
<style>body{margin:0;padding:24px;background:#1d2027;display:grid;grid-template-columns:repeat(6,360px);gap:28px;align-items:start}.application{width:360px}.window-content{display:block}</style>
</head><body class="${BODY_CLASSES}">${cards}</body></html>`;
mkdirSync(`${root}design/previews`, { recursive: true });
writeFileSync(`${root}design/previews/items.html`, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 2380, height: 1500 } });
await page.goto(pathToFileURL(`${root}design/previews/items.html`).href);
await page.waitForTimeout(1500);
await page.screenshot({ path: `${root}design/previews/items.png`, fullPage: true });
const problems = await lintLayout(page, "body");
for (const p of problems) console.log(`   - ${p}`);
console.log(problems.length ? `Layout check: ${problems.length} problem(s)` : "Layout check passed");
await browser.close();
console.log("Wrote design/previews/items.png (browser preview, not Foundry). Card 2 = frame on, card 6 = GM view.");
