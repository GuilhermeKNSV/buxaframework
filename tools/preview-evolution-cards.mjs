// Browser preview (NOT Foundry) of the Evolution Quests chat cards (board 70 C): quest finished, evolution ready,
// a settled card, the unlock. Real template + Foundry CSS, at the chat's width and a narrow one.
// Usage: node tools/preview-evolution-cards.mjs → design/previews/evolution-cards(-narrow).png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { createEvolutionCards } from "../src/ui/chat/evolution-cards.mjs";
import { newEvolution, newQuest, readProgress, judgeQuest, setQuestValue } from "../src/core/items/evolutions.mjs";
import { defaultItemRules } from "../src/core/items/rules.mjs";
import { setGives } from "../src/ui/base/gives.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";
import { readGiveIcons } from "../src/core/gives/catalog.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
setGives(() => ({ cfg: defaultProgressionConfig(), icons: readGiveIcons(null), L: localize }));
const env = { game: { i18n: { localize, format } } };
const cards = createEvolutionCards({ env, resourceLabel: (id) => (id === "hp" ? "Health" : id) });
const tpl = Handlebars.compile(readFileSync(`${root}templates/chat/evolution-card.hbs`, "utf8"));

const evo = { ...newEvolution("div"), name: "Divine Awakening", rarity: "divine",
  quests: [{ ...newQuest("gob", "counter"), name: "Goblin Slayer", rarity: "rare", need: 20 }, { ...newQuest("frag", "counter"), name: "Ancient Fragments of the Shattered Hilt", rarity: "epic", need: 10 }, { ...newQuest("unb", "check"), name: "Unbreakable", rarity: "legendary" }, { ...newQuest("trial", "check"), name: "The Final Trial", rarity: "divine" }],
  reward: { increases: [{ id: "hp", target: { kind: "resource", key: "hp", field: "value" }, mode: "percent", value: 20, activation: "passive", discovery: "revealed" }], moves: ["Item.a", "Item.b"] } };
const rules = { ...defaultItemRules(), evolutions: [evo] };
let p = readProgress(null);
p = judgeQuest(rules, p, "div", "gob", "approve").progress;
p = setQuestValue(rules, p, "div", "frag", 10).progress;
const all = ["gob", "frag", "unb", "trial"].reduce((acc, id) => judgeQuest(rules, acc, "div", id, "approve").progress, readProgress(null));
const item = { name: "Ancient Sword", actor: { name: "Aria Vell" } };
const by = { name: "Gui" };
const shots = [
  cards.view({ kind: "quest", item, evo: "div", quest: "frag", by, rules, progress: p }),
  cards.view({ kind: "evolution", item, evo: "div", by, rules, progress: all }),
  cards.view({ kind: "quest", item, evo: "div", quest: "frag", by, rules, progress: p }, { result: format("BUXA.Evo.Res.rejected", { gm: "GM" }), resultTone: "bad" }),
  cards.view({ kind: "evolution", item, evo: "div", by, rules, progress: all }, { unlocked: true })
];

let failures = 0;
mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
for (const [suffix, width] of [["", 300], ["-narrow", 240]]) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}
<style>body{margin:0;padding:20px;background:#1d2027;display:flex;gap:16px;align-items:flex-start}.msg{width:${width}px;background:#11141b;padding:8px;border:1px solid #333b4e}</style>
</head><body class="${BODY_CLASSES}">${shots.map((s) => `<div class="msg">${tpl(s)}</div>`).join("")}</body></html>`;
  const file = `${root}design/previews/evolution-cards${suffix}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: 4 * (width + 40) + 40, height: 400 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${root}design/previews/evolution-cards${suffix}.png`, fullPage: true });
  const problems = await lintLayout(page, "body");
  for (const x of problems) console.log(`evolution-cards${suffix}: ${x}`);
  failures += problems.length;
  await page.close();
}
await browser.close();
console.log(failures ? `${failures} layout problem(s).` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
