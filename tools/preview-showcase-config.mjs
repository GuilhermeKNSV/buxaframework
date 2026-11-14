// Preview + layout check of the Config showcase window (owner 2026-11-14), with the live showcase copy frozen after its
// entrance, at the default width and a narrow one. Usage: node tools/preview-showcase-config.mjs → design/previews/showcase-config*.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { FIT_LIMITS } from "../src/core/looks/looks.mjs";
import { showcaseHtml, fitName, freeze } from "../src/ui/combat/boss-showcase.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
Handlebars.registerHelper("localize", L);
const tpl = Handlebars.compile(readFileSync(`${root}templates/apps/showcase-config.hbs`, "utf8"));
const img = pathToFileURL("D:/Foundrydata/Data/modules/game-icons-net/whitetransparent/troll.svg").href;
const ink = pathToFileURL(`${root}assets/showcase/ink.webp`).href;
const fit = { x: 6, y: 4, scale: 120, rot: -8 };
const ctx = { has: true, img, own: true, subtitle: "", placeholder: L("BUXA.Sc.SubtitleDefault"), max: 60, size: fit.scale, turn: fit.rot, lim: FIT_LIMITS,
  music: { has: true, name: "Iron Siege", yt: false, sub: "iron-siege.mp3 · 0:42.0 → 1:18.5 · fade 2 s / 3 s",
    duck: ["quiet", "stop", "keep"].map((id) => ({ id, key: "duck", label: L(`BUXA.Sc.Music.duck.${id}`), on: id === "quiet" })),
    after: ["back", "keep"].map((id) => ({ id, key: "after", label: L(`BUXA.Sc.Music.after.${id}`), on: id === "back" })) } };
const stage = `<div class="bxf bxf-show is-preview">${showcaseHtml({ name: "Ogre Warlord", subtitle: L("BUXA.Sc.SubtitleDefault"), img, ink, fit })}</div>`;

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [suffix, width] of [["", 900], ["-narrow", 560]]) {
  const file = `${root}design/previews/showcase-config${suffix}.html`;
  const body = tpl(ctx).replace('data-sc-stage></div>', `data-sc-stage>${stage}</div>`);
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;display:block}</style></head><body class="${BODY_CLASSES}"><div id="w">${foundryWindow({ classes: "bxf bxf-sc-window", title: "Config showcase · Main look", body, width, height: 0 }).replace(/height:0px;/, "height:auto;")}</div></body></html>`);
  const p = await browser.newPage({ viewport: { width: width + 40, height: 1000 } });
  await p.goto(pathToFileURL(file).href);
  await p.waitForTimeout(400);
  await p.evaluate(({ fit: f, fr }) => {
    const show = document.querySelector(".bxf-show");
    new Function(`return (${f})`)()(show, window);
    new Function(`return (${fr})`)()(show);
  }, { fit: fitName.toString(), fr: freeze.toString() });
  await p.screenshot({ path: `${root}design/previews/showcase-config${suffix}.png`, fullPage: true });
  const problems = await lintLayout(p, "#w .window-content");
  failures += problems.length;
  console.log(`showcase-config${suffix}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const x of problems) console.log(`   - ${x}`);
  await p.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
