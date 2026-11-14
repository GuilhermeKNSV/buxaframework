// Preview + layout check of Equalize sound (board 58 A): the window (Music playing, three others set) at two widths,
// and the first-login offer. Usage: node tools/preview-sound.mjs → design/previews/sound*.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { SOUND_CHANNELS } from "../src/core/sound/channels.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
Handlebars.registerHelper("localize", L);
const tpl = Handlebars.compile(readFileSync(`${root}templates/apps/equalizer.hbs`, "utf8"));
const icon = "M5 9h4l5-4v14l-5-4H5z";
const pcts = { music: 55, ambience: 80, interface: 40, showcase: 70 };
const ctx = { cards: SOUND_CHANNELS.map((c) => ({ id: c.id, name: L(`BUXA.Sound.Ch.${c.id}`), hint: L(`BUXA.Sound.ChHint.${c.id}`), icon, pct: pcts[c.id], playing: c.id === "music" })) };
const offer = `<div class="bxf bxf-sndoffer" style="position:relative;top:0;left:0;transform:none;animation:none;margin-top:20px"><svg viewBox="0 0 24 24"><path d="M5 9h4l5-4v14l-5-4H5zM17 9a4 4 0 0 1 0 6"/></svg><span class="bxf-sndoffer__text"><b>${L("BUXA.Sound.OfferTitle")}</b> ${L("BUXA.Sound.OfferText")}</span><button type="button" class="bxf-btn bxf-btn--primary">${L("BUXA.Sound.Equalize")}</button><button type="button" class="bxf-btn bxf-btn--quiet">${L("BUXA.Sound.Later")}</button></div>`;

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [suffix, width] of [["", 900], ["-narrow", 560]]) {
  const file = `${root}design/previews/sound${suffix}.html`;
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;display:block}</style></head><body class="${BODY_CLASSES}"><div id="w">${foundryWindow({ classes: "bxf bxf-eq-window", title: L("BUXA.Sound.Title"), body: tpl(ctx), width, height: 0 }).replace(/height:0px;/, "height:auto;")}</div>${offer}</body></html>`);
  const p = await browser.newPage({ viewport: { width: width + 40, height: 900 } });
  await p.goto(pathToFileURL(file).href);
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${root}design/previews/sound${suffix}.png`, fullPage: true });
  for (const sel of ["#w .window-content", ".bxf-sndoffer"]) {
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
