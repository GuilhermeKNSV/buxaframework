// Preview + layout check of the Skill Trees tab (board 59, phase 2): a small framed tree with every node state and the
// node card, and a very big constellation tree (1500 nodes, timed). The real canvas renderer runs in the page.
// Usage: node tools/preview-tree-sheet.mjs → design/previews/tree-sheet-*.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { defaultTree, readTree } from "../src/core/trees/tree.mjs";
import { emptyProgress, withRank, nodeState, pointsOf } from "../src/core/trees/progress.mjs";
import { nodeCard } from "../src/ui/trees/node-card.mjs";
import { cardHtml } from "../src/ui/trees/sheet-trees.mjs";
import { createSheetBuilds } from "../src/ui/trees/sheet-builds.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const F = (k, d) => L(k).replace(/\{(\w+)\}/g, (_, x) => d[x]);
Handlebars.registerHelper("localize", L);
const tpl = Handlebars.compile(readFileSync(`${root}templates/actor/trees.hbs`, "utf8"));
// The canvas runs as a plain script here: its two imports become small stand-ins.
const canvasCode = `const nodeColor = (n, c) => n.color || c || "#d9b25a"; const nodeIcon = (n) => n.img;
` + readFileSync(`${root}src/ui/trees/tree-canvas.mjs`, "utf8").replace(/^import .*$/gm, "").replace(/^export /gm, "");
const partyCode = readFileSync(`${root}src/ui/trees/sheet-party.mjs`, "utf8").replace(/^export /gm, "");
const face = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/mystery-man.svg").href;
const icon = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;
const ic = ["svg/fire.svg", "svg/frozen.svg", "svg/lightning.svg", "svg/shield.svg", "svg/sword.svg", "svg/eye.svg", "svg/skull.svg", "svg/regen.svg", "svg/explosion.svg", "svg/sun.svg"];

// --- small framed tree (board 59 A) ---
const col = { a: "#ff8a3d", b: "#5fd08a", c: "#c96bd8" };
const nd = (x, y, c, o = {}) => ({ x, y, color: col[c], img: icon(ic[(x + y) % ic.length]), label: o.label ?? "Node", ranks: Array.from({ length: o.r ?? 1 }, () => ({ cost: 1, rewards: [{ kind: "stat", target: { kind: "attribute", key: "con", field: "value" }, mode: "flat", value: 1 }] })), ...o });
const small = readTree({ ...defaultTree("Mage"), color: "#c96bd8", look: "framed",
  groups: [{ id: "g1", x: 20, y: 20, w: 300, h: 640, color: "#ff8a3d", name: "Agility" }, { id: "g2", x: 340, y: 20, w: 260, h: 640, color: "#5fd08a", name: "Cunning" }, { id: "g3", x: 620, y: 20, w: 300, h: 640, color: "#c96bd8", name: "Magic", bg: icon(ic[0]) }],
  nodes: {
    a1: nd(80, 90, "a", { start: true, r: 2, label: "Quickstep" }), a2: nd(80, 230, "a"), a3: nd(80, 370, "a"), a4: nd(170, 370, "a", { r: 1 }), a5: nd(170, 500, "a", { size: "lg", label: "Firestorm" }),
    a6: nd(260, 90, "a", { start: true, r: 2 }), a7: nd(260, 230, "a"), a8: nd(260, 370, "a", { r: 3 }), a9: nd(170, 610, "a", { hidden: "shape", needs: [{ kind: "level", min: 20 }] }),
    b1: nd(470, 90, "b", { start: true, r: 3 }), b2: nd(400, 230, "b"), b3: nd(540, 230, "b"), b4: nd(400, 400, "b", { r: 2 }), b5: nd(540, 400, "b", { size: "lg" }),
    c1: nd(680, 90, "c", { start: true, r: 2 }), c2: nd(680, 230, "c", { size: "lg", r: 5, label: "Iron Will", rarity: "rare", lore: "The mind is the last wall to fall." }), c3: nd(680, 400, "c", { r: 2 }), c4: nd(790, 400, "c"), c5: nd(860, 90, "c", { start: true, r: 2 }), c6: nd(860, 230, "c"), c7: nd(790, 580, "c", { size: "lg", r: 8 })
  },
  links: [["a1", "a2"], ["a2", "a3"], ["a3", "a4"], ["a4", "a5"], ["a6", "a7"], ["a7", "a8"], ["a8", "a5"], ["a5", "a9"], ["b1", "b2"], ["b1", "b3"], ["b2", "b4"], ["b3", "b5"], ["c1", "c2"], ["c2", "c3"], ["c3", "c4"], ["c5", "c6"], ["c6", "c4"], ["c4", "c7"]].map(([a, b]) => ({ a, b })).concat([{ a: "b2", b: "b3", or: true }])
});
let prog = emptyProgress();
for (const id of ["a6", "a6", "a7", "a8", "a8", "a8", "a5", "c1", "c2", "c2"]) prog = withRank(prog, id);
prog = { ...prog, gm: 3 };
const ctxOf = (tree, p, left) => ({ level: 12, hasItem: () => false, learnedTree: () => false, pointsLeft: left });
const statesOf = (tree, p) => { const left = pointsOf(tree, p, 12).left; return Object.fromEntries(Object.keys(tree.nodes).map((id) => [id, nodeState(tree, p, id, ctxOf(tree, p, left))])); };
const smallStates = statesOf(small, prog);
const card = { ...nodeCard(small.nodes.c2, smallStates.c2, small, { localize: L, format: F, info: () => null, statLabel: () => "Constitution", treeName: () => "", canRefund: true }), path: "Path: 3 nodes · 3 points", canPlan: true };

