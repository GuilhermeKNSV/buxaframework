// Preview of the loot beams (design m4/BeamOptions A) drawn with Foundry's own PIXI build, on a stone-like map.
// Usage: node tools/preview-beams.mjs → design/previews/beams-<zoom>.png (browser preview, not Foundry itself)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pixi = "D:/Foundry/Foundry Virtual Tabletop/resources/app/node_modules/pixi.js/dist/pixi.min.js";
const rarity = readFileSync(`${root}src/core/rarity.mjs`, "utf8").replace(/export /g, "");
const beamsSrc = readFileSync(`${root}src/integrations/loot-beams.mjs`, "utf8").replace(/^import .*$/m, "").replace(/export /g, "");
mkdirSync(`${root}design/previews`, { recursive: true });

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}
<script src="${pathToFileURL(pixi).href}"></script><style>body{margin:0;background:#111}</style></head>
<body class="${BODY_CLASSES}"><script>
${rarity}
${beamsSrc}
const app = new PIXI.Application({ width: 900, height: 640, backgroundColor: 0x2a2c2a, antialias: true });
document.body.append(app.view);
const world = new PIXI.Container(); app.stage.addChild(world);
const g = new PIXI.Graphics();
for (let i = 0; i < 40; i++) { g.beginFill(0x33352f + (i % 3) * 0x030303, 1).drawCircle((i * 137) % 900, (i * 89) % 640, 20 + (i % 4) * 8).endFill(); }
g.lineStyle(2, 0x000000, 0.25); for (let x = 0; x <= 900; x += 100) g.moveTo(x, 0).lineTo(x, 640); for (let y = 0; y <= 640; y += 100) g.moveTo(0, y).lineTo(900, y);
world.addChild(g);
const env = { PIXI, document, getComputedStyle: (e) => getComputedStyle(e), canvas: { app } };
const beams = createLootBeams({ env, reduced: () => false });
const items = [["legendary", 150, 470], ["epic", 330, 560], ["uncommon", 520, 420], ["rare", 720, 520]];
for (const [r, x, y] of items) {
  const box = new PIXI.Container(); const size = 100;
  box.addChild(beams.make({ rarity: r, size, grid: 100, height: 6 }));
  const it = new PIXI.Graphics(); it.beginFill(0xd9d2c0).drawRoundedRect(size / 2 - 16, size / 2 - 16, 32, 32, 6).endFill(); box.addChild(it);
  box.position.set(x - size / 2, y - size / 2); world.addChild(box);
}
window.zoom = (s) => { world.scale.set(s); world.position.set(450 * (1 - s), 600 * (1 - s)); };
</script></body></html>`;
const file = `${root}design/previews/beams.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 640 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(pathToFileURL(file).href);
for (const z of [1, 0.5]) {
  await page.evaluate((s) => window.zoom(s), z);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${root}design/previews/beams-${z}.png` });
}
await browser.close();
if (errors.length) { console.log("Page errors:", errors); process.exit(1); }
console.log("Beam preview done. Browser preview with Foundry's PIXI, not Foundry itself.");
