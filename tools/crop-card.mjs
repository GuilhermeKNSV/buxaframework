// Screenshots one item card from the items preview, for a close look.
// Usage: node tools/preview-items.mjs && node tools/crop-card.mjs <index 0-11>  → design/previews/card-<index>.png
import { chromium } from "playwright";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const index = Number(process.argv[2] ?? 0);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 2380, height: 1500 } });
await page.goto(pathToFileURL(`${root}design/previews/items.html`).href);
await page.waitForTimeout(1200);
const card = (await page.$$(".application"))[index];
await card.screenshot({ path: `${root}design/previews/card-${index}.png` });
await browser.close();
console.log(`Wrote design/previews/card-${index}.png`);
