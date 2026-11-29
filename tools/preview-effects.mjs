// Preview + layout check of the Effects list and the one-page effect editor (M5-5; design m5/EffectWindow) with Foundry's CSS.
// Usage: node tools/preview-effects.mjs → design/previews/effects-*.png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { buildEffectListView, buildEffectEditorView } from "../src/ui/apps/effects-context.mjs";
import { buildAttachView } from "../src/ui/apps/attach-config-context.mjs";
import { buildTargetRows } from "../src/ui/apps/target-picker.mjs";
import { buildChipTip, buildCardsView } from "../src/ui/sheets/effects-strip-context.mjs";
import { buildEffectSheetView, effectUsedBy } from "../src/ui/apps/effect-sheet-context.mjs";
import { useCardHtml } from "../src/ui/chat/use-card.mjs";
import { effectRows, appliedEffects, searing, icon } from "./effect-fixtures.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const F = (key, d) => L(key).replace(/\{(\w+)\}/g, (_, k) => d[k]);
Handlebars.registerHelper("localize", L);
Handlebars.registerHelper("eq", (a, b) => a === b);
Handlebars.registerPartial("bxf-rich", readFileSync(`${root}templates/rich-text.hbs`, "utf8"));
const T = (n) => Handlebars.compile(readFileSync(`${root}templates/effects/${n}.hbs`, "utf8"));
const o = { L, F, resources: [{ id: "hp", label: "Health" }, { id: "mana", label: "Mana" }], attributes: [{ key: "str", label: "Strength" }, { key: "dex", label: "Dexterity" }] };

const rows = effectRows;
const list = buildEffectListView(rows, { filter: "all", search: "", selected: "a" }, o);
const listBody = T("list-head")(list) + T("list-rows")(list);
const emptyList = buildEffectListView([], { filter: "all", search: "" }, o);
const emptyBody = T("list-head")(emptyList) + T("list-rows")(emptyList);
const d = { name: "Searing Mark", img: icon("svg/fire.svg"), rarity: "epic", effect: searing, description: "A brand of living flame.", dirty: true };
const ed = buildEffectEditorView(d, {}, o);
const edErr = buildEffectEditorView({ ...d, effect: { ...searing, turns: 0 } }, { "effect.turns": "1 to 100,000 turns", "effect.triggers.end.payloads.0.amount.value": "dice like 1d4" }, o);
const editor = (v) => T("editor-page")(v) + T("editor-summary")(v) + T("editor-footer")(v);
// Board 68: Bleed as a stack: up to 3, each stack its own 2 turns, drains 1d1 per stack at its turn end, turns into
// Severe Blood Loss at the max. The second view is a plain counter (Combo Points).
const bleed = { ...searing, kind: "stack", mode: "timed", turns: 2, countAt: "end", turnRule: "own",
  counter: { max: 3, timers: "each", again: "keep", atMax: "turn", into: { uuid: "Item.sbl", count: 1 }, consume: true, does: true },
  triggers: { apply: { on: false, payloads: [] }, start: { on: false, payloads: [] }, remove: { on: false, payloads: [] },
    end: { on: true, payloads: [{ kind: "resource", op: "drain", resource: "hp", amount: { mode: "dice", value: "1d1" }, label: "", scale: "dice" }] } },
  modifiers: [{ target: { kind: "attribute", key: "dex", field: "mod" }, mode: "flat", value: -1, scale: "once" }, { target: { kind: "stat", key: "damageDealt", field: "value" }, mode: "flat", value: 5, scale: "times" }],
  rules: [{ id: "r1", when: { kind: "reaches", n: 3, mode: "change" }, do: [{ kind: "resource", op: "drain", resource: "hp", amount: { mode: "dice", value: "2d6" } }, { kind: "burst" }] },
    { id: "r2", when: { kind: "damaged" }, do: [{ kind: "give", uuid: "Item.sbl", count: 1 }] }] };
