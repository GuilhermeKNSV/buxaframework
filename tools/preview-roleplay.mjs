// Browser preview (NOT Foundry) of the Roleplay picture (board 73 A/C): a letter with Show to the table and Item,
// a map with zoom and pan (window bar − / % / + / fit), and the window other players get. Foundry CSS, two widths.
// Usage: node tools/preview-roleplay.mjs → design/previews/roleplay(-small).png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { pictureWindowSize } from "../src/core/items/roleplay.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pub = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/${p}`).href;
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const tpl = Handlebars.compile(readFileSync(`${root}templates/roleplay/picture.hbs`, "utf8"));
const base = { hint: L("BUXA.Rp.ZoomHint"), showLabel: L("BUXA.Rp.ShowTable"), flipLabel: L("BUXA.Rp.Item") };
const zoomBar = `<div class="bxf-rp-zoombar"><button type="button" class="bxf-rp-zoombar__btn" aria-label="${L("BUXA.Rp.ZoomOut")}"><i class="fa-solid fa-minus" inert></i></button><span class="bxf-rp-zoombar__pct">180%</span><button type="button" class="bxf-rp-zoombar__btn" aria-label="${L("BUXA.Rp.ZoomIn")}"><i class="fa-solid fa-plus" inert></i></button><button type="button" class="bxf-rp-zoombar__btn" aria-label="${L("BUXA.Rp.ZoomFit")}"><i class="fa-solid fa-expand" inert></i></button></div>`;
const size = (s, w, h) => pictureWindowSize(s, { w, h }, { w: 1600, h: 900 }, 36);
const wins = [
  ["Letter (player who has it): Show to the table, Item", "Sealed Letter", { ...base, src: pub("ui/parchment.jpg"), alt: "", fit: "contain", zoom: false, tools: true, canShow: true, canFlip: true }, size("small", 1024, 1024), false],
  ["Map, zoom and pan (GM)", "Map of the Ashen Vale", { ...base, src: pub("ui/backgrounds/setup.webp"), alt: "", fit: "cover", zoom: true, tools: true, canShow: false, canFlip: true }, size("large", 1920, 1080), true],
  ["What the others get", "Aria Vell shows: Sealed Letter", { ...base, src: pub("ui/parchment.jpg"), alt: "", fit: "contain", zoom: false, tools: false }, size("small", 1024, 1024), false],
  ["Picture only (players cannot flip, no table)", "", { ...base, src: pub("ui/parchment.jpg"), alt: "", fit: "contain", zoom: false, tools: false }, { width: 300, height: 336 }, false]
];

let failures = 0;
mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
for (const [suffix, width] of [["", 1700], ["-small", 900]]) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}
<style>body{margin:0;padding:20px;background:#30343b;display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start}.cap{font:600 12px sans-serif;color:#ddd;margin-bottom:6px}</style></head>
<body class="${BODY_CLASSES}">${wins.map(([cap, title, ctx, s, zoom]) => `<div><div class="cap">${cap}</div>${foundryWindow({ classes: "bxf bxf-item-sheet bxf-rp-sheet", title, body: tpl(ctx), width: s.width, height: s.height }).replace(zoom ? '<button type="button" class="header-control icon fa-solid fa-ellipsis-vertical"' : "\u0000", `${zoomBar}<button type="button" class="header-control icon fa-solid fa-ellipsis-vertical"`)}</div>`).join("")}
<script>document.querySelectorAll('.bxf-rp__stage.is-zoom .bxf-rp__img').forEach((i)=>{i.style.transform='translate(-260px,-120px) scale(1.8)';});</script></body></html>`;
  const file = `${root}design/previews/roleplay${suffix}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width, height: 700 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${root}design/previews/roleplay${suffix}.png`, fullPage: true });
  const problems = [];
  for (const sel of [...wins.map((_, i) => `body > div:nth-of-type(${i + 1}) .window-content`), ".bxf-rp-zoombar"]) problems.push(...await lintLayout(page, sel));
  for (const x of problems) console.log(`roleplay${suffix}: ${x}`);
  failures += problems.length;
  await page.close();
}
await browser.close();
console.log(failures ? `${failures} layout problem(s).` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
