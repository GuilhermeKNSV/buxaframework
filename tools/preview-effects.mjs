// Preview + layout check of the Effects list and the one-page effect editor (M5-5; design m5/EffectWindow) with Foundry's CSS.
// Usage: node tools/preview-effects.mjs → design/previews/effects-*.png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { defaultEffect } from "../src/core/effects/template.mjs";
import { buildEffectListView, buildEffectEditorView } from "../src/ui/apps/effects-context.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const F = (key, d) => L(key).replace(/\{(\w+)\}/g, (_, k) => d[k]);
Handlebars.registerHelper("localize", L);
const T = (n) => Handlebars.compile(readFileSync(`${root}templates/effects/${n}.hbs`, "utf8"));
const icon = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;
const o = { L, F, resources: [{ id: "hp", label: "Health" }, { id: "mana", label: "Mana" }], attributes: [{ key: "str", label: "Strength" }, { key: "dex", label: "Dexterity" }] };

const searing = defaultEffect();
Object.assign(searing, { turns: 3, stack: { rule: "stack", max: 3 }, tickLabel: "Burning" });
searing.triggers.apply = { on: true, payloads: [{ kind: "resource", op: "drain", resource: "hp", amount: { mode: "dice", value: "2d6" }, label: "fire" }] };
searing.triggers.end = { on: true, payloads: [{ kind: "resource", op: "drain", resource: "hp", amount: { mode: "dice", value: "1d4" }, label: "fire" }, { kind: "roll", formula: "1d20", label: "Burn check" }] };
searing.modifiers = [{ target: { kind: "attribute", key: "dex", field: "mod" }, mode: "flat", value: -1 }];
const rows = [
  { id: "a", uuid: "Item.a", name: "Searing Mark", img: icon("svg/fire.svg"), rarity: "epic", effect: searing },
  { id: "b", uuid: "Item.b", name: "Mending Light", img: icon("svg/regen.svg"), rarity: "uncommon", effect: { ...defaultEffect(), turns: 4 } },
  { id: "c", uuid: "Item.c", name: "Keen Senses of the Watchful Owl of the Northern Reaches", img: icon("svg/aura.svg"), rarity: "rare", effect: { ...defaultEffect(), mode: "passive" } },
  { id: "d", uuid: "Item.d", name: "Rested", img: icon("svg/daze.svg"), rarity: "common", effect: { ...defaultEffect(), mode: "permanent" } }
];
const list = buildEffectListView(rows, { filter: "all", search: "", selected: "a" }, o);
const listBody = T("list-head")(list) + T("list-rows")(list);
const emptyList = buildEffectListView([], { filter: "all", search: "" }, o);
const emptyBody = T("list-head")(emptyList) + T("list-rows")(emptyList);
const d = { name: "Searing Mark", img: icon("svg/fire.svg"), rarity: "epic", effect: searing, description: "A brand of living flame.", dirty: true };
const ed = buildEffectEditorView(d, {}, o);
const edErr = buildEffectEditorView({ ...d, effect: { ...searing, turns: 0 } }, { "effect.turns": "1 to 100,000 turns", "effect.triggers.end.payloads.0.amount.value": "dice like 1d4" }, o);
const editor = (v) => T("editor-page")(v) + T("editor-summary")(v) + T("editor-footer")(v);

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
const shots = [
  ["effects-list", "bxf bxf-fx-list", L("BUXA.Fx.Window"), listBody, 420, 700],
  ["effects-list-empty", "bxf bxf-fx-list", L("BUXA.Fx.Window"), emptyBody, 420, 400],
  ["effects-editor", "bxf bxf-fx-editor", F("BUXA.Fx.EditorTitle", { name: d.name }), editor(ed), 980, 760],
  ["effects-editor-narrow", "bxf bxf-fx-editor", F("BUXA.Fx.EditorTitle", { name: d.name }), editor(edErr), 640, 860]
];
for (const [name, classes, title, body, width, height] of shots) {
  const file = `${root}design/previews/${name}.html`;
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b}</style></head><body class="${BODY_CLASSES}">${foundryWindow({ classes, title, body, width, height })}</body></html>`);
  const page = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${root}design/previews/${name}.png` });
  const problems = await lintLayout(page, ".window-content");
  failures += problems.length;
  console.log(`${name}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const p of problems) console.log(`   - ${p}`);
  await page.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
