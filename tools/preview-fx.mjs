// Preview of the scene effects over a fake token, with Foundry's CSS. Screenshots at several moments.
// Usage: node tools/preview-fx.mjs → design/previews/fx-<type>-<ms>.png (browser preview, not Foundry itself)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { fxMarkup } from "../src/integrations/progression-fx.mjs";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const grid = "background:#1d2a1f;background-image:linear-gradient(rgba(0,0,0,.2) 1px,transparent 1px),linear-gradient(90deg,rgba(0,0,0,.2) 1px,transparent 1px);background-size:100px 100px";
mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
for (const ev of [{ type: "level", value: 12, rarity: "legendary" }, { type: "rebirth", value: 2, rarity: "epic", name: "Wisdom" }]) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;${grid}}
.tok{position:fixed;left:350px;top:330px;width:100px;height:100px;border-radius:50%;background:#2a3450;border:3px solid #e6e9f0;box-sizing:border-box}</style></head>
<body class="${BODY_CLASSES}"><div class="tok"></div><div class="bxf bxf-scenefx bxf-scenefx--${ev.type}" style="left:400px;top:380px;--size:100px;--c:var(--bxf-rarity-${ev.rarity})">${fxMarkup(ev, L)}</div>
<script>const n=document.querySelector(".bxf-scenefx__name"); if (n) n.textContent=${JSON.stringify(ev.name ?? "")};</script></body></html>`;
  const file = `${root}design/previews/fx-${ev.type}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: 800, height: 560 } });
  await page.goto(pathToFileURL(file).href);
  let t = 0;
  for (const ms of [300, 900, 1800]) {
    await page.waitForTimeout(ms - t);
    t = ms;
    await page.screenshot({ path: `${root}design/previews/fx-${ev.type}-${ms}.png` });
  }
  await page.close();
}
await browser.close();
console.log("FX previews written (browser preview with Foundry CSS, not Foundry itself).");
