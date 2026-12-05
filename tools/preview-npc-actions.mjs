// Browser preview (NOT Foundry) of an NPC's Actions tab (board 110 A): rows, a shown real item, + Action, and the
// empty tab. Real template + Foundry CSS. Usage: node tools/preview-npc-actions.mjs → design/previews/npc-actions.png.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const icon = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/${p}`).href;
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
Handlebars.registerHelper("localize", localize);
const tpl = Handlebars.compile(readFileSync(`${root}templates/actor/actions.hbs`, "utf8"));

const full = { gm: true, empty: "", rows: [
  { id: "a", name: "Shoot arrow", img: icon("icons/svg/target.svg"), own: true, dice: "1d20+3 · 1d6+1" },
  { id: "b", name: "Scimitar", img: icon("icons/svg/sword.svg"), own: true, dice: "1d20+3 · 1d6+1" },
  { id: "c", name: "Longbow of the Northern Watch", img: icon("icons/svg/combat.svg"), own: false, dice: "1d20+4 · 1d8+2" },
  { id: "d", name: "New action", img: icon("icons/svg/sword.svg"), own: true, dice: "" }
] };
const empty = { gm: true, rows: [], empty: localize("BUXA.Actions.EmptyGm") };
const panel = (a) => `<div class="bxf bxf-player-sheet" style="width:620px;background:var(--bxf-surface-base,#0b0f19);padding:14px">${tpl({ actions: a }).replace("bxf-tab-panel", "bxf-tab-panel active")}</div>`;
mkdirSync(`${root}design/previews`, { recursive: true });
const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#2b2f37;display:flex;gap:20px;align-items:flex-start}</style></head>
<body class="${BODY_CLASSES}">${panel(full)}${panel(empty)}</body></html>`;
const file = `${root}design/previews/npc-actions.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1340, height: 500 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(300);
await page.screenshot({ path: `${root}design/previews/npc-actions.png`, fullPage: true });
const problems = await lintLayout(page, "body");
for (const x of problems) console.log(`npc-actions: ${x}`);
await browser.close();
console.log(problems.length ? "Layout problems found." : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(problems.length ? 1 : 0);
