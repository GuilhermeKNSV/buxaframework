// Board 71 (owner 2026-11-22: "quests on the sheet look too much; a Quests tab at the bottom?"): the item page and the
// Quests page of the same sword, two options, on the real templates + CSS (prototype only).
// → design/review/71-quests-tab.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";
import { prepareItemSheetContext } from "../src/ui/sheets/item-sheet-context.mjs";
import { buildEvolutionView } from "../src/ui/sheets/evolution-view.mjs";
import { newEvolution, newQuest, readProgress, judgeQuest, setQuestValue, setEvolution } from "../src/core/items/evolutions.mjs";
import { defaultItemRules } from "../src/core/items/rules.mjs";
import { setGives } from "../src/ui/base/gives.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";
import { readGiveIcons } from "../src/core/gives/catalog.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pub = "D:/Foundry/Foundry Virtual Tabletop/resources/app/public/";
const icon = (p) => pathToFileURL(pub + p).href;
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
setGives(() => ({ cfg: defaultProgressionConfig(), icons: readGiveIcons(null), L: localize }));
Handlebars.registerHelper("localize", localize);
Handlebars.registerHelper("or", (...a) => a.slice(0, -1).some(Boolean));
Handlebars.registerPartial("bxf-evo-quest", readFileSync(`${root}templates/evolutions/quest.hbs`, "utf8"));
Handlebars.registerPartial("bxf-evo-section", readFileSync(`${root}templates/evolutions/section.hbs`, "utf8"));
const sheetTpl = Handlebars.compile(readFileSync(`${root}templates/item-sheet.hbs`, "utf8"));

const q = (id, type, need, extra = {}) => ({ ...newQuest(id, type), need: type === "counter" ? need : 1, ...extra });
const awakened = { ...newEvolution("awk"), name: "Awakened Blade", rarity: "uncommon", img: icon("icons/svg/sword.svg"), quests: [q("first", "check", 1, { name: "First Blood" })],
  reward: { increases: [{ id: "dd", target: { kind: "stat", key: "damageDealt", field: "value" }, mode: "flat", value: 2, activation: "equipped", discovery: "revealed" }] } };
const divine = { ...newEvolution("div"), name: "Divine Awakening", rarity: "divine", img: icon("icons/svg/sun.svg"),
  text: "The weapon has absorbed the power of countless battles. Its true form is almost ready to awaken.",
  quests: [
    q("gob", "counter", 20, { name: "Goblin Slayer", rarity: "rare", img: icon("icons/svg/skull.svg"), text: "Defeat 20 goblins with this blade." }),
    q("frag", "counter", 10, { name: "Ancient Fragments", rarity: "epic", img: icon("icons/svg/aura.svg"), text: "Collect 10 fragments of the shattered hilt from the Ashen Vaults." }),
    q("unb", "check", 1, { name: "Unbreakable", rarity: "legendary", img: icon("icons/svg/shield.svg"), text: "Survive the Warden's onslaught without falling." }),
    q("trial", "check", 1, { name: "The Final Trial", rarity: "divine", img: icon("icons/svg/sun.svg"), text: "Kneel before the Dawn Altar and offer the blade." })
  ], reward: { increases: [{ id: "hp", target: { kind: "resource", key: "hp", field: "value" }, mode: "percent", value: 20, activation: "passive", discovery: "revealed" }] } };
const blood = { ...newEvolution("blood"), name: "Bloodthirst", rarity: "mythical", quests: [q("feed", "counter", 3, { name: "Feed the Blade" })], reward: { moves: ["Item.a"] } };
const rules = { ...defaultItemRules(), rarity: "rare", typeLabel: "Longsword", evolutions: [awakened, divine, blood],
  dice: [{ id: "d1", name: "Slashing Damage", label: "Slashing Damage", mode: "fixed", count: 1, faces: 8, modifier: { kind: "none" }, bonus: 0, rollMode: "normal" }],
  increases: [{ id: "s", target: { kind: "attribute", key: "str", field: "value" }, mode: "flat", value: 1, activation: "equipped", discovery: "revealed" }],
  effects: [{ id: "e", text: "Glows faintly near the undead.", discovery: "revealed" }] };
