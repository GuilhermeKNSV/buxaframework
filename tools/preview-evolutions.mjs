// Browser preview (NOT Foundry) of the Evolutions section on the item sheet (board 70 A/B): the owner's view with
// Divine Awakening open (approved, counting, full, waiting, locked quests), the GM's view (a secret evolution), and
// the quest looks by rarity. Real templates + Foundry CSS, at the sheet's width and a narrow one.
// Usage: node tools/preview-evolutions.mjs → design/previews/evolutions(-narrow).png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { prepareItemSheetContext } from "../src/ui/sheets/item-sheet-context.mjs";
import { buildEvolutionView, questView } from "../src/ui/sheets/evolution-view.mjs";
import { newEvolution, newQuest, readProgress, judgeQuest, setQuestValue, askQuest, setEvolution } from "../src/core/items/evolutions.mjs";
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
Handlebars.registerHelper("eq", (a, b) => a === b);
Handlebars.registerPartial("bxf-rich", readFileSync(`${root}templates/rich-text.hbs`, "utf8"));
Handlebars.registerHelper("or", (...a) => a.slice(0, -1).some(Boolean));
Handlebars.registerPartial("bxf-evo-quest", readFileSync(`${root}templates/evolutions/quest.hbs`, "utf8"));
Handlebars.registerPartial("bxf-evo-section", readFileSync(`${root}templates/evolutions/section.hbs`, "utf8"));
const sheetTpl = Handlebars.compile(readFileSync(`${root}templates/item-sheet.hbs`, "utf8"));
const questTpl = Handlebars.compile(readFileSync(`${root}templates/evolutions/quest.hbs`, "utf8"));

const q = (id, type, need, extra = {}) => ({ ...newQuest(id, type), need: type === "counter" ? need : 1, ...extra });
const hp = { id: "hp", target: { kind: "resource", key: "hp", field: "value" }, mode: "percent", value: 20, activation: "passive", discovery: "revealed" };
const awakened = { ...newEvolution("awk"), name: "Awakened Blade", rarity: "uncommon", img: icon("icons/svg/sword.svg"), quests: [q("first", "check", 1, { name: "First Blood" })],
  reward: { increases: [{ ...hp, id: "dd", target: { kind: "stat", key: "damageDealt", field: "value" }, mode: "flat", value: 2 }] } };
const divine = { ...newEvolution("div"), name: "Divine Awakening", rarity: "divine", img: icon("icons/svg/sun.svg"), inOrder: false, show: "all",
  text: "The weapon has absorbed the power of countless battles. Its true form is almost ready to awaken.",
  quests: [
    q("gob", "counter", 20, { name: "Goblin Slayer", rarity: "rare", img: icon("icons/svg/skull.svg"), text: "Your weapon has tasted the blood of countless enemies, but it still hasn't reached its true potential. Defeat 20 goblins with it." }),
    q("frag", "counter", 10, { name: "Ancient Fragments", rarity: "epic", img: icon("icons/svg/aura.svg"), text: "Collect 10 fragments of the shattered hilt from the Ashen Vaults." }),
    q("unb", "check", 1, { name: "Unbreakable", rarity: "legendary", img: icon("icons/svg/shield.svg"), text: "Survive the Warden's onslaught without falling." }),
    q("trial", "check", 1, { name: "The Final Trial", rarity: "divine", img: icon("icons/svg/sun.svg"), text: "Kneel before the Dawn Altar and offer the blade." })
  ], reward: { increases: [hp] } };
const ordered = { ...divine, inOrder: true };
const secret = { ...newEvolution("blood"), name: "Bloodthirst", rarity: "mythical", show: "secret", quests: [q("feed", "counter", 3, { name: "Feed the Blade" })], reward: { moves: ["Item.a"] } };
const rules = (evos) => ({ ...defaultItemRules(), rarity: "rare", typeLabel: "Longsword", evolutions: evos,
  dice: [{ id: "d1", name: "Slashing Damage", label: "Slashing Damage", mode: "fixed", count: 1, faces: 8, modifier: { kind: "none" }, bonus: 0, rollMode: "normal" }] });

