// Preview + layout check of the sidebar buttons editor (M11b, board 41 A): a tab rail in edit mode with eyes, one
// hidden button and the dock. Usage: node tools/preview-sidebar-buttons.mjs → design/previews/sidebar-buttons.png.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const S = en.BUXA.Sb;
const tabs = [["chat", "fa-comments"], ["combat", "fa-swords"], ["scenes", "fa-map"], ["actors", "fa-user"], ["items", "fa-suitcase"], ["journal", "fa-book-open"], ["tables", "fa-th-list"], ["settings", "fa-cogs"]];
const rail = `<nav id="sidebar-tabs" class="tabs faded-ui" style="position:absolute;right:20px;top:20px"><menu class="flexcol">${tabs.map(([t, i], n) => `<li class="${n === 6 ? "bxf-sb-off" : ""}${n === 4 ? " bxf-sb-drag" : ""}"><button type="button" class="ui-control plain icon fa-solid ${i}" data-action="tab" data-tab="${t}" aria-label="${t}"></button><button type="button" class="bxf bxf-sb-eye" aria-label="${S.Hide}"><i class="fa-solid fa-eye" inert></i></button></li>`).join("")}<li class="bxf bxf-sb-pen"><button type="button" class="ui-control plain icon fa-solid fa-pen" aria-pressed="true" aria-label="${S.Edit}"></button></li></menu></nav>`;
const dock = `<div class="bxf bxf-sb-dock" style="position:absolute;right:80px;top:20px"><b>${S.Title}</b><small>${S.Hint}</small><button type="button" class="is-primary">${S.SaveMe}</button><button type="button">${S.SaveAll}</button><button type="button">${S.Reset}</button><button type="button">${S.Cancel}</button></div>`;
mkdirSync(`${root}design/previews`, { recursive: true });
const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;background:#30343b;display:block;height:520px;position:relative}</style></head><body class="${BODY_CLASSES} bxf-sbedit">${rail}${dock}</body></html>`;
const file = `${root}design/previews/sidebar-buttons.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 420, height: 520 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(500);
await page.screenshot({ path: `${root}design/previews/sidebar-buttons.png` });
let failures = 0;
for (const sel of [".bxf-sb-dock"]) {
  const problems = await lintLayout(page, sel);
  failures += problems.length;
  console.log(`${sel}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const p of problems) console.log(`   - ${p}`);
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
