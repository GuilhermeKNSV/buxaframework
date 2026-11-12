// Preview + layout check of the Effects list and the one-page effect editor (M5-5; design m5/EffectWindow) with Foundry's CSS.
// Usage: node tools/preview-effects.mjs → design/previews/effects-*.png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { buildEffectListView, buildEffectEditorView } from "../src/ui/apps/effects-context.mjs";
import { buildAttachView } from "../src/ui/apps/attach-config-context.mjs";
import { buildTargetRows } from "../src/ui/apps/target-picker.mjs";
import { buildChipTip } from "../src/ui/sheets/effects-strip-context.mjs";
import { useCardHtml } from "../src/ui/chat/use-card.mjs";
import { effectRows, appliedEffects, searing, icon } from "./effect-fixtures.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const F = (key, d) => L(key).replace(/\{(\w+)\}/g, (_, k) => d[k]);
Handlebars.registerHelper("localize", L);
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
  { ok: true, name: "Searing Mark", rarity: "epic", stacks: 1, turns: 3, targetName: "Goblin Raider", lines: [{ kind: "resource", name: "Health", delta: -7, label: "fire" }] },
  { ok: true, name: "Searing Mark", rarity: "epic", stacks: 2, turns: 3, targetName: "Goblin Shaman of the Howling Marsh Tribe", lines: [{ kind: "resource", name: "Health", delta: -4, label: "fire" }, { kind: "roll", formula: "1d20", total: 14, label: "Burn check" }] },
  { ok: false, reason: "limit", targetName: "Dire Wolf" }] });
const toast = (cls, style, inner) => `<div class="bxf-toast${cls}" style="${style}">${inner}</div>`;
const toasts = `<div class="bxf bxf-toasts" style="position:static">${toast(" is-framed", "--c: var(--bxf-rarity-epic)", `<img src="${icon("svg/fire.svg")}" alt=""><span><b>Searing Mark ×2</b> on Goblin Raider</span>`)}${toast(" is-framed", "--c: var(--bxf-rarity-rare)", `<img src="${icon("svg/aura.svg")}" alt=""><span><b>Keen Senses</b> while Owl Helm is equipped</span>`)}${toast(" is-framed", "--c: var(--bxf-rarity-common)", `<img src="${icon("svg/daze.svg")}" alt=""><span><b>Rested</b> removed</span>`)}${toast(" is-warn", "--c: var(--bxf-warning)", `<span><b>Target a token first.</b> Nothing was spent.</span>`)}${toast(" is-warn", "--c: var(--bxf-warning)", `<span><b>Searing Mark</b> is already at 3 stacks. Its time restarts.</span>`)}${toast(" is-warn", "--c: var(--bxf-warning)", `<span><b>${L("BUXA.Item.Why.no-gm")}</b> ${L("BUXA.Item.WhyMore.no-gm")}</span>`)}${toast(" is-warn", "--c: var(--bxf-invalid)", `<span>${F("BUXA.FxChip.GmOnlyNote", { name: "<b>Hex</b>" })}</span>`)}</div>`;
const attachEmpty = `<div class="bxf" style="width:300px;height:120px"><div class="window-content" style="position:relative;height:100%;padding:0;background:none"><div class="bxf-pop bxf-att__pick" style="left:0;top:0">${T("attach-picker")(buildAttachView({ draft: {}, effects: [], localize: L, format: F }))}</div></div></div>`;
const attach = `<div class="bxf" style="width:300px;height:330px"><div class="window-content" style="position:relative;height:100%;padding:0;background:none"><div class="bxf-pop bxf-att__pick" style="left:0;top:0">${T("attach-picker")(buildAttachView({ draft: { attached: [{ id: "x", uuid: "Item.a", when: "use", target: "self" }] }, effects: rows, localize: L, format: F }))}</div></div></div>`;
const pieces = `<div style="display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start;padding:4px"><div style="display:flex;flex-direction:column;gap:16px">${attach}${attachEmpty}</div><div style="display:flex;flex-direction:column;gap:12px">${tips}</div><div style="display:flex;flex-direction:column;gap:16px"><div class="chat-message" style="width:300px;padding:8px;background:#1b1d24"><div class="message-content">${card}</div></div>${toasts}</div></div>`;

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
const shots = [
  ["effects-list", "bxf bxf-fx-list", L("BUXA.Fx.Window"), listBody, 420, 700],
  ["effects-list-empty", "bxf bxf-fx-list", L("BUXA.Fx.Window"), emptyBody, 420, 400],
  ["effects-editor", "bxf bxf-fx-editor", F("BUXA.Fx.EditorTitle", { name: d.name }), editor(ed), 980, 760],
  ["effects-target-picker", "bxf bxf-dialog bxf-pick", "Flame Brand · Searing Mark", pickBody, 380, 400],
  ["effects-editor-narrow", "bxf bxf-fx-editor", F("BUXA.Fx.EditorTitle", { name: d.name }), editor(edErr), 640, 860]
];
for (const [name, classes, title, body, width, height] of shots) {
  const file = `${root}design/previews/${name}.html`;
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b}</style></head><body class="${BODY_CLASSES}">${foundryWindow({ classes, title, body, width, height })}</body></html>`);
  const page = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(500);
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
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
