// Board 96 A: the Journal codex (Writing, Image, new-journal types) with Foundry's CSS, at two widths.
// → design/previews/codex-<view>[-narrow].png (exit 1 on layout problems)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { codexTree, flatRows, JOURNAL_TYPES } from "../src/core/journal/journal.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (k) => k.split(".").reduce((o, x) => o?.[x], en) ?? k;
Handlebars.registerHelper("localize", L);
Handlebars.registerHelper("eq", (a, b) => a === b);
const IMG = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/ui/backgrounds/setup.webp").href;
const tpl = Handlebars.compile(readFileSync(`${root}templates/journal/codex.hbs`, "utf8"));

const folders = [{ id: "f1", name: "The Shattered Coast", parent: null }, { id: "f2", name: "Events", parent: null }];
const entries = [
  { id: "a", name: "Port Varren", folder: "f1", type: "writing" }, { id: "b", name: "The Salt Guild and Its Many Long Named Ledgers", folder: "f1", type: "writing" },
  { id: "c", name: "Faces of Varren", folder: "f1", type: "image" }, { id: "d", name: "Coast Map", folder: "f1", type: "map" }, { id: "e", name: "The Iron Cup", folder: "f2", type: "tournament" }
];
const rows = (on) => flatRows(codexTree(folders, entries)).map((r) => ({ ...r, on: r.id === on, typeLabel: r.kind === "entry" ? L(`BUXA.Jr.Type.${r.type}`) : "", pad: r.depth * 14 }));
const base = { query: "", canCreate: true, types: JOURNAL_TYPES.map((t) => ({ type: t, label: L(`BUXA.Jr.Type.${t}`), hint: L(`BUXA.Jr.TypeHint.${t}`) })), links: [{ id: "a", name: "Port Varren" }, { id: "d", name: "Coast Map" }], shownTo: L("BUXA.Jr.ShownAll") };
const views = {
  writing: { ...base, rows: rows("b"), entry: { id: "b", name: "The Salt Guild", type: "writing", typeLabel: "Writing", canEdit: false, writing: true,
    html: `<h2>Who they are</h2><p>The guild runs every pier in <a class="content-link">Port Varren</a>. Its master, <a class="content-link">Odda Kreel</a>, answers only to the champion of the <a class="content-link">Iron Cup</a>.</p><section class="secret"><p>GM only — Odda is the Masked One.</p></section><p>Members wear a white knot.</p>` } },
  image: { ...base, rows: rows("c"), entry: { id: "c", name: "Faces of Varren", type: "image", typeLabel: "Image", canEdit: true, image: true,
    images: [{ id: "1", src: IMG, caption: "Odda Kreel", hidden: false, canEdit: true }, { id: "2", src: IMG, caption: "Harbour at dusk", hidden: false, canEdit: true }, { id: "3", src: IMG, caption: "The Masked One", hidden: true, canEdit: true }] } },
  types: { ...base, rows: rows(null), adding: true, entry: null, links: [] }
};

const browser = await chromium.launch();
let bad = 0;
for (const [name, ctx] of Object.entries(views)) {
  for (const [label, w, h] of [["", 1100, 680], ["-narrow", 760, 620]]) {
    const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}</head><body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-codex", title: "Codex", body: tpl(ctx), width: w, height: h })}</body></html>`;
    const file = `${root}design/previews/codex-${name}${label}.html`;
    writeFileSync(file, html);
    const page = await browser.newPage({ viewport: { width: w + 40, height: h + 40 } });
    await page.goto(pathToFileURL(file).href);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${root}design/previews/codex-${name}${label}.png` });
    const problems = await lintLayout(page, ".bxf-cx");
    console.log(`codex-${name}${label}: ${problems.length ? problems.join("; ") : "ok"}`);
    bad += problems.length;
    await page.close();
  }
}
await browser.close();
process.exit(bad ? 1 : 0);
