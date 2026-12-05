// Browser preview (NOT Foundry) of the token card (board 72 A): HP open with −12 typed, Mana open, Set mode, several
// tokens, no resources. Real template + Foundry CSS over a mock scene, at a wide and a small window.
// Usage: node tools/preview-token-menu.mjs → design/previews/token-menu(-small).png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { buildTokenCard } from "../src/ui/hud/token-menu-context.mjs";
import { createTokenPanels } from "../src/ui/hud/token-menu-panels.mjs";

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
// Part 2: the options and their panels, with a sample token (Bleed ×3, Blessed, Burning; three pins).
const fxList = [
  { id: "a", instance: { name: "Burning", img: icon("icons/svg/fire.svg"), rarity: "epic", stacks: 1, effect: { mode: "timed", nature: "harmful" }, remaining: 2 } },
  { id: "b", instance: { name: "Bleed", img: icon("icons/svg/blood.svg"), rarity: "rare", template: "Item.bleed", stacks: 3, effect: { kind: "stack", counter: { max: 5 }, nature: "harmful" }, remaining: 2 } },
  { id: "c", instance: { name: "Blessed by the Dawn Choir", img: icon("icons/svg/regen.svg"), rarity: "uncommon", stacks: 1, effect: { mode: "passive", nature: "helpful" }, remaining: null } }
];
const pinItems = new Map([["p1", ["Fire Bolt", "icons/svg/fire.svg"]], ["p2", ["Healing Word of the Old Faith", "icons/svg/heal.svg"]], ["p3", ["Shield", "icons/svg/shield.svg"]]].map(([id, [name, img]]) => [id, { id, name, img: icon(img), _source: { flags: {} } }]));
const sampleToken = { actor: { isOwner: true, items: { get: (id) => pinItems.get(id) } }, document: { inCombat: false, hidden: false, elevation: 10 }, isTargeted: false };
const panels = createTokenPanels({ env: { game: { user: { isGM: true }, i18n: { localize, format } }, foundry: { utils: { escapeHTML: (x) => String(x) } }, canvas: { scene: { grid: { units: "ft" } } } },
  moduleId: "buxaframework", effectRuntime: { list: () => fxList }, gms: { pinsOf: () => ["p1", "p2", "p3"] }, toolbox: {}, itemUse: {}, openLooks: () => {} });
const sideOf = (id) => `<div class="bxf bxf-tm-side" style="position:relative;z-index:auto">${panels.html(id, [sampleToken])}</div>`;
const o = (x) => ({ L: localize, F: format, isGM: true, canHud: true, mode: "damage", steps: [10, 5, 1], ...x });
const withChips = (panel) => buildTokenCard([aria], { L: localize, F: format, isGM: true, canHud: true, mode: "damage", steps: [10, 5, 1], chips: panels.chips([sampleToken], panel) });
const cards = [
  ["Options: GM open", withChips("gm"), sideOf("gm")],
  ["Options: Effects open", withChips("effects"), sideOf("effects")],
  ["Options: Pins open", withChips("pins"), sideOf("pins")],
  ["HP open, −12 typed", buildTokenCard([aria], o({ typed: "−12" }))],
  ["Mana open, Set mode", buildTokenCard([aria], o({ open: "mana", mode: "set" }))],
  ["3 bears selected", buildTokenCard([bear(12), bear(34), bear(25)], o({}))],
  ["Downed boss (GM): Kill", buildTokenCard([{ name: "Young Drake", sub: "NPC", color: "var(--bxf-rarity-legendary-name)", resources: [{ id: "hp", label: "Health", color: "#d9534f", value: 0, max: 136, hp: true }] }], o({ kill: { kind: "kill", icon: "skull", label: localize("BUXA.Kill.kill") }, chips: panels.chips([sampleToken], null) }))],
  ["Killed: Loot", buildTokenCard([{ name: "Young Drake", sub: "NPC", color: "var(--bxf-rarity-legendary-name)", resources: [{ id: "hp", label: "Health", color: "#d9534f", value: 0, max: 136, hp: true }] }], o({ kill: { kind: "loot", icon: "sack", label: localize("BUXA.Kill.loot") } }))],
  // Board 110 A: an NPC's actions on the card; the second one with a bonus being typed.
  ["Bandit: actions", { ...buildTokenCard([bear(11)], o({ chips: panels.chips([sampleToken], null) })), name: "Bandit", acts: { label: "Actions", rows: [
    { id: "a1", name: "Shoot arrow", dice: "1d20+3 · 1d6+1" }, { id: "a2", name: "Scimitar", dice: "1d20+3 · 1d6+1" }, { id: "a3", name: "Dirty trick of the Old Road Gang", dice: "1d20+5" }] } }],
  ["Bandit: bonus typed", { ...buildTokenCard([bear(11)], o({})), name: "Bandit", acts: { label: "Actions", rows: [
    { id: "a1", name: "Shoot arrow", dice: "1d20+3 · 1d6+1", bonus: true }, { id: "a2", name: "Scimitar", dice: "1d20+3 · 1d6+1" }] } }],
  ["No resources", buildTokenCard([{ name: "Old Door", sub: "NPC", color: "var(--bxf-text-strong)", resources: [] }], o({}))]
];

let failures = 0;
mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
for (const [suffix, width] of [["", 1800], ["-small", 1200]]) {
  const cols = suffix ? 2 : 3;
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}
<style>body{margin:0;padding:20px;background:#8a8d90;background-image:linear-gradient(rgba(0,0,0,.2) 1px,transparent 1px),linear-gradient(90deg,rgba(0,0,0,.2) 1px,transparent 1px);background-size:100px 100px;display:grid;grid-template-columns:repeat(${cols},560px);gap:22px;align-items:start}
.cap{font:600 12px sans-serif;color:#111;margin-bottom:6px}.bxf.bxf-tm{position:relative;z-index:auto}</style></head>
<body class="${BODY_CLASSES}">${cards.map(([c, v, side]) => `<div><div class="cap">${c}</div><div style="display:flex;gap:8px;align-items:flex-start"><div class="bxf bxf-tm">${tpl(v)}</div>${side ?? ""}</div></div>`).join("")}</body></html>`;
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