const oStack = { ...o, effectInfo: (u) => (u === "Item.sbl" ? { name: "Severe Blood Loss", img: icon("svg/blood.svg") } : null), effectName: (u) => (u === "Item.sbl" ? "Severe Blood Loss" : null) };
const edStack = buildEffectEditorView({ ...d, name: "Bleed", img: icon("svg/blood.svg"), rarity: "rare", effect: bleed }, {}, oStack);
const combo = { ...bleed, mode: "permanent", counter: { max: 5, timers: "none", again: "keep", atMax: "ignore", into: null, consume: true, does: false } };
const edCounter = buildEffectEditorView({ ...d, name: "Combo Points", img: icon("svg/combat.svg"), rarity: "uncommon", effect: combo }, {}, oStack);

// M5-6 pieces: the "who gets it?" picker, the attach list, chip hover cards, the use card and corner notices.
const token = icon("svg/mystery-man.svg");
const pickRows = buildTargetRows([
  { uuid: "A.hero", name: "Aria Vel", img: token, self: true, targeted: false, distance: null },
  { uuid: "A.g1", name: "Goblin Raider", img: token, self: false, targeted: true, distance: 10 },
  { uuid: "A.g2", name: "Goblin Shaman of the Howling Marsh Tribe", img: token, self: false, targeted: true, distance: 25 },
  { uuid: "A.b", name: "Brannoc", img: token, self: false, targeted: false, distance: 5 },
  { uuid: "A.w", name: "Dire Wolf", img: token, self: false, targeted: false, distance: 40 }], { units: "ft", localize: L });
const pickBody = `<form class="dialog-form standard-form"><div class="dialog-content standard-form">${T("target-picker")({ rows: pickRows, effect: "Searing Mark", color: "var(--bxf-rarity-epic)" })}</div><footer class="form-footer"><button type="button" data-action="cancel"><span>Cancel</span></button><button type="button" data-action="apply" autofocus><span>${F("BUXA.Pick.ApplyTo", { n: 2 })}</span></button></footer></form>`;
const tipOpts = { localize: L, format: F, resource: (id) => o.resources.find((r) => r.id === id)?.label ?? id, attribute: (k) => o.attributes.find((a) => a.key === k)?.label ?? k, field: (f) => L(`BUXA.Fx.Field.${f}`), userName: (id) => ({ u1: "Gui", u2: "Brannoc" })[id] ?? "" };
const tips = [[appliedEffects[0], false], [appliedEffects[2], true], [appliedEffects[3], true]]
  .map(([c, can]) => `<div class="bxf bxf-itip" style="position:static">${T("chip-tip")({ ...buildChipTip(c.id, c.instance, { ...tipOpts, canRemove: can }), actor: "Actor.x" })}</div>`).join("");
const card = useCardHtml({ actorName: "Aria Vel", itemName: "Flame Brand", rarity: "epic", charges: { remaining: 2, max: 3 }, localize: L, format: F, effects: [
  { ok: true, pending: true, id: "p1", name: "Searing Mark", rarity: "epic", targetName: "Goblin Shaman" },
  { ok: true, name: "Searing Mark", rarity: "epic", stacks: 1, turns: 3, targetName: "Goblin Raider", lines: [{ kind: "resource", name: "Health", delta: -7, label: "fire" }] },
  { ok: true, name: "Searing Mark", rarity: "epic", stacks: 2, turns: 3, targetName: "Goblin Shaman of the Howling Marsh Tribe", lines: [{ kind: "resource", name: "Health", delta: -4, label: "fire" }, { kind: "roll", formula: "1d20", total: 14, label: "Burn check" }] },
  { ok: false, reason: "limit", targetName: "Dire Wolf" }] });
