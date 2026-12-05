// Browser preview (NOT Foundry) of dice over tokens (board 114 A): the real dice layer runs on a mock map (happy-dom),
// its dice are drawn with Foundry CSS + Buxa CSS. Three moments: waiting for a target, the goblin dodges and loses,
// damage applied. Usage: node tools/preview-dice-layer.mjs → design/previews/dice-layer.png. Exit 1 on layout problems.
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Window } from "happy-dom";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { installDiceLayer } from "../src/ui/combat/dice-layer.mjs";
import { newAttack } from "../src/core/attacks/attacks.mjs";
import { defaultCombatDefaults } from "../src/core/attacks/defaults.mjs";
import { newSession, addTargets, setCounter, addRolls, markApplied } from "../src/core/attacks/session.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const win = new Window();
const document = win.document;
const a = newAttack("normal", "Normal attack", "hit");
a.test.label = "Normal attack";
a.test.counter.label = "Dodge";
a.results[0].name = "Sweep";
a.results[0].dice = [{ id: "d1", label: "2d2", mode: "fixed", count: 2, faces: 2, modifier: { kind: "none" }, bonus: 0, purpose: "damage" }];
const D = defaultCombatDefaults();
const sess = (actor) => newSession({ item: "i", attack: "normal", name: "Normal attack", actor, user: "p1", test: { formula: "1d20", faces: [17], total: 17, natural: 17, mode: "normal" } });
const s1 = sess("Actor.a1");
const s2 = setCounter(addTargets(sess("Actor.a2"), [{ actor: "Actor.g2" }]).session, "Actor.g2", { formula: "1d20", faces: [12], total: 12 }, a, D);
const s3 = markApplied(addRolls(setCounter(addTargets(sess("Actor.a3"), [{ actor: "Actor.g3" }]).session, "Actor.g3", { formula: "1d20", faces: [12], total: 12 }, a, D),
  [{ id: "hit.d1", result: "hit", entry: "d1", label: "2d2", purpose: "damage", formula: "2d2", total: 3, max: 4 }]), "hit.d1", "Actor.g3", { kind: "damage", amount: 3, delta: 3 });
const tokens = [];
const tok = (id, actor, x, y, name, enemy) => { const t = { id, x, y, w: 80, h: 80, center: { x: x + 40, y: y + 40 }, visible: true, actor: { uuid: actor }, document: { uuid: `Scene.s.Token.${id}`, name }, name, enemy }; tokens.push(t); return t; };
tok("a1", "Actor.a1", 60, 170, "Aria"); tok("g1", "Actor.g1", 250, 130, "Goblin", true);
tok("a2", "Actor.a2", 440, 170, "Aria"); tok("g2", "Actor.g2", 640, 130, "Goblin", true);
tok("a3", "Actor.a3", 840, 170, "Aria"); tok("g3", "Actor.g3", 1040, 130, "Goblin", true);
let pending = null;
const env = {
  document, matchMedia: () => ({ matches: true }), setTimeout, setInterval, clearInterval, requestAnimationFrame: (fn) => { pending = fn; return 1; },
  game: { user: { id: "p1", isGM: false }, i18n: { localize: (k) => (k.endsWith("Applied") ? "applied" : "Roll the results") } },
  foundry: { utils: { fromUuidSync: () => null } },
  canvas: { ready: true, tokens: { placeables: tokens }, clientCoordinatesFromCanvas: (p) => ({ x: p.x + 20, y: p.y + 20 }) },
  Hooks: { on: () => {} }
};
const flow = { load: async () => ({ attack: a }) };
const layer = installDiceLayer({ env, flow, settings: () => ({ diceOverTokens: true, linger: 30 }), enabled: () => true, why: (r) => r, notify: { warn() {} } });
let n = 0;
for (const s of [s1, s2, s3]) await layer.sync({ id: `m${(n += 1)}`, visible: true, speaker: { token: null }, flags: { buxaframework: { combatUse: s } } });
// The layer places dice on its animation frame; run its placement once by hand.
pending?.();
const dice = document.body.innerHTML;
const board = tokens.map((t) => `<div class="tok${t.enemy ? " is-enemy" : ""}" style="left:${t.x + 20}px;top:${t.y + 20}px"><span>${t.name}</span></div>`).join("");

mkdirSync(`${root}design/previews`, { recursive: true });
const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}
<style>body{margin:0;width:1180px;height:320px;background:#20232b;background-image:linear-gradient(#2a2e38 1px,transparent 1px),linear-gradient(90deg,#2a2e38 1px,transparent 1px);background-size:40px 40px}
.tok{position:fixed;width:80px;height:80px;border:2px solid #5b8fd6;background:#27324a;display:flex;align-items:flex-end;justify-content:center;font:700 11px sans-serif;color:#fff}.tok.is-enemy{border-color:#d66b5b;background:#3a2a2a}.tok span{padding-bottom:4px}</style>
</head><body class="${BODY_CLASSES}">${board}${dice}</body></html>`;
const file = `${root}design/previews/dice-layer.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1180, height: 320 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(400);
await page.screenshot({ path: `${root}design/previews/dice-layer.png` });
const problems = await lintLayout(page, "body");
for (const x of problems) console.log(`dice-layer: ${x}`);
await browser.close();
console.log(problems.length ? `${problems.length} layout problem(s).` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(problems.length ? 1 : 0);
