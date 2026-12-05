// Preview of the numbers over tokens (board 53 A) with Foundry's CSS: damage, a big hit, healing, temp HP, an effect,
// and three chips at once on one token. Usage: node tools/preview-token-numbers.mjs → design/previews/token-numbers.png
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { hpChip, effectChip, chipOffset } from "../src/core/combat/token-numbers.mjs";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const T = (p) => pathToFileURL(`D:/Foundrydata/Data/systems/dnd5e/tokens/${p}`).href;
const icon = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/poison.svg").href;
const cells = [
  { x: 120, chips: [hpChip({ hp: -7, total: -7 }, 60)] },
  { x: 320, chips: [hpChip({ hp: -24, total: -24 }, 60)] },
  { x: 520, chips: [hpChip({ hp: 12, total: 12 }, 60)] },
  { x: 720, chips: [hpChip({ hp: 0, temp: 5, total: 5 }, 60)] },
  { x: 920, chips: [{ ...effectChip("Poisoned", true), img: icon }] },
  { x: 1140, chips: [hpChip({ hp: -6, total: -6 }, 60), hpChip({ hp: -4, total: -4 }, 60), { ...effectChip("Prone", true), img: icon }] },
  // Owner 2026-12-05: what a player sees on an enemy (no number), a hit and a heal.
  { x: 1340, chips: [{ ...hpChip({ hp: -24, total: -24 }, 60), text: "", big: false, quiet: true }, { ...hpChip({ hp: 6, total: 6 }, 60), text: "", big: false, quiet: true }] }
];
const tokens = cells.map((c) => `<div style="position:absolute;left:${c.x - 38}px;top:150px;width:76px;height:76px;border-radius:50%;background:url('${T("humanoid/Goblin.webp")}') center/cover"></div>`).join("");
const chips = cells.flatMap((c) => c.chips.map((ch, i) => {
  const inner = ch.kind === "effect" ? `<img src="${ch.img}" alt=""><b>${ch.text}</b>` : `<i></i><b>${ch.text}</b>`;
  return `<div class="bxf bxf-tn is-${ch.kind}${ch.big ? " is-big" : ""}${ch.quiet ? " is-quiet" : ""}" style="left:${c.x + chipOffset(i).x}px;top:${144 + chipOffset(i).y}px">${inner}</div>`;
})).join("");
const map = "background:#8b8f96;background-image:linear-gradient(#0003 1px,transparent 1px),linear-gradient(90deg,#0003 1px,transparent 1px);background-size:76px 76px";

mkdirSync(`${root}design/previews`, { recursive: true });
const file = `${root}design/previews/token-numbers.html`;
writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}</head><body class="${BODY_CLASSES}" style="margin:0;${map}">${tokens}${chips}</body></html>`);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1460, height: 260 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(400);
await page.evaluate(() => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = 420; } });
await page.screenshot({ path: `${root}design/previews/token-numbers.png` });
await browser.close();
console.log("Preview with Foundry CSS, not Foundry itself.");
