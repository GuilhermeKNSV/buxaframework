// Preview + layout check of the "Item display defaults" window (ADR 0015; design m2d/WorldDefaults) with Foundry's CSS.
// Usage: node tools/preview-item-display.mjs → design/previews/item-display-<section>[-narrow].png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { defaultItemDisplay } from "../src/core/items/display-defaults.mjs";
import { prepareItemDisplayView, DISPLAY_SECTIONS } from "../src/ui/apps/item-display-settings-context.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, d) => localize(key).replace(/\{(\w+)\}/g, (_, k) => d[k]);
Handlebars.registerHelper("localize", localize);

const draft = defaultItemDisplay();
draft.line.condition = "only while attuned to the storm";
const context = prepareItemDisplayView({ draft, counts: { "item.flavor": 2, "item.tint": 1, "item.ranges": 4, "line.lockedValue": 3 }, dirty: true, localize, format });
const body = Handlebars.compile(readFileSync(`${root}templates/item-display-settings.hbs`, "utf8"))(context);
const tabs = readFileSync(`${root}src/ui/base/tab-state.mjs`, "utf8").replace(/export /g, "");

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [label, width, height] of [["", 900, 700], ["-narrow", 700, 680]]) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;overflow:auto}</style></head>
<body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-progression-settings bxf-item-display-settings", title: localize("BUXA.IDS.Title"), body, width, height })}
<script>${tabs}const m=createTabMemory();const r=document.querySelector('.application');applyTabs(r,m,'k');window.selectTab=(t)=>{m.set('k','ids',t);applyTabs(r,m,'k');};</script></body></html>`;
  const file = `${root}design/previews/item-display${label}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(600);
  for (const section of DISPLAY_SECTIONS) {
    await page.evaluate((t) => window.selectTab(t), section);
    await page.screenshot({ path: `${root}design/previews/item-display-${section}${label}.png` });
    const problems = await lintLayout(page, ".window-content");
    failures += problems.length;
    console.log(`${section}${label || " (default)"}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const p of problems) console.log(`   - ${p}`);
  }
  await page.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
