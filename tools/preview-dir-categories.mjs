// Preview + layout check of the Categories tab in the Items sidebar (board 109 A, part 2): the real segment code with
// four categories, the list and one category opened. Usage: node tools/preview-dir-categories.mjs
// → design/previews/dir-categories*.png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { cardOf } from "../src/ui/directory/directory-context.mjs";
import { createCategorySegment } from "../src/ui/directory/category-segment.mjs";
import { newItemRules } from "../src/core/items/new-rules.mjs";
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

const cats = { schemaVersion: 1, list: [{ id: "sword", name: "Sword", color: "#e07a7a" }, { id: "ma", name: "Martial Arts of the Northern Wind and the Long Road", color: "#e0a35a" }, { id: "fire", name: "Fire", color: "#f2ca43" }, { id: "undead", name: "Undead", color: "#9098a6" }] };
const item = (id, name, rarity, tags) => ({ id, name, rarity, img: icon("svg/sword.svg"), _source: { flags: { buxaframework: { item: { ...newItemRules({ rarity }), categories: tags } } } } });
const items = [item("a", "Frostbrand", "rare", ["sword"]), item("b", "Voidcaller", "epic", ["sword", "fire"]), item("c", "Ember Blade", "uncommon", ["sword", "fire"]), item("d", "Palm Strike", "common", ["ma"])];
const actors = [{ _source: { flags: { buxaframework: { categories: { schemaVersion: 1, list: ["undead", "sword"] } } } } }, { _source: { flags: { buxaframework: { categories: { schemaVersion: 1, list: ["undead"] } } } } }];
const env = { game: { i18n: { localize: L, format: F }, user: { isGM: true }, settings: { get: () => cats }, items: { contents: items }, actors: { contents: actors } }, foundry: { utils: { escapeHTML: (s) => s } } };
const seg = createCategorySegment({ env, gateway: {} });
const docs = items.map((i) => ({ id: i.id, uuid: `Item.${i.id}`, name: i.name, img: i.img, rarity: i.rarity, kind: "item", typeLabel: "Sword", quantity: 1, cats: i._source.flags.buxaframework.item.categories }));
const card = (d) => cardOf(d, L, F);
const head = { segments: [{ id: "items", label: "Items" }, { id: "effects", label: "Effects" }, { id: "categories", label: "Categories", on: true }], placeholder: L("BUXA.Dir.Search.categories"), sortLabel: "Sort", sortIcon: "fa-arrow-down-short-wide", createLabel: L("BUXA.Dir.New.categories"), canCreateEntry: true, canCreateFolder: false, noSort: true };
const side = (v) => `<section class="tab sidebar-tab directory flexcol bxf bxf-dir active" style="width:300px;height:520px;flex:none">${tpl("header")(head)}${tpl("list")({ v })}${tpl("footer")({ tabs: v.tabs, total: v.total, canAddTab: false })}</section>`;
const views = [seg.view({ docs, s: { query: "" }, card }), seg.view({ docs, s: { query: "", cat: "sword" }, card }), seg.view({ docs, s: { query: "zzz" }, card })];

const page = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#6f6f6f;display:flex;gap:30px;align-items:flex-start}</style></head>
<body class="${BODY_CLASSES}">${views.map(side).join("")}</body></html>`;
mkdirSync(`${root}design/previews`, { recursive: true });
const file = `${root}design/previews/dir-categories.html`;
writeFileSync(file, page);
const browser = await chromium.launch();
let failures = 0;
for (const [label, width] of [["", 1100], ["-narrow", 700]]) {
  const p = await browser.newPage({ viewport: { width, height: 580 } });
  await p.goto(pathToFileURL(file).href);
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${root}design/previews/dir-categories${label}.png`, fullPage: true });
  const problems = await lintLayout(p, ".bxf-dir");
  failures += problems.length;
  console.log(`dir-categories${label}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const x of problems) console.log(`   - ${x}`);
  await p.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
