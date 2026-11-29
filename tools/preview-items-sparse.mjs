// Browser preview (NOT Foundry) of the item sheet for items with little on them (owner 2026-11-22: "one text field,
// one bonus, one die… should look intentional"). Each case next to a rich item, at the default width and a narrow one.
// Usage: node tools/preview-items-sparse.mjs → design/previews/items-sparse.png (+ -narrow). Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { prepareItemSheetContext } from "../src/ui/sheets/item-sheet-context.mjs";
import { SAMPLES, sampleRules } from "../src/services/dev-samples.mjs";
import { defaultItemRules } from "../src/core/items/rules.mjs";
import { defaultEffect } from "../src/core/effects/template.mjs";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { setGives } from "../src/ui/base/gives.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";
import { readGiveIcons } from "../src/core/gives/catalog.mjs";

setGives(() => ({ cfg: defaultProgressionConfig(), icons: readGiveIcons(null), L: (k) => k.split(".").pop() }));
const PUBLIC_ICONS = (h) => h.replace(/src="icons\//g, 'src="file:///D:/Foundry/Foundry%20Virtual%20Tabletop/resources/app/public/icons/');
const root = fileURLToPath(new URL("..", import.meta.url));
const foundryPublic = "D:/Foundry/Foundry Virtual Tabletop/resources/app/public/";
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
Handlebars.registerHelper("localize", localize);
Handlebars.registerHelper("or", (...a) => a.slice(0, -1).some(Boolean));
Handlebars.registerHelper("eq", (a, b) => a === b);
Handlebars.registerPartial("bxf-rich", readFileSync(`${root}templates/rich-text.hbs`, "utf8"));
const template = Handlebars.compile(readFileSync(`${root}templates/item-sheet.hbs`, "utf8"));
const icon = (p) => pathToFileURL(foundryPublic + p).href;
const labels = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };
const fxInfo = (uuid) => ({
  "Item.keen": { name: "Keen Senses", img: icon("icons/svg/eye.svg"), rarity: "rare", effect: { ...defaultEffect(), mode: "passive", modifiers: [{ target: { kind: "attribute", key: "wis", field: "value" }, mode: "flat", value: 2 }] } }
})[uuid] ?? null;

