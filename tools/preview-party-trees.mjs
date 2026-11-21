// Preview + layout check of the Party Sheet's Skill trees tab (board 64, section 5): the GM's cards with the rules,
// picking a tree to assign, the player's read-only cards, a tree opened in the sheet (the real canvas), and the empty
// tab. Each at the window's size and a narrow one. Usage: node tools/preview-party-trees.mjs → design/previews/party-trees-*.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { defaultTree, readTree } from "../src/core/trees/tree.mjs";
import { readTreeRules } from "../src/core/party/party.mjs";
import { emptyProgress, withRank, nodeState, pointsOf } from "../src/core/trees/progress.mjs";
import { createPartyTrees } from "../src/ui/party/party-trees.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const F = (k, d = {}) => L(k).replace(/\{(\w+)\}/g, (_, x) => d[x] ?? "");
Handlebars.registerHelper("localize", L);
Handlebars.registerHelper("ifThen", (a, b, c) => (a ? b : c));
Handlebars.registerPartial("bxf-party-trees", readFileSync(`${root}templates/party/trees.hbs`, "utf8"));
Handlebars.registerPartial("bxf-party-people", "");
const sheet = Handlebars.compile(readFileSync(`${root}templates/party/sheet.hbs`, "utf8"));
// The canvas runs as a plain script here: its two imports become small stand-ins.
const canvasCode = `const nodeColor = (n, c) => n.color || c || "#d9b25a"; const nodeIcon = (n) => n.img;
` + readFileSync(`${root}src/ui/trees/tree-canvas.mjs`, "utf8").replace(/^import .*$/gm, "").replace(/^export /gm, "");
const icon = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;
const face = icon("svg/mystery-man.svg");

// The party: four player characters (one with a long name), an NPC that is not a member.
const actor = (id, name, o = {}) => ({ id, name, img: face, type: "character", hasPlayerOwner: true, isOwner: false, ...o });
const people = [actor("aria", "Aria"), actor("borin", "Borin Stonehand of the Deep Halls"), actor("sela", "Sela"), actor("nyx", "Nyx"), actor("gob", "Goblin Boss", { type: "npc", hasPlayerOwner: false })];
const actors = Object.assign([...people], { get: (id) => people.find((a) => a.id === id) ?? null });

// Trees: a small framed tree (opened in the sheet), a long-named pact, and two trees still to assign.
const nd = (x, y, o = {}) => ({ x, y, img: icon(["svg/fire.svg", "svg/shield.svg", "svg/sword.svg", "svg/sun.svg"][(x + y) % 4]), label: "Node", ranks: [{ cost: 1, rewards: [] }], ...o });
const banner = readTree({ ...defaultTree("Party Banner"), color: "#5fd08a", img: icon("svg/combat.svg"), progress: "shared", assigned: ["aria", "borin", "sela", "nyx"],
  nodes: { s: nd(100, 80, { start: true, label: "Rally" }), a: nd(40, 220, { label: "Shield Wall" }), b: nd(160, 220, { label: "War Cry" }), c: nd(40, 360), d: nd(160, 360, { size: "lg", label: "Banner of Kings" }), e: nd(280, 360), f: nd(100, 480), g: nd(220, 480), h: nd(160, 600, { size: "lg" }) },
  links: [["s", "a"], ["s", "b"], ["a", "c"], ["b", "d"], ["b", "e"], ["c", "f"], ["d", "g"], ["f", "h"], ["g", "h"]].map(([a, b]) => ({ a, b })) });
const pact = readTree({ ...defaultTree("Arcane Pact of the Forgotten Ninth Circle"), color: "#c96bd8", progress: "shared", assigned: ["aria", "borin", "sela", "nyx"],
  nodes: Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`n${i}`, nd(i * 60, 0, { start: i === 0 })])) });
