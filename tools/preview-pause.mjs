// Preview of the pause tag (board 102 A) over a map with Foundry and dnd5e CSS loaded → design/previews/pause.png,
// and with the combat carousel at the top (owner 2026-12-05: the tag sits under it) → design/previews/pause-combat.png.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { buildCarouselView } from "../src/ui/combat/carousel-context.mjs";
import { carouselHtml } from "../src/ui/combat/carousel.mjs";
const root = fileURLToPath(new URL("..", import.meta.url));
const { foundryHead, BODY_CLASSES } = await import(pathToFileURL(root + "tools/ui-harness.mjs").href);
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
const bg = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/ui/backgrounds/setup.webp").href;
const art = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/mystery-man.svg").href;
const turns = ["Aria Vel", "Bandit", "Borin", "Wolf"].map((name, i) => ({ id: `t${i}`, name, img: art, initiative: 20 - i * 4, enemy: i % 2 === 1, mine: i === 0, bars: [], effects: [], hidden: false, defeated: false, gone: false, current: i === 0 }));
const carousel = carouselHtml(buildCarouselView({ isGM: true, combat: { started: true, round: 2 }, turns, settings: { beforeStart: true, enemies: "bars", effects: true, defeated: "fade" } }, { format }), { localize, format });
const tag = `<figure id="pause" class="paused bxf bxf-pause"><span class="bxf-pause__tag"><i aria-hidden="true">❚❚</i><span>Game Paused</span></span></figure>`;
const page = (extra) => `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}</head><body class="${BODY_CLASSES}" style="background:url('${bg}') center/cover;height:100vh;margin:0">${extra}${tag}</body></html>`;
const b = await chromium.launch();
for (const [label, extra] of [["", ""], ["-combat", `<div class="bxf bxf-cr" data-size="m" data-pos="top">${carousel}</div>`]]) {
  writeFileSync(root + `design/previews/pause${label}.html`, page(extra));
  const p = await b.newPage({ viewport: { width: 1200, height: 500 } });
  await p.goto(pathToFileURL(root + `design/previews/pause${label}.html`).href); await p.waitForTimeout(600);
  // What ui/combat/carousel.mjs mark() does after drawing.
  const overlap = await p.evaluate(() => {
    const cr = document.querySelector(".bxf-cr");
    document.documentElement.style.setProperty("--bxf-cr-bottom", cr ? `${Math.round(cr.getBoundingClientRect().bottom)}px` : "0px");
    const t = document.querySelector(".bxf-pause__tag").getBoundingClientRect();
    return cr ? t.top < cr.getBoundingClientRect().bottom : false;
  });
  await p.waitForTimeout(100);
  await p.screenshot({ path: root + `design/previews/pause${label}.png` });
  console.log(`pause${label}: ${overlap ? "OVERLAPS the carousel" : "ok"}`);
}
await b.close();
