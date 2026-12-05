// Preview + layout check of the player sheet (M3) with Foundry's real CSS loaded.
// Usage: node tools/preview-player.mjs → design/previews/player-<tab>[-narrow].png and a lint report. Exit 1 on problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { createProgression } from "../src/services/progression.mjs";
import { defaultProgressionConfig, newProficiency, newResource } from "../src/core/progression/config.mjs";
import { emptyLedger, addSpend, addClaim } from "../src/core/progression/ledger.mjs";
import { ITEM_RULES_VERSION, defaultItemRules } from "../src/core/items/rules.mjs";
import { buildActorSheetContext } from "../src/ui/sheets/actor-sheet-context.mjs";
import { buildDnaView } from "../src/ui/dna/dna-view.mjs";
import { buildStripView, buildCardsView } from "../src/ui/sheets/effects-strip-context.mjs";
import { placeCards } from "../src/core/effects/display.mjs";
import { appliedEffects } from "./effect-fixtures.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
Handlebars.registerHelper("localize", localize);
Handlebars.registerHelper("or", (...a) => a.slice(0, -1).some(Boolean));

const cfg = defaultProgressionConfig();
cfg.attributePoints = { ...cfg.attributePoints, enabled: true, starting: 120, grant: 2, every: 1, playersCanRefund: true };
cfg.fields = [{ id: "name", label: "Name", width: 6, locked: true }, { id: "race", label: "Race", width: 3, type: "dna", switch: "player" }, { id: "class", label: "Class", width: 3, type: "dna", switch: "gm" },
  { id: "subrace", label: "Subrace", width: 4, type: "dna", switch: "effect" },
  { id: "bg", label: "Background", width: 4 }, { id: "faction", label: "Faction", width: 4 }, { id: "deity", label: "Deity", width: 4 }];
for (const id of ["dex", "wis"]) Object.assign(cfg.attributes.find((a) => a.id === id).rebirth, { enabled: true, maxPoints: 20, lockModifier: true });
cfg.attributes.find((a) => a.id === "cha").label = "Charisma of an unusually long attribute name";
cfg.proficiencies.enabled = true;
cfg.proficiencies.entries = [["archery", "Archery", "dex"], ["stealth", "Stealth", "dex"], ["survival", "Survival", "wis"], ["perception", "Perception", "wis"], ["athletics", "Athletics", "str"], ["arcana", "Arcana", ""], ["persuasion", "Persuasion", "cha"]]
  .map(([id, l, a]) => newProficiency(id, l, a));
cfg.resources.push({ ...newResource("st", "Stamina", "secondary", "#55c86a"), startMax: 30 });
// ADR 0018: calculated values on the sheet, and a Power Level from a formula instead of the Level.
cfg.calculated = [{ id: "mov", label: "Movimentação", tag: "MOV", formula: "30 + ({a:dex} * 10)", show: true }, { id: "esq", label: "Esquiva", tag: "ESQ", formula: "{a:dex}", show: true }, { id: "hid", label: "Hidden", tag: "", formula: "1", show: false }];
cfg.level.custom = { enabled: true, label: "Power Level", source: "formula", formula: "({a:str} + {a:dex} + {a:con}) / 3" };
cfg.otherStats = { damageReduction: { enabled: true, resourceId: "hp" }, initiative: { enabled: true, attributeId: "dex" } };

let l = emptyLedger();
l.level = 12;
const spend = (target, amount, pool = "attribute") => { l = addSpend(l, { pool, target, amount, at: 0 }); };
spend("str", 18); spend("dex", 20); spend("dex", 2); spend("con", 14); spend("wis", 40); spend("int", 10); spend("cha", 12);
spend("archery", 6, "proficiency"); spend("stealth", 4, "proficiency"); spend("survival", 3, "proficiency");
l = addClaim(l, "dex", { at: 0, borrowed: [] }); l = addClaim(l, "wis", { at: 0, borrowed: [] });

