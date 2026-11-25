// Preview + layout check of the shared Party Sheet (board 64) with Foundry's CSS: Inventory (party storage + party
// equipment), People (GM with the actor picker; a player), an advanced subtab, and Party settings, at two widths.
// Usage: node tools/preview-party.mjs → design/previews/party-<view>[-narrow].png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { defaultInventoryConfig, emptyPlacements } from "../src/core/inventory/board.mjs";
import { defaultEquipmentLayout } from "../src/core/equipment/layout.mjs";
import { equipModelOf } from "../src/core/equipment/item-rules.mjs";
import { evaluate } from "../src/core/equipment/plans.mjs";
import { buildInventoryContext } from "../src/ui/sheets/inventory-context.mjs";
import { buildEquipmentContext } from "../src/ui/sheets/equipment-context.mjs";
import { defaultParty, readParty, PARTY_LIMITS } from "../src/core/party/party.mjs";
import { peopleView } from "../src/ui/party/people-context.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const F = (key, data = {}) => L(key).replace(/\{(\w+)\}/g, (_, k) => data[k] ?? "");
Handlebars.registerHelper("localize", L);
Handlebars.registerHelper("eq", (a, b) => a === b);
Handlebars.registerHelper("ifThen", (c, a, b) => (c ? a : b));
for (const [n, f] of [["bxf-inv-grid", "actor/inventory-grid"], ["bxf-inv-eq", "actor/inventory-eq"], ["bxf-inv-bags", "actor/inventory-bags"], ["bxf-party-people", "party/people"], ["bxf-party-trees", "party/trees"]]) {
  Handlebars.registerPartial(n, readFileSync(`${root}templates/${f}.hbs`, "utf8"));
}
const sheet = Handlebars.compile(readFileSync(`${root}templates/party/sheet.hbs`, "utf8"));
const icon = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;
const face = icon("svg/mystery-man.svg");

// --- the party's storage and equipment ---
const eq = (types) => equipModelOf({ equip: { enabled: true, any: false, types } });
const items = [
  { id: "pack", name: "Explorer's Pack", img: icon("containers/bags/pack-leather-white-tan.webp"), rarity: "uncommon", shape: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]] },
  { id: "pot", name: "Potion of Healing", img: icon("consumables/potions/bottle-round-corked-red.webp"), rarity: "common", quantity: 7 },
  { id: "wood", name: "Wood", img: icon("commodities/wood/lumber-plank-brown.webp"), rarity: "common", quantity: 40, shape: [[0, 0], [1, 0]] },
  { id: "bread", name: "Bread", img: icon("consumables/grains/bread-loaf-boule-rustic-brown.webp"), rarity: "common", quantity: 20 },
  { id: "spear", name: "Spear", img: icon("weapons/polearms/spear-flared-steel.webp"), rarity: "common", shape: [[0, 0], [0, 1], [0, 2], [0, 3]], weaponLike: true },
  { id: "shield", name: "Shield", img: icon("equipment/shield/heater-steel-worn.webp"), rarity: "uncommon", shape: [[0, 0], [1, 0], [0, 1], [1, 1]], ...eq(["offhand"]) },
  { id: "tent", name: "Tent", img: icon("sundries/misc/tent.webp"), rarity: "common", ...eq(["misc"]) }
].map((i) => ({ quantity: 1, shape: [[0, 0]], nativeEquipped: false, weaponLike: false, ...i }));
const layout = defaultEquipmentLayout();
const cfg = { ...defaultInventoryConfig(), mode: "complex", columns: 12, rows: 8 };
const placements = { ...emptyPlacements(), cells: { pack: { x: 0, y: 0, rot: 0 }, pot: { x: 2, y: 0, rot: 0 }, wood: { x: 3, y: 0, rot: 0 }, bread: { x: 2, y: 1, rot: 0 }, spear: { x: 5, y: 0, rot: 0 } },
  equip: { shield: { slot: "offhand-1", pos: 0 }, tent: { slot: "misc-1", pos: 0 } } };
const { state, board } = evaluate({ layout, cfg, items, placements, level: 5 }, placements);
const inv = buildInventoryContext(board, { editable: true, localize: L, format: F });
inv.eq = { ...buildEquipmentContext(layout, state, items, { tab: "main", editable: true, localize: L, format: F }), title: L("BUXA.Party.Equipment") };
inv.title = L("BUXA.Party.Storage");

