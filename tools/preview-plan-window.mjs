// Preview + layout check of the planner window (board 52 B): formation board with a 2×2 boss, goblins, the party;
// units with copies; the actor search. Usage: node tools/preview-plan-window.mjs → design/previews/plan-window*.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { applyPlans, emptyPlans, PARTY } from "../src/core/combat/plans.mjs";
import { buildPlanWindow } from "../src/ui/combat/plan-window-context.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const F = (key, d) => L(key).replace(/\{(\w+)\}/g, (_, k) => d[k]);
Handlebars.registerHelper("localize", L);
const tpl = Handlebars.compile(readFileSync(`${root}templates/apps/plan-window.hbs`, "utf8"));
const T = (p) => pathToFileURL(`D:/Foundrydata/Data/systems/dnd5e/tokens/${p}`).href;

const state = [
  { type: "addPlan", id: "p", name: "Ogre's lair" },
  { type: "addUnit", plan: "p", id: "o", actor: "OGRE" }, { type: "addUnit", plan: "p", id: "g", actor: "GOB" }, { type: "copies", plan: "p", unit: "g", n: 3 },
  { type: "addUnit", plan: "p", id: "a", actor: "ARCH" }, { type: "copies", plan: "p", unit: "a", n: 2 }, { type: "hidden", plan: "p", unit: "a", value: false },
  { type: "addUnit", plan: "p", id: "pt", actor: PARTY }, { type: "note", id: "p", value: "The ogre waits behind the goblins; archers on the ledge." }
].reduce((s, a) => applyPlans(s, a).plans, emptyPlans());
const actors = {
  OGRE: { name: "Ogre Warlord of the Ashen Hills", img: T("giant/Ettin.webp"), boss: true, w: 2, h: 2, npc: true },
  GOB: { name: "Goblin", img: T("humanoid/Goblin.webp"), w: 1, h: 1, npc: true },
  ARCH: { name: "Goblin Archer", img: T("humanoid/Hobgoblin.webp"), w: 1, h: 1, npc: true }
};
const ctx = buildPlanWindow({
  plan: state.plans[0], actor: (id) => actors[id] ?? null, party: [{ name: "Aria", img: T("humanoid/Acolyte.webp") }, { name: "Borin" }, { name: "Cam" }, { name: "Dee" }],
  query: "", actors: Object.entries(actors).map(([id, a]) => ({ id, ...a }))
}, { localize: L, format: F });

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [suffix, width] of [["", 820], ["-narrow", 560]]) {
  const file = `${root}design/previews/plan-window${suffix}.html`;
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;display:block}</style></head><body class="${BODY_CLASSES}"><div id="w">${foundryWindow({ classes: "bxf bxf-pw-window", title: "Plan · Ogre's lair", body: tpl(ctx), width, height: 0 }).replace(/height:0px;/, "height:auto;")}</div></body></html>`);
  const p = await browser.newPage({ viewport: { width: width + 40, height: 1100 } });
  await p.goto(pathToFileURL(file).href);
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${root}design/previews/plan-window${suffix}.png`, fullPage: true });
  const problems = await lintLayout(p, "#w .window-content");
  failures += problems.length;
  console.log(`plan-window${suffix}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const x of problems) console.log(`   - ${x}`);
  await p.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
