// Board 100: the Summon settings window, the item's Summons page and the hover label with aura rings, with Foundry's CSS.
// → design/previews/summon-config[-narrow].png, summon-page[-narrow].png, summon-label.png (exit 1 on layout problems)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (k) => k.split(".").reduce((o, x) => o?.[x], en) ?? k;
Handlebars.registerHelper("localize", L);
const MAP = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/ui/backgrounds/setup.webp").href;
const IMG = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/mystery-man.svg").href;
const opt = (list, cur, key) => list.map((v) => ({ value: v, label: L(`BUXA.Summon.${key}.${v}`), on: v === cur }));

const cfg = Handlebars.compile(readFileSync(`${root}templates/summons/config.hbs`, "utf8"))({
  attributes: [["str", "Strength", true], ["agi", "Agility", true], ["int", "Intellect", false], ["wis", "Wisdom of the Old Forest", false]].map(([id, label, on]) => ({ id, label, on })),
  resources: [["hp", "Health", true], ["mp", "Mana", false]].map(([id, label, on]) => ({ id, label, on })),
  // Board 101: numbers that grow with the summoner.
  grow: [{ key: "hp", label: "HP", formula: "10 + 5 × {lv}" }, { key: "str", label: "Strength", formula: "8 + {a:str} ÷ 2" }, { key: "agi", label: "Agility", formula: "" }],
  sections: ["skills", "effects", "inventory", "equipment"].map((f, i) => ({ field: f, label: L(`BUXA.Summon.Section.${f}`), on: i < 2 })),
  auras: [
    { id: "a", name: "Pack spirit", range: 3, linger: 0, whoOpts: opt(["allies", "enemies", "everyone", "summoner", "category"], "allies", "Who"), howOpts: opt(["inside", "enter", "turn"], "inside", "How"), isInside: true, effectOpts: [{ value: "x", label: "Pack Spirit (+2 damage)", on: true }], catOpts: [] },
    { id: "b", name: "Chilling howl", range: 2, linger: 1, whoOpts: opt(["allies", "enemies", "everyone", "summoner", "category"], "category", "Who"), isCat: true, catOpts: [{ value: "u", label: "Undead", on: true }], howOpts: opt(["inside", "enter", "turn"], "turn", "How"), effectOpts: [{ value: "y", label: "Frost (stack)", on: true }] }
  ]
});
const item = Handlebars.compile(readFileSync(`${root}templates/item-config.hbs`, "utf8"));
const seg = (path, list, cur, key) => list.map((v) => ({ path, value: v, label: L(`BUXA.Summon.${key}.${v}`), selected: v === cur }));
const sumc = { on: true, summons: [{ value: "", label: L("BUXA.Summon.PickSummon") }, { value: "w", label: "Spirit Wolf", on: true }], count: seg("summon.count", ["one", "several", "replace"], "several", "Count"), several: true, max: 3,
  lasts: seg("summon.lasts", ["dismissed", "turns"], "turns", "Lasts"), timed: true, turns: 3, upkeepOn: true, upkeepAmount: 5, upkeepRes: [{ value: "mp", label: "Mana", on: true }],
  needOn: true, needItems: [{ value: "t", label: "Wolf Totem", on: true }], needHow: seg("summon.need.how", ["owned", "equipped", "used", "each"], "equipped", "Need"),
  ends: ["cantPay", "itemGone", "summonerDown"].map((k, i) => ({ key: k, label: L(`BUXA.Summon.Ends.${k}`), on: i < 2 })) };
// Only the Summons panel of the config template (the rest of the window is covered by preview-config).
const full = item({ sumc, nav: { used: [], unused: [] } });
const panel = full.match(/<section class="bxf-tab-panel bxf-config__panel" data-bxf-tab-group="config" data-bxf-tab="summons">[\s\S]*?<\/section>/)[0].replace("bxf-tab-panel bxf-config__panel", "bxf-tab-panel bxf-config__panel is-active");

const label = `<div class="bxf bxf-summonui"><span class="bxf-summonui__ring" style="left:340px;top:160px;width:320px;height:320px;--a: var(--bxf-rarity-uncommon-name)"></span><span class="bxf-summonui__ring" style="left:400px;top:220px;width:200px;height:200px;--a: var(--bxf-rarity-special-name)"></span>
<div class="bxf-summonui__tag" style="left:500px;top:290px"><b>Spirit Wolf</b><span>Aria Vel · 2 turns left · −5 Mana each turn</span><span class="bxf-summonui__aura">Pack spirit · Allies · 3</span><span class="bxf-summonui__aura">Chilling howl · A category · 2</span><button type="button">Dismiss</button></div></div>`;

const browser = await chromium.launch();
let bad = 0;
const stripTT = (f) => readFileSync(`${root}${f}`, "utf8").replace(/^import [\s\S]*?;$/gm, "").replace(/^export /gm, "");
async function shot(name, html, w, h, sel, boxes = false) {
  const file = `${root}design/previews/${name}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: w + 40, height: h + 40 } });
  await page.goto(pathToFileURL(file).href);
  if (boxes) {
    await page.addScriptTag({ content: "{" + stripTT("src/core/formula/formula.mjs") + stripTT("src/ui/base/formula-box.mjs")
      + `\nenhanceFormulaBoxes(document.querySelector('.application'),{names:${JSON.stringify([["a:str", "a", "Strength"], ["a:agi", "a", "Agility"], ["lv", "lv", "Level"]].map(([ref, kind, label]) => ({ ref, kind, label, long: label })))},sample:{name:'Aria Vel',resolve:(r)=>r.kind==='lv'?8:({str:10,agi:14})[r.id]??0}});}` });
  }
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${root}design/previews/${name}.png` });
  const problems = sel ? await lintLayout(page, sel) : [];
  console.log(`${name}: ${problems.length ? problems.join("; ") : "ok"}`);
  bad += problems.length;
  await page.close();
}
for (const [lab, w] of [["", 560], ["-narrow", 400]]) {
  await shot(`summon-config${lab}`, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}</head><body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-summoncfg", title: "Summon settings · Spirit Wolf", body: cfg, width: w, height: 640 })}</body></html>`, w, 640, ".bxf-sumcfg", true);
  await shot(`summon-page${lab}`, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}</head><body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-item-config", title: "Configure · Wolf Call", body: `<div class="bxf-config"><div class="bxf-config__main">${panel}</div></div>`, width: w + 60, height: 520 })}</body></html>`, w + 60, 520, "[data-bxf-tab=summons]");
}
await shot("summon-label", `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;width:1000px;height:640px;background:url(${MAP}) center/cover}.tk{position:absolute;width:64px;height:64px;border:2px solid #7cc8ff;background:#222 url(${IMG}) center/80% no-repeat}</style></head><body class="${BODY_CLASSES}"><div class="tk" style="left:468px;top:288px"></div><div class="tk" style="left:330px;top:300px;border-color:#fff"></div>${label}</body></html>`, 960, 600, ".bxf-summonui__tag");
await browser.close();
process.exit(bad ? 1 : 0);
