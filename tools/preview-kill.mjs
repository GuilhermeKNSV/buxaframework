// Preview + layout check of KILL, corpse and drop table (M10-3, board 37): the drop table on an NPC sheet, the rule
// dialog, the corpse window and the KILL / RETRY / LOOT buttons.
// Usage: node tools/preview-kill.mjs → design/previews/kill-*.png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { createDropTable } from "../src/ui/sheets/drop-table.mjs";
import { makeEntry, withRange, presetWeights } from "../src/core/combat/drops.mjs";
import { rarityColorVar } from "../src/core/rarity.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
Handlebars.registerHelper("localize", localize);
const icon = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;
const item = (name, img, rarity) => ({ name, img: icon(img), flags: { buxaframework: { item: { rarity } } } });

const e = (id, it, o) => ({ ...withRange(makeEntry(id, it), o.min ?? 1, o.max ?? 1), chance: o.chance, dest: o.dest ?? "corpse" });
const entries = [
  e("a", item("Stormcaller", "weapons/swords/sword-guard-blue.webp", "epic"), { chance: 15 }),
  e("b", item("Healing Potion", "consumables/potions/bottle-round-corked-red.webp", "uncommon"), { chance: 60, max: 3 }),
  e("c", item("Gold coins of the Long Forgotten Western Kingdoms", "commodities/currency/coins-plain-stack-gold.webp", "legendary"), { chance: 100, min: 5, max: 20, dest: "ground" }),
  e("d", item("Bandit's Map", "sundries/scrolls/scroll-rolled-tan.webp", "common"), { chance: 35 })
];
const env = { game: { user: { isGM: true }, i18n: { localize, format } }, foundry: { utils: { randomID: () => "x" } } };
const table = createDropTable({ env, kill: { drops: () => ({ entries, problems: ["entry 5: chance must be 0 to 100"] }), setDrops: async () => ({ ok: true }) } });
const drops = table.context({ type: "npc", name: "Bandit Captain" });
const dropTpl = Handlebars.compile(readFileSync(`${root}templates/actor/drop-table.hbs`, "utf8"));
const corpseTpl = Handlebars.compile(readFileSync(`${root}templates/combat/corpse.hbs`, "utf8"));
const rule = { ...entries[1], weights: { on: true, list: presetWeights(1, 3, "lower") } };
const corpse = (items) => corpseTpl({ title: format("BUXA.Corpse.Title", { name: "Bandit Captain" }), hint: localize("BUXA.Corpse.Hint"), empty: localize("BUXA.Corpse.Empty"),
  items: items.map((x, i) => ({ receipt: `r${i}`, img: x.item.img, qty: x.qty > 1 ? x.qty : null, color: rarityColorVar(x.item.flags.buxaframework.item.rarity), label: x.item.name, busy: i === 3 })) });
const loot = [{ item: entries[0].item, qty: 1 }, { item: entries[1].item, qty: 2 }, { item: entries[2].item, qty: 14 }, { item: entries[3].item, qty: 1 }];
const auto = (w) => w.replace(/style="position:relative;width:0px;height:0px;/, "style=\"position:relative;width:max-content;");
const buttons = `<div style="position:relative;height:60px">${["kill", "retry", "loot"].map((s, i) => `<button type="button" class="bxf bxf-killbtn${s === "kill" ? "" : ` is-${s}`}" style="position:absolute;left:${60 + i * 110}px;top:40px">${localize(`BUXA.Kill.${s}`)}</button>`).join("")}</div>`;

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [label, width] of [["", 620], ["-narrow", 380]]) {
  const sheet = foundryWindow({ classes: "bxf bxf-player-sheet", title: "Bandit Captain", body: `<div style="padding:10px">${dropTpl(drops)}</div>`, width, height: 340 });
  const dialog = foundryWindow({ classes: "bxf bxf-drule-dialog", title: localize("BUXA.Drops.Rule"), body: `<form style="padding:10px">${table.formHtml(rule)}</form>`, width: Math.min(width, 420), height: 470 });
  const win = `<div style="display:flex;gap:20px;flex-wrap:wrap;align-items:flex-start">${auto(foundryWindow({ classes: "bxf bxf-corpse-win", title: format("BUXA.Corpse.Title", { name: "Bandit Captain" }), body: corpse(loot), width: 0, height: 0 }))}${auto(foundryWindow({ classes: "bxf bxf-corpse-win", title: format("BUXA.Corpse.Title", { name: "Wolf" }), body: corpse([]), width: 0, height: 0 }))}</div>`;
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;display:flex;flex-direction:column;gap:20px}</style></head>
<body class="${BODY_CLASSES}"><div id="s">${sheet}</div><div id="d">${dialog}</div><div id="c">${win}</div>${buttons}</body></html>`;
  const file = `${root}design/previews/kill${label}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: width + 60, height: 900 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${root}design/previews/kill${label}.png`, fullPage: true });
  for (const sel of ["#s .window-content", "#d .window-content", "#c .window-content"]) {
    const problems = await lintLayout(page, sel);
    failures += problems.length;
    console.log(`${sel}${label}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const p of problems) console.log(`   - ${p}`);
  }
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
