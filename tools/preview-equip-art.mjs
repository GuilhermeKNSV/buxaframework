// Preview + layout check of the equip art editor (M5-4; design m5/ArtEditor) with Foundry's CSS.
// Usage: node tools/preview-equip-art.mjs → design/previews/equip-art[-narrow].png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { buildArtEditorView } from "../src/ui/apps/equip-art-context.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, d) => localize(key).replace(/\{(\w+)\}/g, (_, k) => d[k]);
Handlebars.registerHelper("localize", localize);
const img = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/weapons/staves/staff-ornate-purple.webp").href;
const view = buildArtEditorView({ name: "Stormcaller's Staff of the Endless Tempest", img, size: "huge", worldFill: "diagonal", weaponLike: true,
  equipArt: { sizes: { huge: { x: 0, y: 4, zoom: 1.2, rot: 0 }, long: { x: 0, y: 0, zoom: 1, rot: 5 } } } }, { localize, format });
const body = Handlebars.compile(readFileSync(`${root}templates/equip-art-editor.hbs`, "utf8"))(view);
mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [label, width, height] of [["", 760, 620], ["-narrow", 560, 760]]) {
  const file = `${root}design/previews/equip-art${label}.html`;
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b}</style></head><body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-equip-art-editor", title: view.title, body, width, height })}</body></html>`);
  const page = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${root}design/previews/equip-art${label}.png` });
  const problems = await lintLayout(page, ".window-content");
  failures += problems.length;
  console.log(`equip-art${label || " (default)"}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const p of problems) console.log(`   - ${p}`);
  await page.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
