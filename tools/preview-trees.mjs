// Preview + layout check of skill trees phase 1 (board 59): the Skill Trees sidebar tab, a tree's Settings and Assign
// windows. Usage: node tools/preview-trees.mjs → design/previews/trees-*.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
Handlebars.registerHelper("localize", L);
Handlebars.registerHelper("or", (...a) => a.slice(0, -1).some(Boolean));
const tab = Handlebars.compile(readFileSync(`${root}templates/trees/tab.hbs`, "utf8"));
const cfg = Handlebars.compile(readFileSync(`${root}templates/trees/config.hbs`, "utf8"));
const ovw = Handlebars.compile(readFileSync(`${root}templates/trees/overview.hbs`, "utf8"));
const face = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;
const { tabView } = await import("../src/ui/trees/tab-context.mjs");
const { defaultTree } = await import("../src/core/trees/tree.mjs");
const F = (k, d = {}) => L(k).replace(/\{(\w+)\}/g, (_, x) => d[x] ?? "");
const mk = (id, name, color, o = {}) => ({ id, tree: { ...defaultTree(name), color, nodes: Object.fromEntries(Array.from({ length: o.n ?? 9 }, (_, i) => [`n${i}`, {}])), ...o.tree } });
const who = (list) => list.map(([name, left], i) => ({ id: `a${i}`, name, img: face("svg/mystery-man.svg"), left }));
const sample = [
  mk("m", "Mage", "#c96bd8", { n: 34 }),
  mk("d", "Ancient Demon Magic of the Forgotten Ninth Circle", "#e07a7a", { n: 12, tree: { earn: { levels: { on: false, every: 1, points: 1 }, gm: true, item: { on: true, uuids: [] } } } }),
  mk("p", "Party Banner", "#5fd08a", { tree: { progress: "shared" } })
];
const ppl = { m: who([["Aria", 3], ["Borin", 0], ["Sela", 1]]), d: who([["Aria", 0]]), p: who([["Aria", 2], ["Borin", 2], ["Sela", 2], ["Nyx", 2]]) };
const recentLines = [{ time: "21:04", text: "Aria learned Iron Will (3)", kind: "learn" }, { time: "20:58", text: "GM gave Borin +2 points", kind: "give" }];
const tabCtx = tabView({ trees: sample, people: (t) => ppl[t.id], recent: recentLines, query: "", L, F });
const emptyCtx = tabView({ trees: [], people: () => [], recent: [], query: "", L, F });
const seg = (key, list, on) => list.map((id) => ({ id, key, label: L(`BUXA.Tree.${key}.${id}`), on: on === id }));
const settings = { assign: false, name: "Mage", img: "", color: "#c9a8ff", progress: seg("Progress", ["individual", "shared"], "individual"), refunds: seg("Refunds", ["players", "gm"], "players"), look: seg("Look", ["framed", "stars"], "framed"), levelsOn: true, every: 5, points: 1, gmOn: true, itemOn: true, items: [{ uuid: "Item.h", name: "Demon Heart" }], max: { points: 20, every: 100 },
  currencies: [{ id: "ess", name: "Demon Essence", img: "", color: "#e07a7a", levels: { on: false, every: 1, points: 1 }, gm: true, items: [{ uuid: "Item.h2", name: "Demon Heart of the Ninth Circle" }] }], canAddCurrency: true,
  unlockItems: [{ uuid: "Item.t", name: "Tome of the Archmage" }], resetItems: [],
  buildsOn: true, swap: seg("Swap", ["free", "peace", "item"], "item"), swapItem: true, swapItems: [{ uuid: "Item.r", name: "Tome of Respec" }] };