const all = [{ id: "t1", tree: banner }, { id: "t2", tree: pact }, { id: "t3", tree: readTree({ ...defaultTree("Mage"), color: "#7cc8ff" }) }, { id: "t4", tree: readTree({ ...defaultTree("Ancient Demon Magic"), color: "#e07a7a", nodes: { a: nd(0, 0) } }) }];
let prog = { ...emptyProgress(), gm: 4 };
for (const id of ["s", "b", "d"]) prog = withRank(prog, id);
const view = (id) => {
  const t = all.find((x) => x.id === id);
  const p = id === "t1" ? prog : emptyProgress();
  const pts = pointsOf(t.tree, p, 5);
  const states = Object.fromEntries(Object.keys(t.tree.nodes).map((n) => [n, nodeState(t.tree, p, n, { level: 5, hasItem: () => false, learnedTree: () => false, pointsLeft: pts.left })]));
  return { id, tree: t.tree, prog: p, points: pts, currencies: {}, states, nextAt: 6 };
};
const fakeTrees = (list) => ({ list: () => list, get: (id) => list.find((t) => t.id === id) ?? null, view, setPartyRules: () => {}, progressesOf: () => [] });
const rules = [
  readTreeRules({ treeId: "t1", spend: "all", rewards: "party", refunds: false }),
  readTreeRules({ treeId: "t2", spend: "chosen", spenders: ["sela", "aria"], rewards: "learner", refunds: true })
];

function render({ gm, list = all, rulesOf = rules, picking = false, open = null }) {
  const env = { game: { i18n: { localize: L, format: F }, actors, user: { isGM: gm, isActiveGM: false, character: actors.get("aria") } }, Hooks: { on() {}, once() {} } };
  if (!gm) people[0].isOwner = true;
  // The tree canvas code is drawn by this page itself (below), so the tab gets a stand-in.
  const treeSheet = { wire() {}, select() {}, close() {}, afterRender() {} };
  const tab = createPartyTrees({ env, party: { read: () => ({ trees: rulesOf }) }, trees: fakeTrees(list), treeSheet });
  const handlers = [];
  const fake = { tab: "trees", render() {}, addEventListener() {}, element: { addEventListener: (_t, fn) => handlers.push(fn), contains: () => true } };
  tab.wire(fake);
  // Drive the tab's own state the way its buttons do.
  const click = (attrs) => handlers.forEach((fn) => fn({ target: { closest: (sel) => (sel === "[data-pt]" ? { dataset: attrs, closest: () => null } : null) } }));
  if (picking) click({ pt: "pick" });
  if (open) click({ pt: "open", tree: open });
  const trees = tab.context(fake);
  const tabs = ["inventory", "people", "trees", ...(gm ? ["settings"] : [])].map((id) => ({ id, icon: "fa-solid fa-circle", label: L(`BUXA.Party.Tab.${id}`), on: id === "trees", gm: id === "settings" }));
  return sheet({ isGM: gm, p: { name: "The Iron Wolves" }, color: "#d9b25a", sub: "4 adventurers", gold: "1,240", tabs, tab: { trees: true }, trees });
}

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
const shots = [
  ["gm", 940, 720, { gm: true }],
  ["gm-narrow", 760, 720, { gm: true }],
  ["gm-pick", 940, 720, { gm: true, picking: true }],
  ["player", 940, 560, { gm: false }],
  ["player-narrow", 760, 560, { gm: false }],
  ["open", 940, 720, { gm: true, open: "t1" }],
  ["open-narrow", 760, 720, { gm: false, open: "t1" }],
  ["empty-gm", 760, 480, { gm: true, rulesOf: [] }]
];
for (const [name, width, height, o] of shots) {
  const body = render(o);
  const file = `${root}design/previews/party-trees-${name}.html`;
  const canvas = o.open ? `<script>${canvasCode}
const data = ${JSON.stringify((() => { const v = view(o.open); return { tree: v.tree, states: v.states }; })())};
const c = createTreeCanvas(document.querySelector("[data-tt-stage]"), {});
c.set({ tree: data.tree, states: data.states, look: data.tree.look });
c.fit();
</script>` : "";
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;display:block}#w .bxf-party{--party:#d9b25a}</style></head><body class="${BODY_CLASSES}"><div id="w">${foundryWindow({ classes: "bxf bxf-player-sheet bxf-party", title: "The Iron Wolves", body, width, height })}</div>${canvas}</body></html>`);
  const p = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
  await p.goto(pathToFileURL(file).href);
  await p.waitForTimeout(600);
  await p.screenshot({ path: `${root}design/previews/party-trees-${name}.png` });
  const problems = await lintLayout(p, "#w .window-content");
  failures += problems.length;
  console.log(`party-trees-${name}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const x of problems) console.log(`   - ${x}`);
  await p.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