const toast = (cls, style, inner) => `<div class="bxf-toast${cls}" style="${style}">${inner}</div>`;
const toasts = `<div class="bxf bxf-toasts" style="position:static">${toast(" is-framed", "--c: var(--bxf-rarity-epic)", `<img src="${icon("svg/fire.svg")}" alt=""><span><b>Searing Mark ×2</b> on Goblin Raider</span>`)}${toast(" is-framed", "--c: var(--bxf-rarity-rare)", `<img src="${icon("svg/aura.svg")}" alt=""><span><b>Keen Senses</b> while Owl Helm is equipped</span>`)}${toast(" is-framed", "--c: var(--bxf-rarity-common)", `<img src="${icon("svg/daze.svg")}" alt=""><span><b>Rested</b> removed</span>`)}${toast(" is-warn", "--c: var(--bxf-warning)", `<span><b>Target a token first.</b> Nothing was spent.</span>`)}${toast(" is-warn", "--c: var(--bxf-warning)", `<span><b>Searing Mark</b> is already at 3 stacks. Its time restarts.</span>`)}${toast(" is-warn", "--c: var(--bxf-warning)", `<span><b>${L("BUXA.Item.Why.no-gm")}</b> ${L("BUXA.Item.WhyMore.no-gm")}</span>`)}${toast(" is-warn", "--c: var(--bxf-invalid)", `<span>${F("BUXA.FxChip.GmOnlyNote", { name: "<b>Hex</b>" })}</span>`)}</div>`;
const attachEmpty = `<div class="bxf" style="width:300px;height:120px"><div class="window-content" style="position:relative;height:100%;padding:0;background:none"><div class="bxf-pop bxf-att__pick" style="left:0;top:0">${T("attach-picker")(buildAttachView({ draft: {}, effects: [], localize: L, format: F }))}</div></div></div>`;
const attach = `<div class="bxf" style="width:300px;height:330px"><div class="window-content" style="position:relative;height:100%;padding:0;background:none"><div class="bxf-pop bxf-att__pick" style="left:0;top:0">${T("attach-picker")(buildAttachView({ draft: { attached: [{ id: "x", uuid: "Item.a", when: "use", target: "self" }] }, effects: rows, localize: L, format: F }))}</div></div></div>`;
const pieces = `<div style="display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start;padding:4px"><div style="display:flex;flex-direction:column;gap:16px">${attach}${attachEmpty}</div><div style="display:flex;flex-direction:column;gap:12px">${tips}</div><div style="display:flex;flex-direction:column;gap:16px"><div class="chat-message" style="width:300px;padding:8px;background:#1b1d24"><div class="message-content">${card}</div></div>${toasts}</div></div>`;

// M5-7: the effect sheet (board 16) and the cards beside the sheet (board 15).
const sheetOpts = (isGM, canEdit = isGM) => ({ ...tipOpts, isGM, canEdit });
const fxSheet = (src, opts) => T("sheet")({ fxs: buildEffectSheetView(src, opts) });
const fromInstance = (c, over = {}, active = {}) => {
  const instance = { ...c.instance, ...over, effect: { ...c.instance.effect, ...(over.effect ?? {}) } };
  return { name: instance.name, img: instance.img, rarity: instance.rarity, description: instance.description, effect: instance.effect, active: { id: c.id, instance, actorName: "Aria Vel", canRemove: false, ...active }, usedBy: null };
};
const usedBy = effectUsedBy("Item.a", [
  { name: "Flame Brand", rules: { rarity: "epic", attached: [{ id: "1", uuid: "Item.a", when: "use", target: "targeted" }] } },
  { name: "Ember Wand of the Seven Sleeping Cinders", rules: { rarity: "rare", attached: [{ id: "1", uuid: "Item.a", when: "use", target: "ask" }, { id: "2", uuid: "Item.a", when: "equipped", target: "self" }] } }
], { localize: L, format: F });
const sheetActive = fxSheet(fromInstance(appliedEffects[0]), sheetOpts(false));
const sheetItem = fxSheet({ name: "Searing Mark", img: icon("svg/fire.svg"), rarity: "epic", description: "A brand of living flame that eats at the flesh.", effect: { ...searing, discovery: "locked" }, active: null, usedBy }, sheetOpts(true));
const sheetWorn = fxSheet(fromInstance(appliedEffects[2], { effect: { modifiers: [{ target: { kind: "attribute", key: "dex", field: "value" }, mode: "flat", value: 2 }] } }), sheetOpts(false));
const sheetLast = fxSheet(fromInstance(appliedEffects[1], { remaining: 1, effect: { triggers: { ...searing.triggers, apply: { on: false, payloads: [] }, start: { on: true, payloads: [{ kind: "resource", op: "fill", resource: "hp", amount: { mode: "dice", value: "2d4" }, label: "" }] }, end: { on: false, payloads: [] }, remove: { on: true, payloads: [{ kind: "resource", op: "fill", resource: "hp", amount: { mode: "flat", value: 5 }, label: "" }] } } } }, { canRemove: true }), sheetOpts(false));
const sheetLocked = fxSheet(fromInstance(appliedEffects[0], { effect: { discovery: "locked" } }), sheetOpts(false));
const sheetHidden = fxSheet(fromInstance(appliedEffects[0], { effect: { discovery: "hidden" } }), sheetOpts(false));
const sheetEmpty = fxSheet({ name: "New effect", img: icon("svg/aura.svg"), rarity: "common", description: "", effect: effectRows[1].effect, active: null, usedBy: [] }, sheetOpts(true));

