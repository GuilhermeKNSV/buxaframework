// Preview + layout check of the Character images window (full body, token, showcase + Config showcase; owner
// 2026-11-14). Usage: node tools/preview-portrait-picker.mjs → design/previews/portrait-picker*.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
Handlebars.registerHelper("localize", L);
const tpl = Handlebars.compile(readFileSync(`${root}templates/actor/portrait-picker.hbs`, "utf8"));
const T = (p) => pathToFileURL(`D:/Foundrydata/Data/systems/dnd5e/tokens/${p}`).href;
const cut = pathToFileURL("D:/Foundrydata/Data/modules/game-icons-net/whitetransparent/troll.svg").href;
const slots = [
  { key: "body", label: L("BUXA.Sheet.Pick.Body"), hint: L("BUXA.Sheet.Pick.BodyHint"), path: T("humanoid/Archmage.webp"), round: true },
  { key: "token", label: L("BUXA.Sheet.Pick.Token"), hint: L("BUXA.Sheet.Pick.TokenHint"), path: T("humanoid/Archmage.webp") },
  { key: "show", label: L("BUXA.Sheet.Pick.Show"), hint: L("BUXA.Sheet.Pick.ShowHint"), path: cut, cut: true, config: L("BUXA.Lk.ConfigShowcase") }
];
const body = `<form class="dialog-form standard-form"><div class="dialog-content standard-form">${tpl({ slots, browseLabel: L("BUXA.Sheet.Pick.Browse") })}</div>
  <footer class="form-footer"><button type="button" class="bxf-btn">${L("BUXA.Common.Cancel")}</button><button type="button" class="bxf-btn bxf-btn--primary">${L("BUXA.Sheet.Pick.Save")}</button></footer></form>`;

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [suffix, width] of [["", 760], ["-narrow", 560]]) {
  const file = `${root}design/previews/portrait-picker${suffix}.html`;
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;display:block}</style></head><body class="${BODY_CLASSES}"><div id="w">${foundryWindow({ classes: "bxf bxf-dialog application dialog", title: L("BUXA.Sheet.Pick.Title"), body, width, height: 0 }).replace(/height:0px;/, "height:auto;")}</div></body></html>`);
  const p = await browser.newPage({ viewport: { width: width + 40, height: 900 } });
  await p.goto(pathToFileURL(file).href);
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${root}design/previews/portrait-picker${suffix}.png`, fullPage: true });
  const problems = await lintLayout(p, "#w .window-content");
  failures += problems.length;
  console.log(`portrait-picker${suffix}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const x of problems) console.log(`   - ${x}`);
  await p.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