// --- very big constellation tree ---
const nodes = {};
const links = [];
let k = 0;
for (let ring = 1; ring <= 14; ring++) {
  const count = ring * 18;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const id = `n${k++}`;
    nodes[id] = { x: Math.cos(a) * ring * 170, y: Math.sin(a) * ring * 170, color: ["#d9b25a", "#7cc8ff", "#e07a7a", "#5fd08a"][Math.floor(a / (Math.PI / 2)) % 4], size: i % 9 === 0 ? "lg" : "sm", start: ring === 1, img: icon(ic[k % ic.length]), label: `Node ${k}`, ranks: [{ cost: 1, rewards: [] }] };
    if (i) links.push({ a: `n${k - 2}`, b: id, both: true });
    if (ring > 1) links.push({ a: `n${k - 1 - count + (ring - 1) * 0}`, b: id, both: true });
  }
}
const big = readTree({ ...defaultTree("Atlas"), look: "stars", nodes, links });
let bp = emptyProgress();
for (let i = 0; i < 60; i++) bp = withRank(bp, `n${i}`);
bp = { ...bp, gm: 40 };
const bigStates = statesOf(big, bp);

const view = (tree, p, on) => ({ tt: { none: false, isGM: true, trees: [{ id: "m", name: "Mage", color: "#c96bd8", on: on === "m", left: 3, ready: true }, { id: "d", name: "Ancient Demon Magic", color: "#e07a7a", on: on === "d", left: 1 }, { id: "a", name: "Atlas of the Thousand Stars", color: "#d9b25a", on: on === "a", left: 40 }], points: { left: pointsOf(tree, p, 12).left, text: "next at level 15" }, currencies: [{ name: "Demon Essence", img: "", color: "#e07a7a", left: 2 }], build: { name: "Battle Healer" } } });
const buildMenu = createSheetBuilds({ env: { game: { i18n: { localize: L, format: F } }, foundry: { utils: { fromUuidSync: () => ({ name: "Tome of Respec" }) } } }, act: async () => null,
  builds: { of: () => ({ on: true, swap: "item", items: ["Item.tome"], canAdd: true, list: [{ name: "Battle Healer", size: 9, active: true }, { name: "Glass Cannon of the Burning Ninth Circle", size: 14, active: false }] }) } }).menuHtml("m", null);
mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [name, tree, states, on, width, height, showCard] of [["small", small, smallStates, "m", 900, 760, true], ["small-narrow", small, smallStates, "m", 620, 760, false], ["big", big, bigStates, "a", 900, 760, false]]) {
  const file = `${root}design/previews/tree-sheet-${name}.html`;
  const body = tpl(view(tree, prog, on)).replace("bxf-tab-panel bxf-ps__panel bxf-tt", "bxf-tab-panel bxf-ps__panel bxf-tt is-active");
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;display:block}#w .window-content{display:flex;flex-direction:column;height:${height - 40}px}#w .bxf-ps__part{display:flex;flex-direction:column;flex:1;min-height:0}</style></head><body class="${BODY_CLASSES}"><div id="w">${foundryWindow({ classes: "bxf bxf-player-sheet", title: "Aria Vel", body, width, height })}</div>
<script>${canvasCode}
const data = ${JSON.stringify({ tree, states })};
const t0 = performance.now();
${name === "small" ? `${partyCode}
const party = createSheetParty({ env: { Image, game: { actors: { get: (id) => ({ id, name: id, img: ${JSON.stringify(face)} }) } } } });
const pv = { tree: { ...data.tree, progress: "shared" }, prog: { ledger: [["a6", "aria"], ["a6", "borin"], ["a7", "aria"], ["a8", "sela"], ["c1", "aria"], ["c2", "borin"]].map(([node, actor]) => ({ node, actor })), votes: { b1: ["aria", "borin"], a9: ["sela"] } } };
const c = createTreeCanvas(document.querySelector("[data-tt-stage]"), { decorate: (ctx, g) => party.decorate(ctx, g, pv, () => c.redraw()) });` : `const c = createTreeCanvas(document.querySelector("[data-tt-stage]"), {});`}
c.set({ tree: data.tree, states: data.states, look: data.tree.look });
c.fit();
${name.startsWith("small") ? "c.plan([\"c3\", \"c4\", \"c7\"]); const bar = document.querySelector(\"[data-tt-planbar]\"); bar.innerHTML = " + JSON.stringify(`<span>${F("BUXA.TreeSheet.PlanSize", { n: 3, cost: 3 })}</span><button type="button" class="bxf-btn bxf-btn--primary" data-tt="learnplan">${L("BUXA.TreeSheet.LearnPlan")}</button><button type="button" class="bxf-tt__tool" data-tt="clearplan" aria-label="x"><i class="fa-solid fa-xmark" inert></i></button>`) + "; bar.hidden = false;" : ""}
window.drawMs = performance.now() - t0;
${name === "small-narrow" ? `const bm = document.querySelector("[data-tt-builds]"); bm.innerHTML = ${JSON.stringify(buildMenu)}; bm.hidden = false;` : ""}
${showCard ? `const box = document.querySelector("[data-tt-card]"); box.innerHTML = ${JSON.stringify(cardHtml(card, "c2", true, L))}; box.style.setProperty("--c", "#c96bd8"); box.style.left = "540px"; box.style.top = "60px"; box.hidden = false;` : ""}
</script></body></html>`);
  const p = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
  await p.goto(pathToFileURL(file).href);
  await p.waitForTimeout(900);
  const ms = await p.evaluate(() => window.drawMs);
  await p.screenshot({ path: `${root}design/previews/tree-sheet-${name}.png` });
  const problems = await lintLayout(p, "#w .window-content");
  failures += problems.length;
  console.log(`tree-sheet-${name}: ${problems.length ? problems.length + " problem(s)" : "ok"} · ${Object.keys(tree.nodes).length} nodes, first draw set-up ${Math.round(ms)} ms`);
  for (const x of problems) console.log(`   - ${x}`);
  await p.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
