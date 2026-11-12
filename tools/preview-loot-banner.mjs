// Preview + layout check of the ground item name banners (design m5/LootBanner) with Foundry's CSS.
// Usage: node tools/preview-loot-banner.mjs → design/previews/loot-banner*.png. Exit 1 on layout problems.
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { RARITIES } from "../src/core/rarity.mjs";
import { bannerMarkup } from "../src/integrations/loot-banner.mjs";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const NAMES = { junk: "Bent Spoon", common: "Rusty Dagger ×3", uncommon: "Herbalist's Knife", rare: "Frostbrand", epic: "Voidcaller", legendary: "Sunforged Blade", mythical: "Moonlit Crown", relic: "Heart of Ys", masterwork: "Anvilbreaker", secret: "Nameless Thing", divine: "Tear of the Sky", special: "Crimson Oath of the Seven Sleeping Kings" };
const cell = (r, size) => {
  const c = r === "secret" ? "secret-edge" : r;
  const html = bannerMarkup(r).replace("<b></b>", `<b>${NAMES[r]}</b>`);
  return `<div class="cell"><i class="beam" style="--c: var(--bxf-rarity-${c})"></i><button type="button" class="bxf-loot-tag" style="position:relative;transform:none;font-size:${size}px;--c: var(--bxf-rarity-${c});--n: var(--bxf-rarity-${r}-name)">${html}</button><span class="cap">${r}</span></div>`;
};
const page = (size) => `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>
body{margin:0;padding:20px;background:#30343b;overflow:auto}
.grid{display:flex;flex-wrap:wrap;gap:14px}
.cell{position:relative;min-width:290px;padding:0 40px;box-sizing:border-box;height:170px;background-color:#8b8b8b;background-image:linear-gradient(#7c7c7c 1px,transparent 1px),linear-gradient(90deg,#7c7c7c 1px,transparent 1px);background-size:50px 50px;display:flex;align-items:center;justify-content:center;overflow:hidden}
.cell .beam{position:absolute;left:50%;top:0;bottom:0;width:26px;transform:translateX(-50%);opacity:.7;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--c) 55%,transparent) 35%,#fff 50%,color-mix(in srgb,var(--c) 55%,transparent) 65%,transparent)}
.cell .cap{position:absolute;left:6px;top:4px;font:600 11px sans-serif;color:#1c1f26}
</style></head><body class="${BODY_CLASSES}"><div class="bxf grid">${RARITIES.map((r) => cell(r, size)).join("")}</div></body></html>`;

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
// Two zoom levels: the tag's font size follows the map zoom (9 to 24 px).
for (const [label, size] of [["", 13], ["-far", 9], ["-near", 20]]) {
  const file = `${root}design/previews/loot-banner${label}.html`;
  writeFileSync(file, page(size));
  const p = await browser.newPage({ viewport: { width: 1500, height: 800 } });
  await p.goto(pathToFileURL(file).href);
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${root}design/previews/loot-banner${label}.png` });
  const problems = await lintLayout(p, ".grid");
  failures += problems.length;
  console.log(`loot-banner${label}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const x of problems) console.log(`   - ${x}`);
  await p.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
