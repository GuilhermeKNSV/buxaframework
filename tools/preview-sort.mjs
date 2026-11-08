// Drives a real drag on the player sheet preview: ghost follows the pointer, rows make room, drop reorders.
// Usage: node tools/preview-player.mjs && node tools/preview-sort.mjs → design/previews/sort-*.png. Exit 1 if the order is wrong.
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("..", import.meta.url));
const code = readFileSync(`${root}src/ui/base/sortable.mjs`, "utf8").replace(/export /g, "");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 800 } });
await page.goto(pathToFileURL(`${root}design/previews/player.html`).href);
await page.addScriptTag({ content: `${code}
  window.dropped = null;
  const scope = { listen: (t, type, fn, o) => t.addEventListener(type, fn, o) };
  makeSortable(document.querySelector(".application"), { list: "[data-bxf-attr-list]", item: "[data-attr]", handle: ".bxf-ps__grip",
    canDrag: (r) => !r.classList.contains("is-locked"), idOf: (r) => r.dataset.attr, onDrop: (ids) => { window.dropped = ids; }, scope });` });
const grip = await page.locator('[data-attr="str"] .bxf-ps__grip').boundingBox();
const x = grip.x + grip.width / 2;
const y = grip.y + grip.height / 2;
await page.mouse.move(x, y);
await page.mouse.down();
for (let i = 1; i <= 20; i++) await page.mouse.move(x + 6, y + i * 7);
await page.waitForTimeout(250);
await page.screenshot({ path: `${root}design/previews/sort-mid.png` });
await page.mouse.up();
await page.waitForTimeout(300);
await page.screenshot({ path: `${root}design/previews/sort-after.png` });
const order = await page.evaluate(() => window.dropped);
const leftovers = await page.evaluate(() => document.querySelectorAll(".bxf-sort-ghost, .bxf-sort-placeholder").length);
await browser.close();
console.log("new order:", order, "leftover ghosts/placeholders:", leftovers);
const ok = Array.isArray(order) && order.indexOf("str") > 0 && leftovers === 0;
console.log(ok ? "Sort check passed (browser preview, not Foundry)." : "Sort check FAILED.");
process.exit(ok ? 0 : 1);
