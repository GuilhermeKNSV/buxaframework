// Preview + layout check of the combat carousel (board 38 A "Crown") over a map, as the GM and as a player.
// Usage: node tools/preview-carousel.mjs → design/previews/carousel-*.png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { buildCarouselView } from "../src/ui/combat/carousel-context.mjs";
import { carouselHtml, slide } from "../src/ui/combat/carousel.mjs";
import { rarityColorVar } from "../src/core/rarity.mjs";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
const icon = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;
const art = icon("svg/mystery-man.svg");
const T = (p) => pathToFileURL(`D:/Foundrydata/Data/systems/dnd5e/tokens/${p}`).href;
const pics = { a: T("humanoid/Acolyte.webp"), b: T("humanoid/Archmage.webp"), c: T("humanoid/ApprenticeWizard.webp"), d: T("celestial/Deva.webp"), e: T("beast/Alligator.webp") };
const hp = (v, m, enemy) => ({ id: "hp", label: "HP", value: v, max: m, color: enemy ? "var(--bxf-cr-enemy)" : "var(--bxf-valid)" });
const mana = (v) => ({ id: "mana", label: "Mana", value: v, max: 20, color: "#8c65c6" });
const fx = [{ name: "Haste", img: icon("svg/lightning.svg"), color: rarityColorVar("epic"), left: 3 }, { name: "Blessed", img: icon("svg/sun.svg"), color: rarityColorVar("legendary"), left: null }];
const turns = [
  { id: "a", name: "Aria Vel", initiative: 21, enemy: false, mine: true, bars: [hp(41, 64), mana(14)], effects: fx, current: true },
  { id: "b", name: "Bandit Captain of the Crimson Road", initiative: 17, enemy: true, bars: [hp(22, 65, true)], effects: [], boss: true },
  { id: "c", name: "Bandit", initiative: 12, enemy: true, bars: [hp(4, 11, true)], effects: [{ ...fx[0], left: 1 }], hidden: true },
  { id: "d", name: "Borin", initiative: 9, enemy: false, bars: [hp(58, 70), mana(5)], effects: [] },
  { id: "e", name: "Wolf", initiative: 5, enemy: true, bars: [hp(0, 11, true)], effects: [], defeated: true }
].map((t) => ({ img: pics[t.id] ?? art, hidden: false, defeated: false, gone: false, current: false, mine: false, ...t }));
const S = { beforeStart: true, enemies: "bars", effects: true, defeated: "fade" };
const view = (isGM, cur = "a") => buildCarouselView({ isGM, combat: { started: true, round: 3 }, turns: turns.map((t) => ({ ...t, current: t.id === cur })), settings: S }, { format });

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [label, width, size] of [["", 1400, "m"], ["-small", 1000, "s"]]) {
  const bar = (id, isGM, pos) => `<div id="${id}" class="bxf bxf-cr" data-size="${size}" data-pos="${pos}" style="position:absolute;max-width:calc(100% - 40px)">${carouselHtml(view(isGM), { localize, format })}</div>`;
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;background:#30343b;display:block}.stagep{position:relative;height:330px;margin:12px;border-radius:6px;overflow:hidden;background:radial-gradient(ellipse at 50% 120%,#3b4a36,#1c2419 60%,#10140f)}</style></head>
<body class="${BODY_CLASSES}"><div class="stagep">${bar("gm", true, "top")}<div id="gh"><div class="bxf bxf-actor-ghost" style="position:absolute;left:60%;top:200px;width:100px;height:100px;background-image:url('${art}')"></div><div class="bxf bxf-actor-ghost__ft" style="position:absolute;left:calc(60% + 50px);top:304px">35 ft</div></div></div><div class="stagep">${bar("pl", false, "top")}</div><div class="stagep">${bar("sl", true, "top")}</div></body></html>`;
  const file = `${root}design/previews/carousel${label}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width, height: 720 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(500);
  // Board 45: End turn on the third strip, screenshot half-way through the slide (real slide() in the page).
  const next = carouselHtml(view(true, "b"), { localize, format });
  await page.evaluate(({ src, next }) => {
    const slideFn = new Function(`return (${src})`)();
    const root = document.getElementById("sl");
    const before = new Map([...root.querySelectorAll("[data-cid]")].map((el) => [el.dataset.cid, (el.querySelector(".bxf-cr__art") ?? el).getBoundingClientRect()]));
    root.innerHTML = next;
    slideFn(root, before);
    for (const an of document.getAnimations()) { an.pause(); an.currentTime = 150; }
    window.slid = document.getAnimations().length;
  }, { src: slide.toString(), next });
  console.log(`slide${label}: ${await page.evaluate(() => window.slid)} cards animated`);
  await page.screenshot({ path: `${root}design/previews/carousel${label}.png`, fullPage: true });
  for (const sel of ["#gm", "#pl", "#gh"]) {
    const problems = await lintLayout(page, sel);
    failures += problems.length;
    console.log(`${sel}${label}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const p of problems) console.log(`   - ${p}`);
  }
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
