// Browser preview (NOT Foundry) of board 82 A on the real party sheet: one item another player is moving, greyed,
// framed in their colour with their name. Uses the party preview's page (run tools/preview-party.mjs first).
// Usage: node tools/preview-claims.mjs → design/previews/party-claimed(-narrow).png. Exit 1 on layout problems.
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
let failures = 0;
const browser = await chromium.launch();
for (const [suffix, width, height] of [["", 980, 740], ["-narrow", 640, 760]]) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(pathToFileURL(`${root}design/previews/party-inventory${suffix}.html`).href);
  await page.waitForTimeout(900);
  // What setupPartyClaims().mark does for an item Aria is moving.
  await page.evaluate(() => {
    const el = document.querySelectorAll(".bxf-party__store .bxf-inv__item[data-item-id]")[1];
    el.classList.add("is-claimed");
    el.style.setProperty("--claim", "#e07a7a");
    const tag = document.createElement("span");
    tag.className = "bxf-claim";
    tag.textContent = "Aria";
    el.append(tag);
  });
  await page.screenshot({ path: `${root}design/previews/party-claimed${suffix}.png` });
  const problems = await lintLayout(page, ".bxf-party__store");
  for (const p of problems) console.log(`party-claimed${suffix}: ${p}`);
  failures += problems.length;
  await page.close();
}
await browser.close();
console.log(failures ? `${failures} layout problem(s).` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