let p = readProgress(null);
p = judgeQuest(rules, p, "awk", "first", "approve").progress;
p = setEvolution(rules, p, "awk", "unlock").progress;
p = judgeQuest(rules, p, "div", "gob", "approve").progress;
p = setQuestValue(rules, p, "div", "frag", 6).progress;
const W = 380;

function card({ page, summary }) {
  const ctx = prepareItemSheetContext({ item: { name: "Ancient Sword", img: icon("icons/weapons/swords/greatsword-guard-gold-worn.webp"), typeName: "Weapon", weight: 3, flagRules: rules, owned: true, actor: { abilities: {}, level: 5 } },
    isGM: false, localize, format, targetLabel: () => "Strength", resourceLabel: (id) => (id === "hp" ? "Health" : id) });
  const view = buildEvolutionView(rules, p, { L: localize, F: format, isOwner: true, resourceLabel: (id) => (id === "hp" ? "Health" : id), canPin: true, pinned: new Set(["div/frag"]) });
  ctx.evolutions = page === "quests" ? view : null;
  let html = sheetTpl(ctx);
  const tabs = `<nav class="bxf-ctabs"><button type="button" class="${page === "item" ? "is-on" : ""}"><i class="fa-solid fa-khanda" inert></i>Item</button><button type="button" class="${page === "quests" ? "is-on" : ""}"><i class="fa-solid fa-dna" inert></i>Evolutions<b>1 / 3</b></button></nav>`;
  const hint = summary && page === "item" ? `<button type="button" class="bxf-chint" style="--q: var(--bxf-rarity-divine); --qn: var(--bxf-rarity-divine-name)"><span class="bxf-chint__ic"><img src="${icon("icons/svg/sun.svg")}" alt=""></span><span class="bxf-chint__t"><b>Divine Awakening</b><small>1 / 4 quests · next: Ancient Fragments 6 / 10</small></span><i class="fa-solid fa-chevron-right" inert></i></button>` : "";
  html = html.replace('<footer class="bxf-card__foot">', `${hint}<footer class="bxf-card__foot">`).replace(/<\/article>\s*$/, `${tabs}</article>`);
  return `<div class="application bxf bxf-item-sheet themed theme-dark" data-page="${page}" style="position:relative;left:auto;top:auto;width:${W}px;max-height:none"><section class="window-content">${html}</section></div>`;
}