const actor = {
  uuid: "Actor.preview", name: "Aria Vel", img: pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/mystery-man.svg").href,
  _source: { flags: { buxaframework: { progression: { ...l, schemaVersion: 1 } } }, system: { attributes: { hp: { value: 41, max: 64 } }, resources: { primary: { value: 18, max: 25 }, secondary: { value: 30, max: 30 } } } },
  items: [{ uuid: "Item.g", name: "Stormcaller's Gauntlet", img: pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/equipment/hand/gauntlet-armored-blue.webp").href, _source: { system: { quantity: 1, equipped: true }, flags: { buxaframework: { item: { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION,
    increases: [{ id: "i", target: { kind: "attribute", key: "dex", field: "value" }, mode: "flat", value: 2, activation: "equipped", discovery: "revealed" }] } } } } }]
};
const svc = createProgression({ gateway: {}, getConfig: () => cfg, getUser: () => ({ isGM: false }), logger: { debug() {} } });
const context = buildActorSheetContext({
  state: svc.state(actor),
  actor: { name: actor.name, img: actor.img, fields: { race: "Half-elf", class: "Ranger", bg: "Outlander", faction: "Grey Wardens" }, damageReduction: 3 },
  ui: { open: ["dex"] }, isGM: true, isOwner: true, localize, format
});
// ADR 0017 / board 86: DNA fields on Basic and the DNA tab.
const icon = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;
const dnaItem = (id, name, img, rarity, fields) => ({ id, name, img: icon(img), rules: { kind: "dna", rarity, dna: { fields }, thumb: { zoom: 220, x: 45, y: 20 } } });
context.dna = buildDnaView({ cfg, isGM: false, isOwner: true, L: localize,
  owned: [dnaItem("h", "Human", "environment/people/commoner.webp", "common", ["race"]), dnaItem("w", "Werewolf", "creatures/mammals/humanoid-wolf-dog-blue.webp", "epic", ["race", "subrace"]),
    dnaItem("v", "Vampire of the Crimson Court", "creatures/abilities/fang-tooth-blood-red.webp", "legendary", ["race", "subrace"]), dnaItem("d", "Dragonkin", "creatures/reptiles/dragon-horned-blue.webp", "divine", ["race"]),
    dnaItem("s", "Swordsman", "environment/people/infantry.webp", "uncommon", ["class"]), dnaItem("m", "Mage", "magic/symbols/circle-ouroboros.webp", "rare", ["class"])],
  flag: { schemaVersion: 1, active: { race: "w", class: "s" }, sources: { h: [{ id: "g", kind: "gm" }], w: [{ id: "t", kind: "timed", left: 3, field: "race", fallback: "h" }] } } });