// Owner: Awakened Blade unlocked; Divine Awakening with one approved, one counting, one full, the trial locked in order.
const r1 = rules([awakened, ordered, secret]);
let p = readProgress(null);
p = judgeQuest(r1, p, "awk", "first", "approve").progress;
p = setEvolution(r1, p, "awk", "unlock").progress;
p = judgeQuest(r1, p, "div", "gob", "approve").progress;
p = setQuestValue(r1, p, "div", "frag", 6).progress;
const opts = (o) => ({ L: localize, F: format, resourceLabel: (id) => (id === "hp" ? "Health" : id), canPin: true, pinned: new Set(["div/frag"]), ...o });
// A second owner state: fragments full (Finish), unbreakable waiting (any order).
const r2 = rules([divine]);
let p2 = readProgress(null);
p2 = setQuestValue(r2, p2, "div", "frag", 10).progress;
p2 = setQuestValue(r2, p2, "div", "unb", 1).progress;
p2 = askQuest(r2, p2, "div", "unb").progress;

// Ready but nobody asked (after a "Not yet"): the owner sees "Ask the GM".
const p3 = ["gob", "frag", "unb", "trial"].reduce((acc, id) => judgeQuest(r2, acc, "div", id, "approve").progress, readProgress(null));

function sheet(r, prog, o, width) {
  const ctx = prepareItemSheetContext({ item: { name: "Ancient Sword", img: icon("icons/weapons/swords/greatsword-guard-gold-worn.webp"), typeName: "Weapon", weight: 3, flagRules: r, owned: true, actor: { abilities: {}, level: 5 } },
    isGM: o.isGM, localize, format, targetLabel: () => "Strength", resourceLabel: (id) => (id === "hp" ? "Health" : id) });
  const view = buildEvolutionView(r, prog, opts(o));
  // Board 71: the evolutions are a page of their own behind the bottom tabs.
  ctx.evolutions = o.page === "item" ? null : view;
  ctx.evoTab = { on: o.page !== "item", count: view.count, itemLabel: "Item", itemIcon: "khanda", evoLabel: "Evolutions" };
  return `<div class="application bxf bxf-item-sheet themed theme-dark" style="position:relative;left:auto;top:auto;width:${width}px;max-height:none"><section class="window-content">${sheetTpl(ctx)}</section></div>`;
}
const looks = ["common", "uncommon", "rare", "epic", "legendary", "divine", "mythical"].map((r, i) => {
  const quest = q(`l${i}`, i % 2 ? "check" : "counter", 5, { name: `${r[0].toUpperCase()}${r.slice(1)} quest`, rarity: r, text: "A short objective written by the GM.", img: icon("icons/svg/target.svg") });
  return questView({ id: "x", name: "Look", quests: [quest] }, quest, 0, readProgress(null), opts({ isOwner: true }));
});
const custom = q("cur", "counter", 1, { name: "Forbidden Pact", rarity: "mythical", text: "Feed the blade the blood of an innocent. It will remember.", img: icon("icons/svg/blood.svg"), look: { accent: "#b0172b", banner: icon("icons/svg/skull.svg") } });
looks.push(questView({ id: "x", name: "Look", quests: [custom] }, custom, 0, readProgress(null), opts({ isOwner: true })));

let failures = 0;
mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
for (const [suffix, width] of [["", 380], ["-narrow", 300]]) {
  const col = (cap, html) => `<div><div class="cap">${cap}</div>${html}</div>`;
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}
<style>body{margin:0;padding:20px;background:#1d2027;display:flex;gap:24px;align-items:flex-start}.application{width:${width}px}.window-content{display:block}.cap{color:#9aa3b5;font:600 12px sans-serif;margin-bottom:6px;text-transform:uppercase}.looks{width:${width}px;display:flex;flex-direction:column;gap:8px}</style>
</head><body class="${BODY_CLASSES}">
${col("Owner · item page", sheet(r1, p, { isOwner: true, page: "item" }, width))}
${col("Owner · in order", sheet(r1, p, { isOwner: true }, width))}
${col("Owner · full and waiting", sheet(r2, p2, { isOwner: true, open: new Set(["div"]) }, width))}
${col("Owner · ready, not asked", sheet(r2, p3, { isOwner: true, open: new Set() }, width))}
${col("GM · secret shown", sheet(r1, p, { isGM: true, isOwner: true, open: new Set(["blood"]) }, width))}
${col("Quest looks", `<div class="bxf looks">${looks.map((v) => questTpl(v)).join("")}</div>`)}
</body></html>`;
  const file = `${root}design/previews/evolutions${suffix}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: 6 * (width + 24) + 40, height: 1300 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${root}design/previews/evolutions${suffix}.png`, fullPage: true });
  const problems = await lintLayout(page, "body");
  for (const x of problems) console.log(`evolutions${suffix}: ${x}`);
  failures += problems.length;
  await page.close();
}
await browser.close();
console.log(failures ? `${failures} layout problem(s).` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
