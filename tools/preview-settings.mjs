// Preview + layout check of the Player Sheet settings window with Foundry's real CSS loaded.
// Usage: node tools/preview-settings.mjs → design/previews/settings-<section>[-narrow].png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { defaultProgressionConfig, newProficiency, newResource } from "../src/core/progression/config.mjs";
import { prepareSettingsView, SECTIONS } from "../src/ui/apps/progression-settings-context.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
Handlebars.registerHelper("localize", localize);

const draft = defaultProgressionConfig();
draft.fields.push({ id: "race", label: "Race", width: 3, type: "dna", switch: "player" }, { id: "class", label: "Class with a rather long label", width: 3 });
draft.fields[0].width = 6;
draft.resources.push({ ...newResource("st", "Stamina", "secondary", "#55c86a"), startMax: 30 });
// Owner 2026-11-23: a resource only some have (open in the preview, "Chosen", two characters).
draft.resources.push({ ...newResource("san", "Sanity", "buxa", "#9b7bd8"), startMax: 10, holders: { mode: "some", actors: ["a1", "a2"] } });
draft.attributes[0].label = "Força";
draft.attributes[1].rebirth.enabled = true;
draft.proficiencies.enabled = true;
draft.proficiencies.entries = [newProficiency("archery", "Archery", "dex"), newProficiency("arcana", "Arcana", "")];
draft.rebirthTiers = draft.rebirthTiers.slice(0, 4);
const context = prepareSettingsView({ draft, inv: { mode: "complex", slots: 50, columns: 10, rows: 5, weight: { enabled: false, capacity: 100 } }, loot: { looting: true, lootDistance: 10, look: "pillar", beamFrom: "none", beamHeight: 6, names: "held", dropRange: { enabled: false, distance: 30 } }, errors: { "fields.2.label": "1 to 40 characters" }, dirty: true, open: { attributes: "str", resources: "san", proficiencies: "archery" }, actors: [{ id: "a1", name: "Aria Vell", type: "character" }, { id: "a2", name: "Bram the Unbroken of the Ashen Vale", type: "character" }, { id: "a3", name: "Corin", type: "character" }, { id: "n1", name: "Young Drake", type: "npc" }], localize });
const body = Handlebars.compile(readFileSync(`${root}templates/progression-settings.hbs`, "utf8"))(context);
const tabs = readFileSync(`${root}src/ui/base/tab-state.mjs`, "utf8").replace(/export /g, "");

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [label, width, height] of [["", 1000, 760], ["-narrow", 760, 700]]) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;overflow:auto}</style></head>
<body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-progression-settings", title: "Player Sheet settings", body, width, height })}
<script>${tabs}const m=createTabMemory();const r=document.querySelector('.application');applyTabs(r,m,'k');window.selectTab=(t)=>{m.set('k','ps',t);applyTabs(r,m,'k');};</script></body></html>`;
  const file = `${root}design/previews/settings${label}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(600);
  for (const section of SECTIONS) {
    await page.evaluate((t) => window.selectTab(t), section);
    await page.screenshot({ path: `${root}design/previews/settings-${section}${label}.png` });
    const problems = await lintLayout(page, ".window-content");
    failures += problems.length;
    console.log(`${section}${label || " (default)"}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const p of problems) console.log(`   - ${p}`);
  }
  await page.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
