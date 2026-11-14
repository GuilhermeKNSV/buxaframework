// Preview + layout check of My settings (board 46): the window (two settings and one key changed, one key waiting for
// a press) and the on-screen button above a players list. Usage: node tools/preview-my-settings.mjs → design/previews/my-settings*.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { PREFS } from "../src/core/prefs/prefs.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
Handlebars.registerHelper("localize", L);
Handlebars.registerHelper("eq", (a, b) => a === b);
const tpl = Handlebars.compile(readFileSync(`${root}templates/apps/my-settings.hbs`, "utf8"));
const mine = { carouselSize: 80, motion: "reduced" };
const rows = PREFS.map((p) => {
  const v = p.id in mine ? mine[p.id] : p.def;
  const row = { id: p.id, kind: p.kind, name: L(`BUXA.Pref.${p.id}.Name`), hint: L(`BUXA.Pref.${p.id}.Hint`), changed: p.id in mine, value: v, min: p.min, max: p.max, step: p.step };
  if (p.kind === "toggle") row.on = v === true;
  if (p.kind === "choice") row.options = p.choices.map((c) => ({ id: c, label: L(`BUXA.Pref.${p.id}.${c}`), on: c === v }));
  return row;
});
const key = (label, chips, o = {}) => ({ id: `x.${label}`, ns: "x", action: label, name: L(`BUXA.My.Key.${label}`), chips, ...o });
const ctx = { user: "Aria Vel", rows, anyChanged: true, slots: ["1", "…", "0"],
  keys: [key("sheet", ["C"]), key("inventory", ["Shift + I"], { changed: true }), key("swapSet", ["X"], { listening: true }), key("rotate", ["R"])] };

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [suffix, width] of [["", 560], ["-narrow", 420]]) {
  const file = `${root}design/previews/my-settings${suffix}.html`;
  const btn = `<div style="position:relative;width:320px;height:150px;margin-top:20px;background:#8b8f96"><aside id="players" style="position:absolute;left:14px;bottom:14px;width:200px;height:44px;background:#2b2f37"></aside>
    <button type="button" class="bxf bxf-my-btn" style="position:absolute;left:14px;bottom:66px"><i class="fa-solid fa-user-gear" inert></i><span>${L("BUXA.My.Title")}</span></button></div>`;
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;display:block}</style></head><body class="${BODY_CLASSES}"><div id="w">${foundryWindow({ classes: "bxf bxf-my-window", title: L("BUXA.My.Title"), body: tpl(ctx), width, height: 0 }).replace(/height:0px;/, "height:auto;")}</div>${btn}</body></html>`);
  const p = await browser.newPage({ viewport: { width: width + 40, height: 1000 } });
  await p.goto(pathToFileURL(file).href);
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${root}design/previews/my-settings${suffix}.png`, fullPage: true });
  for (const sel of ["#w .window-content", ".bxf-my-btn"]) {
    const problems = await lintLayout(p, sel);
    failures += problems.length;
    console.log(`${sel}${suffix}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const x of problems) console.log(`   - ${x}`);
  }
  await p.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
