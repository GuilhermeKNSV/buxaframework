// Browser preview (NOT Foundry) of the real item sheet template + CSS for all 12 sample items.
// Usage: node tools/preview-items.mjs → design/previews/items.png
import { defaultEffect } from "../src/core/effects/template.mjs";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { prepareItemSheetContext } from "../src/ui/sheets/item-sheet-context.mjs";
import { SAMPLES, sampleRules } from "../src/services/dev-samples.mjs";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { setGives } from "../src/ui/base/gives.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";
import { readGiveIcons } from "../src/core/gives/catalog.mjs";
// Board 65: the give catalog as in a fresh world; Foundry's "icons/…" point at its public folder.
setGives(() => ({ cfg: defaultProgressionConfig(), icons: readGiveIcons(null), L: (k) => k.split(".").pop() }));
const PUBLIC_ICONS = (h) => h.replace(/src="icons\//g, 'src="file:///D:/Foundry/Foundry%20Virtual%20Tabletop/resources/app/public/icons/');

const root = fileURLToPath(new URL("..", import.meta.url));
const foundryPublic = "D:/Foundry/Foundry Virtual Tabletop/resources/app/public/";
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
Handlebars.registerHelper("localize", localize);
Handlebars.registerHelper("or", (...a) => a.slice(0, -1).some(Boolean));
Handlebars.registerHelper("eq", (a, b) => a === b);
Handlebars.registerPartial("bxf-rich", readFileSync(`${root}templates/rich-text.hbs`, "utf8"));
const template = Handlebars.compile(readFileSync(`${root}templates/item-sheet.hbs`, "utf8"));
const abilities = { dex: { value: 16, mod: 3 }, str: { value: 18, mod: 4 } };
const usage = { "Stormcaller's Gauntlet": { schemaVersion: 1, used: 1 }, "Aegis Prism": { schemaVersion: 1, used: 2 } };
const labels = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };

// Board 19: effects on the sheet (card 1) and a large number of charges (card 2).
const fxInfo = (uuid) => ({
  "Item.keen": { name: "Keen Senses", img: pathToFileURL(foundryPublic + "icons/svg/eye.svg").href, rarity: "rare", effect: { ...defaultEffect(), mode: "passive", modifiers: [{ target: { kind: "attribute", key: "wis", field: "value" }, mode: "flat", value: 2 }] } },
  "Item.mark": { name: "Searing Mark", img: pathToFileURL(foundryPublic + "icons/svg/fire.svg").href, rarity: "epic", effect: (() => { const e = { ...defaultEffect(), turns: 3 }; e.triggers = { ...e.triggers, end: { on: true, payloads: [{ kind: "resource", op: "drain", resource: "hp", amount: { mode: "dice", value: "1d4" }, label: "" }] } }; return e; })() }
})[uuid] ?? null;
// Board 57 A: an item that teaches a branch (card 3).
const icon = (p) => pathToFileURL(foundryPublic + p).href;
const skillInfo = (uuid) => ({
  "Item.flame": { name: "Flame Manipulation", img: icon("icons/svg/fire.svg"), kind: "branch", rarity: "epic", moves: ["Item.ball", "Item.cyc", "Item.wall"] },
  "Item.ball": { name: "Flame Ball", img: icon("icons/svg/explosion.svg"), kind: "magic", rarity: "rare" },
  "Item.cyc": { name: "Flame Cyclone", img: icon("icons/svg/wind.svg"), kind: "magic", rarity: "epic" },
  "Item.wall": { name: "Wall of Embers", img: icon("icons/svg/fire-shield.svg"), kind: "magic", rarity: "uncommon" }
})[uuid] ?? null;
const rulesFor = (s, i) => {
  const r = sampleRules(s);
  if (i === 0) r.attached = [{ id: "1", uuid: "Item.keen", when: "equipped", target: "self" }, { id: "2", uuid: "Item.mark", when: "use", target: "targeted" }];
  if (i === 2) Object.assign(r, { learn: { uuid: "Item.flame", consume: true }, skillSlots: { skill: 2, passive: 3 }, grants: { cells: 7, unlocks: [] }, description: { mode: "standard", text: "a".repeat(300), pieces: [] } });
  if (s.name === "Aegis Prism" && r.uses) r.uses = { ...r.uses, max: 60 };
  return r;
};
const cards = SAMPLES.map((s, i) => {
  const context = prepareItemSheetContext({
    effectInfo: fxInfo, skillInfo, attributeLabel: (k) => labels[k] ?? k, resourceLabel: (id) => (id === "hp" ? "Health" : id),
    item: { name: s.name, img: pathToFileURL(foundryPublic + s.img).href, typeName: "Loot", weight: 1, grantedBy: i === 3 ? "Mage · Iron Will" : null, flagRules: rulesFor(s, i), usageFlag: usage[s.name], owned: true, actor: { abilities, level: 12 } },
    isGM: i === 5, framedArt: i === 1, localize, format,
    targetLabel: (t) => `${labels[t.key] ?? t.key}${t.field === "mod" ? " Modifier" : ""}`
  });
  return `<div class="application bxf bxf-item-sheet themed theme-dark" style="position:relative;left:auto;top:auto;width:360px;max-height:none"><section class="window-content">${template(context)}</section></div>`;
}).join("");

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}
<style>body{margin:0;padding:24px;background:#1d2027;display:grid;grid-template-columns:repeat(6,360px);gap:28px;align-items:start}.application{width:360px}.window-content{display:block}</style>
</head><body class="${BODY_CLASSES}">${cards}</body></html>`;
mkdirSync(`${root}design/previews`, { recursive: true });
writeFileSync(`${root}design/previews/items.html`, PUBLIC_ICONS(html));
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
