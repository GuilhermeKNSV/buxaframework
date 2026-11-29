// Browser preview (NOT Foundry) of board 75 on the real item sheet: Gives lines with icons and without (1A), and a
// stack of 12 with its count on the picture and "Stacks to 50" as a label (B + C). Two widths.
// Usage: node tools/preview-board75.mjs → design/previews/board75(-narrow).png. Exit 1 on layout problems.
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

setGives(() => ({ cfg: defaultProgressionConfig(), icons: readGiveIcons(null), L: (k) => k.split(".").pop() }));
const PUBLIC_ICONS = (h) => h.replace(/src="icons\//g, 'src="file:///D:/Foundry/Foundry%20Virtual%20Tabletop/resources/app/public/icons/');
const root = fileURLToPath(new URL("..", import.meta.url));
const pub = "D:/Foundry/Foundry Virtual Tabletop/resources/app/public/";
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
Handlebars.registerHelper("localize", localize);
Handlebars.registerPartial("bxf-rich", readFileSync(`${root}templates/rich-text.hbs`, "utf8"));
Handlebars.registerHelper("or", (...a) => a.slice(0, -1).some(Boolean));
Handlebars.registerHelper("eq", (a, b) => a === b);
const template = Handlebars.compile(readFileSync(`${root}templates/item-sheet.hbs`, "utf8"));
const labels = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };

const gauntlet = SAMPLES.find((s) => s.name === "Stormcaller's Gauntlet");
const draught = SAMPLES.find((s) => s.name === "Herbal Draught");
const card = (s, rules, quantity, cap) => {
  const context = prepareItemSheetContext({
    item: { name: s.name, img: pathToFileURL(pub + s.img).href, typeName: "Loot", weight: 0.1, quantity, flagRules: rules, owned: true, actor: { abilities: { dex: { value: 16, mod: 3 } }, level: 12 } },
    isGM: false, framedArt: false, localize, format, attributeLabel: (k) => labels[k] ?? k, resourceLabel: (id) => (id === "hp" ? "Health" : id),
    targetLabel: (t) => `${labels[t.key] ?? t.key}${t.field === "mod" ? " Modifier" : ""}`
  });
  return `<div><div class="cap">${cap}</div><div class="application bxf bxf-item-sheet themed theme-dark" style="position:relative;left:auto;top:auto;width:var(--w);max-height:none"><section class="window-content">${template(context)}</section></div></div>`;
};
const on = sampleRules(gauntlet);
const off = { ...sampleRules(gauntlet), display: { giveIcons: false } };
const stack = { ...sampleRules(draught), stack: { key: "bx-herbal", max: 50 } };
const cards = [card(gauntlet, on, 1, "Gives icons on"), card(gauntlet, off, 1, "Gives icons off (1A)"), card(draught, stack, 12, "Stack of 12 (B + C)"), card(draught, stack, 1, "One, stacks to 50")].join("");

let failures = 0;
mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
for (const [suffix, w] of [["", 360], ["-narrow", 300]]) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}
<style>body{margin:0;padding:24px;background:#1d2027;display:flex;gap:24px;align-items:flex-start;--w:${w}px}.window-content{display:block}.cap{font:600 12px sans-serif;color:#ddd;margin-bottom:6px}</style>
</head><body class="${BODY_CLASSES}">${cards}</body></html>`;
  const file = `${root}design/previews/board75${suffix}.html`;
  writeFileSync(file, PUBLIC_ICONS(html));
  const page = await browser.newPage({ viewport: { width: 4 * (w + 24) + 48, height: 900 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${root}design/previews/board75${suffix}.png`, fullPage: true });
  const problems = await lintLayout(page, "body");
  for (const p of problems) console.log(`board75${suffix}: ${p}`);
  failures += problems.length;
  await page.close();
}
await browser.close();
console.log(failures ? `${failures} layout problem(s).` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
