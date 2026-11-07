// Browser preview (NOT Foundry) of the item configuration window: real template + CSS + context.
// Usage: node tools/preview-config.mjs → design/previews/config-<group>.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { prepareItemConfigView } from "../src/ui/apps/item-config-context.mjs";
import { SAMPLES, sampleRules } from "../src/services/dev-samples.mjs";
import { errorsByPath } from "../src/core/forms.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
Handlebars.registerHelper("localize", localize);
const attributes = ["str", "dex", "con", "int", "wis", "cha"].map((key) => ({ key, label: { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" }[key] }));
const draft = sampleRules(SAMPLES[4]);
const context = prepareItemConfigView({ img: "file:///D:/Foundry/Foundry%20Virtual%20Tabletop/resources/app/public/icons/equipment/hand/gauntlet-armored-blue.webp", draft, name: SAMPLES[4].name, attributes, errors: errorsByPath(["dice[0].faces: 2 to 1000"]), dirty: true, localize });
const body = Handlebars.compile(readFileSync(`${root}templates/item-config.hbs`, "utf8"))(context);
const tabs = readFileSync(`${root}src/ui/base/tab-state.mjs`, "utf8").replace(/export /g, "");

const html = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${pathToFileURL(`${root}styles/buxa.css`)}">
<style>body{margin:0;padding:24px;background:#30343b}.application{display:flex;flex-direction:column;width:1000px;height:780px}.window-header{display:flex;align-items:center}.window-title{flex:1;margin:0}.window-content{flex:1;min-height:0;display:flex;flex-direction:column}.window-content>*{flex:1;min-height:0}</style>
</head><body><div class="application bxf bxf-item-config"><header class="window-header"><h1 class="window-title">${localize("BUXA.Config.Title").replace("{name}", SAMPLES[4].name)}</h1></header><section class="window-content">${body}</section></div>
<script>${tabs}const m=createTabMemory();const r=document.querySelector('.application');applyTabs(r,m,'k');window.selectTab=(t)=>{m.set('k','config',t);applyTabs(r,m,'k');};</script></body></html>`;

mkdirSync(`${root}design/previews`, { recursive: true });
writeFileSync(`${root}design/previews/config.html`, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1060, height: 840 } });
await page.goto(pathToFileURL(`${root}design/previews/config.html`).href);
await page.waitForTimeout(800);
for (const group of ["overview", "function", "visuals", "access"]) {
  await page.evaluate((g) => window.selectTab(g), group);
  await page.screenshot({ path: `${root}design/previews/config-${group}.png` });
}
await browser.close();
console.log("Wrote design/previews/config-{overview,function,visuals,access}.png (browser preview, not Foundry)");
