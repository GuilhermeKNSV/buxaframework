// Preview + layout check of the movement ruler label (board 42) inside Foundry's #measurement layer: normal, over the
// speed, no history. Usage: node tools/preview-movement.mjs → design/previews/movement.png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
Handlebars.registerHelper("localize", (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key);
const tpl = Handlebars.compile(readFileSync(`${root}templates/canvas/waypoint-label.hbs`, "utf8"));
const label = (x, y, ctx) => tpl(ctx).replace('class="bxf bxf-wl', `style="--position-x:${x}px;--position-y:${y}px;--ui-scale:1" class="bxf bxf-wl`);
const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;display:block;background:#3a4a36}#hud{position:relative;width:760px;height:200px}</style></head>
<body class="${BODY_CLASSES}"><div id="hud"><div id="measurement">${label(130, 60, { move: "15", walked: "10", total: "25", speed: "30", units: "ft", cssClass: "" })}${label(380, 60, { move: "30", walked: "10", total: "40", speed: "30", units: "ft", cssClass: "is-over" })}${label(620, 60, { move: "20", total: "20", speed: "30", units: "ft", cssClass: "is-secret", secret: true })}</div></div></body></html>`;
mkdirSync(`${root}design/previews`, { recursive: true });
const file = `${root}design/previews/movement.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 760, height: 200 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(400);
await page.screenshot({ path: `${root}design/previews/movement.png` });
const problems = await lintLayout(page, "#measurement");
for (const p of problems) console.log(`   - ${p}`);
await browser.close();
console.log(problems.length ? `Layout check: ${problems.length} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(problems.length ? 1 : 0);
