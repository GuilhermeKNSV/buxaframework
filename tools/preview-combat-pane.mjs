// Preview + layout check of the combat pane (M10-4, board 36): running (active row with its tray, defeated drawer),
// preparing (not placed NPCs, picker) and the placing bar. Usage: node tools/preview-combat-pane.mjs → design/previews/cpane-*.png.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { buildPaneView } from "../src/ui/combat/pane-context.mjs";
import { buildPlanLibrary } from "../src/ui/combat/plan-library-context.mjs";
import { applyPlans, emptyPlans } from "../src/core/combat/plans.mjs";
import { rarityColorVar } from "../src/core/rarity.mjs";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
const T = (p) => pathToFileURL(`D:/Foundrydata/Data/systems/dnd5e/tokens/${p}`).href;
Handlebars.registerHelper("localize", localize);
Handlebars.registerPartial("bxf-cp-row", readFileSync(`${root}templates/combat/pane-row.hbs`, "utf8"));
Handlebars.registerPartial("bxf-cp-plans", readFileSync(`${root}templates/combat/plan-library.hbs`, "utf8"));
Handlebars.registerPartial("bxf-pl-plan", readFileSync(`${root}templates/combat/plan-row.hbs`, "utf8"));
const pane = Handlebars.compile(readFileSync(`${root}templates/combat/pane.hbs`, "utf8"));
const icon = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;
const face = icon("svg/mystery-man.svg");
const items = [["weapons/swords/sword-guard-blue.webp", "epic"], ["consumables/potions/bottle-round-corked-red.webp", "uncommon"], ["commodities/currency/coins-plain-stack-gold.webp", "legendary"]]
  .map(([p, r], i) => ({ id: `i${i}`, img: icon(p), name: "Item", color: rarityColorVar(r) }));
const tray = { attrs: [["STR", "+2"], ["DEX", "+4"], ["CON", "+3"]].map(([label, mod], i) => ({ id: `a${i}`, label, mod })), items, toggle: null };
const t = (o) => ({ id: o.id, name: o.name, img: face, initiative: o.ini ?? null, actorType: o.pc ? "character" : "npc", level: o.level, cr: o.cr, hp: o.hp, showHp: true, defeated: !!o.dead, hidden: !!o.hidden, unplaced: !!o.unplaced, current: !!o.cur, owner: false, tray: o.tray ?? null });
const running = buildPaneView({
  isGM: true, sceneId: "S1", combats: [{ id: "C2", name: "Combat 2", started: true }, { id: "C3", name: "Combat 3", started: false }],
  combat: { id: "C2", name: "Combat 2", started: true, round: 3, sceneId: "S1" },
  turns: [t({ id: "a", name: "Aria Vel", pc: true, level: 12, ini: 21, hp: { value: 41, max: 64 } }), t({ id: "b", name: "Bandit Captain of the Crimson Road", cr: 3, ini: 17, hp: { value: 22, max: 65 }, cur: true, tray }),
    t({ id: "c", name: "Bandit", cr: 0.125, ini: 12, hp: { value: 4, max: 11 }, hidden: true }), t({ id: "d", name: "Borin", pc: true, level: 11, ini: 9, hp: { value: 58, max: 70 } }), t({ id: "e", name: "Wolf", cr: 0.25, ini: 5, hp: { value: 0, max: 11 }, dead: true })],
  open: { dead: true, picker: false, row: null }, picker: { query: "", actors: [], shown: 150 }
}, { localize, format });
const actors = ["Goblin", "Goblin Boss", "Wolf", "Borin"].map((n, i) => ({ id: `x${i}`, name: n, img: face, type: n === "Borin" ? "character" : "npc" }));
const preparing = buildPaneView({
  isGM: true, sceneId: "S1", combats: [{ id: "C3", name: "Combat 3", started: false }],
  combat: { id: "C3", name: "Combat 3", started: false, round: 0, sceneId: "S1" },
  turns: [t({ id: "a", name: "Aria Vel", pc: true, level: 12, hp: { value: 41, max: 64 } }), t({ id: "g1", name: "Goblin", cr: 0.25, hp: { value: 7, max: 7 }, unplaced: true }), t({ id: "g2", name: "Goblin", cr: 0.25, hp: { value: 7, max: 7 }, unplaced: true })],
  open: { dead: false, picker: true, row: "" }, picker: { query: "", actors: [...actors, ...actors.map((a) => ({ ...a, id: a.id + "b" }))], shown: 4 }
}, { localize, format });
// Owner 2026-12-05: a player sees Roll initiative on their own row until they have rolled.
const playerView = buildPaneView({
  isGM: false, sceneId: "S1", combats: [{ id: "C3", name: "Combat 3", started: false }],
  combat: { id: "C3", name: "Combat 3", started: false, round: 0, sceneId: "S1" },
  turns: [{ ...t({ id: "a", name: "Aria Vel", pc: true, level: 12, hp: { value: 41, max: 64 } }), owner: true }, t({ id: "b", name: "Borin Stonehammer", pc: true, level: 11, ini: 14, hp: { value: 30, max: 52 } }), { ...t({ id: "g1", name: "Goblin", ini: 12 }), showHp: false, hp: null }],
  open: { dead: false, picker: false, row: null }, picker: { query: "", actors: [], shown: 4 }
}, { localize, format });
const bar = `<div class="bxf bxf-place-bar" style="position:relative;left:0;bottom:0;translate:none;width:max-content"><span>${localize("BUXA.Cp.PlaceTitle")} · <b>${format("BUXA.Cp.PlaceWho", { name: "Goblin", n: 1, total: 2 })}</b></span><small>${localize("BUXA.Cp.PlaceKeys")}</small><button type="button">${localize("BUXA.Cp.Cancel")}</button></div>`;

