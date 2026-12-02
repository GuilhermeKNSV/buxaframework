// Preview + layout check of Looks (board 43): the window with three looks (one worn, long name), the empty window, a
// preview animation mid-play, the sheet portrait button and the token right-click strip.
// Usage: node tools/preview-looks.mjs → design/previews/looks*.png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { ANIMS } from "../src/core/looks/looks.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
Handlebars.registerHelper("localize", localize);
const tpl = Handlebars.compile(readFileSync(`${root}templates/apps/looks.hbs`, "utf8"));
const T = (p) => pathToFileURL(`D:/Foundrydata/Data/systems/dnd5e/tokens/${p}`).href;
const anim = (a) => localize(`BUXA.Lk.Anims.${a}.Name`);
const cards = [
  { id: "a", name: "Ranger", token: T("humanoid/Acolyte.webp"), art: T("humanoid/Acolyte.webp"), anim: "pop" },
  { id: "b", name: "Archmage disguise of the Sunken Court", token: T("humanoid/Archmage.webp"), art: T("humanoid/Archmage.webp"), anim: "glitch" },
  { id: "c", name: "Werewolf form", token: T("beast/Allosaurus.webp"), art: "", anim: "swirl" }
];
const full = (sel, worn = "a") => {
  const card = cards.find((c) => c.id === sel);
  return {
    countLabel: format("BUXA.Lk.Count", { n: cards.length }),
    // Owner 2026-12-02: the character's own look, saved before the first look was worn.
    original: { token: T("humanoid/Commoner.webp"), art: T("humanoid/Commoner.webp"), name: "Aria Vel", on: false, worn: false },
    cards: cards.map((c) => ({ ...c, on: c.id === sel, worn: c.id === worn, animLabel: anim(c.anim) })),
    canAdd: true, card: { ...card, worn: card.id === worn },
    banner: card.art ? { zoom: 140, x: 50, y: 12, rot: 0, fit: "fill", set: true, style: "--tz:1.4;--tx:50%;--ty:12%" } : null,
    anims: ANIMS.map((id) => ({ id, label: anim(id), on: card.anim === id })),
    animHint: `${anim(card.anim)}: ${localize(`BUXA.Lk.Anims.${card.anim}.Hint`)}`
  };
};
const empty = { countLabel: localize("BUXA.Lk.CountNone"), cards: [], canAdd: true, card: null, anims: [], animHint: "" };

// Sheet header corner and the token HUD, built like the real ones (header.hbs avatar; Foundry's #token-hud columns).
const sheetCorner = `<div class="bxf" style="padding:16px;background:var(--bxf-surface-0)"><div class="window-content" style="padding:6px"><div class="bxf-ps__avatar">
  <button type="button" class="bxf-ps__portrait"><img src="${T("humanoid/Acolyte.webp")}" alt=""></button>
  <button type="button" class="bxf-ps__looks"><i class="fa-solid fa-masks-theater" inert></i></button>
  <span class="bxf-ps__badge">7</span></div></div></div>`;
const hudRows = cards.map((c, i) => `<button type="button" data-look-id="${c.id}" class="${i === 0 ? "is-on" : ""}"><i>${c.token ? `<img src="${c.token}" alt="">` : ""}</i><span>${c.name}</span><small>${i === 0 ? localize("BUXA.Lk.WornShort") : anim(c.anim)}</small></button>`).join("");
const hud = `<div id="hud" style="position:relative;width:520px;height:280px;background:#3a4a36"><form id="token-hud" class="placeable-hud" style="left:150px;top:80px;width:100px;height:100px;display:flex">
  <div class="col left"><button type="button" class="control-icon" data-action="sort"><i class="fa-solid fa-arrows-up-down"></i></button><button type="button" class="control-icon" data-action="config"><i class="fa-solid fa-gear"></i></button></div>
  <div class="col middle"></div>
  <div class="col right"><button type="button" class="control-icon" data-action="visibility"><i class="fa-solid fa-eye-slash"></i></button>
  <div class="bxf-lk-hudwrap"><button type="button" class="control-icon active"><i class="fa-solid fa-masks-theater" inert></i></button><div class="bxf bxf-lk-hud is-open">${hudRows}</div></div>
  <button type="button" class="control-icon" data-action="target"><i class="fa-solid fa-bullseye"></i></button><button type="button" class="control-icon" data-action="combat"><i class="fa-solid fa-swords"></i></button></div></form></div>`;

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [suffix, width] of [["", 760], ["-narrow", 540]]) {
  const win = (id, ctx) => `<div id="${id}">${foundryWindow({ classes: "bxf bxf-lk-window", title: format("BUXA.Lk.Title", { name: "Aria Vel" }), body: tpl(ctx), width, height: 0 }).replace(/height:0px;/, "height:auto;")}</div>`;
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;display:flex;flex-direction:column;gap:20px}</style></head>
<body class="${BODY_CLASSES}">${win("w", full("b"))}${win("e", empty)}${win("p", full("a"))}<div style="display:flex;gap:20px;align-items:flex-start"><div id="s">${sheetCorner}</div>${hud}</div></body></html>`;
  const file = `${root}design/previews/looks${suffix}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: Math.max(width, 700) + 60, height: 1200 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(600);
  // Mid-play frame of the preview animation on the third window (Pop at ~120 ms).
  await page.evaluate(() => { const el = document.querySelector("#p [data-bxf-look-preview]"); el.dataset.anim = "pop"; });
  await page.waitForTimeout(120);
  await page.screenshot({ path: `${root}design/previews/looks${suffix}.png`, fullPage: true });
  for (const sel of ["#w .window-content", "#e .window-content", "#token-hud .bxf-lk-hud"]) {
    const problems = await lintLayout(page, sel);
    failures += problems.length;
    console.log(`${sel}${suffix}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const p of problems) console.log(`   - ${p}`);
  }
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