// --- people ---
const people = [["Aria Vel", true], ["Borin Stonehand of the Deep Halls", true], ["Sela", true], ["Nyx", true]].map(([name, canOpen], i) => ({ uuid: `Actor.p${i}`, name, img: face, canOpen }));
const npcs = { "Actor.boss": "Goblin Boss", "Actor.drake": "Ashen Drake", "Actor.mira": "Mira the Healer", "Actor.tom": "Old Tom, Smith" };
const actorOf = (u) => (npcs[u] ? { uuid: u, name: npcs[u], img: face, canOpen: false } : null);
const itemsOf = { "Item.heal": ["Healing Word", "#55c86a", "magic/life/cross-worn-green.webp"], "Item.cure": ["Cure Poison", "#4f7fdb", "magic/light/beam-rays-yellow.webp"], "Item.pot": ["Potion of Healing", "#9098a6", "consumables/potions/bottle-round-corked-red.webp"], "Item.forge": ["Repair Gear", "#9098a6", "tools/smithing/hammer-sledge-steel-grey.webp"] };
const itemOf = (u) => (itemsOf[u] ? { uuid: u, name: itemsOf[u][0], color: itemsOf[u][1], img: icon(itemsOf[u][2]) } : null);
const p = readParty({ ...defaultParty("The Iron Wolves"), color: "#d9b25a",
  groups: [{ id: "g1", name: "Bosses", color: "#e07a7a", size: "lg", actors: ["Actor.boss", "Actor.drake"] }, { id: "g2", name: "Allies", color: "#5fd08a", size: "md", hidden: true, actors: ["Actor.mira", "Actor.tom"] }],
  subtabs: [{ id: "s1", name: "Town", kind: "normal", groups: [{ id: "t1", name: "Merchants", color: "#7cc8ff", actors: ["Actor.tom"] }] },
    { id: "s2", name: "Services", kind: "advanced", rows: [{ actor: "Actor.mira", slots: ["Item.heal", "Item.cure", "Item.pot"] }, { actor: "Actor.tom", slots: ["Item.forge"] }] }] });
const pickerActors = Object.entries(npcs).map(([uuid, name]) => ({ uuid, name, img: face, sub: "NPC" }));
const base = (tab, isGM, extra = {}) => ({
  isGM, p, color: p.color, crest: "", sub: F("BUXA.Party.Members", { n: 4 }), gold: "1,240",
  tabs: ["inventory", "people", "trees", ...(isGM ? ["settings"] : [])].map((id) => ({ id, label: L(`BUXA.Party.Tab.${id}`), icon: "fa-solid fa-circle", on: id === tab, gm: id === "settings" })),
  tab: { [tab]: true }, side: true, sideOpen: false, sideName: "Aria Vel", ...extra
});
const views = {
  inventory: base("inventory", false, { inv }),
  "people-gm": base("people", true, { people: peopleView({ p, isGM: true, players: people, actorOf, itemOf, picker: { open: true, query: "", actors: pickerActors }, L }) }),
  "people-player": base("people", false, { people: peopleView({ p, isGM: false, players: people, actorOf, itemOf, L }) }),
  services: base("people", false, { people: peopleView({ p, sub: "s2", isGM: false, players: people, actorOf, itemOf, L }) }),
  settings: base("settings", true, { settings: { name: p.name, columns: 10, rows: 0, color: p.color, img: "", limits: PARTY_LIMITS, sum: { start: 0, bonus: 20, total: 20 } } }),
  // Board 81: start of the game, nothing equipped → no storage.
  "inventory-empty": base("inventory", false, { inv: { ...inv, noStorage: true } })
};

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [label, width, height] of [["", 980, 740], ["-narrow", 640, 760]]) {
  for (const [name, ctx] of Object.entries(views)) {
    const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;overflow:auto}#w .window-content{height:${height - 40}px}.bxf.bxf-party{--party:${p.color}}</style></head>
<body class="${BODY_CLASSES}"><div id="w">${foundryWindow({ classes: "bxf bxf-player-sheet bxf-party", title: p.name, body: sheet(ctx), width, height })}</div></body></html>`;
    const file = `${root}design/previews/party-${name}${label}.html`;
    writeFileSync(file, html);
    const page = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
    await page.goto(pathToFileURL(file).href);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${root}design/previews/party-${name}${label}.png` });
    const problems = await lintLayout(page, "#w .window-content");
    failures += problems.length;
    console.log(`party-${name}${label}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const x of problems) console.log(`   - ${x}`);
    await page.close();
  }
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
