// Preview of Buxa notices (design m4/NoticeOptions B) with Foundry's CSS: pickups floating over a token,
// a warning and an info chip at the pointer, and a sticky error.
// Usage: node tools/preview-notices.mjs → design/previews/notices-<ms>.png (browser preview, not Foundry itself)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const src = readFileSync(`${root}src/ui/base/notices.mjs`, "utf8").replace(/^export /m, "");
mkdirSync(`${root}design/previews`, { recursive: true });
const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}
<style>body{margin:0;background:#8c8c8c;background-image:linear-gradient(rgba(0,0,0,.18) 1px,transparent 1px),linear-gradient(90deg,rgba(0,0,0,.18) 1px,transparent 1px);background-size:70px 70px}
.tok{position:fixed;left:300px;top:300px;width:70px;height:70px;border-radius:50%;background:#3a4256;border:3px solid #e6e9f0;box-sizing:border-box}</style></head>
<body class="${BODY_CLASSES}"><div class="tok"></div><script>${src}
window.game = { i18n: { has: () => true, localize: (k) => ({ "BUXA.Rarity.uncommon": "Uncommon", "BUXA.Rarity.epic": "Epic" })[k] ?? k } };
notices.install(window, { seconds: () => 3, tokenPoint: () => ({ x: 335, y: 300 }) });
window.run = () => {
  notices.pickup({ actor: "a", name: "Silver Ingot", quantity: 3, rarity: "uncommon", img: "${pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/commodities/metal/ingot-stamped-silver.webp").href}" });
  setTimeout(() => notices.pickup({ actor: "a", name: "Dick Dickquerson", rarity: "epic", img: "${pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/weapons/swords/sword-guard-blue.webp").href}" }), 250);
  document.dispatchEvent(new PointerEvent("pointermove", { clientX: 620, clientY: 160 }));
  notices.warn("Too far from your token");
  notices.info("Marina now owns Aria");
  notices.undo("“+10% Intelligence” is now Revealed.", () => {});
  notices.error("This scene's loot data is damaged. Ground items are frozen until it is fixed.");
};
</script></body></html>`;
const file = `${root}design/previews/notices.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 520 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(pathToFileURL(file).href);
await page.evaluate(() => window.run());
let t = 0;
for (const ms of [500, 1400]) {
  await page.waitForTimeout(ms - t);
  t = ms;
  await page.screenshot({ path: `${root}design/previews/notices-${ms}.png` });
}
await browser.close();
if (errors.length) { console.log("Page errors:", errors); process.exit(1); }
console.log("Notice preview done. Browser preview with Foundry CSS, not Foundry itself.");