const assign = { assign: true, progress: settings.progress, shared: false, characters: [
  { id: "a", name: "Aria Vel", img: face("svg/mystery-man.svg"), on: true, info: "3 pts left · 7 nodes", gm: 1, cur: [{ id: "ess", name: "Demon Essence", gm: 2 }], canReset: true },
  { id: "b", name: "Borin Stonehand of the Deep Halls", img: face("svg/mystery-man.svg"), on: true, info: "0 pts left · 2 nodes", gm: 0 },
  { id: "c", name: "Sela Moonwhisper", img: face("svg/mystery-man.svg"), on: false, unlocked: true, info: "1 pts left · 1 nodes", cur: [{ id: "ess", name: "Demon Essence", gm: 0 }], canReset: true }
] };
const cell = (r, max) => ({ actor: "a", rank: r, max, text: r ? `${r}/${max}` : "—", full: r >= max });
const overview = { cols: [{ id: "a", name: "Aria Vel", img: face("svg/mystery-man.svg"), left: 3 }, { id: "b", name: "Borin Stonehand of the Deep Halls", img: face("svg/mystery-man.svg"), left: 5 }, { id: "c", name: "Sela", img: face("svg/mystery-man.svg"), left: 2 }],
  rows: [["Spark", [1, 1], [1, 1], [0, 1]], ["Iron Will", [3, 5], [0, 5], [0, 5]], ["Pyromancer of the Ninth Circle", [1, 1], [0, 1], [0, 1]], ["Fireball", [0, 3], [0, 3], [2, 3]]].map(([name, ...c], i) => ({ id: `n${i}`, name, img: face("svg/fire.svg"), cells: c.map(([r, m]) => cell(r, m)) })),
  query: "", history: [["21:04", "Aria learned Iron Will (3)", "learn"], ["20:58", "GM gave Borin +2 points", "give"], ["20:40", "Sela refunded Spark", "refund"], ["20:31", "Aria swapped to the build Battle Healer", "swap"]].map(([time, text, kind]) => ({ time, text, kind })) };
mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
const shots = [
  ["tab", 300, `<section id="w" class="app application tab sidebar-tab bxf bxf-trees-tab active" style="display:flex;flex-direction:column;width:300px;height:760px;background:#0b0a13">${tab(tabCtx)}</section>`, "#w"],
  ["tab-empty", 300, `<section id="w" class="app application tab sidebar-tab bxf bxf-trees-tab active" style="display:flex;flex-direction:column;width:300px;height:620px;background:#0b0a13">${tab(emptyCtx)}</section>`, "#w"],
  ["settings", 480, `<div id="w">${foundryWindow({ classes: "bxf bxf-tree-config", title: "Settings · Mage", body: cfg(settings), width: 480, height: 0 }).replace(/height:0px;/, "height:auto;")}</div>`, "#w .window-content"],
  ["overview", 640, `<div id="w">${foundryWindow({ classes: "bxf bxf-tree-overview", title: "Overview · Mage", body: ovw(overview), width: 640, height: 600 })}</div>`, "#w .window-content"],
  ["overview-narrow", 420, `<div id="w">${foundryWindow({ classes: "bxf bxf-tree-overview", title: "Overview · Mage", body: ovw(overview), width: 420, height: 600 })}</div>`, "#w .window-content"],
  ["assign", 480, `<div id="w">${foundryWindow({ classes: "bxf bxf-tree-config", title: "Assign · Mage", body: cfg(assign), width: 480, height: 0 }).replace(/height:0px;/, "height:auto;")}</div>`, "#w .window-content"]
];
for (const [name, width, body, sel] of shots) {
  const file = `${root}design/previews/trees-${name}.html`;
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;display:block}</style></head><body class="${BODY_CLASSES}">${body}</body></html>`);
  const p = await browser.newPage({ viewport: { width: width + 40, height: 760 } });
  await p.goto(pathToFileURL(file).href);
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${root}design/previews/trees-${name}.png`, fullPage: true });
  const problems = await lintLayout(p, sel);
  failures += problems.length;
  console.log(`trees-${name}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const x of problems) console.log(`   - ${x}`);
  await p.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
