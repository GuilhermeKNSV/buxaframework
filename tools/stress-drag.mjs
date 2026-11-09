// Stress test of the inventory drag (owner bug reports 2026-11-08): fast drags, re-grabbing during the drop
// animation, turning while moving fast, and many random drags — with the "sheet" redrawing every tile after
// each save (like Foundry), with Foundry's CSS. Checks after each scenario: no ghost left, no footprint
// left, nothing stuck lifted, no overlaps, and the item lands on the footprint that was shown.
// Usage: node tools/stress-drag.mjs (exit 1 on any failure). Browser preview, not Foundry itself.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const strip = (f) => readFileSync(`${root}${f}`, "utf8").replace(/^import .*$/gm, "").replace(/^export \{[^}]*\};?$/gm, "").replace(/^export /gm, "");
const code = strip("src/core/inventory/geometry.mjs") + "\nconst cellKey = (x, y) => `${x},${y}`;\n" + strip("src/ui/base/item-drag.mjs");
mkdirSync(`${root}design/previews`, { recursive: true });

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}
<style>body{margin:0;padding:40px;background:#0b0f1a}.tile{position:absolute;inset:4px;background:var(--c)}</style></head>
<body class="${BODY_CLASSES}">
<div class="application bxf bxf-player-sheet" style="width:600px;padding:10px"><section class="window-content">
<div class="bxf-inv__grid" data-bxf-grid data-mode="complex" data-cell="52" style="--cell:52px;position:relative;width:520px;height:312px">
<div class="bxf-inv__foot" data-bxf-foot hidden></div><div id="tiles"></div></div></section></div>
<script>${code}
// Stands in for Foundry's keybinding system: the "rotateItem" keybinding (R) calls rotateActiveDrag.
document.addEventListener("keydown", (e) => { if (e.key === "r" || e.key === "R") rotateActiveDrag(1); });
const C = 52, COLS = 10, ROWS = 6;
const model = {
  a: { shape: [[0,0],[1,0],[0,1],[1,1]], x: 0, y: 0, rot: 0, c: "#7a5" },
  b: { shape: [[0,0],[0,1],[0,2],[1,2]], x: 4, y: 0, rot: 0, c: "#a57" },
  c: { shape: [[0,0]], x: 8, y: 4, rot: 0, c: "#57a" }
};
function board(ignore) {
  const occupancy = new Map();
  for (const [id, m] of Object.entries(model)) if (id !== ignore) for (const [x, y] of footprint(m.shape, m)) occupancy.set(x + "," + y, id);
  return { cols: COLS, rows: ROWS, occupancy };
}
function render() {
  const t = document.getElementById("tiles");
  t.replaceChildren();
  for (const [id, m] of Object.entries(model)) {
    const s = sizeOf(rotateShape(m.shape, m.rot));
    const el = document.createElement("div");
    el.className = "bxf-inv__item";
    el.dataset.itemId = id;
    el.style.cssText = "position:absolute;left:" + m.x * C + "px;top:" + m.y * C + "px;width:" + s.w * C + "px;height:" + s.h * C + "px;--c:" + m.c;
    el.innerHTML = '<span class="tile"></span>';
    t.append(el);
  }
}
render();
window.drops = [];
window.shown = null;
const scope = { listen: (t, type, fn, o) => t.addEventListener(type, fn, o) };
makeItemDrag(document.querySelector(".application"), { scope,
  modelOf: (id) => ({ ...model[id], stackKey: null }),
  check: (id, t) => cellsFree(board(id), footprint(model[id].shape, t), id),
  explain: (r) => r,
  onDrop: async ({ id, target }) => {
    window.drops.push({ id, target, shown: window.shown });
    await new Promise((r) => setTimeout(r, 60));
    const f = footprint(model[id].shape, target);
    if (!cellsFree(board(id), f, id).ok) return false;
    Object.assign(model[id], target);
    setTimeout(render, 30);
    return true;
  },
  onDropOutside: async () => false, onOpen() {}, onMenu() {} });
// What the footprint shows right now (cells), for "lands where shown" checks.
new MutationObserver(() => {
  const f = document.querySelector("[data-bxf-foot]");
  if (!f.hidden && f.children.length) window.shown = [...f.querySelectorAll("i")].map((i) => [parseInt(i.style.left) / C, parseInt(i.style.top) / C]).sort().join(";");
}).observe(document.querySelector("[data-bxf-foot]"), { childList: true, attributes: true });
window.state = () => {
  const foot = document.querySelector("[data-bxf-foot]");
  const cells = new Map();
  let overlap = false, outside = false;
  for (const [id, m] of Object.entries(model)) for (const [x, y] of footprint(m.shape, m)) {
    if (cells.has(x + "," + y)) overlap = true;
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) outside = true;
    cells.set(x + "," + y, id);
  }
  return { ghosts: document.querySelectorAll(".bxf-inv-ghost").length, footVisible: !foot.hidden && foot.children.length > 0,
    lifted: document.querySelectorAll(".is-lifted").length, dragging: document.querySelector(".application").classList.contains("bxf-dragging"), overlap, outside,
    model: JSON.parse(JSON.stringify(model)) };
};
window.fp = (id, t) => footprint(model[id].shape, t).sort().join(";");
</script></body></html>`;
const file = `${root}design/previews/stress-drag.html`;
writeFileSync(file, html);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 760, height: 520 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(pathToFileURL(file).href);
const M = page.mouse;
const center = async (id) => {
  const b = await page.locator(`[data-item-id="${id}"]`).boundingBox();
  return { x: b.x + 26, y: b.y + 26 };
};
let failures = 0;
const fail = (name, why) => { failures += 1; console.log(`${name}: FAIL — ${why}`); };
async function settled(name) {
  await page.waitForTimeout(1200);
  const s = await page.evaluate(() => window.state());
  const bad = [];
  if (s.ghosts) bad.push(`${s.ghosts} ghost(s) left`);
  if (s.footVisible) bad.push("footprint stuck on the grid");
  if (s.lifted) bad.push(`${s.lifted} item(s) stuck faint`);
  if (s.dragging) bad.push("sheet stuck in dragging state");
  if (s.overlap) bad.push("items overlap");
  if (s.outside) bad.push("item outside the grid");
  if (bad.length) fail(name, bad.join(", ")); else console.log(`${name}: ok`);
  return s;
}
async function landsWhereShown(name) {
  const last = await page.evaluate(() => window.drops.at(-1));
  if (!last) return fail(name, "no drop happened");
  const want = await page.evaluate(({ id, target }) => window.fp(id, target), last);
  if (last.shown !== want) fail(name, `landed on ${want}, footprint showed ${last.shown}`);
}

// 1. Click and move very fast, release at once.
{
  const p = await center("c");
  await M.move(p.x, p.y); await M.down();
  await M.move(p.x - 200, p.y - 60, { steps: 2 });
  await M.move(p.x - 330, p.y - 150, { steps: 1 });
  await M.up();
  await settled("fast drag");
  await landsWhereShown("fast drag lands where shown");
}
// 2. Put it down, grab it again during the drop animation, move it on.
{
  let p = await center("a");
  await M.move(p.x, p.y); await M.down();
  await M.move(p.x + 120, p.y + 110, { steps: 6 });
  await M.up();
  await page.waitForTimeout(40);
  p = await center("a");
  await M.move(p.x, p.y); await M.down();
  await M.move(p.x + 60, p.y + 10, { steps: 4 });
  const mid = await page.evaluate(() => ({ ghosts: document.querySelectorAll(".bxf-inv-ghost").length, foot: !document.querySelector("[data-bxf-foot]").hidden }));
  if (mid.ghosts !== 1 || !mid.foot) fail("re-grab during drop", `while dragging again: ${mid.ghosts} ghost(s), footprint ${mid.foot ? "shown" : "missing"}`);
  await M.move(p.x + 170, p.y + 20, { steps: 4 });
  await M.up();
  await settled("re-grab during drop");
  await landsWhereShown("re-grab lands where shown");
}
// 3. Turn while moving fast.
{
  const p = await center("b");
  await M.move(p.x, p.y); await M.down();
  await M.move(p.x - 40, p.y + 30, { steps: 3 });
  await page.keyboard.press("r");
  await M.move(p.x - 160, p.y + 60, { steps: 2 });
  // Shift + wheel is the other way to turn (R50).
  const beforeWheel = await page.evaluate(() => window.shown);
  await page.keyboard.down("Shift"); await M.wheel(0, 120); await page.keyboard.up("Shift");
  await page.waitForTimeout(30);
  const turned = (await page.evaluate(() => window.shown)) !== beforeWheel;
  await M.move(p.x - 210, p.y + 90, { steps: 1 });
  await M.up();
  await settled("turn while moving fast");
  if (!turned) fail("shift+wheel", "the footprint did not turn"); else console.log("shift+wheel turns: ok");
  await landsWhereShown("turned item lands where shown");
}
// 4. Many random drags, some re-grabbed mid-animation, some turned, some released fast.
{
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 25; i++) {
    const id = ["a", "b", "c"][Math.floor(rnd() * 3)];
    const p = await center(id);
    await M.move(p.x, p.y); await M.down();
    const tx = 60 + rnd() * 440 + 40, ty = 60 + rnd() * 260 + 40;
    await M.move((p.x + tx) / 2, (p.y + ty) / 2, { steps: 1 + Math.floor(rnd() * 3) });
    if (rnd() < 0.4) await page.keyboard.press("r");
    await M.move(tx, ty, { steps: 1 + Math.floor(rnd() * 4) });
    await M.up();
    await page.waitForTimeout(rnd() < 0.5 ? 20 : 400);
  }
  await settled("25 random drags");
}
await page.screenshot({ path: `${root}design/previews/stress-drag.png` });
await browser.close();
if (errors.length) { failures += 1; console.log("Page errors:", errors); }
console.log(failures ? `Stress drag: ${failures} problem(s).` : "Stress drag passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
