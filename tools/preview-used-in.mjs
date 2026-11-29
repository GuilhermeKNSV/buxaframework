// Board 101: the "Used in N" button and its list in the item configuration header, with Foundry's CSS (two widths).
// → design/previews/used-in[-narrow].png (exit 1 on layout problems)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (k) => k.split(".").reduce((o, x) => o?.[x], en) ?? k;
const IMG = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/mystery-man.svg").href;
const uses = [["tree", "Ranger", "Stormcall of the Northern Wastes", "reward"], ["quest", "Free the Shrine", "", "reward"], ["shop", "Market Row", "", "stock"], ["item", "Stormcaller's Gauntlet", "", "recharge"], ["skill", "Arc Bolt", "", "needed"]];
const rows = uses.map(([k, n, w, r]) => `<button type="button" class="bxf-usedin__row"><span class="bxf-usedin__kind">${L(`BUXA.UsedIn.Kind.${k}`)}</span><b>${n}</b>${w ? `<span class="bxf-usedin__where">${w}</span>` : ""}<span class="bxf-usedin__role">${L(`BUXA.UsedIn.Role.${r}`)}</span></button>`).join("");
const head = `<aside class="bxf-config__side" style="width:260px;padding:12px"><div class="bxf-config__item" style="--r: var(--bxf-rarity-rare-name)"><div class="bxf-config__item-art"><img src="${IMG}" alt=""></div>
<div class="bxf-config__item-text"><div class="bxf-config__item-name">Storm Crystal</div><div class="bxf-config__item-kind">Rare · Material</div></div></div>
<div class="bxf-usedin"><button type="button" class="bxf-usedin__pill" aria-expanded="true">${L("BUXA.UsedIn.Count").replace("{n}", uses.length)}</button><div class="bxf-usedin__list">${rows}</div></div></aside>`;

const browser = await chromium.launch();
let bad = 0;
for (const [lab, w] of [["", 900], ["-narrow", 560]]) {
  const file = `${root}design/previews/used-in${lab}.html`;
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}</head><body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-item-config", title: "Configure · Storm Crystal", body: `<div class="bxf-config">${head}</div>`, width: w, height: 420 })}</body></html>`);
  const page = await browser.newPage({ viewport: { width: w + 40, height: 460 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${root}design/previews/used-in${lab}.png` });
  const problems = await lintLayout(page, ".bxf-usedin");
  console.log(`used-in${lab}: ${problems.length ? problems.join("; ") : "ok"}`);
  bad += problems.length;
  await page.close();
}
await browser.close();
process.exit(bad ? 1 : 0);