const CSS = `
.bxf .bxf-ctabs{position:relative;z-index:2;display:flex;border-top:1px solid color-mix(in srgb,var(--c) 35%,var(--bxf-line));background:color-mix(in srgb,var(--bxf-surface-0) 75%,transparent)}
.bxf .window-content .bxf-ctabs button{flex:1;height:38px;min-height:0;margin:0;display:flex;align-items:center;justify-content:center;gap:7px;border:0;border-radius:0;background:none;color:var(--bxf-ink-muted);font:600 13px var(--bxf-font-sans);letter-spacing:.04em;box-shadow:inset 0 2px 0 transparent;transition:none}
.bxf .window-content .bxf-ctabs button.is-on{color:var(--bxf-text-strong);box-shadow:inset 0 2px 0 var(--bxf-accent);background:color-mix(in srgb,var(--c) 10%,transparent)}
.bxf .bxf-ctabs button i{font-size:12px;color:var(--bxf-ink-faint)}.bxf .bxf-ctabs button.is-on i{color:var(--bxf-accent)}
.bxf .bxf-ctabs button b{font-weight:600;color:var(--bxf-accent);margin-left:2px}
/* quests page: only the head, then the evolutions */
.bxf[data-page=quests] .bxf-card__body > :not(.bxf-card__head):not(.bxf-rule):not(.bxf-evos){display:none}
.bxf[data-page=quests] .bxf-card__body > .bxf-rule ~ .bxf-rule{display:none}
.bxf[data-page=quests] .bxf-evos__cap{display:none}
.bxf .window-content .bxf-chint{width:100%;height:auto;min-height:0;margin:0;display:grid;grid-template-columns:26px minmax(0,1fr) 12px;gap:9px;align-items:center;padding:6px 8px;border:1px solid color-mix(in srgb,var(--q) 40%,var(--bxf-line));border-radius:0;background:color-mix(in srgb,var(--q) 8%,transparent);color:inherit;text-align:left;font:inherit;line-height:1.2;transition:none}
.bxf .bxf-chint__ic{width:26px;height:26px;display:flex;align-items:center;justify-content:center;border:1px solid var(--q);background:color-mix(in srgb,var(--q) 18%,var(--bxf-surface-0))}.bxf .bxf-chint__ic img{width:76%;height:76%;border:0;object-fit:contain}
.bxf .bxf-chint__t{min-width:0;display:flex;flex-direction:column}.bxf .bxf-chint__t b{font:600 13.5px var(--bxf-font-display);letter-spacing:.04em;text-transform:uppercase;color:var(--qn)}.bxf .bxf-chint__t small{font-size:12px;color:var(--bxf-ink-faint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bxf .bxf-chint > i{color:var(--bxf-ink-faint);font-size:11px}
`;
const col = (cap, html) => `<div><div class="cap">${cap}</div>${html}</div>`;
const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}
<style>body{margin:0;background:#2b2f37}.wrap{padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:14px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:#d9b25a;color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1640px}.lead b,.note b{color:#fff}.note{font-size:14px;color:#aab2c3}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:14px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;width:30px;height:30px;align-items:center;justify-content:center;background:#d9b25a;color:#1a1406;font-size:16px}
.rec{color:#d9b25a;font:600 13px var(--bxf-font-sans);letter-spacing:.06em}.row{display:flex;gap:26px;align-items:flex-start}
.cap{color:#9aa3b5;font:600 12.5px var(--bxf-font-sans);letter-spacing:.06em;text-transform:uppercase;margin-bottom:6px}.application{width:${W}px}.window-content{display:block}${CSS}</style>
</head><body class="${BODY_CLASSES}"><div class="wrap">
<div class="tag"><b>71</b>Evolutions on their own page</div>
<div class="lead">The item page shows only what the item does; its Evolutions move to a second page. Two tabs sit at the <b>bottom</b> of the sheet (only when the item has evolutions the player may see): <b>Item</b> and <b>Evolutions 1 / 3</b>. The sheet remembers the page per item; a quest's pin, the tracker and the GM cards work the same.</div>
<div class="h2"><i>A</i>Tabs only <span class="rec">RECOMMENDED</span></div>
<div class="note">The item page is exactly as it was before Evolutions existed; the tab's "1 / 3" is the only hint.</div>
<div class="row">${col("Item page", card({ page: "item" }))}${col("Evolutions page", card({ page: "quests" }))}</div>
<div class="h2"><i>B</i>Tabs, plus one line on the item page</div>
<div class="note">Same tabs; the item page also keeps one small line for the evolution in progress (its next quest and progress). Clicking it opens the Evolutions page.</div>
<div class="row">${col("Item page", card({ page: "item", summary: true }))}${col("Evolutions page", card({ page: "quests", summary: true }))}</div>
</div></body></html>`;
mkdirSync(`${root}design/review`, { recursive: true });
const file = `${root}design/review/71-quests-tab.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 940, height: 1000 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(500);
await page.screenshot({ path: `${root}design/review/71-quests-tab.png`, fullPage: true });
await browser.close();
console.log("board 71 written");
