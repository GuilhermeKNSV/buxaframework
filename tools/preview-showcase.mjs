// Boss showcase preview: frames of the animation (played in real time) over a map-like background, with Foundry's CSS.
// Usage: node tools/preview-showcase.mjs → design/previews/showcase-*.png
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { showcaseHtml, fitName, sparks } from "../src/ui/combat/boss-showcase.mjs";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
// A stand-in for the boss's see-through PNG.
const img = pathToFileURL("D:/Foundrydata/Data/modules/game-icons-net/whitetransparent/troll.svg").href;
const ink = pathToFileURL(`${root}assets/showcase/ink.webp`).href;
const map = "background:#5d6168;background-image:linear-gradient(#0003 1px,transparent 1px),linear-gradient(90deg,#0003 1px,transparent 1px);background-size:70px 70px";

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
for (const [label, w, h, s, times] of [
  ["", 1600, 900, { name: "Ogre Warlord", subtitle: "Descends upon you!", img, ink }, [250, 520, 1500]],
  ["-long", 1280, 720, { name: "Bandit Captain of the Red Road", subtitle: "The Ashen King", img, ink }, [1500]]
]) {
  const file = `${root}design/previews/showcase${label}.html`;
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}</head><body class="${BODY_CLASSES}" style="margin:0;${map}"></body></html>`);
  for (const t of times) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.goto(pathToFileURL(file).href);
    await page.evaluate(({ html, fit, sp }) => {
      const el = document.createElement("div");
      el.className = "bxf bxf-show";
      el.innerHTML = html;
      document.body.append(el);
      new Function(`return (${fit})`)()(el, window);
      new Function(`return (${sp})`)()(el.querySelector(".bxf-show__sparks"), window);
    }, { html: showcaseHtml(s), fit: fitName.toString(), sp: sparks.toString() });
    await page.waitForTimeout(t);
    await page.screenshot({ path: `${root}design/previews/showcase${label}-${t}.png` });
    if (t === times.at(-1)) {
      const over = await page.evaluate(() => { const r = document.querySelector(".bxf-show__name").getBoundingClientRect(); return r.right > innerWidth ? Math.round(r.right - innerWidth) : 0; });
      console.log(`showcase${label}: ${over ? `name runs ${over}px off screen` : "ok"}`);
    }
    await page.close();
  }
}
await browser.close();
