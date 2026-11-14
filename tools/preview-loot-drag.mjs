// Preview of board 47 A: the corner brackets (from core/loot/drag-verdict bracketRects) and the chip under a token,
// gold (will work) and red (too far), with Foundry's CSS. Usage: node tools/preview-loot-drag.mjs → design/previews/loot-drag.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { lootVerdict, bracketRects } from "../src/core/loot/drag-verdict.mjs";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const F = (key, d) => L(key).replace(/\{(\w+)\}/g, (_, k) => d[k]);
const tok = pathToFileURL("D:/Foundrydata/Data/systems/dnd5e/tokens/humanoid/Acolyte.webp").href;
const scene = (id, left, v) => {
  const color = v.ok ? "#d9b25a" : "#ff6a6a";
  const bars = bracketRects(left, 60, 100, 100, { thick: 4 }).map((q) => `<i style="position:absolute;left:${q.x}px;top:${q.y}px;width:${q.w}px;height:${q.h}px;background:${color}"></i>`).join("");
  const t = v.ok ? { b: "→ Aria Vel", s: L("BUXA.Loot.Drag.Fits") } : { b: L("BUXA.Loot.Drag.TooFar"), s: F("BUXA.Loot.Drag.FarDetail", { at: v.far.at, max: v.far.max, units: v.far.units }) };
  return `<img src="${tok}" style="position:absolute;left:${left}px;top:60px;width:100px;height:100px">${bars}
    <div id="${id}" class="bxf bxf-loot-chip${v.ok ? "" : " is-no"}" style="position:absolute;left:${left + 50}px;top:170px"><b>${t.b}</b><small>${t.s}</small></div>`;
};
const base = { isGM: false, owner: true, looting: true, distance: 5, lootDistance: 10, fits: true, units: "ft" };
const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}</head><body class="${BODY_CLASSES}" style="display:block;margin:0">
<div style="position:relative;width:520px;height:240px;background:#3a4a36;background-image:linear-gradient(#00000030 1px,transparent 1px),linear-gradient(90deg,#00000030 1px,transparent 1px);background-size:50px 50px">
${scene("yes", 60, lootVerdict(base))}${scene("no", 320, lootVerdict({ ...base, distance: 34.6 }))}</div></body></html>`;
mkdirSync(`${root}design/previews`, { recursive: true });
const file = `${root}design/previews/loot-drag.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 560, height: 280 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(400);
await page.screenshot({ path: `${root}design/previews/loot-drag.png` });
let failures = 0;
for (const sel of ["#yes", "#no"]) { const p = await lintLayout(page, sel); failures += p.length; console.log(`${sel}: ${p.length ? p.join("; ") : "ok"}`); }
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s).` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