for (const f of context.fields) if (f.isDna) f.dna = context.dna.header[f.id] ?? null;
context.fx = buildStripView(appliedEffects, { canDrop: true, localize, format });
const cards = buildCardsView(appliedEffects, { isGM: false, localize, format, allowed: (i) => i.effect.nature !== "harmful" });
const cardsHtml = Handlebars.compile(readFileSync(`${root}templates/effects/cards.hbs`, "utf8"))(cards);
const tpl = (n) => Handlebars.compile(readFileSync(`${root}templates/actor/${n}.hbs`, "utf8"))(context);
const body = tpl("header") + tpl("basic") + tpl("stats") + tpl("dna");
const tabs = readFileSync(`${root}src/ui/base/tab-state.mjs`, "utf8").replace(/export /g, "");

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [label, width, height] of [["", 860, 760], ["-narrow", 640, 720]]) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;overflow:auto}</style></head>
<body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-player-sheet", title: "Aria Vel", body, width, height })}
<script>${tabs}const m=createTabMemory();const r=document.querySelector('.application');applyTabs(r,m,'k');window.selectTab=(t)=>{m.set('k','sheet',t);applyTabs(r,m,'k');};</script></body></html>`;
  const file = `${root}design/previews/player${label}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(600);
  for (const tab of ["basic", "stats", "dna"]) {
    await page.evaluate((t) => window.selectTab(t), tab);
    await page.screenshot({ path: `${root}design/previews/player-${tab}${label}.png` });
    const problems = await lintLayout(page, ".window-content");
    failures += problems.length;
    console.log(`${tab}${label || " (default)"}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const p of problems) console.log(`   - ${p}`);
  }
  // Effects strip states (M5-6): many effects wrap to more rows; an effect dragged over the sheet shows the drop hint.
  await page.evaluate(() => window.selectTab("basic"));
  for (const [state, run] of [
    ["fx-many", () => { const s = document.querySelector("[data-fx-strip]"); const chips = [...s.querySelectorAll(".bxf-fxchip-wrap")]; for (let i = 0; i < 2; i++) for (const c of chips) s.insertBefore(c.cloneNode(true), s.lastElementChild); }],
    ["fx-drop", () => { const s = document.querySelector("[data-fx-strip]"); s.querySelector("[data-fx-drop-hint]").textContent = "Drop to add Rested as a condition"; s.classList.add("is-drop"); }]
  ]) {
    await page.evaluate(run);
    await page.screenshot({ path: `${root}design/previews/player-${state}${label}.png`, clip: { x: 0, y: 0, width: width + 40, height: 330 } });
    const problems = await lintLayout(page, ".window-content");
    failures += problems.length;
    console.log(`${state}${label || " (default)"}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const p of problems) console.log(`   - ${p}`);
  }
  // Cards beside the sheet (M5-7, board 15 A): placed by the real rule; in "Automatic" the strip hides while they show.
  for (const [state, extra] of [["fx-cards", 230], ["fx-cards-compact", 70], ["fx-cards-none", 10]]) {
    await page.setViewportSize({ width: width + 40 + extra, height: height + 40 });
    const rect = await page.evaluate(() => { const r = document.querySelector(".application"); const a = r.getBoundingClientRect(); const h = r.querySelector(".bxf-ps__head").getBoundingClientRect(); return { left: a.left, top: a.top, width: a.width, height: a.height, header: h.bottom - a.top, vw: window.innerWidth }; });
    const place = placeCards({ sheet: rect, viewport: { width: rect.vw }, header: rect.header, count: cards.count });
    await page.evaluate(({ p, html }) => {
      document.querySelector(".bxf-fxcards")?.remove();
      const r = document.querySelector(".application");
      r.dataset.fxCards = p.show ? "on" : "off";
      const strip = r.querySelector("[data-fx-strip]");
      strip.classList.remove("is-drop");
      strip.classList.add("is-auto");
      if (!p.show) return;
      const el = document.createElement("div");
      el.className = "bxf bxf-fxcards";
      el.dataset.side = p.side;
      el.dataset.compact = String(p.compact);
      Object.assign(el.style, { left: `${p.left}px`, top: `${p.top}px`, width: `${p.width}px`, maxHeight: `${p.height}px` });
      el.style.setProperty("--cols", String(p.columns));
      el.innerHTML = html;
      document.body.append(el);
    }, { p: place, html: cardsHtml });
    await page.screenshot({ path: `${root}design/previews/player-${state}${label}.png`, clip: { x: 0, y: 0, width: width + 40 + extra, height: 520 } });
    const problems = [...await lintLayout(page, ".window-content"), ...(place.show ? await lintLayout(page, ".bxf-fxcards") : [])];
    failures += problems.length;
    console.log(`${state}${label || " (default)"}: ${place.show ? `${place.side}, ${place.compact ? "compact" : "full"}` : "no cards, strip"} · ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const p of problems) console.log(`   - ${p}`);
  }
  await page.close();
}
// M7 (board 29 A, board 30): a Quick NPC with a GM override on Dexterity, as the GM sees it.
Handlebars.registerPartial("bxf-npc-quick", readFileSync(`${root}templates/actor/npc-quick.hbs`, "utf8"));
const npcActor = { ...actor, type: "npc", _source: { ...actor._source, flags: { buxaframework: { ...actor._source.flags.buxaframework, npc: { schemaVersion: 1, mode: "quick", overrides: { dex: { value: 22 } } } } } } };
const npcCtx = { ...buildActorSheetContext({ state: svc.state(npcActor), actor: { name: "Bandit Captain of the Red Hollow", img: actor.img, fields: {}, damageReduction: 0 }, ui: {}, isGM: true, isOwner: true, localize, format }), quick: true };
// Owner 2026-11-14: an NPC's inventory sits on Basic (no Inventory tab, no equipment); two items marked equipped.
{
  const { defaultInventoryConfig, readBoard, emptyPlacements } = await import("../src/core/inventory/board.mjs");
  const { buildInventoryContext } = await import("../src/ui/sheets/inventory-context.mjs");
  const ic = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;
  const its = [
    { id: "sword", name: "Longsword", img: ic("weapons/swords/sword-guard-blue.webp"), quantity: 1, rarity: "rare", shape: [[0, 0], [0, 1], [0, 2]] },
    { id: "pot", name: "Healing Potion", img: ic("consumables/potions/bottle-round-corked-red.webp"), quantity: 3, rarity: "uncommon" },
    { id: "ring", name: "Ring of Mist", img: ic("equipment/finger/ring-ball-gold.webp"), quantity: 1, rarity: "epic" }
  ];
  // Owner 2026-11-14: NPCs always get the simple grid; positions from the complex grid fill the first free squares.
  npcCtx.inv = buildInventoryContext(readBoard({ ...defaultInventoryConfig(), mode: "simple", autoFill: true, slots: 20 }, its, { ...emptyPlacements(), cells: { sword: { x: 0, y: 0, rot: 0 }, pot: { x: 1, y: 0, rot: 0 }, ring: { x: 2, y: 0, rot: 0 } } }), { editable: true, localize, format });
  for (const it of npcCtx.inv.items) it.worn = it.id !== "pot";
  npcCtx.npcSheet = true;
  npcCtx.kindTag = { id: "boss", text: "Boss" };
  // Board 109 A: the actor's own categories under the name (GM view).
  npcCtx.actorCats = { gm: true, removeLabel: "Remove", chips: [{ id: "undead", name: "Undead", color: "#9098a6" }, { id: "bandit", name: "Bandits of the Red Hollow", color: "#e07a7a" }] };
  // The GM's drop table under the inventory (M10-3, board 37), built by the real drop-table view.
  const { createDropTable } = await import("../src/ui/sheets/drop-table.mjs");
  const dropEnv = { game: { user: { isGM: true }, i18n: { localize, format } } };
  const entries = [{ id: "d1", item: { name: "Rusty Dagger", img: ic("weapons/daggers/dagger-straight-blue.webp"), flags: {} }, chance: 60, min: 1, max: 2, dest: "corpse", weights: { on: false, list: [] } }];
  npcCtx.drops = createDropTable({ env: dropEnv, kill: { drops: () => ({ entries, problems: [] }) } }).context({ type: "npc", name: "Bandit Captain" });
  Handlebars.registerPartial("bxf-drop-table", readFileSync(`${root}templates/actor/drop-table.hbs`, "utf8"));
  Handlebars.registerPartial("bxf-inv-grid", readFileSync(`${root}templates/actor/inventory-grid.hbs`, "utf8"));
  Handlebars.registerPartial("bxf-inv-eq", readFileSync(`${root}templates/actor/inventory-eq.hbs`, "utf8"));
  Handlebars.registerPartial("bxf-inv-bags", readFileSync(`${root}templates/actor/inventory-bags.hbs`, "utf8"));
}
const npcTpl = (n) => Handlebars.compile(readFileSync(`${root}templates/actor/${n}.hbs`, "utf8"))(npcCtx);
for (const [label, width, height] of [["", 620, 640], ["-narrow", 460, 700]]) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;overflow:auto}</style></head>
<body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-player-sheet", title: "Bandit Captain", body: npcTpl("header") + npcTpl("basic") + npcTpl("inventory"), width, height }).replace('class="application bxf bxf-player-sheet', 'class="application bxf bxf-player-sheet is-npc')}
<script>${tabs}const m=createTabMemory();const r=document.querySelector('.application');applyTabs(r,m,'k');</script></body></html>`;
  const file = `${root}design/previews/npc-quick${label}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${root}design/previews/npc-quick${label}.png` });
  // The drop table must take real room (a zero-width box hid it, owner 2026-11-14).
  const dropsW = await page.evaluate(() => document.querySelector(".bxf-drops")?.getBoundingClientRect().width ?? -1);
  console.log(`npc drop table width${label}: ${Math.round(dropsW)}px`);
  if (!(dropsW > 200)) failures += 1;
  await page.evaluate(() => document.querySelector(".bxf-drops")?.scrollIntoView());
  await page.screenshot({ path: `${root}design/previews/npc-drops${label}.png` });
  const problems = await lintLayout(page, ".window-content");
  failures += problems.length;
  console.log(`npc-quick${label || " (default)"}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const p of problems) console.log(`   - ${p}`);
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
