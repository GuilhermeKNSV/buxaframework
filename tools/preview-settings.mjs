// Preview + layout check of the Player Sheet settings window with Foundry's real CSS loaded.
// Usage: node tools/preview-settings.mjs → design/previews/settings-<section>[-narrow].png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { defaultProgressionConfig, newProficiency, newResource } from "../src/core/progression/config.mjs";
import { prepareSettingsView, SECTIONS } from "../src/ui/apps/progression-settings-context.mjs";
import { formulaNames } from "../src/core/progression/calculated.mjs";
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
draft.proficiencies.entries = [{ ...newProficiency("archery", "Archery", "dex"), modSource: "formula", modFormula: "{a:dex} + {c:kie}" }, newProficiency("arcana", "Arcana", "")];
draft.rebirthTiers = draft.rebirthTiers.slice(0, 4);
// ADR 0018: a Buxa-only attribute and calculated values (one with a problem).
draft.attributes.push({ ...draft.attributes[5], id: "ki", label: "Ki", tag: "KI", ability: "none" });
draft.calculated = [
  { id: "kie", label: "Ki Efetivo", tag: "KIE", formula: "{a:ki} * ({a:int} / 100)", show: true },
  { id: "soco", label: "Dano do Soco", tag: "", formula: "{a:str} + ({c:kie} / 2)", show: false },
  { id: "mov", label: "Movimentação", tag: "MOV", formula: "30 + ({a:dex} * 10", show: true }
];
draft.resources[0] = { ...draft.resources[0], maxSource: "attribute", startMax: 10, maxAttr: { id: "con", per: 1, gain: 1 } };
draft.resources[1] = { ...draft.resources[1], maxSource: "formula", maxFormula: "10 + ({a:int} * 2)" };
draft.otherStats.initiative = { ...draft.otherStats.initiative, enabled: true, source: "formula", formula: "{a:dex} + {a:wis} - {a:str}" };
draft.otherStats.damageReduction = { ...draft.otherStats.damageReduction, enabled: true, source: "formula", formula: "{a:con} / 2" };
const fNames = formulaNames(draft);
const context = prepareSettingsView({ draft, inv: { mode: "complex", slots: 50, columns: 10, rows: 5, weight: { enabled: false, capacity: 100 } }, loot: { looting: true, lootDistance: 10, look: "pillar", beamFrom: "none", beamHeight: 6, names: "held", dropRange: { enabled: false, distance: 30 } }, errors: { "fields.2.label": "1 to 40 characters" }, dirty: true, open: { attributes: "str", resources: "hp", proficiencies: "archery" }, actors: [{ id: "a1", name: "Aria Vell", type: "character" }, { id: "a2", name: "Bram the Unbroken of the Ashen Vale", type: "character" }, { id: "a3", name: "Corin", type: "character" }, { id: "n1", name: "Young Drake", type: "npc" }], localize });
const body = Handlebars.compile(readFileSync(`${root}templates/progression-settings.hbs`, "utf8"))(context);
const fbox = readFileSync(`${root}src/core/formula/formula.mjs`, "utf8").replace(/^export /gm, "") + readFileSync(`${root}src/ui/base/formula-box.mjs`, "utf8").replace(/^import [^;]*;$/gm, "").replace(/^export /gm, "");
const tabs = readFileSync(`${root}src/ui/base/tab-state.mjs`, "utf8").replace(/export /g, "");

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [label, width, height] of [["", 1000, 760], ["-narrow", 760, 700]]) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;overflow:auto}</style></head>
<body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-progression-settings", title: "Player Sheet settings", body, width, height })}
<script>${tabs}const m=createTabMemory();const r=document.querySelector('.application');applyTabs(r,m,'k');window.selectTab=(t)=>{m.set('k','ps',t);applyTabs(r,m,'k');};</script>
<script>${fbox}
const V={'a:str':14,'a:dex':6,'a:int':20,'a:ki':40,'c:kie':8};enhanceFormulaBoxes(document.querySelector('.application'),{names:${JSON.stringify(fNames)},sample:{name:'Goku',resolve:(r)=>V[(r.kind+':'+r.id)]??0}});</script></body></html>`;
  const file = `${root}design/previews/settings${label}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
  page.on("pageerror", (e) => console.log("page error:", e.message));
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(600);
  for (const section of SECTIONS) {
    await page.evaluate((t) => window.selectTab(t), section);
    if (section === "calculated") {
      await page.click("[data-bxf-tab=calculated] .bxf-fbox__in");
      if (!label) {
        // Typing: End, × 2, then the name search "dex" + Enter.
        await page.keyboard.press("End");
        for (const k of ["*", "2", "+", "d", "e", "x", "Enter"]) await page.keyboard.press(k);
        const v = await page.evaluate(() => document.querySelector("[data-bxf-tab=calculated] [data-fbox] input[type=hidden]").value);
        const ok = v === "{a:ki} * ({a:int} / 100) * 2 + {a:dex}";
        console.log(`formula box typing: ${ok ? "ok" : `FAILED (${v})`}`);
        if (!ok) failures += 1;
      }
    }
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
