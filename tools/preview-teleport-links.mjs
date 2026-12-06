// Preview of board 115 B (owner 2026-12-05): a teleport zone's "Goes to" card in the Zones panel and the map-preview
// picker, drawn by the real code in a fake Foundry (happy-dom), shown with Foundry's CSS at two widths.
// → design/previews/teleport-links(-narrow).png
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Window } from "happy-dom";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { createZonesPanel } from "../src/ui/scene/zones-panel.mjs";
import { createTeleportLinks } from "../src/ui/scene/teleport-link.mjs";
import { kindOfRegion } from "../src/core/scene/areas.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pub = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/${p}`).href;
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const F = (key, d) => L(key).replace(/\{(\w+)\}/g, (_, k) => d[k]);
const M = "buxaframework";
const zone = (to, extra = {}) => ({ schemaVersion: 1, to, type: "ask", text: "", button: "", fade: false, ...extra });
const rect = (x, y, w, h) => [{ type: "rectangle", x, y, width: w, height: h }];

function region(scene, id, name, flags, shapes) {
  const r = { id, name, uuid: `Scene.${scene.id}.Region.${id}`, parent: scene, _source: { flags: { [M]: flags }, shapes }, bounds: { x: shapes[0].x, y: shapes[0].y, width: shapes[0].width, height: shapes[0].height } };
  return r;
}
function sceneOf(id, name, img, regions) {
  const s = { id, name, initialLevel: { background: { src: img } }, dimensions: { sceneX: 0, sceneY: 0, sceneWidth: 4000, sceneHeight: 3000 } };
  s.regions = regions.map(([rid, n, f, sh]) => region(s, rid, n, f, sh));
  s.regions.get = (k) => s.regions.find((r) => r.id === k);
  return s;
}
const village = sceneOf("A", "Village of Brightwater on the long river road", pub("ui/backgrounds/setup.webp"), [
  ["t", "Tavern stage", { area: { schemaVersion: 1, kind: "roleplay" } }, rect(200, 200, 600, 400)],
  ["n", "North gate", { zone: zone("Scene.C.Region.s") }, rect(1800, 100, 400, 200)],
  ["d", "Cellar door", { zone: zone("Scene.B.Region.u", { type: "button", button: "Go down the stairs", fade: true }) }, rect(900, 1600, 300, 300)],
  ["w", "Well", { area: { schemaVersion: 1, kind: "teleport" } }, rect(2500, 1800, 300, 300)]
]);
const crypt = sceneOf("B", "Crypt", pub("ui/backgrounds/setup-scifi.webp"), [
  ["u", "Stairs up", { zone: zone("Scene.A.Region.d") }, rect(400, 1800, 600, 400)],
  ["a", "Altar of the forgotten saint", { zone: zone("Scene.C.Region.c") }, rect(1800, 300, 800, 500)],
  ["p", "Pit", { area: { schemaVersion: 1, kind: "teleport" } }, rect(3200, 2200, 300, 300)]
]);
const forest = sceneOf("C", "Forest road", pub("ui/anvil-bg.png"), [
  ["s", "South path", { zone: zone("Scene.A.Region.n") }, rect(1600, 2600, 800, 300)],
  ["c", "Chapel", { zone: zone("Scene.B.Region.a") }, rect(300, 300, 500, 400)]
]);
const mine = sceneOf("D", "Mine", pub("ui/denim075.png"), []);
const scenes = [village, crypt, forest, mine];
const all = scenes.flatMap((s) => s.regions);

const win = new Window({ url: "http://localhost/" });
const document = win.document;
const env = {
  document, localStorage: { getItem: () => null, setItem() {} },
  game: { scenes },
  canvas: { scene: village, regions: null, clientCoordinatesFromCanvas: ({ x, y }) => ({ x: 360 + x / 6, y: 40 + y / 6 }) },
  ui: { controls: { tool: { name: "rectangle" }, element: { getBoundingClientRect: () => ({ right: 52 }) } } },
  foundry: { utils: { fromUuidSync: (u) => all.find((r) => r.uuid === u) ?? null } }
};
const links = createTeleportLinks({ env, gateway: {}, L, F, notify() {} });
const flagsOf = (r) => r._source.flags[M] ?? {};
const panel = createZonesPanel({ env, gateway: {}, L, F, kindOf: (r) => kindOfRegion(flagsOf(r)), flagsOf, stage: () => null, links, next: { get: () => "teleport", set() {} } });

function snap(pickedId, pickerFor, query = "") {
  panel.open();
  if (pickedId) panel.pick(pickedId);
  let html = document.querySelector(".bxf-zonesui").outerHTML;
  if (pickerFor) {
    links.openPicker(village.regions.get(pickerFor));
    const box = document.querySelector(".bxf-tpl");
    if (query) { const s = box.querySelector("[data-tpl-search]"); s.value = query; s.dispatchEvent(new win.Event("input", { bubbles: true })); }
    html += box.outerHTML;
    links.closePicker();
  }
  panel.close();
  return html;
}

const shots = [
  ["linked", snap("d", null)],
  ["empty", snap("w", null)],
  ["picker", snap("w", "w")],
  ["picker-search", snap("d", "d", "alt")]
];
const page = (body) => `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;background:#2a2f26 url('${pub("ui/backgrounds/setup.webp")}') center/cover;height:100vh;overflow:hidden}</style></head><body class="${BODY_CLASSES}">${body}</body></html>`;

const b = await chromium.launch();
let failed = false;
for (const [w, h, suffix] of [[1600, 900, ""], [760, 900, "-narrow"]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  for (const [name, body] of shots) {
    const file = `${root}design/previews/teleport-links-${name}${suffix}.html`;
    writeFileSync(file, page(body));
    await p.goto(pathToFileURL(file).href);
    await p.waitForTimeout(1200);
    await p.screenshot({ path: file.replace(/\.html$/, ".png") });
    const problems = [...await lintLayout(p, ".bxf-zp"), ...(name.startsWith("picker") ? await lintLayout(p, ".bxf-tpl") : [])];
    if (problems.length) { failed = true; console.log(`${name}${suffix}:\n  ${problems.join("\n  ")}`); }
  }
  await p.close();
}
await b.close();
console.log(failed ? "Layout problems found." : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exitCode = failed ? 1 : 0;
