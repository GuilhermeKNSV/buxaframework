// Browser preview (NOT Foundry) of the DNA settings window (ADR 0017 phase 3), with Foundry's CSS, at two widths.
// Usage: node tools/preview-dna-settings.mjs → design/previews/dna-settings(-narrow).png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { buildDnaSettingsView } from "../src/ui/dna/dna-settings-view.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const F = (key, d) => L(key).replace(/\{(\w+)\}/g, (_, k) => d[k]);
Handlebars.registerHelper("localize", L);
const icon = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;
const cfg = { general: { dnaTab: "everyone" }, fields: [{ id: "name", label: "Name" }, { id: "race", label: "Race", type: "dna", switch: "player" }, { id: "class", label: "Class", type: "dna", switch: "gm" }, { id: "subrace", label: "Subrace", type: "dna", switch: "effect" }] };
const own = (id, name, img, rarity, fields, origin) => ({ id, name, img: icon(img), rules: { kind: "dna", rarity, dna: { fields } }, origin });
const owned = [own("h", "Human", "environment/people/commoner.webp", "common", ["race"], "Item.h"), own("w", "Werewolf", "creatures/mammals/humanoid-wolf-dog-blue.webp", "epic", ["race", "subrace"], "Item.w"),
  own("v", "Vampire of the Crimson Court", "creatures/abilities/fang-tooth-blood-red.webp", "legendary", ["race", "subrace"], "Item.v"), own("s", "Swordsman", "environment/people/infantry.webp", "uncommon", ["class"], "Item.s")];
const flag = { schemaVersion: 1, active: { race: "w", class: "s" }, rights: { race: "gm" }, sources: { h: [{ id: "g", kind: "gm" }], w: [{ id: "t", kind: "timed", left: 3, field: "race", fallback: "h" }], v: [{ id: "ring:g", kind: "item" }], s: [{ id: "p", kind: "permanent" }] } };
const world = [{ uuid: "Item.d", name: "Dragonkin", rarity: "divine" }, { uuid: "Item.m", name: "Mage", rarity: "rare" }];
const s = buildDnaSettingsView({ cfg, owned, flag, world, L, F });
const body = Handlebars.compile(readFileSync(`${root}templates/dna/settings.hbs`, "utf8"))({ s });

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [label, width, height] of [["", 620, 640], ["-narrow", 420, 720]]) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b}</style></head>
<body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-dna-settings", title: "DNA · Aria Vel", body, width, height })}</body></html>`;
  const file = `${root}design/previews/dna-settings${label}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${root}design/previews/dna-settings${label}.png` });
  const problems = await lintLayout(page, ".window-content");
  for (const p of problems) console.log(`dna-settings${label}: ${p}`);
  failures += problems.length;
  await page.close();
}
await browser.close();
console.log(failures ? `${failures} layout problem(s).` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
