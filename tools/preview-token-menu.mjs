// Browser preview (NOT Foundry) of the token card (board 72 A): HP open with −12 typed, Mana open, Set mode, several
// tokens, no resources. Real template + Foundry CSS over a mock scene, at a wide and a small window.
// Usage: node tools/preview-token-menu.mjs → design/previews/token-menu(-small).png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { buildTokenCard } from "../src/ui/hud/token-menu-context.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pub = "D:/Foundry/Foundry Virtual Tabletop/resources/app/public/";
const icon = (p) => pathToFileURL(pub + p).href;
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
Handlebars.registerHelper("localize", localize);
const tpl = Handlebars.compile(readFileSync(`${root}templates/hud/token-menu.hbs`, "utf8"));

const res = (hp, mana, stam) => [
  { id: "hp", label: "Health", color: "#d9534f", icon: icon("icons/svg/heal.svg"), value: hp, max: 52, temp: 5, hp: true },
  { id: "mana", label: "Mana", color: "#4a7dd8", icon: icon("icons/svg/aura.svg"), value: mana, max: 30 },
  { id: "stam", label: "Stamina of the Long Road", color: "#5fd08a", value: stam, max: 12 }
];
const aria = { name: "Aria Vell", sub: "Level 5", color: "var(--bxf-text-strong)", resources: res(34, 18, 9) };
const bear = (hp) => ({ name: "Brown Bear", sub: "NPC", color: "var(--bxf-text-strong)", resources: [{ id: "hp", label: "Health", color: "#d9534f", value: hp, max: 34, hp: true }] });
const o = (x) => ({ L: localize, F: format, isGM: true, canHud: true, mode: "damage", steps: [10, 5, 1], ...x });
const cards = [
  ["HP open, −12 typed", buildTokenCard([aria], o({ typed: "−12" }))],
  ["Mana open, Set mode", buildTokenCard([aria], o({ open: "mana", mode: "set" }))],
  ["3 bears selected", buildTokenCard([bear(12), bear(34), bear(25)], o({}))],
  ["No resources", buildTokenCard([{ name: "Old Door", sub: "NPC", color: "var(--bxf-text-strong)", resources: [] }], o({}))]
];

let failures = 0;
mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
for (const [suffix, width] of [["", 1300], ["-small", 720]]) {
  const cols = suffix ? 2 : 4;
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}
<style>body{margin:0;padding:20px;background:#8a8d90;background-image:linear-gradient(rgba(0,0,0,.2) 1px,transparent 1px),linear-gradient(90deg,rgba(0,0,0,.2) 1px,transparent 1px);background-size:100px 100px;display:grid;grid-template-columns:repeat(${cols},300px);gap:22px;align-items:start}
.cap{font:600 12px sans-serif;color:#111;margin-bottom:6px}.bxf.bxf-tm{position:relative;z-index:auto}</style></head>
<body class="${BODY_CLASSES}">${cards.map(([c, v]) => `<div><div class="cap">${c}</div><div class="bxf bxf-tm">${tpl(v)}</div></div>`).join("")}</body></html>`;
  const file = `${root}design/previews/token-menu${suffix}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width, height: 700 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${root}design/previews/token-menu${suffix}.png`, fullPage: true });
  const problems = await lintLayout(page, "body");
  for (const x of problems) console.log(`token-menu${suffix}: ${x}`);
  failures += problems.length;
  await page.close();
}
await browser.close();
console.log(failures ? `${failures} layout problem(s).` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
