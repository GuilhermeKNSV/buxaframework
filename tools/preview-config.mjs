// Preview + layout check of the item configuration window with Foundry's real CSS loaded.
// Usage: node tools/preview-config.mjs → design/previews/config-<group>[-narrow].png and a lint report.
// Exit code 1 when the layout check finds problems.
import { buildEvolutionConfigView } from "../src/ui/apps/evolution-config.mjs";
import { readProgress, judgeQuest, setEvolution, setQuestValue } from "../src/core/items/evolutions.mjs";
import { buildStorageView } from "../src/ui/apps/storage-config.mjs";
import { buildSkillConfigView } from "../src/ui/apps/skill-config.mjs";
import { defaultCompartment } from "../src/core/storage/storage.mjs";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { prepareItemConfigView, previewSheetContext } from "../src/ui/apps/item-config-context.mjs";
import { buildConfigNav } from "../src/ui/apps/config-nav.mjs";
import { buildDnaGrantsView } from "../src/ui/apps/dna-grant-config.mjs";
import { SAMPLES, sampleRules, EVOLUTION_SAMPLE } from "../src/services/dev-samples.mjs";
import { errorsByPath } from "../src/core/forms.mjs";
import { buildDiscoveryView } from "../src/ui/apps/discovery-context.mjs";
import { buildEquipConfigView } from "../src/ui/apps/equip-config-context.mjs";
import { defaultEquipmentLayout } from "../src/core/equipment/layout.mjs";
import { buildAttachView } from "../src/ui/apps/attach-config-context.mjs";
import { effectRows } from "./effect-fixtures.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { setGives } from "../src/ui/base/gives.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";
import { readGiveIcons } from "../src/core/gives/catalog.mjs";
import { buildThingsView } from "../src/ui/apps/item-things-config.mjs";
import { buildStackRowsView } from "../src/ui/apps/item-stack-config.mjs";
import { buildRoleplayView } from "../src/ui/apps/roleplay-config.mjs";
import { setupFormulaContext } from "../src/ui/base/formula-context.mjs";
// Board 65: the give catalog as in a fresh world; Foundry's "icons/…" point at its public folder.
setGives(() => ({ cfg: defaultProgressionConfig(), icons: readGiveIcons(null), L: (k) => k.split(".").pop() }));
// Board 109 A: a world with two proficiencies, so a dice row shows "Also add".
const profCfg = (() => { const c = defaultProgressionConfig(); c.proficiencies = { ...c.proficiencies, enabled: true, entries: [{ id: "swords", label: "Swords", enabled: true }, { id: "brawl", label: "Brawling", enabled: true }] }; return c; })();
setupFormulaContext({ registry: { get: (k) => (k === "progression" ? profCfg : null) } });
const PUBLIC_ICONS = (h) => h.replace(/src="(icons|ui)\//g, 'src="file:///D:/Foundry/Foundry%20Virtual%20Tabletop/resources/app/public/$1/');

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
Handlebars.registerHelper("localize", localize);
Handlebars.registerHelper("or", (...a) => a.slice(0, -1).some(Boolean));
Handlebars.registerHelper("eq", (a, b) => a === b);
Handlebars.registerPartial("bxf-rich", readFileSync(`${root}templates/rich-text.hbs`, "utf8"));
const attributes = [["str", "Strength"], ["dex", "Dexterity"], ["con", "Constitution"], ["int", "Intelligence"], ["wis", "Wisdom"], ["cha", "Charisma"]].map(([key, label]) => ({ key, label }));
const img = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/equipment/hand/gauntlet-armored-blue.webp").href;
// M2d-2 writing: modular description, decorations, a styled bonus line (with a revealed look), dice icon.
const written = (() => {
  const r = sampleRules(SAMPLES[4]);
  r.description = { mode: "modular", text: "", pieces: [
    { id: "p1", text: "Forged in the eye of a dying storm.", discovery: "revealed", join: "space" },
    { id: "p2", text: "It hums faintly.", reveal: "When you strike, the air smells of rain.", discovery: "locked", join: "space" }
  ] };
  r.decorations = [
    { id: "d1", kind: "divider", place: "beforeDice", color: "item" },
    { id: "d2", kind: "symbols", glyph: "✦", count: 5, place: "afterDice", color: "rarity:legendary" },
    { id: "d3", kind: "text", text: "Bound to the storm", place: "beforeDescription", color: "neutral" }
  ];
  r.dice = r.dice.map((d, i) => (i === 0 ? { ...d, style: { icon: "bolt", color: "item" }, also: { kind: "proficiency", key: "swords" } } : d));
  // ADR 0018: a Range row and a Fixed formula row.
  r.dice.push({ ...r.dice[0], id: "rng", label: "Soco", kind: "range", min: 15, max: 35, style: undefined, also: undefined },
    { ...r.dice[0], also: undefined, id: "fx", label: "Soco Reforçado", kind: "fixed", useFormula: true, formula: "{a:str} + ({a:int} / 2)", style: undefined });
  r.increases = r.increases.map((inc, i) => (i === 1 ? { ...inc, style: { label: "Intelligence", icon: "star", reveal: { label: "Mind of the Storm", color: "item", icon: "bolt" } } } : inc));
  // M2d-4: recharge amounts, a cost, a material, a rest, and "when used" changes.
  r.uses = { ...r.uses, recharge: { ...r.uses.recharge, button: true, buttonRestore: 1, cost: { kind: "flat", amount: 5, resource: "mp" }, rest: "long", restRestore: 0, material: { origin: "Item.crystal", restore: 2 } } };
  r.useCost = { resource: "mp", kind: "max", amount: 50, need: 20 }; // owner 2026-12-05: % of total + needs at least
  r.onUse = [{ id: "u1", resource: "hp", amount: "2d4" }, { id: "u2", resource: "mp", amount: "-5" }];
  // M2d-6: stack artwork (a pile from 5, an image from 20) and the look on the map.
  r.stackArt = [{ min: 5, layers: [{ x: -14, y: 6, size: 70, rot: -18, opacity: 100 }, { x: 12, y: 4, size: 70, rot: 14, opacity: 100 }, { x: 0, y: -10, size: 72, rot: 0, opacity: 100 }] }, { min: 20, img: "icons/svg/item-bag.svg" }];
  r.scene = { img: "", scale: 120, rot: -10, opacity: 100, beam: { x: 0, y: 0, scale: 100 }, name: { x: 0, y: -8, scale: 110 } };
  r.thumb = { zoom: 70, x: 50, y: 50, rot: -15, fit: "whole" };
  return r;
})();
const resources = [{ id: "hp", label: "HP" }, { id: "mp", label: "Mana" }];
const context = prepareItemConfigView({ img, styleOpen: process.env.BXF_STYLE ?? "increases.1", resources, materialChoices: [{ value: "Item.crystal", label: "Storm Crystal" }, { value: "Item.c2", label: "Storm Crystal" }, { value: "Item.x", label: "Ale of the Gods" }], draft: { ...written, scene: { scale: 160, rot: -18 }, shape: [[0, 0], [0, 1], [0, 2], [1, 2]], art: { scale: 105, rot: -8, x: 0, y: -4 }, stack: { key: "stkPreview0001", max: 20 } }, name: SAMPLES[4].name, attributes, errors: errorsByPath(["dice[0].faces: 2 to 1000"]), dirty: true, localize });
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
const sheet = previewSheetContext({
  draft: written, lastValid: null, name: SAMPLES[4].name, viewer: "player", framedArt: false, showRanges: true, localize, format,
  resourceLabel: (id) => resources.find((r) => r.id === id)?.label ?? id, materialName: () => "Storm Crystal",
  targetLabel: (t) => `${attributes.find((a) => a.key === t.key)?.label ?? t.key}${t.field === "mod" ? " Modifier" : ""}`,
  item: { img, typeName: "Loot", weight: 1.5, usageFlag: { schemaVersion: 1, used: 1 }, actor: { abilities: { dex: { value: 16, mod: 3 } }, level: 9 } }
});
const sheetHtml = Handlebars.compile(readFileSync(`${root}templates/item-sheet.hbs`, "utf8"))(sheet.sheet);
const previewHtml = Handlebars.compile(readFileSync(`${root}templates/item-config-preview.hbs`, "utf8"))({ sheetHtml, stale: sheet.stale, viewerPlayer: true, previewHidden: false });
// M2d-3: a character's copy that changed 2 rules of its world item, with uses spent.
const templateRules = { ...written, flavor: "Different flavor.", rarity: "rare" };
// Configure → Equipment (M5-4): chosen slots, cells, an unlock, a per-item fill and two adjusted sizes.
const eqLayout = defaultEquipmentLayout();
// Configure → Storage (M6-4): a belt with a long-named, L-shaped compartment selected.
const belt = defaultCompartment("c1", "Potion loops along the left hip of the belt", 6, 3);
belt.mask = belt.mask.filter(([x, y]) => !(y > 0 && x > 1));
context.canSaveForAll = true; // board 83: GM on a world item
context.st = buildStorageView({ draft: { ...written, storage: { compartments: [belt, { ...defaultCompartment("c2", "Vials", 6, 1), mode: "simple" }], opening: { who: "players", players: ["u1"], key: { uuid: "Item.k", name: "Rusty Iron Key", match: "item" }, then: "turn", turnInto: { uuid: "Item.b", name: "Bent Key" }, once: true } } }, selected: "c1", localize, format, users: [{ id: "u1", name: "Aria Vel" }, { id: "u2", name: "Borin Stonehand of the Deep Halls" }], itemChoices: [{ value: "Item.k", label: "Rusty Iron Key" }, { value: "Item.b", label: "Bent Key" }] });
context.skc = buildSkillConfigView({ draft: { kind: "item", learn: { uuid: "Item.flame", consume: true }, skillSlots: { skill: 2, passive: 0 } }, info: (u) => (u === "Item.flame" ? { name: "Flame Manipulation, the Ember Heart of the Old Sun", img: "icons/svg/fire.svg", kind: "branch", rarity: "epic", moves: ["a", "b", "c"] } : null), localize, format });
eqLayout.slots.push({ ...eqLayout.slots.find((x) => x.id === "ring-1"), id: "ring-3", label: "RING (HIDDEN)", hidden: true });
context.eqc = buildEquipConfigView({ draft: { ...written, requirement: { level: 8 }, equip: { enabled: true, any: false, types: ["weapon", "offhand"] }, grants: { cells: 5, unlocks: ["ring-3"] }, equipArt: { sizes: { huge: { x: 0, y: 4, zoom: 1.2, rot: 0 }, long: { x: 0, y: 0, zoom: 1, rot: 5 } } } },
  layout: eqLayout, native: { type: "weapon" }, img, localize, format });
// Configure → Effects (M5-6): on use, while equipped, and one whose effect was deleted.
Handlebars.registerPartial("bxf-storage-panel", readFileSync(`${root}templates/storage-panel.hbs`, "utf8"));
Handlebars.registerPartial("bxf-skill-config", readFileSync(`${root}templates/skill-config.hbs`, "utf8"));
Handlebars.registerPartial("bxf-attach-panel", readFileSync(`${root}templates/effects/attach-panel.hbs`, "utf8"));
Handlebars.registerPartial("bxf-evo-config", readFileSync(`${root}templates/evolutions/config.hbs`, "utf8"));
context.att = buildAttachView({ draft: { attached: [{ id: "a1", uuid: "Item.a", when: "use", target: "targeted" }, { id: "a2", uuid: "Item.c", when: "equipped", target: "self" }, { id: "a3", uuid: "Item.gone", when: "use", target: "self" }] }, effects: effectRows, localize, format });
context.disc = buildDiscoveryView({ draft: { ...written, kind: "magic" }, attributes, copy: { actorName: "Aria Vel", templateRules, usageUsed: 1 }, isGM: true, localize, format });
// Board 68 C: needs 3 Holy Power, uses them up, gives Holy Blessing ×2 on hit, 20% Bleed, if the target has 3 Bleed +1d6 per stack.
context.stk = buildStackRowsView({ draft: { stacks: [
  { id: "a", kind: "need", who: "user", uuid: "Item.hp", cmp: "min", n: 3, ifNot: "block" }, { id: "b", kind: "take", who: "user", uuid: "Item.hp", n: 3 },
  { id: "c", kind: "give", who: "target", uuid: "Item.hb", n: 2, chance: 100, on: "hit" }, { id: "d", kind: "give", who: "target", uuid: "Item.bl", n: 1, chance: 20, on: "hit" },
  { id: "e", kind: "if", who: "target", uuid: "Item.bl", cmp: "min", n: 3, then: { kind: "damage", formula: "1d6", per: true } }] },
  info: (u) => ({ "Item.hp": { name: "Holy Power", img: "icons/svg/sun.svg", rarity: "legendary" }, "Item.hb": { name: "Holy Blessing of the Dawn", img: "icons/svg/angel.svg", rarity: "epic" }, "Item.bl": { name: "Bleed", img: "icons/svg/blood.svg", rarity: "rare" } })[u] ?? null, localize });
// Board 65: things this item gives while worn: a skill, an empty effect row, and an item no longer in the world.
context.things = buildThingsView({ resources: [{ id: "hp", label: "Health" }, { id: "st", label: "Stamina", color: "#55c86a" }, { id: "san", label: "Sanity" }], draft: { things: [{ id: "t0", kind: "resource", resource: "st", activation: "equipped" }, { id: "t1", kind: "skill", uuid: "Item.spin", activation: "equipped" }, { id: "t2", kind: "effect", uuid: "", activation: "passive" }, { id: "t3", kind: "item", uuid: "Item.gone", activation: "equipped" }] },
  info: (u) => (u === "Item.spin" ? { name: "Spin, the Perfect Rotation of the Golden Ball", img: "icons/svg/aura.svg", rarity: "uncommon" } : null), localize });
// Board 70 D: the sample sword's evolutions, Divine Awakening and its second quest selected, on a copy Aria owns.
{
  const evoRules = sampleRules(EVOLUTION_SAMPLE);
  let prog = readProgress(null);
  prog = judgeQuest(evoRules, prog, "awk", "first", "approve").progress;
  prog = setEvolution(evoRules, prog, "awk", "unlock").progress;
  prog = judgeQuest(evoRules, prog, "div", "gob", "approve").progress;
  prog = setQuestValue(evoRules, prog, "div", "frag", 6).progress;
  evoRules.evolutions[1].excludes = ["blood"];
  evoRules.evolutions[2].excludes = ["div"];
  evoRules.evolutions[1].quests[1].look = { accent: "#9b4dff", banner: "icons/svg/aura.svg" };
  context.evoc = buildEvolutionConfigView(evoRules, { e: 1, q: 1 }, { L: localize, F: (k, d) => localize(k).replace(/\{(\w+)\}/g, (_, x) => d[x]), errors: {},
    resourceLabel: (id) => (id === "hp" ? "Health" : id), progressFlag: { ...prog, schemaVersion: 1 }, savedIds: new Set(["awk", "div", "blood"]) });
}
// Board 73 A: Configure → Roleplay, a letter picture with a custom title and Show to the table on.
Handlebars.registerPartial("bxf-rp-config", readFileSync(`${root}templates/roleplay/config.hbs`, "utf8"));
context.rpc = buildRoleplayView({ roleplay: { image: { src: "ui/parchment.jpg", zoom: false, fit: "contain", size: "auto", card: true, title: "custom", titleText: "A letter sealed in red wax", table: true } } }, { L: localize, errors: {} });
// ADR 0017 phase 2: Configure → DNA (lend Vampire while worn, evolve Semi-Werewolf into Werewolf when used).
context.dnaGrants = buildDnaGrantsView({ L: localize,
  draft: { dnaGrants: [{ id: "a", dna: "Item.vamp", mode: "give", lasts: "equipped", activate: "replace", field: "race" }, { id: "b", dna: "Item.wolf", mode: "evolve", from: "Item.semi", lasts: "permanent" }, { id: "c", dna: "Item.wolf", mode: "give", lasts: "turns", turns: 3, activate: "empty", field: "" }] },
  dna: [{ uuid: "Item.vamp", name: "Vampire", rarity: "legendary", fields: ["race", "subrace"] }, { uuid: "Item.wolf", name: "Werewolf", rarity: "epic", fields: ["race"] }, { uuid: "Item.semi", name: "Semi-Werewolf", rarity: "rare", fields: ["race"] }],
  fields: [{ id: "race", label: "Race" }, { id: "subrace", label: "Subrace" }] });
// Board 84 A: the left list from what this item uses.
// Board 95 A: category chips on Overview (two picked, one long name).
// Board 109 A: the Categories page rows (colour, name, use, In/—).
context.cats = { picked: [{ id: "sword", name: "Sword", color: "#e07a7a" }, { id: "ma", name: "Martial Arts of the Northern Wind", color: "#e0a35a" }], canCreate: true, summary: "Sword, Martial Arts of the Northern Wind",
  rows: [["sword", "Sword", "#e07a7a", true, "12 items · 4 actors"], ["ma", "Martial Arts of the Northern Wind", "#e0a35a", true, "3 items"], ["fire", "Fire", "#e0c85a", false, "7 items"], ["undead", "Undead", "#8fa3b8", false, "0 items · 6 actors"]].map(([id, name, color, on, use]) => ({ id, name, color, on, use })) };
context.nav = buildConfigNav(context, { ...written, stacks: [1, 2, 3, 4, 5] }, { L: localize, F: (k, d) => localize(k).replace(/\{(\w+)\}/g, (_, x) => d[x]), errors: {} });
const body = Handlebars.compile(readFileSync(`${root}templates/item-config.hbs`, "utf8"))(context) + previewHtml;
const tabs = readFileSync(`${root}src/ui/base/tab-state.mjs`, "utf8").replace(/export /g, "");

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [label, width, height] of [["", 1400, 800], ["-narrow", 1160, 680]]) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;overflow:auto}</style></head>
<body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-item-config", title: localize("BUXA.Config.Title").replace("{name}", SAMPLES[4].name), body, width, height })}
<script>${tabs}const m=createTabMemory();const r=document.querySelector('.application');applyTabs(r,m,'k');window.selectTab=(t)=>{m.set('k','config',t);applyTabs(r,m,'k');};</script></body></html>`;
  const file = `${root}design/previews/config${label}.html`;
  writeFileSync(file, PUBLIC_ICONS(html));
  const page = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(600);
  // Board 88 A: the writing tools as Buxa windows add them after each render.
  const stripTT = (f) => readFileSync(`${root}${f}`, "utf8").replace(/^import [\s\S]*?;$/gm, "").replace(/^export /gm, "");
  await page.addScriptTag({ content: stripTT("src/core/items/rich-text.mjs") + stripTT("src/core/items/rich-paint.mjs") + stripTT("src/ui/base/text-tools.mjs")
    + "\nconst wtRoot=document.querySelector('.application');enhanceTextBoxes(wtRoot);wireTextTools(wtRoot,{listen:(t,ty,fn,o)=>t.addEventListener(ty,fn,o),add(){}});" });
  // ADR 0018: formula boxes (dice rows that are a formula).
  await page.addScriptTag({ content: "{" + stripTT("src/core/formula/formula.mjs") + stripTT("src/ui/base/formula-box.mjs")
    + `\nenhanceFormulaBoxes(document.querySelector('.application'),{names:${JSON.stringify([["a:str", "a", "STR"], ["a:int", "a", "INT"], ["r:hp.max", "r", "Health max"], ["c:kie", "c", "Ki Efetivo"]].map(([ref, kind, label]) => ({ ref, kind, label, long: label })))},sample:{name:'Aria Vel',resolve:(r)=>({str:14,int:20})[r.id]??0}});}` });
  for (const group of ["roleplay", "evolutions", "overview", "categories", "fn-dice", "fn-cost", "fn-bonuses", "fn-stacks", "fn-powers", "dnagrants", "discovery", "charges", "visuals", "access", "shape", "equipment", "worn", "effects", "storage", "skills"]) {
    await page.evaluate((g) => window.selectTab(g), group);
    await page.screenshot({ path: `${root}design/previews/config-${group}${label}.png` });
    if (group === "fn-dice") {
      await page.evaluate(() => document.querySelector('[data-seg-path="dice.2.kind"]')?.closest(".bxf-card2")?.scrollIntoView({ block: "start" }));
      await page.screenshot({ path: `${root}design/previews/config-dice-kinds${label}.png` });
      await page.evaluate(() => document.querySelector('.bxf-fn-bonuses')?.scrollIntoView({ block: "start" }));
      await page.screenshot({ path: `${root}design/previews/config-function-gives${label}.png` });
      await page.evaluate(() => document.querySelector('.bxf-fn-stacks')?.scrollIntoView({ block: "start" }));
      await page.screenshot({ path: `${root}design/previews/config-function-stacks${label}.png` });
      await page.evaluate(() => { const p = document.querySelector('.bxf-config__panel.is-active'); if (p) p.scrollTop = 0; });
    }
    if (group === "evolutions") {
      await page.evaluate(() => document.querySelector(".bxf-evc__qlist")?.scrollIntoView({ block: "start" }));
      await page.screenshot({ path: `${root}design/previews/config-evolutions-quests${label}.png` });
      await page.evaluate(() => { const p = document.querySelector('.bxf-config__panel.is-active'); if (p) p.scrollTop = p.scrollHeight; });
      await page.screenshot({ path: `${root}design/previews/config-evolutions-reward${label}.png` });
      await page.evaluate(() => { const p = document.querySelector('.bxf-config__panel.is-active'); if (p) p.scrollTop = 0; });
    }
    if (group === "visuals") {
      await page.evaluate(() => { const p = document.querySelector('.bxf-config__panel.is-active'); if (p) p.scrollTop = p.scrollHeight; });
      await page.screenshot({ path: `${root}design/previews/config-visuals-lower${label}.png` });
      await page.evaluate(() => { const p = document.querySelector('.bxf-config__panel.is-active'); if (p) p.scrollTop = 0; });
    }
    const problems = await lintLayout(page, ".window-content");
    failures += problems.length;
    console.log(`${group}${label || " (default)"}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const p of problems) console.log(`   - ${p}`);
  }
  if (!label) {
    // Board 88 A: the toolbar, the kit beside the window, and the pencil painting a dragged-over word.
    const tab = await page.evaluate(() => document.querySelector("[data-wt-bar]")?.closest("[data-bxf-tab]")?.dataset.bxfTab);
    await page.evaluate((g) => window.selectTab(g), tab);
    await page.evaluate(() => document.querySelector("[data-wt-bar]").scrollIntoView({ block: "start" }));
    await page.evaluate(() => { const t = document.querySelector("textarea[data-rich]"); t.value = "# Saiyajin\n• Cada batalha é uma oportunidade de **crescimento**.\n---\nForças adormecidas."; t.dispatchEvent(new Event("input", { bubbles: true })); });
    await page.click("[data-wt=pen]");
    // Owner 2026-11-28: the pencil paints on "Shows as" by dragging over the words; painting again never stacks marks.
    const wordBox = () => page.evaluate(() => {
      const out = document.querySelector("[data-wt-out] .bxf-rich");
      const walker = document.createTreeWalker(out, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const i = n.textContent.indexOf("adormecidas");
        if (i < 0) continue;
        const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 11);
        const b = r.getBoundingClientRect();
        return { x1: b.left + 1, x2: b.right - 1, y: b.top + b.height / 2 };
      }
      return null;
    });
    const dragOver = async (more = -3) => { const w = await wordBox(); w.x2 += more; await page.mouse.move(w.x1, w.y); await page.mouse.down(); await page.mouse.move((w.x1 + w.x2) / 2, w.y, { steps: 4 }); await page.mouse.move(w.x2, w.y, { steps: 4 }); await page.mouse.up(); };
    await page.click("[data-wt=color][data-v='#e05a5a']");
    await dragOver();
    await page.click("[data-wt=color][data-v='#58b368']");
    await dragOver();
    const v1 = await page.evaluate(() => document.querySelector("textarea[data-rich]").value);
    const painted = v1.includes("{c:#58b368}adormecidas") && !v1.includes("{c:#e05a5a}") && (v1.match(/{c:/g) ?? []).length === 1;
    console.log(`pencil paints on Shows as, again without stacking: ${painted ? "ok" : `FAILED (${v1.split("\n").pop()})`}`);
    if (!painted) failures += 1;
    await page.screenshot({ path: `${root}design/previews/config-writing-pen.png` });
    // The eraser: drag over the painted word, it is plain again (the colour choice stays for typing).
    await page.click("[data-wt=erase]");
    await page.screenshot({ path: `${root}design/previews/config-writing-erase.png` });
    await dragOver(12);
    const v3 = await page.evaluate(() => document.querySelector("textarea[data-rich]").value);
    const erased = !v3.includes("{c:");
    console.log(`eraser makes the words plain: ${erased ? "ok" : `FAILED (${JSON.stringify(v3.slice(-40))})`}`);
    if (!erased) failures += 1;
    await page.click("[data-wt=erase]");
    await page.click("[data-wt=pen]");
    await dragOver();
    // Typing with a colour chosen (pencil off): the typed letters get it.
    await page.click("[data-wt=pen]");
    await page.click("textarea[data-rich]");
    await page.keyboard.press("Control+End");
    await page.keyboard.type("!!");
    const v2 = await page.evaluate(() => document.querySelector("textarea[data-rich]").value);
    const typed = v2.endsWith("{c:#58b368}!!{/}");
    console.log(`typing in the chosen colour: ${typed ? "ok" : `FAILED (${JSON.stringify(v2.slice(-60))})`}`);
    if (!typed) failures += 1;
    // Pasting with a colour chosen: the pasted words get it.
    await page.evaluate(() => {
      const t = document.querySelector("textarea[data-rich]");
      t.focus(); t.setSelectionRange(0, 0);
      const dt = new DataTransfer(); dt.setData("text/plain", "Pasted ");
      t.dispatchEvent(new InputEvent("beforeinput", { inputType: "insertFromPaste", dataTransfer: dt, bubbles: true, cancelable: true }));
    });
    const v4 = await page.evaluate(() => document.querySelector("textarea[data-rich]").value);
    const pasted = v4.startsWith("# {c:#58b368}Pasted {/}") || v4.startsWith("{c:#58b368}Pasted {/}");
    console.log(`pasting in the chosen colour: ${pasted ? "ok" : `FAILED (${JSON.stringify(v4.slice(0, 40))})`}`);
    if (!pasted) failures += 1;
    // The pencil marks the word under the mouse before pressing.
    await page.click("[data-wt=pen]");
    { const w = await wordBox(); await page.mouse.move((w.x1 + w.x2) / 2, w.y); }
    await page.screenshot({ path: `${root}design/previews/config-writing-hover.png` });
    await page.click("[data-wt=pen]");
    await page.click("[data-wt=kit]");
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${root}design/previews/config-writing-kit.png` });
    await page.click("[data-wt=kitClose]");
    // Picture editing: handles only after a right-click on the picture; a click elsewhere closes them (owner).
    const strip = (f) => readFileSync(`${root}${f}`, "utf8").replace(/^import .*$/gm, "").replace(/^export \{[^}]*\};?$/gm, "").replace(/^export /gm, "");
    await page.addScriptTag({ content: strip("src/core/inventory/geometry.mjs") + "\nconst cellKey = (x, y) => `${x},${y}`;\n" + strip("src/ui/apps/shape-context.mjs") + strip("src/ui/apps/shape-editor.mjs")
      + "\nwireShapeEditor(document.querySelector('.application'), { scope: { listen: (t, ty, fn, o) => t.addEventListener(ty, fn, o) }, get: () => ({ shape: [[0,0],[0,1],[0,2],[1,2]], art: { scale: 105, rot: -8, x: 0, y: -4 } }), set: () => {} });" });
    const handleShown = () => page.evaluate(() => getComputedStyle(document.querySelector('.bxf-shape__h')).display !== 'none');
    const before = await handleShown();
    await page.evaluate(() => window.selectTab("shape"));
    const img = await page.locator('[data-art-img]').boundingBox();
    await page.mouse.click(img.x + img.width / 2, img.y + img.height / 2, { button: 'right' });
    const open = await handleShown();
    await page.screenshot({ path: `${root}design/previews/config-shape-edit.png` });
    await page.locator('.bxf-shape__hint').click();
    const closed = !(await handleShown());
    const ok = !before && open && closed;
    console.log(`shape picture editing: ${ok ? "ok" : `FAIL (hidden at start ${!before}, opens on right-click ${open}, closes on outside click ${closed})`}`);
    if (!ok) failures += 1;
  }
  await page.close();
}
// Board 94: reward mode — the "When it unlocks" card (upgrade / turn into another), the preview switched to Evolved.
{
  const { rewardCardView, previewSource } = await import("../src/ui/apps/evolution-preview.mjs");
  const { rewardDraft } = await import("../src/ui/apps/evolution-config.mjs");
  const { newEvolution } = await import("../src/core/items/evolutions.mjs");
  const evoDraft = { ...written, evolutions: [{ ...newEvolution("pf"), name: "Perfect Storm", reward: { effects: [{ id: "x", text: "Arcs to two more enemies.", discovery: "revealed" }], look: { name: "Tempest Gauntlet", rarity: "legendary" } } }] };
  const src = previewSource({ draft: evoDraft, name: SAMPLES[4].name, img, rewardEdit: null, evoIndex: 0, mode: "evolved", itemOf: () => null, L: localize, F: format });
  const s2 = previewSheetContext({ draft: src.draft, lastValid: null, name: src.name, viewer: "player", framedArt: false, showRanges: true, localize, format,
    resourceLabel: (id) => resources.find((r) => r.id === id)?.label ?? id, materialName: () => "Storm Crystal", targetLabel: (t) => attributes.find((a) => a.key === t.key)?.label ?? t.key,
    item: { img, typeName: "Loot", weight: 1.5, usageFlag: { schemaVersion: 1, used: 1 }, actor: { abilities: { dex: { value: 16, mod: 3 } }, level: 9 } } });
  const pHtml = Handlebars.compile(readFileSync(`${root}templates/item-config-preview.hbs`, "utf8"))({ sheetHtml: Handlebars.compile(readFileSync(`${root}templates/item-sheet.hbs`, "utf8"))(s2.sheet), stale: s2.stale, viewerPlayer: true, previewHidden: false, evo: { ...src, draft: null, now: false } });
  for (const turns of [false, true]) {
    const rd = { ...rewardDraft(evoDraft, 0), ...(turns ? { becomes: "Item.t" } : {}) };
    const ctx = { ...context, rewardEdit: rewardCardView({ draft: rd, name: "Perfect Storm", branch: false, choices: [{ value: "Item.t", label: "Tempest Gauntlet" }], itemOf: () => ({ name: "Tempest Gauntlet", img }), L: localize }) };
    const b = Handlebars.compile(readFileSync(`${root}templates/item-config.hbs`, "utf8"))(ctx) + pHtml;
    const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;overflow:auto}</style></head>
<body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-item-config", title: "Configure · reward", body: b, width: 1400, height: 800 })}
<script>${tabs}const m=createTabMemory();const r=document.querySelector('.application');applyTabs(r,m,'k');m.set('k','config','fn-dice');applyTabs(r,m,'k');</script></body></html>`;
    const file = `${root}design/previews/config-reward.html`;
    writeFileSync(file, PUBLIC_ICONS(html));
    const page = await browser.newPage({ viewport: { width: 1440, height: 840 } });
    await page.goto(pathToFileURL(file).href);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${root}design/previews/config-reward-${turns ? "becomes" : "upgrade"}.png` });
    const problems = await lintLayout(page, ".window-content");
    failures += problems.length;
    console.log(`reward-${turns ? "becomes" : "upgrade"}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const p of problems) console.log(`   - ${p}`);
    await page.close();
  }
}
// Board 95 A: a form skill's Form page (and the form bar under a sheet header), at two widths.
{
  const { formConfigView } = await import("../src/ui/apps/form-config.mjs");
  const { formBarView } = await import("../src/ui/forms/form-bar.mjs");
  const fDraft = { ...written, kind: "form", categories: ["martial"], form: { lasts: "turns", turns: 5, upkeep: { resource: resources[0]?.id ?? "hp", amount: 10 }, below: { resource: resources[0]?.id ?? "hp", pct: 25 }, stacks: false, look: { token: img, art: "", anim: "flash" }, on: ["Item.k"], off: ["Item.bow"], offCats: ["ranged"], after: ["Item.tired"] } };
  const cats = [{ id: "ranged", name: "Ranged", color: "#5fd08a" }, { id: "martial", name: "Martial Arts", color: "#e0a35a" }, { id: "fire", name: "Fire", color: "#ff8a4a" }];
  const names = { "Item.k": "Kamehameha", "Item.bow": "Longbow of the Endless Northern Wind", "Item.tired": "Exhausted (−2 to all attributes)" };
  const formc = formConfigView(fDraft, { L: localize, F: format, resources, cats, errors: {}, nameOf: (u) => names[u], choices: { skills: [{ value: "Item.k2", label: "Spirit Bomb" }], things: [{ value: "Item.s", label: "Sword" }], effects: [{ value: "Item.w", label: "Weakened" }] } });
  const fctx = { ...context, formc, cats: { picked: [cats[1]], all: cats.map((c) => ({ ...c, on: c.id === "martial" })), canCreate: true } };
  fctx.nav = buildConfigNav(fctx, fDraft, { L: localize, F: format, errors: {} });
  const bar = formBarView([{ id: "a", name: "Super Saiyan God", img, rarity: "legendary", left: 3, total: 5, upkeep: { amount: 10, label: "Stamina" } }, { id: "b", name: "Turtle Stance", img: "", rarity: "uncommon", left: null, total: null, upkeep: null }], { L: localize, F: format, canEnd: true });
  const barHtml = Handlebars.compile('{{#each formBar}}<div class="bxf-formbar" style="--c: var(--bxf-rarity-{{rarity}}-name)">{{#if img}}<img src="{{img}}" alt="">{{/if}}<div class="bxf-formbar__text"><b>{{name}}</b><span>{{line}}</span></div>{{#if canEnd}}<button type="button" class="bxf-btn" data-form-end="{{id}}">{{endLabel}}</button>{{/if}}</div>{{/each}}')({ formBar: bar });
  for (const [label, width, height] of [["", 1400, 800], ["-narrow", 1160, 680]]) {
    const b = Handlebars.compile(readFileSync(`${root}templates/item-config.hbs`, "utf8"))(fctx) + previewHtml;
    const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;overflow:auto}</style></head>
<body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-item-config", title: "Configure · Super Saiyan God", body: b, width, height })}
<div class="bxf" style="width:${label ? 420 : 640}px;margin-top:20px;background:#0a0d14;padding:8px 0"><div class="window-content" data-formbar-demo>${barHtml}</div></div>
<script>${tabs}const m=createTabMemory();const r=document.querySelector('.application');applyTabs(r,m,'k');m.set('k','config','form');applyTabs(r,m,'k');</script></body></html>`;
    const file = `${root}design/previews/config-form${label}.html`;
    writeFileSync(file, PUBLIC_ICONS(html));
    const page = await browser.newPage({ viewport: { width: width + 40, height: height + 260 } });
    await page.goto(pathToFileURL(file).href);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${root}design/previews/config-form${label}.png`, fullPage: true });
    const problems = [...(await lintLayout(page, ".window-content")), ...(await lintLayout(page, "[data-formbar-demo]"))];
    failures += problems.length;
    console.log(`form${label}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const p of problems) console.log(`   - ${p}`);
    await page.close();
  }
}
// Board 108 A: Configure for many items (stacked pictures, values that differ dashed, changes gold, footer chips, flip).
{
  const many = { n: 20, count: "20 items", apply: "Apply to 20", names: "Iron Ingot, Copper Ingot, Clay, Coal Chunk, Bone, Raw Leather, Log, Plank",
    thumbs: ["metal/ingot-iron", "metal/ingot-copper", "stone/ore-chunk-grey", "bones/bone-simple-white"].map((x) => `icons/commodities/${x}.webp`), none: false,
    chips: [{ path: "typeLabel", text: "Type label → Material" }, { path: "stackMax", text: "Stack max → 20" }, { path: "cat:ore", text: "+ Ore" }, { path: "cat:weapon", text: "− Weapon" }],
    flipName: "Copper Ingot", flipAt: "2 / 20" };
  const ctxM = { ...context, many, canSaveForAll: false };
  const bodyM = Handlebars.compile(readFileSync(`${root}templates/item-config.hbs`, "utf8"))(ctxM)
    + Handlebars.compile(readFileSync(`${root}templates/item-config-preview.hbs`, "utf8"))({ sheetHtml, stale: false, viewerPlayer: true, previewHidden: false, many });
  for (const [label, width, height] of [["", 1400, 800], ["-narrow", 1160, 680]]) {
    const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;overflow:auto}</style></head>
<body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-item-config", title: "Configure · 20 items", body: bodyM, width, height })}
<script>${tabs}const m=createTabMemory();const r=document.querySelector(".application");applyTabs(r,m,"k");m.set("k","config","overview");applyTabs(r,m,"k");</script></body></html>`;
    const file = `${root}design/previews/config-many${label}.html`;
    writeFileSync(file, PUBLIC_ICONS(html));
    const page = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
    await page.goto(pathToFileURL(file).href);
    await page.waitForTimeout(500);
    // What item-config-many.mjs #markFields does after each render.
    await page.evaluate(() => {
      const n = document.querySelector("[data-path=name]"); if (n) { n.value = ""; n.disabled = true; n.placeholder = "20 different names: each keeps its own"; }
      document.querySelector("[data-path=typeLabel]")?.classList.add("is-many-changed");
      const segs = [...document.querySelectorAll("[data-seg-path=rarity]")];
      segs.forEach((b) => b.classList.remove("is-on", "is-selected")); segs.slice(1, 4).forEach((b) => b.classList.add("is-many-some"));
      [...document.querySelectorAll("[data-cat-toggle]")].forEach((c, i) => c.insertAdjacentHTML("beforeend", `<em class="bxf-many__n">${i ? "7/20" : "20/20"}</em>`));
    });
    await page.screenshot({ path: `${root}design/previews/config-many${label}.png` });
    const problems = await lintLayout(page, ".window-content");
    failures += problems.length;
    console.log(`many${label}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const pr of problems) console.log(`   - ${pr}`);
    await page.close();
  }
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
