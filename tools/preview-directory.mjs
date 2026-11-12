// Preview + layout check of the Buxa Items directory and a folder panel (M11a; design m5/ItemsDirectory A) with Foundry's CSS.
// Usage: node tools/preview-directory.mjs → design/previews/directory*.png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { roleFlag, MAIN_TAB } from "../src/core/directory/model.mjs";
import { buildDirectoryView, buildPanelView } from "../src/ui/directory/directory-context.mjs";
import { icon } from "./effect-fixtures.mjs";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const F = (key, d) => L(key).replace(/\{(\w+)\}/g, (_, k) => d[k]);
Handlebars.registerHelper("localize", L);
const T = (n) => readFileSync(`${root}templates/directory/${n}.hbs`, "utf8");
Handlebars.registerPartial("bxf-dir-folder", T("folder"));
Handlebars.registerPartial("bxf-dir-card", T("card"));
const tpl = (n) => Handlebars.compile(T(n));

const fold = (id, name, o = {}) => ({ id, uuid: `Folder.${id}`, name, parent: null, type: "Item", sort: 0, color: "", flag: null, ...o });
const folders = [
  fold("main", "Main", { flag: roleFlag("main", "Item"), sort: -1 }),
  fold("t1", "1", { flag: roleFlag("tab", "Item"), sort: 1 }), fold("t2", "2", { flag: roleFlag("tab", "Item"), sort: 2 }),
  fold("weapons", "Weapons", { color: "#4d98f0" }), fold("swords", "Swords of the Seven Sleeping Kings and Their Heirs", { parent: "weapons", color: "#7fb4ff" }),
  fold("potions", "Potions", { color: "#55c86a" }), fold("rings", "Rings", { color: "#9a68e8" })
];
const doc = (id, name, folder, rarity, o = {}) => ({ id, uuid: `Item.${id}`, name, img: icon(o.img ?? "svg/sword.svg"), folder, sort: 0, rarity, kind: "item", typeLabel: "Sword", level: null, quantity: 1, ...o, label: o.typeLabel ?? "Sword" });
const docs = [
  doc("a", "Dick Dickquerson", "weapons", "relic", { level: 20 }), doc("b", "Frostbrand", "weapons", "rare"),
  doc("c", "Rusty Dagger", "weapons", "common", { quantity: 3, typeLabel: "Dagger" }), doc("d", "Voidcaller", "swords", "epic"),
  doc("e", "Ring of the Sun, Forged in the Last Light of the Old Empire", null, "legendary", { kind: "magic", typeLabel: "Ring", img: "svg/aura.svg" }),
  doc("f", "Healing Draught", null, "uncommon", { quantity: 5, typeLabel: "Potion", img: "svg/heal.svg" }),
  doc("g", "Bent Nail", "main", "junk", { typeLabel: "Scrap" })
];
const o = { type: "Item", localize: L, format: F, isGM: true, allDocs: docs, canCreate: true };
const s = { tab: MAIN_TAB, sort: "manual", query: "", segment: "items", openFolders: ["weapons", "swords"] };
const v = buildDirectoryView(folders, docs, s, o);
const head = { segments: [{ id: "items", label: "Items", on: true }, { id: "effects", label: "Effects", on: false }], placeholder: "Search items", sortLabel: "Sort: your order", sortIcon: "fa-arrow-down-short-wide", createLabel: "New item", canCreateEntry: true, canCreateFolder: true };
const sidebarHtml = (view) => `<section class="tab sidebar-tab directory flexcol bxf bxf-dir active" style="width:300px;height:640px">${tpl("header")(head)}${tpl("list")({ v: view })}${tpl("footer")({ tabs: view.tabs, total: view.total, canAddTab: true })}</section>`;
const panels = s.openFolders.map((id) => tpl("panel")(buildPanelView(folders, docs, id, s, o))).reverse().join("");
const searchView = buildDirectoryView(folders, docs, { ...s, query: "sword" }, o);
const emptyView = buildDirectoryView([], [], { ...s, openFolders: [] }, { ...o, allDocs: [] });

const page = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#6f6f6f;display:flex;gap:30px;align-items:flex-start}.wrapA{display:flex;gap:6px;align-items:flex-start}.bxf.bxf-dir-panels{position:static;height:560px}</style></head>
<body class="${BODY_CLASSES}"><div class="wrapA"><div class="bxf bxf-dir-panels" style="pointer-events:auto">${panels}</div>${sidebarHtml(v)}</div>${sidebarHtml(searchView)}${sidebarHtml(emptyView)}</body></html>`;

mkdirSync(`${root}design/previews`, { recursive: true });
const file = `${root}design/previews/directory.html`;
writeFileSync(file, page);
const browser = await chromium.launch();
let failures = 0;
for (const [label, width] of [["", 1760], ["-narrow", 1180]]) {
  const p = await browser.newPage({ viewport: { width, height: 720 } });
  await p.goto(pathToFileURL(file).href);
  await p.waitForTimeout(600);
  await p.screenshot({ path: `${root}design/previews/directory${label}.png` });
  const problems = [...await lintLayout(p, ".bxf-dir"), ...await lintLayout(p, ".bxf-dir-panels")];
  failures += problems.length;
  console.log(`directory${label}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const x of problems) console.log(`   - ${x}`);
  await p.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
