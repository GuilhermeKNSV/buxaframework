// Preview of a ground item carried over a character's inventory (loot-carry.mjs; owner feedback 2026-11-08):
// over the grid it is the inventory tile with the cells it will take (green / dashed gold), elsewhere its icon.
// Uses the inventory preview page (run tools/preview-inventory.mjs first) with Foundry's CSS.
// Usage: node tools/preview-carry.mjs → design/previews/carry-*.png (exit 1 on failure). Browser preview, not Foundry itself.
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("..", import.meta.url));
const strip = (f) => readFileSync(`${root}${f}`, "utf8").replace(/^import .*$/gm, "").replace(/^export \{[^}]*\};?$/gm, "").replace(/^export /gm, "");
const code = strip("src/core/inventory/geometry.mjs") + "\nconst cellKey = (x, y) => `${x},${y}`;\n"
  + "const slotFree = (board, slot, ignoreId = null) => { if (!(Number.isInteger(slot) && slot >= 0 && slot < board.slots)) return false; const who = board.occupancy.get(cellKey(slot % board.cols, Math.floor(slot / board.cols))); return !who || who === ignoreId; };\n"
  + "const artTransform = (a) => (a ? `translate(${a.x}%, ${a.y}%) rotate(${a.rot}deg) scale(${a.scale / 100})` : \"none\");\n"
  + "const layerStyle = (l) => `left: calc(50% + ${l.x}%); top: calc(50% + ${l.y}%); width: ${l.size}%; height: ${l.size}%; transform: translate(-50%, -50%) rotate(${l.rot}deg); opacity: ${l.opacity / 100}`;\n"
  + strip("src/integrations/loot-carry.mjs");

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 660 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(pathToFileURL(`${root}design/previews/inventory-complex.html`).href);
await page.addScriptTag({ content: `${code}
const app = document.querySelector(".application");
app.id = "sheet-1";
// Occupancy read from the tiles on the page (same cells the sheet shows).
const occupancy = new Map();
for (const t of document.querySelectorAll(".bxf-inv__grid .bxf-inv__item")) {
  const g = t.parentElement.getBoundingClientRect(), r = t.getBoundingClientRect();
  const shape = JSON.parse(t.dataset.shape);
  const x = Math.round((r.left - g.left) / 48), y = Math.round((r.top - g.top) / 48);
  for (const [cx, cy] of footprint(shape, { x, y, rot: Number(t.dataset.rot) || 0 })) occupancy.set(cx + "," + cy, t.dataset.itemId);
}
const env = { document, canvas: { stage: { scale: { x: 1 } } }, foundry: { applications: { instances: { get: () => ({ actor: { isOwner: true } }) } } } };
const inventory = { board: () => ({ mode: "complex", cols: 10, rows: 5, slots: 50, occupancy }) };
const carry = makeCarry({ env, inventory, reduced: () => true })({ id: "r", img: document.querySelector('[data-item-id="lute"] img').src, rarity: "legendary", size: 100, shape: [[0,0],[1,0],[2,0],[1,1]], art: { scale: 150, rot: -30, x: 0, y: 0 }, plain: false });
window.carryArt = () => document.querySelector(".bxf-loot-carry img")?.style.transform ?? "";
window.at = (x, y) => carry.update({ x, y }, document.elementFromPoint(x, y), 0);
window.footState = () => { const f = document.querySelector("[data-bxf-foot]"); return { shown: !f.hidden && f.children.length, cls: f.className, n: f.querySelectorAll("i").length }; };
window.carryClass = () => document.querySelector(".bxf-loot-carry")?.className ?? "";
window.target = () => carry.target()?.prefer ?? null;
`});
let failures = 0;
const grid = await page.locator(".bxf-inv__grid:not(.bxf-bag__grid)").first().boundingBox();
// Free area (lower right): green, inventory tile.
await page.evaluate(({ x, y }) => window.at(x, y), { x: grid.x + 48 * 7.5, y: grid.y + 48 * 3.5 });
let s = await page.evaluate(() => ({ foot: window.footState(), cls: window.carryClass(), target: window.target() }));
await page.screenshot({ path: `${root}design/previews/carry-free.png` });
if (!s.foot.shown || !s.foot.cls.includes("is-ok") || s.foot.n !== 4 || !s.cls.includes("bxf-inv-ghost")) { failures += 1; console.log("free spot: FAIL", JSON.stringify(s)); } else console.log("free spot: ok", JSON.stringify(s.target));
// The carried tile uses the item's inventory art (size and turn), like the real tile.
const art = await page.evaluate(() => window.carryArt());
if (!art.includes("rotate(-30deg)") || !art.includes("scale(1.5)")) { failures += 1; console.log("carried art: FAIL", art); } else console.log("carried art: ok");
// Over other items: dashed gold (goes to the nearest free spot).
await page.evaluate(({ x, y }) => window.at(x, y), { x: grid.x + 48 * 1.5, y: grid.y + 48 * 0.8 });
s = await page.evaluate(() => ({ foot: window.footState(), cls: window.carryClass() }));
await page.screenshot({ path: `${root}design/previews/carry-near.png` });
if (!s.foot.cls.includes("is-near")) { failures += 1; console.log("taken spot: FAIL", JSON.stringify(s)); } else console.log("taken spot: ok");
// Off the grid (sheet header): bare icon, no footprint.
await page.evaluate(({ x, y }) => window.at(x, y), { x: grid.x + 600, y: grid.y + 300 });
s = await page.evaluate(() => ({ foot: window.footState(), cls: window.carryClass() }));
await page.screenshot({ path: `${root}design/previews/carry-icon.png` });
if (s.foot.shown || !s.cls.includes("is-icon")) { failures += 1; console.log("off the grid: FAIL", JSON.stringify(s)); } else console.log("off the grid: ok");
await browser.close();
if (errors.length) { failures += 1; console.log("Page errors:", errors); }
console.log(failures ? `Carry check: ${failures} problem(s).` : "Carry check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
