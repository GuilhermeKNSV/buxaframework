// Preview + layout check of the document and batch editor (M11b, board 40 A): 5 actors on the Token section with the
// preview, and one item. Usage: node tools/preview-doc-editor.mjs → design/previews/doced-*.png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { FIELDS, SECTIONS } from "../src/core/editor/doc-edit.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
Handlebars.registerHelper("localize", localize);
Handlebars.registerHelper("eq", (a, b) => a === b);
const tpl = Handlebars.compile(readFileSync(`${root}templates/apps/doc-editor.hbs`, "utf8"));
const art = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/mystery-man.svg").href;
const label = (f, c) => (f.id === "rarity" ? localize(`BUXA.Rarity.${c}`) : f.id === "disposition" ? localize(`BUXA.Doc.Disposition.${c}`) : localize(`BUXA.Doc.Display.${c}`));
const view = (f, value, o = {}) => ({ id: f.id, kind: f.kind, label: localize(`BUXA.Doc.Field.${f.id}`), checked: !!o.checked, mixed: !!o.mixed, value: value ?? "", step: f.step ?? "any", on: value === true,
  choices: f.choices ? f.choices.map((c) => ({ value: String(c), label: label(f, c), on: String(value) === String(c) })) : null, select: f.id !== "disposition" && Boolean(f.choices) });
const A = (id) => FIELDS.Actor.find((f) => f.id === id);
const I = (id) => FIELDS.Item.find((f) => f.id === id);
const batch = {
  batch: true, multiple: 5, names: "Bandit, Bandit, Bandit, Bandit Captain of the Crimson Road…",
  sections: SECTIONS.Actor.map((s) => ({ id: s, label: localize(`BUXA.Doc.Section.${s}`), on: s === "token", count: { token: 2, light: 1 }[s] ?? "" })),
  fields: [view(A("tokenImg"), "", { mixed: true }), view(A("size"), 1, { checked: true }), view(A("scale"), "", { mixed: true }), view(A("disposition"), -1, { checked: true }), view(A("displayName"), 20), view(A("displayBars"), 40), view(A("lockRotation"), false)],
  preview: { img: art, size: 34, sight: 68, dim: 82, bright: 41 },
  summary: format("BUXA.Doc.Summary", { n: 3, docs: 5 }), apply: format("BUXA.Doc.ApplyMany", { n: 5 })
};
const single = {
  batch: false, sections: SECTIONS.Item.map((s) => ({ id: s, label: localize(`BUXA.Doc.Section.${s}`), on: true, count: 1 })),
  fields: [view(I("name"), "Stormcaller's Gauntlet of the Seven Sleeping Kings"), view(I("img"), "icons/equipment/hand/gauntlet-armored-blue.webp"), view(I("rarity"), "epic", { checked: true }), view(I("stackable"), false), view(I("stackMax"), 99), view(I("canEquip"), true)],
  preview: null, summary: format("BUXA.Doc.Summary", { n: 1, docs: 1 }), apply: localize("BUXA.Doc.Apply")
};
// Board 109 A: Quick edit of one actor has a Categories row (click to put it in or take it out).
const actorOne = {
  batch: false, sections: SECTIONS.Actor.map((s) => ({ id: s, label: localize(`BUXA.Doc.Section.${s}`), on: s === "actor", count: "" })),
  fields: [view(A("name"), "Bandit Captain"), view(A("img"), "icons/svg/mystery-man.svg")],
  cats: { changed: true, rows: [["undead", "Undead", "#9098a6", false], ["bandit", "Bandits of the Red Hollow", "#e07a7a", true], ["fire", "Fire", "#f2ca43", true], ["beast", "Beast", "#5fd08a", false]].map(([id, name, color, on]) => ({ id, name, color, on })) },
  preview: { img: art, size: 34, sight: 0, dim: 0, bright: 0 }, summary: format("BUXA.Doc.Summary", { n: 1, docs: 1 }), apply: localize("BUXA.Doc.Apply")
};

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [label2, width] of [["", 760], ["-narrow", 520]]) {
  const win = (id, title, ctx) => `<div id="${id}">${foundryWindow({ classes: "bxf bxf-doced-window", title, body: tpl(ctx), width, height: 0 }).replace(/height:0px;/, "height:auto;")}</div>`;
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;display:flex;flex-direction:column;gap:20px}</style></head>
<body class="${BODY_CLASSES}">${win("b", "Edit 5 actors", batch)}${win("s", "Edit Stormcaller's Gauntlet", single)}${win("a", "Edit Bandit Captain", actorOne)}</body></html>`;
  const file = `${root}design/previews/doced${label2}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: width + 60, height: 900 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${root}design/previews/doced${label2}.png`, fullPage: true });
  for (const sel of ["#b .window-content", "#s .window-content", "#a .window-content"]) {
    const problems = await lintLayout(page, sel);
    failures += problems.length;
    console.log(`${sel}${label2}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const p of problems) console.log(`   - ${p}`);
  }
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
