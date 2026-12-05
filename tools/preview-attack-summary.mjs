// Browser preview (NOT Foundry) of board 112: the hover preview's line per attack and the item sheet's Attacks section,
// from the real item sheet context and templates with Foundry's CSS. A sword with a normal attack (two ranges) and a
// flame attack (5 MP, Burn). Usage: node tools/preview-attack-summary.mjs → design/previews/attack-summary.png.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { prepareItemSheetContext } from "../src/ui/sheets/item-sheet-context.mjs";
import { buildTooltipContext } from "../src/ui/sheets/item-tooltip-context.mjs";
import { ITEM_RULES_VERSION, defaultItemRules } from "../src/core/items/rules.mjs";
import { newAttack, newResult } from "../src/core/attacks/attacks.mjs";
import { defaultCombatDefaults } from "../src/core/attacks/defaults.mjs";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, d) => localize(key).replace(/\{(\w+)\}/g, (_, k) => d[k]);
Handlebars.registerHelper("localize", localize);
Handlebars.registerHelper("or", (...a) => a.slice(0, -1).some(Boolean));
Handlebars.registerHelper("eq", (a, b) => a === b);
Handlebars.registerPartial("bxf-rich", readFileSync(`${root}templates/rich-text.hbs`, "utf8"));
const icon = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;

const dice = (id, count, faces, label) => ({ id, label, mode: "fixed", count, faces, modifier: { kind: "none" }, bonus: 0, purpose: "damage", name: "", rollMode: "normal" });
const normal = newAttack("normal", "Normal attack", "r1");
normal.test.modifier = { kind: "attribute", key: "str" };
normal.test.counter.modifier = { kind: "attribute", key: "dex" };
normal.results = [newResult("r1", "range", { from: 1, to: 15, name: "Sweep", dice: [dice("a", 2, 2, "slashing")] }), newResult("r2", "range", { from: 16, to: null, name: "Strong", dice: [dice("b", 1, 10, "slashing")] })];
const flame = newAttack("flame", "Flame attack", "h");
flame.test.modifier = { kind: "attribute", key: "int" };
flame.test.counter.modifier = { kind: "attribute", key: "dex" };
flame.costs = [{ id: "k", resource: "mp", amount: 5, when: "use" }];
flame.results[0].dice = [dice("c", 2, 6, "fire")];
flame.results[0].attached = [{ id: "x", uuid: "fx.burn", target: "target" }];
const rules = { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, rarity: "rare", typeLabel: "Weapon", combat: { attacks: [normal, flame] } };
const sheet = prepareItemSheetContext({
  item: { name: "Iron Sword", img: icon("weapons/swords/sword-guard-blue.webp"), typeName: "Weapon", weight: 3, flagRules: rules, owned: true, actor: null },
  isGM: false, localize, format, targetLabel: (t) => t.key, attributeLabel: (k) => ({ str: "Strength", dex: "Dexterity", int: "Intelligence" }[k] ?? k),
  combat: { ...defaultCombatDefaults(), mode: "combat", dodged: "half" },
  resourceInfo: (id) => (id === "mp" ? { label: "MP", color: "#5b8cff" } : null), effectName: (u) => (u === "fx.burn" ? "Burn" : null)
});
if (!sheet.attacks.length) { console.log("attack-summary: no attacks in the context", (await import("../src/core/items/rules.mjs")).validateItemRules(rules)); process.exit(1); }
const tip = Handlebars.compile(readFileSync(`${root}templates/item-tooltip.hbs`, "utf8"))(buildTooltipContext(sheet, { weight: 3, rarityLabel: "Rare", localize, format }));
const card = Handlebars.compile(readFileSync(`${root}templates/item-sheet.hbs`, "utf8"))(sheet);

mkdirSync(`${root}design/previews`, { recursive: true });
const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:24px;background:#30343b;display:flex;gap:32px;align-items:flex-start}</style></head>
<body class="${BODY_CLASSES}"><div class="bxf bxf-itip" style="position:static">${tip}</div>
<div class="application bxf bxf-item-sheet themed theme-dark" style="position:relative;left:auto;top:auto;width:380px;max-height:none"><section class="window-content">${card}</section></div></body></html>`;
const file = `${root}design/previews/attack-summary.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 760 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(200);
await page.screenshot({ path: `${root}design/previews/attack-summary.png` });
const problems = [...await lintLayout(page, ".bxf-itip"), ...await lintLayout(page, ".bxf-atks")];
for (const x of problems) console.log(`attack-summary: ${x}`);
await browser.close();
console.log(problems.length ? `${problems.length} layout problem(s).` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(problems.length ? 1 : 0);