// Board 52 B: the Plan side (tabs, a folder open, plans with faces, a boss plan).
const planState = [
  { type: "addTab", id: "t1", name: "Act 1" }, { type: "addTab", id: "t2", name: "Act 2" },
  { type: "addFolder", id: "f1", name: "Boss fights", color: "#d23c3c" }, { type: "addFolder", id: "f2", name: "Road ambushes of the long ashen valley", color: "#55c86a" },
  { type: "addPlan", id: "p1", name: "Ogre's lair", folder: "f1" }, { type: "addUnit", plan: "p1", id: "u1", actor: "OGRE" }, { type: "addUnit", plan: "p1", id: "u2", actor: "GOB" }, { type: "copies", plan: "p1", unit: "u2", n: 3 },
  { type: "addPlan", id: "p2", name: "The Ashen King and his very long title", folder: "f1" }, { type: "addUnit", plan: "p2", id: "u3", actor: "WOLF" },
  { type: "addPlan", id: "p3", name: "Toll guards" }, { type: "addPlan", id: "p4", name: "Wolf pack" }, { type: "addUnit", plan: "p4", id: "u4", actor: "WOLF" }, { type: "copies", plan: "p4", unit: "u4", n: 4 }
].reduce((st, a) => applyPlans(st, a).plans, emptyPlans());
const faceOf = { OGRE: { name: "Ogre", img: T("giant/Ettin.webp"), boss: true }, GOB: { name: "Goblin", img: T("humanoid/Goblin.webp") }, WOLF: { name: "Wolf", img: T("beast/DireWolf.webp") } };
const planning = { isGM: true, planMode: true, plans: buildPlanLibrary({ state: planState, tab: "main", query: "", open: new Set(["f1"]), actor: (id) => faceOf[id] ?? null }, { localize, format }) };

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [label, width] of [["", 300], ["-narrow", 250]]) {
  const side = (id, ctx) => `<section id="${id}" class="tab sidebar-tab combat-sidebar active bxf-cpane" style="width:${width}px;height:640px;display:flex;flex-direction:column;background:var(--color-cool-5, #0b0f1a)">${pane(ctx)}</section>`;
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;display:flex;gap:20px;align-items:flex-start;flex-wrap:wrap}</style></head>
<body class="${BODY_CLASSES}">${side("r", running)}${side("p", preparing)}${side("l", planning)}${side("y", playerView)}${bar}</body></html>`;
  const file = `${root}design/previews/cpane${label}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: width * 4 + 160 + 420, height: 720 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${root}design/previews/cpane${label}.png`, fullPage: true });
  for (const sel of ["#r .bxf-cp", "#p .bxf-cp", "#l .bxf-cp", "#y .bxf-cp"]) {
    const problems = await lintLayout(page, sel);
    failures += problems.length;
    console.log(`${sel}${label}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const p of problems) console.log(`   - ${p}`);
  }
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
