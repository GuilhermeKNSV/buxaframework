// Browser preview (NOT Foundry) of the combat dice chat card: waiting for a target, waiting for a defense, rolled and
// applied, a CD test. Real template + Foundry CSS, at the chat's width and a narrow one.
// Usage: node tools/preview-combat-card.mjs → design/previews/combat-card(-narrow).png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { combatCardView } from "../src/ui/chat/combat-card.mjs";
import { newAttack, newResult } from "../src/core/attacks/attacks.mjs";
import { defaultCombatDefaults } from "../src/core/attacks/defaults.mjs";
import { newSession, addTargets, setCounter, addRolls, markApplied, decideAlone } from "../src/core/attacks/session.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (k) => k.split(".").reduce((o, x) => o?.[x], en) ?? k;
const F = (k, d) => String(L(k)).replace(/\{(\w+)\}/g, (_, x) => d?.[x] ?? "");
Handlebars.registerHelper("localize", L);
Handlebars.registerHelper("or", (...a) => a.slice(0, -1).some(Boolean));
Handlebars.registerPartial("bxf-atk-apply", readFileSync(`${root}templates/chat/combat-card-apply.hbs`, "utf8"));
const tpl = Handlebars.compile(readFileSync(`${root}templates/chat/combat-card.hbs`, "utf8"));

const names = { "Actor.g1": "Goblin", "Actor.g2": "Goblin Archer", "Item.bleed": "Bleeding" };
const opts = (me, owned = []) => ({ L, F, me, owns: (u) => owned.includes(u), nameOf: (u) => names[u] ?? "?", resName: (id) => ({ mp: "MP" }[id] ?? id) });
const die = (id, count, faces, label) => ({ id, label, mode: "fixed", count, faces, modifier: { kind: "none" }, bonus: 0, purpose: "damage" });
const a = newAttack("normal", "Normal attack", "x");
a.test.multi = true;
a.test.dodged = "half";
a.results = [newResult("sweep", "range", { from: 1, to: 15, name: "Sweep", dice: [die("d1", 2, 2, "Slashing")] }), newResult("strong", "range", { from: 16, to: null, name: "Strong", dice: [die("d2", 1, 10, "Slashing")], attached: [{ id: "e", uuid: "Item.bleed", target: "target" }], steal: { amount: "damage", resource: "mp" } })];
const s0 = newSession({ item: "i", attack: "normal", name: "Normal attack", actor: "Actor.hero", user: "p1", test: { formula: "1d20+3[Attack]", faces: [17], total: 20, natural: 17, mode: "advantage", why: ["Ring of Webs · vs Spiders"] } });
const s1 = addTargets(s0, [{ actor: "Actor.g1", name: "Goblin" }, { actor: "Actor.g2", name: "Goblin Archer" }], { multi: true }).session;
const s2 = setCounter(s1, "Actor.g1", { formula: "1d20+2", faces: [9], total: 11 }, a, defaultCombatDefaults());
const s3 = markApplied(addRolls(setCounter(s2, "Actor.g2", { formula: "1d20+2", faces: [19], total: 21 }, a, defaultCombatDefaults()), [{ id: "strong.d2", result: "strong", entry: "d2", label: "Slashing", purpose: "damage", formula: "1d10", total: 10, max: 10 }]), "strong.d2", "Actor.g1", { kind: "damage", amount: 10, delta: 10 });
const s3b = markApplied(s3, "fx:strong", "Actor.g2", { kind: "extras", effects: [], stacks: [], steal: { resource: "mp", amount: 10 } });
const cd = newAttack("jump", "Leap", "y");
Object.assign(cd.test, { against: "cd", cd: { op: "atLeast", value: 15, max: null } });
cd.results = [newResult("y", "hit", { dice: [die("h", 1, 6, "Impact")] })];
const s4 = decideAlone({ ...s0, name: "Leap" }, cd, defaultCombatDefaults());
const shots = [
  combatCardView(s0, a, opts({ id: "p1" })),
  combatCardView(s2, a, opts({ id: "gm", isGM: true })),
  combatCardView(s3b, a, opts({ id: "gm", isGM: true })),
  combatCardView(s4, cd, opts({ id: "p1" }))
];

let failures = 0;
mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
for (const [suffix, width] of [["", 300], ["-narrow", 240]]) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}
<style>body{margin:0;padding:20px;background:#1d2027;display:flex;gap:16px;align-items:flex-start}.msg{width:${width}px;background:#11141b;padding:8px;border:1px solid #333b4e}</style>
</head><body class="${BODY_CLASSES}">${shots.map((v) => `<div class="msg">${tpl(v)}</div>`).join("")}</body></html>`;
  const file = `${root}design/previews/combat-card${suffix}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: 4 * (width + 40) + 40, height: 400 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${root}design/previews/combat-card${suffix}.png`, fullPage: true });
  const problems = await lintLayout(page, "body");
  for (const x of problems) console.log(`combat-card${suffix}: ${x}`);
  failures += problems.length;
  await page.close();
}
await browser.close();
console.log(failures ? `${failures} layout problem(s).` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