const base = (o) => ({ ...defaultItemRules(), ...o });
const inc = (key, value, extra = {}) => ({ id: `i${key}`, target: { kind: "attribute", key, field: extra.field ?? "value" }, mode: "flat", value, activation: "equipped", discovery: "revealed" });
const die = (label, count, faces, bonus = 0) => ({ id: "d1", name: label, label, mode: "fixed", count, faces, modifier: { kind: "none" }, bonus, rollMode: "normal" });
const crown = SAMPLES.find((s) => s.name === "Crown of Ash");
const CASES = [
  ["Nothing", "icons/commodities/stone/geode-raw-white.webp", base({ rarity: "common" })],
  ["Flavor only", "icons/sundries/books/book-red-exclamation.webp", base({ rarity: "uncommon", typeLabel: "Letter", flavor: "Sealed with black wax. The crest has been scratched off." })],
  ["Short text", "icons/sundries/scrolls/scroll-bound-black-tan.webp", base({ rarity: "common", typeLabel: "Note", description: { mode: "standard", text: "Meet me at the old mill.", pieces: [] } })],
  ["Long text", "icons/sundries/documents/document-sealed-signatures-red.webp", base({ rarity: "rare", typeLabel: "Contract", description: { mode: "standard", text: "The bearer of this contract is owed one favour by the Ashen Court, to be named at a time of the bearer's choosing. The favour may not be refused, but it may be delayed until the next new moon. Breaking the seal before that time voids the agreement and marks the bearer as an oathbreaker in every hall of the Court.", pieces: [] } })],
  ["One bonus", "icons/equipment/finger/ring-band-gold.webp", base({ rarity: "uncommon", typeLabel: "Ring", increases: [inc("str", 2)] })],
  ["One die", "icons/weapons/daggers/dagger-straight-blue.webp", base({ rarity: "common", typeLabel: "Dagger", dice: [die("Piercing Damage", 1, 4)] })],
  ["One resource", "icons/consumables/potions/bottle-round-corked-red.webp", base({ rarity: "common", typeLabel: "Potion", onUse: [{ id: "u1", resource: "hp", amount: "+2d4" }] })],
  ["One effect", "icons/equipment/neck/amulet-round-blue.webp", base({ rarity: "rare", typeLabel: "Amulet", attached: [{ id: "1", uuid: "Item.keen", when: "equipped", target: "self" }] })],
  ["One ★ line", "icons/equipment/waist/belt-buckle-gold.webp", base({ rarity: "rare", typeLabel: "Belt", effects: [{ id: "e", text: "You can't be knocked prone.", discovery: "revealed" }] })],
  ["Two small", "icons/equipment/feet/boots-leather-brown.webp", base({ rarity: "uncommon", typeLabel: "Boots", increases: [inc("dex", 1)], effects: [{ id: "e", text: "Your steps make no sound.", discovery: "revealed" }] })],
  ["Bonus + text", "icons/equipment/head/hat-belted-grey.webp", base({ rarity: "uncommon", typeLabel: "Hat", increases: [inc("cha", 1)], description: { mode: "standard", text: "A little too big. Smells of pipe smoke.", pieces: [] } })],
  // Owner 2026-11-24 (board 80 in Foundry): a weapon nobody holds, dnd5e names in Portuguese, worn in the weapon slot.
  ["No owner (bow)", "icons/weapons/bows/longbow-recurve-brown.webp", base({ rarity: "common", typeLabel: "Arma simples", dice: [{ ...die("Perfurante", 1, 6), modifier: { kind: "attribute", key: "dex" } }],
    description: { mode: "standard", text: "Arco curto de madeira e corda.", pieces: [] } }), { actor: null, native: { type: "weapon", subtype: "simpleR" } }],
  // ADR 0017: a DNA's card (badge, the fields it fits, what it gives while active).
  ["DNA", "icons/creatures/mammals/humanoid-wolf-dog-blue.webp", base({ rarity: "epic", typeLabel: "Race", kind: "dna", dna: { fields: ["race", "subrace"] }, increases: [inc("con", 2)], effects: [{ id: "e", text: "Heals 2 HP at the start of each turn.", discovery: "revealed" }] })],
  // Owner 2026-11-28: written formatting (bullets, gap, divider, bold, italic).
  ["Formatted text", "icons/sundries/books/book-red-exclamation.webp", base({ rarity: "legendary", typeLabel: "Race", description: { mode: "standard", text: "* Para um Saiyajin, cada batalha é uma oportunidade de **crescimento**.\n\n* Embora muitos os considerem *impulsivos*, poucos negam sua capacidade de evolução.\n---\nQuando pressionados ao extremo, despertam forças adormecidas.", pieces: [] } })],
  // Board 88: the five power styles.
  ["Power styles", "icons/creatures/mammals/humanoid-wolf-dog-blue.webp", base({ rarity: "rare", typeLabel: "Race", effects: [
    { id: "a", text: "Line, as before.", discovery: "revealed" },
    { id: "b", text: "Immune to human racism", discovery: "revealed", style: { form: "marker", color: "#e0a94a" } },
    { id: "c", text: "Easy to evolve into another race", discovery: "revealed", style: { form: "box", color: "#58b368" } },
    { id: "d", text: "Born anywhere, learns anything", discovery: "revealed", style: { form: "banner", title: "Trait", color: "#b07ae0" } },
    { id: "e", text: "Awakens in battle", discovery: "revealed", style: { form: "glow", color: "#e05a5a" } }],
    decorations: [{ id: "t", kind: "text", place: "beforeDescription", text: "# Humans\n* Born anywhere\n* Learn {c:#e0a94a}anything{/}", color: "neutral" }] })],
  ["Rich (good)", crown.img.replace(/^.*?icons\//, "icons/"), sampleRules(crown)]
];

function card(name, img, rules, width, over = {}) {
  const context = prepareItemSheetContext({
    effectInfo: fxInfo, skillInfo: () => null, attributeLabel: (k) => labels[k] ?? k, resourceLabel: (id) => (id === "hp" ? "Health" : id),
    item: { name, img: pathToFileURL(foundryPublic + img).href, typeName: "Loot", weight: 1, grantedBy: null, flagRules: rules, usageFlag: null, owned: true, actor: { abilities: { str: { value: 16, mod: 3 } }, level: 5 }, ...over },
    isGM: false, framedArt: false, localize, format,
    damageNames: { piercing: "Piercing" }, dnaFieldLabels: { race: "Race", subrace: "Subrace" },
    targetLabel: (t) => `${labels[t.key] ?? t.key}${t.field === "mod" ? " Modifier" : ""}`
  });
  return `<div class="application bxf bxf-item-sheet themed theme-dark" style="position:relative;left:auto;top:auto;width:${width}px;max-height:none"><section class="window-content">${template(context)}</section></div>`;
}

const browser = await chromium.launch();
let failures = 0;
mkdirSync(`${root}design/previews`, { recursive: true });
for (const [suffix, width, cols] of [["", 360, 6], ["-narrow", 300, 6]]) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}
<style>body{margin:0;padding:24px;background:#1d2027;display:grid;grid-template-columns:repeat(${cols},${width}px);gap:28px;align-items:start}.application{width:${width}px}.window-content{display:block}.cap{color:#9aa;font:600 12px sans-serif;margin-bottom:6px}</style>
</head><body class="${BODY_CLASSES}">${CASES.map(([n, img, r, over]) => `<div><div class="cap">${n}</div>${card(n, img, r, width, over)}</div>`).join("")}</body></html>`;
  writeFileSync(`${root}design/previews/items-sparse${suffix}.html`, PUBLIC_ICONS(html));
  const page = await browser.newPage({ viewport: { width: cols * (width + 28) + 48, height: 1200 } });
  await page.goto(pathToFileURL(`${root}design/previews/items-sparse${suffix}.html`).href);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${root}design/previews/items-sparse${suffix}.png`, fullPage: true });
  const problems = await lintLayout(page, "body");
  for (const p of problems) console.log(`items-sparse${suffix}: ${p}`);
  failures += problems.length;
  await page.close();
}
await browser.close();
console.log(failures ? `${failures} layout problem(s).` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
