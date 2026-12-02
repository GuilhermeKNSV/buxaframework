// Board 105 (owner 2026-12-02: buttons are map objects): buttons drawn on the map (marker, label, outline, an unlocked
// one being placed) and the Button settings window, from the real modules with a fake Foundry.
// → design/previews/buttons[-narrow].png (exit 1 on layout problems)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { setupButtons } from "../src/ui/scene/buttons-setup.mjs";
import { readSceneButtons } from "../src/core/scene/buttons.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (k) => k.split(".").reduce((o, x) => o?.[x], en) ?? k;
const F = (k, d) => String(L(k)).replace(/\{(\w+)\}/g, (_m, x) => d[x]);
const MAP = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/ui/backgrounds/setup.webp").href;
const CHEST = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/chest.svg").href;

const flag = { schemaVersion: 1, list: [
  { id: "b1", name: "Old chest", x: 640, y: 300, w: 120, h: 90, locked: true, does: "storage", storage: { item: "Item.bag", record: "r1" }, looks: "marker", text: "Old chest", sub: "Smells of salt", icon: CHEST, shows: "near", near: 15 },
  { id: "b2", name: "Town notices", x: 900, y: 180, w: 140, h: 110, locked: true, does: "board", target: "j1", looks: "label" },
  { id: "b3", name: "Loose brick", x: 860, y: 430, w: 90, h: 70, locked: true, does: "picture", target: "maps/x.webp", looks: "outline" },
  { id: "b4", name: "Button 4", x: 470, y: 440, w: 110, h: 90, locked: false, does: "journal", looks: "spot" }
] };
let mapHtml = "";
const sink = () => ({ className: "", style: { setProperty() {} }, addEventListener() {}, remove() {}, set innerHTML(v) { mapHtml = v; } });
class Base { constructor(o) { this.options = o; } }
const env = {
  game: { i18n: { localize: L, format: F }, user: { isGM: true, id: "gm" }, users: { activeGM: null }, items: [{ uuid: "Item.bag", name: "Sea chest", _source: { flags: {} } }], journal: [] },
  Hooks: { on() {} }, fromUuidSync: (u) => (u === "Item.bag" ? { name: "Sea chest" } : null),
  foundry: { applications: { instances: new Map() } },
  document: { createElement: sink, body: { append() {} }, addEventListener() {}, getElementById: () => null },
  canvas: { ready: true, scene: { id: "s", regions: [], tokens: [], grid: { size: 100, distance: 5 }, _source: { flags: { buxaframework: { buttons: flag } } } }, clientCoordinatesFromCanvas: (p) => p, canvasCoordinatesFromClient: (p) => p }
};
const registry = { get: (k) => (k === "lootRules" ? { lootDistance: 5 } : null) };
const applications = { api: { HandlebarsApplicationMixin: (C) => C, ApplicationV2: Base } };
const api = setupButtons({ env, gateway: null, registry, loot: null, bagWindows: null, myActor: () => null, openJournal() {}, applications, BuxaAppMixin: (C) => C });
api.draw();
const settings = `<div class="bxf-btnwin">${api.body(readSceneButtons(flag)[0])}</div>`;

const browser = await chromium.launch();
let bad = 0;
for (const [label, w] of [["", 1280], ["-narrow", 900]]) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;width:${w}px;height:780px;background:url(${MAP}) center/cover}.bxf-button-settings{position:absolute;left:24px;top:20px}</style></head><body class="${BODY_CLASSES}">
<div class="bxf bxf-mapbtns" style="--btn:#ff9f5a">${mapHtml}</div>
${foundryWindow({ classes: "bxf bxf-button-settings", title: "Button settings · Old chest", body: settings, width: 340, height: 740 })}</body></html>`;
  writeFileSync(`${root}design/previews/buttons${label}.html`, html);
  const page = await browser.newPage({ viewport: { width: w, height: 780 } });
  await page.goto(pathToFileURL(`${root}design/previews/buttons${label}.html`).href);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${root}design/previews/buttons${label}.png` });
  const p = await lintLayout(page, ".bxf-btnwin");
  console.log(`buttons${label}: ${p.length ? p.join("; ") : "ok"}`);
  bad += p.length;
  await page.close();
}
await browser.close();
if (bad) process.exit(1);
console.log("Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
