// Preview + layout check of the equipment layout designer (M5-2; design m5/Designer) with Foundry's CSS.
// Usage: node tools/preview-equipment-designer.mjs → design/previews/eq-designer-<state>[-narrow].png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { emptyEquipmentLayout, defaultEquipmentLayout } from "../src/core/equipment/layout.mjs";
import { addTab, editTab } from "../src/core/equipment/designer.mjs";
import { buildDesignerView } from "../src/ui/apps/equipment-designer-context.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, d) => localize(key).replace(/\{(\w+)\}/g, (_, k) => d[k]);
Handlebars.registerHelper("localize", localize);
const tpl = Handlebars.compile(readFileSync(`${root}templates/equipment-designer.hbs`, "utf8"));

const base = defaultEquipmentLayout();
const partyLayout = { ...emptyEquipmentLayout(), slots: [
  { id: "vehicle-1", type: "vehicle", label: "VEHICLE", size: "body", capacity: 1, tab: "main", x: 0.5, y: 0.5, color: "#344052", bg: "", hidden: false },
  ...[[3, 0.5], [5, 0.5], [3, 2.5], [5, 2.5]].map(([x, y], i) => ({ id: `cargo-${i + 1}`, type: "cargo", label: "CARGO", size: "large", capacity: 1, tab: "main", x, y, color: "#344052", bg: "", hidden: true }))] };
const withTab = editTab(addTab(base, "Tab").layout, "tab-2", { label: "Accessories with a long name" });
const states = {
  slot: { draft: withTab, tab: "main", selected: "chestplate-1", copying: null, errors: [], dirty: true },
  tab: { draft: withTab, tab: "main", selected: null, copying: "belt-1", errors: ["slots.3.label: up to 40 characters"], dirty: false },
  // Board 81: the party layout (a Vehicle slot and hidden Cargo slots).
  party: { which: "party", draft: partyLayout, tab: "main", selected: "vehicle-1", copying: null, errors: [], dirty: true }
};

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [label, width, height] of [["", 1180, 720], ["-narrow", 980, 680]]) {
  for (const [name, s] of Object.entries(states)) {
    const body = tpl(buildDesignerView(s, { localize, format }));
    const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;overflow:auto}</style></head>
<body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-equipment-designer", title: localize("BUXA.EqD.Title"), body, width, height })}</body></html>`;
    const file = `${root}design/previews/eq-designer-${name}${label}.html`;
    writeFileSync(file, html);
    const page = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
    await page.goto(pathToFileURL(file).href);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${root}design/previews/eq-designer-${name}${label}.png` });
    const problems = await lintLayout(page, ".window-content");
    failures += problems.length;
    console.log(`${name}${label || " (default)"}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const p of problems) console.log(`   - ${p}`);
    await page.close();
  }
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
