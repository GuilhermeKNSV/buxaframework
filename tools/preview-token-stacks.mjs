// Preview of stack badges under tokens and the "+1 Bleed" feedback (board 68 E) with Foundry's CSS, at zoom 1 and 0.6.
// Usage: node tools/preview-token-stacks.mjs → design/previews/token-stacks[-zoomed].png. Exit 1 on layout problems.
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const icon = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;
const badge = (img, n, c, max = false) => `<span class="bxf-tstack${max ? " is-max" : ""}" style="--c:${c}"><img src="${icon(img)}" alt=""><b>${n}</b></span>`;
const token = (x, y, img, size, badges, float = "") => `<div style="position:absolute;left:${x}px;top:${y}px;width:${size}px;height:${size}px;border:2px solid #e07a7a;background:#111 url('${icon(img)}') center/cover"></div>
  <div class="bxf-tstacks" style="left:${x + size / 2}px;top:${y + size}px">${badges}</div>${float ? `<div class="bxf-tfloat" style="left:${x + size / 2}px;top:${y}px;--c:#4d98f0;animation:none">${float}</div>` : ""}`;
const scene = `${token(120, 90, "creatures/reptiles/dragon-horned-blue.webp", 200, badge("svg/blood.svg", 3, "#4d98f0", true) + badge("svg/poison.svg", 1, "#55c86a") + badge("svg/target.svg", 2, "#9a68e8"), "+1 Bleed")}
${token(430, 160, "svg/mystery-man.svg", 100, badge("svg/combat.svg", 4, "#55c86a"))}
${token(600, 160, "svg/mystery-man.svg", 100, "")}`;

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [label, zoom] of [["", 1], ["-zoomed", 0.6]]) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;background:#1d261d;width:820px;height:440px;overflow:hidden}</style></head>
<body class="${BODY_CLASSES}"><div class="bxf bxf-token-layer" style="left:0;top:0;width:1400px;height:800px;transform:scale(${zoom})">${scene}</div></body></html>`;
  const file = `${root}design/previews/token-stacks${label}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: 820, height: 440 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${root}design/previews/token-stacks${label}.png` });
  const problems = await lintLayout(page, ".bxf-token-layer");
  failures += problems.length;
  console.log(`token-stacks${label}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const p of problems) console.log(`   - ${p}`);
  await page.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