const cardList = [
  appliedEffects[0],
  { id: "e2", instance: { ...appliedEffects[1].instance, remaining: 1 } },
  appliedEffects[2], appliedEffects[3],
  { id: "e5", instance: { ...appliedEffects[0].instance, name: "Hex of Ruin", stacks: 1, effect: { ...searing, mode: "permanent", discovery: "gmOnly" } } },
  { id: "e6", instance: { ...appliedEffects[1].instance, effect: { ...appliedEffects[1].instance.effect, discovery: "hidden" } } },
  // Board 68: Bleed at its max (each stack its own timer), Combo Points as a plain counter.
  { id: "s1", instance: { ...appliedEffects[0].instance, name: "Bleed", img: icon("svg/blood.svg"), rarity: "rare", stacks: 3, remaining: 2, timers: [2, 1, 2], effect: { ...bleed, discovery: "revealed" } } },
  { id: "s2", instance: { ...appliedEffects[0].instance, name: "Combo Points", img: icon("svg/combat.svg"), rarity: "uncommon", stacks: 4, remaining: null, timers: null, effect: { ...combo, discovery: "revealed" } } }
];
const cardsHtml = (isGM, allowed) => T("cards")(buildCardsView(cardList, { isGM, localize: L, format: F, allowed }));
const column = (label, attrs, html, width) => `<div style="display:flex;flex-direction:column;gap:8px"><b style="color:#c3cad8;font:600 12px sans-serif">${label}</b><div class="bxf bxf-fxcards" ${attrs} style="position:static;width:${width}px">${html}</div></div>`;
const busy = cardsHtml(true, () => true).replace('class="bxf-fxcard is-harmful"', 'class="bxf-fxcard is-harmful is-busy"');
const scrolling = column("Scrolling · removing", 'data-side="right" data-compact="false" data-scroll="true"', busy, 188).replace('style="position:static;width:188px"', 'style="position:static;width:188px;max-height:220px"').replace('<div style="display:flex;flex-direction:column;gap:8px">', '<div style="display:flex;flex-direction:column;gap:8px;padding:0 3px">');
const cardsPage = `<div style="display:flex;gap:40px;align-items:flex-start;padding:8px">${scrolling}${column("GM · full", 'data-side="right" data-compact="false"', cardsHtml(true, () => true), 188)}${column("Player · full", 'data-side="right" data-compact="false"', cardsHtml(false, (i) => i.effect.nature !== "harmful"), 188)}${column("Compact", 'data-side="right" data-compact="true"', cardsHtml(true, () => true), 48)}${column("Compact · 2 columns", 'data-side="left" data-compact="true" style="--cols:2"', cardsHtml(true, () => true), 102).replace('style="--cols:2" style="', 'style="--cols:2;')}</div>`;

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
const shots = [
  ["effects-sheet-active", "bxf bxf-fx-sheet", "Searing Mark", sheetActive, 380, 600],
  ["effects-sheet-item", "bxf bxf-item-sheet bxf-fx-sheet", "Searing Mark", sheetItem, 380, 660],
  ["effects-sheet-worn", "bxf bxf-fx-sheet", "Keen Senses", sheetWorn, 380, 600],
  ["effects-sheet-last", "bxf bxf-fx-sheet", "Mending Light", sheetLast, 380, 600],
  ["effects-sheet-locked", "bxf bxf-fx-sheet", "Searing Mark", sheetLocked, 380, 330],
  ["effects-sheet-hidden", "bxf bxf-fx-sheet", "Unknown effect", sheetHidden, 380, 260],
  ["effects-sheet-empty", "bxf bxf-item-sheet bxf-fx-sheet", "New effect", sheetEmpty, 380, 400],
  ["effects-sheet-narrow", "bxf bxf-fx-sheet", "Searing Mark", sheetActive, 280, 700],
  ["effects-list", "bxf bxf-fx-list", L("BUXA.Fx.Window"), listBody, 420, 700],
  ["effects-list-empty", "bxf bxf-fx-list", L("BUXA.Fx.Window"), emptyBody, 420, 400],
  ["effects-editor", "bxf bxf-fx-editor", F("BUXA.Fx.EditorTitle", { name: d.name }), editor(ed), 980, 760],
  ["effects-target-picker", "bxf bxf-dialog bxf-pick", "Flame Brand · Searing Mark", pickBody, 380, 400],
  ["effects-editor-narrow", "bxf bxf-fx-editor", F("BUXA.Fx.EditorTitle", { name: d.name }), editor(edErr), 640, 860],
  ["effects-editor-stack", "bxf bxf-fx-editor", F("BUXA.Fx.EditorTitle", { name: "Bleed" }), editor(edStack), 980, 900],
  ["effects-editor-stack-narrow", "bxf bxf-fx-editor", F("BUXA.Fx.EditorTitle", { name: "Bleed" }), editor(edStack), 640, 1000],
  ["effects-editor-counter", "bxf bxf-fx-editor", F("BUXA.Fx.EditorTitle", { name: "Combo Points" }), editor(edCounter), 980, 620],
  ["effects-editor-stack-rules", "bxf bxf-fx-editor", F("BUXA.Fx.EditorTitle", { name: "Bleed" }), editor(edStack), 980, 900],
  ["effects-editor-stack-rules-narrow", "bxf bxf-fx-editor", F("BUXA.Fx.EditorTitle", { name: "Bleed" }), editor(edStack), 640, 1000],
  ["effects-editor-stack-mods", "bxf bxf-fx-editor", F("BUXA.Fx.EditorTitle", { name: "Bleed" }), editor(edStack), 980, 760],
  ["effects-editor-stack-mods-narrow", "bxf bxf-fx-editor", F("BUXA.Fx.EditorTitle", { name: "Bleed" }), editor(edStack), 640, 860]
];
for (const [name, classes, title, body, width, height] of shots) {
  const file = `${root}design/previews/${name}.html`;
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b}</style></head><body class="${BODY_CLASSES}">${foundryWindow({ classes, title, body, width, height })}</body></html>`);
  const page = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(500);
  // Board 68: the Rules section is at the bottom of a stack's page.
  if (name.includes("-mods")) await page.evaluate(() => { const m = document.querySelector(".bxf-fx__mod"); m?.scrollIntoView({ block: "center" }); });
  if (name.includes("-rules")) await page.evaluate(() => { const p = document.querySelector(".bxf-fx__page"); if (p) p.scrollTop = p.scrollHeight; });
  await page.screenshot({ path: `${root}design/previews/${name}.png` });
  const problems = await lintLayout(page, ".window-content");
  failures += problems.length;
  console.log(`${name}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const p of problems) console.log(`   - ${p}`);
  await page.close();
}
{
  const file = `${root}design/previews/effects-pieces.html`;
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b}</style></head><body class="${BODY_CLASSES}">${pieces}</body></html>`);
  const page = await browser.newPage({ viewport: { width: 1040, height: 800 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${root}design/previews/effects-pieces.png` });
  const problems = await lintLayout(page, "body");
  failures += problems.length;
  console.log(`effects-pieces: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const p of problems) console.log(`   - ${p}`);
  await page.close();
}
{
  const file = `${root}design/previews/effects-cards.html`;
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b}</style></head><body class="${BODY_CLASSES}">${cardsPage}</body></html>`);
  const page = await browser.newPage({ viewport: { width: 1140, height: 520 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(500);
  await page.hover('[data-compact="false"]:not([data-scroll]) [data-fx-card]:nth-child(3)');
  await page.screenshot({ path: `${root}design/previews/effects-cards.png` });
  const problems = await lintLayout(page, "body");
  failures += problems.length;
  console.log(`effects-cards: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const p of problems) console.log(`   - ${p}`);
  await page.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
