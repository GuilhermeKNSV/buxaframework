// Browser preview (NOT Foundry) of the pinned quest tracker (board 70 C): the stack with three quests, one card pulled
// out, and the folded stack. Real templates + Foundry CSS over a mock scene.
// Usage: node tools/preview-quest-tracker.mjs → design/previews/quest-tracker.png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { questView } from "../src/ui/sheets/evolution-view.mjs";
import { newEvolution, newQuest, readProgress, setQuestValue } from "../src/core/items/evolutions.mjs";
import { defaultItemRules } from "../src/core/items/rules.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pub = "D:/Foundry/Foundry Virtual Tabletop/resources/app/public/";
const icon = (p) => pathToFileURL(pub + p).href;
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
Handlebars.registerHelper("localize", localize);
Handlebars.registerPartial("bxf-evo-quest", readFileSync(`${root}templates/evolutions/quest.hbs`, "utf8"));
const tpl = Handlebars.compile(readFileSync(`${root}templates/evolutions/tracker.hbs`, "utf8"));

const q = (id, type, need, extra) => ({ ...newQuest(id, type), need: type === "counter" ? need : 1, ...extra });
const evo = { ...newEvolution("div"), name: "Divine Awakening", quests: [
  q("frag", "counter", 10, { name: "Ancient Fragments", rarity: "epic", img: icon("icons/svg/aura.svg") }),
  q("unb", "check", 1, { name: "Unbreakable", rarity: "legendary", img: icon("icons/svg/shield.svg") }),
  q("flame", "counter", 20, { name: "Master the Flame of the Old Kings", rarity: "rare", img: icon("icons/svg/fire.svg") }),
  q("wood", "counter", 5, { name: "Gather Firewood", rarity: "common" })
] };
const rules = { ...defaultItemRules(), evolutions: [evo] };
let p = readProgress(null);
p = setQuestValue(rules, p, "div", "frag", 6).progress;
p = setQuestValue(rules, p, "div", "unb", 1).progress;
p = setQuestValue(rules, p, "div", "flame", 14).progress;
p = setQuestValue(rules, p, "div", "wood", 5).progress;
const card = (i, from) => ({ ...questView(evo, evo.quests[i], i, p, { L: localize, F: format, isOwner: true, pinned: new Set([`div/${evo.quests[i].id}`]), canPin: true }), compact: true, item: "Actor.a.Item.s", evoName: from });
const open = { collapsed: false, dock: { x: 560, y: 12 }, docked: [card(0, "Ancient Sword · Divine Awakening"), card(2, "Fire Bolt · Inferno"), card(1, "Ancient Sword · Divine Awakening")], loose: [{ x: 70, y: 180, quest: card(3, "Camp Kit · Homestead") }] };
const folded = { ...open, collapsed: true, dock: { x: 560, y: 380 }, loose: [] };

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}
<style>body{margin:0;background:#1d241c}.scene{position:relative;width:1000px;height:560px;overflow:hidden;background:radial-gradient(60% 70% at 40% 50%,#3c4a3a,#1d241c 70%)}
.side{position:absolute;right:0;top:0;bottom:0;width:150px;background:rgba(10,12,18,.92);border-left:1px solid #333b4e}.ctl{position:absolute;left:8px;top:8px;width:40px;height:240px;background:rgba(10,12,18,.8);border:1px solid #333b4e}
.bxf.bxf-qtrack{position:absolute}</style></head><body class="${BODY_CLASSES}">
<div class="scene"><div class="ctl"></div><div class="side"></div><div class="bxf bxf-qtrack">${tpl(open)}</div><div class="bxf bxf-qtrack">${tpl(folded)}</div></div></body></html>`;
mkdirSync(`${root}design/previews`, { recursive: true });
const file = `${root}design/previews/quest-tracker.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 560 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(300);
await page.screenshot({ path: `${root}design/previews/quest-tracker.png` });
const problems = await lintLayout(page, ".scene");
for (const x of problems) console.log(`quest-tracker: ${x}`);
await browser.close();
console.log(problems.length ? `${problems.length} layout problem(s).` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(problems.length ? 1 : 0);
