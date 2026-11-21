// Preview + layout check of board 65 with Foundry's CSS: the Icons page (Buxa settings) and the Give picker,
// at two widths. Usage: node tools/preview-gives.mjs → design/previews/gives-<view>[-narrow].png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { defaultProgressionConfig, newProficiency, newResource } from "../src/core/progression/config.mjs";
import { giveCatalog, readGiveIcons } from "../src/core/gives/catalog.mjs";
import { giveIconsView } from "../src/ui/apps/give-icons-context.mjs";
import { givePickerHtml } from "../src/ui/base/give-picker.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
Handlebars.registerHelper("localize", L);
const icons = Handlebars.compile(readFileSync(`${root}templates/gives/icons.hbs`, "utf8"));
const pub = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/").href;
// Foundry serves "icons/…" from its public folder; the preview points there.
const fix = (html) => html.replace(/src="icons\//g, `src="${pub}icons/`);

const cfg = defaultProgressionConfig();
cfg.attributes[0] = { ...cfg.attributes[0], icon: { enabled: false, path: `${pub}icons/svg/combat.svg` } };
cfg.proficiencies = { ...cfg.proficiencies, enabled: true, entries: ["Stealth", "Smithing", "Perception", "Athletics of the Northern Reaches", "Herbalism"].map((n, i) => newProficiency(`p${i}`, n)) };
cfg.resources = [...cfg.resources, newResource("st", "Stamina", "buxa", "#5fd08a")];
const cat = giveCatalog(cfg, readGiveIcons({ stats: { ac: `${pub}icons/svg/holy-shield.svg` } }), L);

const views = {
  "icons-attributes": { cls: "bxf bxf-give-icons", w: 860, h: 560, body: icons(giveIconsView(cat, "attributes", L)), title: L("BUXA.Gives.Icons.Title") },
  "icons-combat": { cls: "bxf bxf-give-icons", w: 860, h: 560, body: icons(giveIconsView(cat, "combat", L)), title: L("BUXA.Gives.Icons.Title") },
  picker: { cls: "bxf bxf-item-config", w: 560, h: 560, title: "Configure · Ring of Vigor",
    body: `<div class="bxf-pop bxf-pop--give" style="position:absolute;left:12px;top:12px">${givePickerHtml(cat, { kind: "attribute", key: "dex", field: "value" }, L("BUXA.Gives.Search"))}</div>` }
};

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const narrow of [false, true]) {
  for (const [name, v] of Object.entries(views)) {
    const width = narrow ? Math.min(v.w, 640) : v.w;
    const label = `gives-${name}${narrow ? "-narrow" : ""}`;
    const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b}#w .window-content{height:${v.h - 40}px;position:relative}</style></head>
<body class="${BODY_CLASSES}"><div id="w">${foundryWindow({ classes: v.cls, title: v.title, body: fix(v.body), width, height: v.h })}</div></body></html>`;
    const file = `${root}design/previews/${label}.html`;
    writeFileSync(file, html);
    const page = await browser.newPage({ viewport: { width: width + 40, height: v.h + 40 } });
    await page.goto(pathToFileURL(file).href);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${root}design/previews/${label}.png` });
    const problems = await lintLayout(page, "#w .window-content");
    failures += problems.length;
    console.log(`${label}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const x of problems) console.log(`   - ${x}`);
    await page.close();
  }
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
