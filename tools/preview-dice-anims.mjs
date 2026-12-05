// Browser preview (NOT Foundry) of the dice animations (board 114 section 3): every preset and two simple looks, drawn
// with the real classes and pieces from ui/combat/dice-layer.mjs and Foundry's CSS. Two shots: mid-animation and the
// still look that stays. Usage: node tools/preview-dice-anims.mjs → design/previews/dice-anims{,-mid}.png. Exit 1 on layout problems.
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { fxLook, fxParts } from "../src/ui/combat/dice-layer.mjs";
import { ANIM_PRESETS } from "../src/core/attacks/attacks.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const faces = { angel: 20, emerald: 19, starburst: 18, crown: 20, rise: 17, devil: 1, shatter: 4, skull: 2, melt: 1, storm: 3, shake: 11, pulse: 12, spin: 9, grow: 14 };
const cell = (name, anim, value) => {
  const look = fxLook(anim);
  const style = anim.look?.color ? ` style="--lk: ${anim.look.color}"` : "";
  return `<div class="cell"><div class="bxf bxf-die${look.cls}"${style}>${fxParts(anim)}<b class="bxf-die__face">${value}</b></div><span>${name}</span></div>`;
};
const rows = Object.entries(ANIM_PRESETS).map(([group, list]) => `<h3>${group}</h3><div class="row">${list.map((p) => cell(p, { preset: p }, faces[p])).join("")}</div>`).join("")
  + `<h3>simple looks</h3><div class="row">${cell("glow + colour", { look: { glow: true, color: "#5fd08a" } }, 16)}${cell("shrink + shake", { look: { shrink: true, shake: true } }, 5)}${cell("float + pulse", { look: { float: true, pulse: true } }, 10)}</div>`;

mkdirSync(`${root}design/previews`, { recursive: true });
const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>
body{margin:0;padding:20px 28px;background:#30343b;font-family:sans-serif;color:#ccd}
h3{margin:10px 0 4px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#99a}
.row{display:flex;flex-wrap:wrap;gap:18px}.cell{width:92px;height:118px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:12px;background:#1c1f26;padding-bottom:8px}
.cell .bxf-die{position:relative;left:auto;top:auto}.cell span{font-size:12px}
</style></head><body class="${BODY_CLASSES}"><main style="display:block;width:100%">${rows}</main></body></html>`;
const file = `${root}design/previews/dice-anims.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 760, height: 620 } });
await page.goto(pathToFileURL(file).href);
await page.evaluate(() => document.querySelectorAll(".bxf-die").forEach((d) => d.classList.add("is-fx")));
await page.waitForTimeout(250);
await page.screenshot({ path: `${root}design/previews/dice-anims-mid.png` });
await page.waitForTimeout(1800);
await page.screenshot({ path: `${root}design/previews/dice-anims.png` });
const problems = await lintLayout(page, ".row");
for (const x of problems) console.log(`dice-anims: ${x}`);
await browser.close();
console.log(problems.length ? `${problems.length} layout problem(s).` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(problems.length ? 1 : 0);
