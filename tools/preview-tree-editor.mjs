// Preview + layout check of the tree editor (board 59, phase 3): canvas in edit mode (grid, a selected node with its
// gold link dot) and the side panel on the Ranks tab, plus the Node and Needs tabs and the empty-selection panel.
// Usage: node tools/preview-tree-editor.mjs → design/previews/tree-editor-*.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { defaultTree, readTree } from "../src/core/trees/tree.mjs";
import { inspectorView } from "../src/ui/trees/editor-inspector.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { setGives } from "../src/ui/base/gives.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";
import { readGiveIcons } from "../src/core/gives/catalog.mjs";
// Board 65: the give catalog as in a fresh world; Foundry's "icons/…" point at its public folder.
setGives(() => ({ cfg: defaultProgressionConfig(), icons: readGiveIcons(null), L: (k) => k.split(".").pop() }));
const PUBLIC_ICONS = (h) => h.replace(/src="icons\//g, 'src="file:///D:/Foundry/Foundry%20Virtual%20Tabletop/resources/app/public/icons/');

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const F = (k, d) => L(k).replace(/\{(\w+)\}/g, (_, x) => d[x]);
Handlebars.registerHelper("localize", L);
Handlebars.registerHelper("eq", (a, b) => a === b);
const shell = Handlebars.compile(readFileSync(`${root}templates/trees/editor.hbs`, "utf8"));
const ins = Handlebars.compile(readFileSync(`${root}templates/trees/inspector.hbs`, "utf8"));
// The canvas runs as a plain script here: its two imports become small stand-ins.
const canvasCode = `const nodeColor = (n, c) => n.color || c || "#d9b25a"; const nodeIcon = (n) => n.img;
` + readFileSync(`${root}src/ui/trees/tree-canvas.mjs`, "utf8").replace(/^import .*$/gm, "").replace(/^export /gm, "");
const menuCode = readFileSync(`${root}src/ui/trees/editor-menu.mjs`, "utf8").replace(/^export /gm, "");
const icon = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;
const tree = readTree({ ...defaultTree("Mage"), color: "#c96bd8",
  groups: [{ id: "g1", x: -40, y: -60, w: 500, h: 420, color: "#c96bd8", name: "Magic", capstone: "c" }],
  currencies: [{ id: "ess", name: "Demon Essence" }],
  nodes: {
    s: { x: 0, y: 0, start: true, img: icon("svg/sun.svg"), label: "Spark" },
    iw: { x: 176, y: 0, size: "lg", img: icon("svg/shield.svg"), label: "Iron Will", rarity: "rare", color: "#c96bd8", lore: "The mind is the last wall to fall.",
      ranks: [1, 2, 3, 4].map(() => ({ cost: 1, rewards: [{ kind: "stat", target: { kind: "resource", key: "hp", field: "max" }, mode: "percent", value: 1 }] })).concat([{ cost: 2, cur: "ess", rewards: [{ kind: "stat", target: { kind: "resource", key: "hp", field: "max" }, mode: "percent", value: 1 }, { kind: "skill", uuid: "Item.fireball" }, { kind: "tree", treeId: "d" }, { kind: "dna", uuid: "Item.heart", mode: "evolve", from: "Item.fireball", activate: "replace" }] }]),
      needs: [{ kind: "level", min: 5 }, { kind: "item", uuid: "Item.heart" }, { kind: "attribute", key: "int", min: 15 }, { kind: "class", names: ["wizard", "sorcerer"] }, { kind: "node", treeId: "d", nodeId: "p" }, { kind: "spent", min: 6, groupId: "g1" }, { kind: "dna", uuid: "Item.heart", how: "active" }, { kind: "quest", uuid: "JournalEntry.q" }] },
    a: { x: 352, y: 0, img: icon("svg/eye.svg") }, b: { x: 176, y: 176, img: icon("svg/fire.svg") }, c: { x: 352, y: 176, img: icon("svg/frozen.svg"), shape: "round" }, d: { x: 0, y: 264, img: icon("svg/skull.svg"), hidden: "shape" }
  },
  links: [{ a: "s", b: "iw" }, { a: "iw", b: "a" }, { a: "iw", b: "b", both: true }, { a: "b", b: "c" }, { a: "b", b: "d" }]
});
const targets = [{ value: "attribute:con:value", label: "Constitution" }, { value: "resource:hp:max", label: "Hit points (max)" }, { value: "other:damageReduction:value", label: "Damage reduction" }];
const info = (u) => ({ "Item.fireball": { name: "Fireball", img: icon("svg/fire.svg") }, "Item.heart": { name: "Demon Heart", img: icon("svg/heal.svg") } })[u] ?? null;
const ctx = { localize: L, format: F, info, trees: [{ id: "d", name: "Ancient Demon Magic" }], targets,
  abilities: [{ value: "str", label: "Strength" }, { value: "int", label: "Intelligence" }], classes: ["sorcerer", "wizard"], nodesOf: () => [{ id: "p", label: "Demon Pact" }] };
const states = Object.fromEntries(Object.values(tree.nodes).map((n) => [n.id, { state: "learned", rank: n.ranks.length, max: n.ranks.length }]));
mkdirSync(`${root}design/previews`, { recursive: true });
const { createEditorShare } = await import("../src/ui/trees/editor-share.mjs");
const { drawerHtml } = await import("../src/ui/trees/editor-library.mjs");
const libHtml = drawerHtml({ tab: "skill", source: "all", query: "" }, [
  { uuid: "Item.a", name: "Fireball", img: icon("svg/fire.svg"), rarity: "rare", kind: "magic" },
  { uuid: "Item.b", name: "Frost Nova", img: icon("svg/frozen.svg"), rarity: "uncommon", kind: "magic" },
  { uuid: "Item.c", name: "Arcane Shield", img: icon("svg/shield.svg"), rarity: "epic", kind: "passive" },
  { uuid: "Item.d", name: "Chain Lightning of the Storm Lord", img: icon("svg/lightning.svg"), rarity: "legendary", kind: "magic" }
], { L, F });
const tplList = [{ id: "t1", name: "+1% HP node", node: { ...tree.nodes.iw, label: "+1% HP", size: "sm" } }, { id: "t2", name: "Keystone of the Burning Ninth Circle (fire)", node: { ...tree.nodes.b, size: "lg" } }];
const tplHtml = createEditorShare({ env: { game: { i18n: { localize: L, format: F }, settings: { get: () => ({ schemaVersion: 1, list: tplList }) } } }, newId: () => "x" }).panelHtml();
const browser = await chromium.launch();
let failures = 0;
for (const [name, sel, tab, rank] of [["ranks", ["iw"], "ranks", 4], ["node", ["iw"], "node", 0], ["needs", ["iw"], "needs", 0], ["empty", [], "node", 0], ["line", [], "node", 0], ["group", [], "node", 0], ["templates", [], "node", 0], ["menu", ["b"], "node", 0], ["menu-line", [], "node", 0], ["library", ["iw"], "node", 0], ["node-narrow", ["iw"], "node", 0], ["ranks-narrow", ["iw"], "ranks", 4], ["menu-line-narrow", [], "node", 0]]) {
  // Narrow: the skill asks for a second, narrow width (~760 px).
  const kind = name.replace(/-narrow$/, "");
  const width = name.endsWith("-narrow") ? 760 : 1240;
  const panel = ins(inspectorView(tree, { nodes: sel, group: kind === "group" ? "g1" : null, link: kind === "line" ? 0 : null }, tab, rank, ctx));
  let body = shell({}).replace('<aside class="bxf-te__ins" data-te-ins></aside>', `<aside class="bxf-te__ins" data-te-ins>${panel}</aside>`);
  if (kind === "library") body = body.replace('<aside class="bxf-te__lib" data-te-lib hidden', `<aside class="bxf-te__lib" data-te-lib`).replace('<div class="bxf-te">', '<div class="bxf-te has-lib">').replace(/(<aside class="bxf-te__lib" data-te-lib[^>]*>)<\/aside>/, `$1${libHtml}</aside>`);
  if (kind === "templates") body = body.replace('<div class="bxf-te__tpls" data-te-tpls hidden></div>', `<div class="bxf-te__tpls" data-te-tpls>${tplHtml}</div>`);
  const file = `${root}design/previews/tree-editor-${name}.html`;
  writeFileSync(file, PUBLIC_ICONS(`<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;display:block}#w .window-content{height:740px;padding:0}</style></head><body class="${BODY_CLASSES}"><div id="w">${foundryWindow({ classes: "bxf bxf-tree-editor", title: "Edit tree · Mage", body, width, height: 780 })}</div>
<script>${canvasCode}
const data = ${JSON.stringify({ tree, states })};
const sel = ${JSON.stringify(sel)};
const c = createTreeCanvas(document.querySelector("[data-te-stage]"), { editing: true, decorate: (ctx, g) => {
  for (const id of sel) { const n = data.tree.nodes[id]; const [x, y] = g.toScreen(n.x, n.y); const half = (n.size === "lg" ? 64 : 44) * g.scale / 2; ctx.fillStyle = "#d9b25a"; ctx.strokeStyle = "#0a0c16"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x + half + 6, y - half - 6, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
} });
c.set({ tree: data.tree, states: data.states, look: "framed" });
c.select(sel);
c.fit();
${kind.startsWith("menu") ? `${menuCode}
const host = document.querySelector(".bxf-te__main");
const hb = host.getBoundingClientRect();
const items = ${JSON.stringify(kind === "menu" ? [
  { label: "Duplicate", icon: "fa-solid fa-clone", key: "Ctrl D" }, { label: "Copy", icon: "fa-solid fa-copy", key: "Ctrl C" }, { label: "Starting node", icon: "fa-solid fa-flag" },
  { label: "Save as template", icon: "fa-solid fa-bookmark" }, { sep: true }, { label: "Delete", icon: "fa-solid fa-trash", key: "Del", danger: true }
] : [
  { title: "Line type" }, { label: "Leads to", icon: "x", on: true }, { label: "Both ways", icon: "x" }, { label: "Or (pick one)", icon: "x" }, { label: "Flip direction", icon: "x" },
  { label: "Template here", icon: "x", sub: [{ label: "+1% HP node", icon: "x" }, { label: "Keystone (fire)", icon: "x" }] }, { sep: true }, { label: "Remove line", icon: "x", danger: true }
])};
const m = openMenu(host, hb.left + 480, hb.top + 260, items);
${kind === "menu-line" ? `m.querySelector(".has-sub").classList.add("is-open"); m.querySelector(".bxf-tm--sub").style.display = "flex";` : ""}` : ""}
</script></body></html>`));
  const p = await browser.newPage({ viewport: { width: width + 40, height: 820 } });
  await p.goto(pathToFileURL(file).href);
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${root}design/previews/tree-editor-${name}.png` });
  const problems = await lintLayout(p, "#w .window-content");
  failures += problems.length;
  console.log(`tree-editor-${name}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const x of problems) console.log(`   - ${x}`);
  await p.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
