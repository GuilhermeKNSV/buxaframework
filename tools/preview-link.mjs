// Preview of the Link players windows (approved design m3/Rolls, part 3) with Foundry's CSS.
// Usage: node tools/preview-link.mjs → design/previews/link-players.png (browser preview, not Foundry itself)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
Handlebars.registerHelper("localize", localize);
const tpl = (name) => Handlebars.compile(readFileSync(`${root}templates/actor/${name}.hbs`, "utf8"));
const users = [
  { id: "a", name: "Marina", active: true, linked: true },
  { id: "b", name: "Theo with a very long player name", active: false, linked: true },
  { id: "c", name: "Ravi", active: true, linked: false },
  { id: "g", name: "Gamemaster (you)", isGM: true, active: true }
];
const rows = [{ names: "Marina, Theo", level: "Owner", owner: true }, { names: "Ravi", level: "None", owner: false }, { names: "Everyone else", level: "None", owner: false }];
// Same markup as DialogV2#_renderButtons: the first (default) button carries autofocus.
const buttons = (a, b) => `<footer class="form-footer"><button type="submit" data-action="ok" autofocus><span>${b}</span></button><button type="submit" data-action="no"><span>${a}</span></button></footer>`;
const win = (title, body, h) => foundryWindow({ classes: "bxf bxf-dialog bxf-link-dialog dialog", title, width: 300, height: h, body: `<form class="dialog-form standard-form"><div class="dialog-content standard-form">${body}</div>${buttons("Cancel", "Next")}</form>` });
mkdirSync(`${root}design/previews`, { recursive: true });
const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:24px;display:flex;gap:24px;align-items:flex-start;background:#2b2f37}</style></head>
<body class="${BODY_CLASSES}">${win("Link players", tpl("link-players")({ users }), 330)}${win("Change ownership?", tpl("link-summary")({ rows }), 220)}</body></html>`;
const file = `${root}design/previews/link-players.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 700, height: 400 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(300);
await page.screenshot({ path: `${root}design/previews/link-players.png` });
const problems = await lintLayout(page, ".window-content");
await browser.close();
for (const p of problems) console.log(`   - ${p}`);
console.log(problems.length ? `Link check: ${problems.length} problem(s).` : "Link check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(problems.length ? 1 : 0);
