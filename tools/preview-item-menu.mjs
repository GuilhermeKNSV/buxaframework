// Preview + layout check of the one right-click menu (board 34 B): inventory item, hotbar slot near the screen
// bottom (opens above), and a slot at the right edge (flips left). Usage: node tools/preview-item-menu.mjs.
import { writeFileSync, readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
// Modules do not load from file:// pages: the menu code is inlined as a plain script.
const menuCode = readFileSync(`${root}src/ui/base/item-menu.mjs`, "utf8").replace(/^export /gm, "");
const cases = [
  ["inventory", { left: 120, top: 120 }, "Dick Dickquerson", "Relic · Sword", "var(--bxf-rarity-relic)", [
    { key: "equip", label: "Equip", detail: "Weapon", icon: "equip" }, { key: "use", label: "Use", detail: "Use or roll it", icon: "use" },
    { key: "recharge", label: "Recharge", detail: "Restores its uses", icon: "recharge" }, { key: "drop", label: "Drop on the scene…", detail: "Near your token", icon: "drop" },
    { key: "hotbar-remove", label: "Remove shortcut", detail: "From every tab of the hotbar.", icon: "unhotbar" }, { key: "open", label: "Open sheet", icon: "open", kbd: "dbl-click" },
    "-", { key: "delete", label: "Delete…", detail: "Removes it from Aria Vel", icon: "delete", danger: true }]],
  ["hotbar", { left: 300, top: 640 }, "Stormcaller", "Epic", "var(--bxf-rarity-epic)", [
    { key: "use", label: "Use", icon: "use", kbd: "1" }, { key: "open", label: "Open sheet", icon: "open" }, "-", { key: "remove", label: "Remove shortcut", icon: "unhotbar", danger: true }]],
  ["edge", { left: 1180, top: 300 }, "Backpackis of the Very Long Road", "Mythical · Locked", "var(--bxf-rarity-mythical)", [
    { key: "open", label: "Open bag", icon: "bag" }, { key: "hint", label: "Drag it to your token to pick it up", disabled: true }]]
];
const browser = await chromium.launch();
let failures = 0;
for (const [label, at, title, subtitle, color, entries] of cases) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;width:1240px;height:720px;background:#2a3424}
.t{position:absolute;width:48px;height:48px;border:1px solid #c8323c;background:#1a1f2b}</style></head>
<body class="${BODY_CLASSES}"><div class="t" id="t" style="left:${at.left}px;top:${at.top}px"></div>
<script>${menuCode}
openItemMenu({ anchor: document.getElementById("t"), title: ${JSON.stringify(title)}, subtitle: ${JSON.stringify(subtitle)}, color: ${JSON.stringify(color)}, entries: ${JSON.stringify(entries)} });</script></body></html>`;
  const file = `${root}design/previews/item-menu-${label}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: 1240, height: 720 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${root}design/previews/item-menu-${label}.png` });
  const problems = await lintLayout(page, ".bxf-imenu");
  const box = await page.locator(".bxf-imenu").boundingBox();
  if (!box || box.x < 0 || box.y < 0 || box.x + box.width > 1240 || box.y + box.height > 720) problems.push("menu outside the window");
  failures += problems.length;
  console.log(`${label}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const p of problems) console.log(`   - ${p}`);
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
