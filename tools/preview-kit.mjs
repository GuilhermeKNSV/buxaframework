// Browser preview of the component kit (NOT Foundry): renders the real kit template with
// Handlebars + en.json and the real styles inside a Foundry-like window, then screenshots it.
// Usage: node tools/preview-kit.mjs  → design/previews/kit-<tab>.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { RARITIES, rarityColorVar } from "../src/core/rarity.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
Handlebars.registerHelper("localize", (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key);

const body = Handlebars.compile(readFileSync(`${root}templates/kit-preview.hbs`, "utf8"))({
  rarities: RARITIES.map((id, i) => ({ id, color: rarityColorVar(id), qty: i === 1 ? 20 : null })),
  states: ["", "is-hover", "is-valid", "is-invalid", "is-locked"],
  plates: ["common", "rare", "legendary", "secret", "special"].map((id) => ({ color: rarityColorVar(id), labelKey: `BUXA.Kit.Sample.${id}` }))
}).replaceAll("icons/svg/item-bag.svg", "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M5 0 6 4 10 5 6 6 5 10 4 6 0 5 4 4z" fill="#8b95a8"/></svg>'));

const html = `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="${pathToFileURL(`${root}styles/buxa.css`)}">
<style>body{margin:0;padding:24px;background:#30343b;font-family:sans-serif}.application{position:relative;display:flex;flex-direction:column;width:640px}.window-header{display:flex;align-items:center}.window-title{flex:1;margin:0}.window-content{display:flex;flex-direction:column}</style>
</head><body><div class="application bxf"><header class="window-header"><h1 class="window-title">${en.BUXA.Kit.Title}</h1><button class="header-control">✕</button></header>
<section class="window-content">${body}</section></div>
<script>${readFileSync(`${root}src/ui/base/tab-state.mjs`, "utf8").replace(/export /g, "")}
const m=createTabMemory();const r=document.querySelector('.application');applyTabs(r,m,'k');window.selectTab=(t)=>{m.set('k','kit',t);applyTabs(r,m,'k');};</script></body></html>`;

mkdirSync(`${root}design/previews`, { recursive: true });
const file = `${root}design/previews/kit.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 700, height: 620 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(800);
for (const tab of ["controls", "slots", "hud"]) {
  await page.evaluate((t) => window.selectTab(t), tab);
  await page.screenshot({ path: `${root}design/previews/kit-${tab}.png`, fullPage: true });
}
await browser.close();
console.log("Wrote design/previews/kit-{controls,slots,hud}.png (browser preview, not Foundry)");
