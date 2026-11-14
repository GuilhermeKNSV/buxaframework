// Preview + layout check of the New item / New effect window (board 23) with Foundry's CSS.
// Usage: node tools/preview-new-document.mjs → design/previews/new-*.png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { RARITIES } from "../src/core/rarity.mjs";
import { ITEM_KINDS, EFFECT_STARTS } from "../src/core/creation/new-document.mjs";
import { startParts } from "../src/ui/apps/new-document.mjs";
import { icon } from "./effect-fixtures.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const F = (key, d) => L(key).replace(/\{(\w+)\}/g, (_, k) => d[k]);
Handlebars.registerHelper("localize", L);
Handlebars.registerHelper("not", (v) => !v);
const tpl = Handlebars.compile(readFileSync(`${root}templates/new-document.hbs`, "utf8"));
const o = { L, F, resource: () => "Health", attribute: () => "Strength", field: (f) => L(`BUXA.Fx.Field.${f}`) };
const common = (rarity) => ({
  color: `var(--bxf-rarity-${rarity})`, nameColor: `var(--bxf-rarity-${rarity}-name)`, rarityText: F("BUXA.New.RarityIs", { rarity: L(`BUXA.Rarity.${rarity}`) }),
  rarities: RARITIES.map((id) => ({ id, label: L(`BUXA.Rarity.${id}`), color: `var(--bxf-rarity-${id === "secret" ? "secret-edge" : id})`, on: id === rarity }))
});
const item = { item: true, ...common("epic"), img: icon("svg/sword.svg"), name: "Stormcaller of the Seven Sleeping Kings", placeholder: "Name the item",
  kinds: ITEM_KINDS.map((k) => ({ id: k.id, icon: k.icon, label: L(`BUXA.New.Kinds.${k.id}`), on: k.id === "weapon" })), magic: false,
  say: F("BUXA.New.Say", { rarity: "Epic", kind: "Weapon" }), where: "In: Weapons", primary: L("BUXA.New.CreateConfigure") };
const effect = { item: false, ...common("rare"), img: icon("svg/fire.svg"), name: "", placeholder: "Name the effect",
  starts: EFFECT_STARTS.map((id) => ({ id, label: L(`BUXA.New.Start.${id}`), parts: startParts(id, o), on: id === "dot" })),
  natures: ["helpful", "harmful"].map((id) => ({ id, label: L(`BUXA.Fx.NatureIs.${id}`), on: id === "harmful" })), where: "Not in a folder", primary: L("BUXA.New.CreateEdit") };

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
const actor = { actor: true, color: "var(--bxf-rarity-rare)", nameColor: "var(--bxf-text-strong)", img: icon("svg/mystery-man.svg"), name: "Bandit Captain of the Crimson Road", placeholder: L("BUXA.New.ActorPlaceholder"),
  presets: [["player", true], ["npc", false], ["boss", false], ["mob", false]].map(([id]) => ({ id, label: L(`BUXA.New.Preset.${id}`), hint: L(`BUXA.New.PresetHint.${id}`), on: id === "npcQuick" }))
    .concat([{ id: "type:vehicle", label: "Vehicle", hint: "", on: false }, { id: "type:group", label: "Group", hint: "", on: false }]),
  where: "In: Bandits", primary: L("BUXA.New.CreateOpen") };
for (const [name, n, w, h] of [["new-actor", actor, 560, 330], ["new-actor-narrow", actor, 420, 400], ["new-item", item, 560, 470], ["new-effect", effect, 560, 560], ["new-effect-narrow", effect, 420, 660]]) {
  const file = `${root}design/previews/${name}.html`;
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b}</style></head><body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-new-window", title: n.actor ? "New actor" : n.item ? "New item" : "New effect", body: tpl({ n }), width: w, height: h })}</body></html>`);
  const p = await browser.newPage({ viewport: { width: w + 40, height: h + 40 } });
  await p.goto(pathToFileURL(file).href);
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${root}design/previews/${name}.png` });
  const problems = await lintLayout(p, ".window-content");
  failures += problems.length;
  console.log(`${name}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const x of problems) console.log(`   - ${x}`);
  await p.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
