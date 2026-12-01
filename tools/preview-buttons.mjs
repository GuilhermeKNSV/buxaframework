// Board 105: map buttons — the Button settings in the Zones panel and the buttons drawn on the map (marker, label,
// outline, hover glow), from the real modules with a fake Foundry. → design/previews/buttons[-narrow].png
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { createZonesPanel } from "../src/ui/scene/zones-panel.mjs";
import { setupButtons } from "../src/ui/scene/buttons-setup.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (k) => k.split(".").reduce((o, x) => o?.[x], en) ?? k;
const F = (k, d) => String(L(k)).replace(/\{(\w+)\}/g, (_m, x) => d[x]);
const MAP = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/ui/backgrounds/setup.webp").href;
const CHEST = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/chest.svg").href;
const BOOK = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/book.svg").href;

const rect = (x, y, w, h) => ({ bounds: { x, y, width: w, height: h }, polygons: [{ points: [x, y, x + w, y, x + w, y + h, x, y + h] }], polygonTree: { testPoint: () => false } });
const region = (id, name, button, geo) => ({ id, name, kind: "button", ...geo, _source: { flags: { buxaframework: { area: { schemaVersion: 1, kind: "button" }, button: { schemaVersion: 1, ...button } } } } });
const regions = [
  region("b1", "Old chest", { does: "storage", storage: { item: "Item.bag", record: "r1" }, looks: "marker", text: "Old chest", sub: "Smells of salt", icon: CHEST, shows: "near", near: 15 }, rect(640, 300, 120, 90)),
  region("b2", "Town notices", { does: "board", target: "j1", looks: "label", text: "Town notices" }, rect(900, 180, 140, 110)),
  region("b3", "Loose brick", { does: "picture", target: "maps/x.webp", looks: "outline" }, rect(860, 420, 90, 70)),
  region("b4", "Secret lever", { does: "journal", target: "j2", looks: "spot", use: "gm" }, rect(470, 430, 100, 80))
];
let panelHtml = "";
let mapHtml = "";
const sink = (set) => ({ className: "", style: { setProperty() {} }, addEventListener() {}, remove() {}, set innerHTML(v) { set(v); } });
const env = {
  game: { i18n: { localize: L, format: F }, user: { isGM: true, id: "gm" }, items: [{ uuid: "Item.bag", name: "Sea chest", _source: { flags: {} } }], journal: [{ id: "j1", name: "Town notices", _source: { flags: {} } }] },
  Hooks: { on() {} }, fromUuidSync: (u) => (u === "Item.bag" ? { name: "Sea chest" } : null),
  document: { createElement: () => sink((v) => { mapHtml = v; }), body: { append() {} }, addEventListener() {}, getElementById: () => null, querySelector: () => null },
  canvas: { ready: true, scene: { id: "s", regions, tokens: [], grid: { size: 100, distance: 5 } }, clientCoordinatesFromCanvas: (p) => p, canvasCoordinatesFromClient: (p) => p }
};
const registry = { get: (k) => (k === "lootRules" ? { lootDistance: 5 } : null) };
const btn = setupButtons({ env, gateway: null, registry, loot: null, bagWindows: null, myActor: () => null, openJournal() {}, kindOf: (r) => r.kind, zonesOpen: () => false });
btn.draw();
const mapOnly = mapHtml;
// Hover glow on the chest: draw again with the mouse over it.
const zpEnv = { ...env, document: { createElement: () => sink((v) => { panelHtml = v; }), body: { append() {} }, getElementById: () => null, querySelector: () => null }, ui: { controls: { tool: { name: "select" } } } };
const zp = createZonesPanel({ env: zpEnv, gateway: null, L, F, kindOf: (r) => r.kind, flagsOf: (r) => r._source.flags.buxaframework, stage: () => null, buttons: () => btn, next: { get: () => "button", set() {} } });
zp.open();
zp.pick("b1");

const browser = await chromium.launch();
let bad = 0;
for (const [label, w] of [["", 1280], ["-narrow", 820]]) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;width:${w}px;height:760px;background:url(${MAP}) center/cover}</style></head><body class="${BODY_CLASSES}">
<div class="bxf bxf-mapbtns" style="--btn:#ff9f5a">${mapOnly.replace('class="is-lit"', 'class="is-lit"')}</div>
<div class="bxf bxf-zonesui">${panelHtml.replace("left:8px", "left:56px")}</div></body></html>`;
  writeFileSync(`${root}design/previews/buttons${label}.html`, html);
  const page = await browser.newPage({ viewport: { width: w, height: 760 } });
  await page.goto(pathToFileURL(`${root}design/previews/buttons${label}.html`).href);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${root}design/previews/buttons${label}.png` });
  const p = await lintLayout(page, ".bxf-zp");
  console.log(`buttons${label}: ${p.length ? p.join("; ") : "ok"}`);
  bad += p.length;
  await page.close();
}
await browser.close();
if (bad) process.exit(1);
console.log("Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
void BOOK;
