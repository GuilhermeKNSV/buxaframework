// Preview of the roll cards (board 55 B) with Foundry's CSS and chat markup, and a real drag test of the GM's
// "drag a total onto a creature" on a combat-pane row: let go = damage; hold, then the green slot = heal.
// Usage: node tools/preview-roll-cards.mjs → design/previews/roll-cards*.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { rollView } from "../src/core/dice/roll-view.mjs";
import { rollCardHtml } from "../src/ui/chat/roll-cards.mjs";
import { useCardHtml } from "../src/ui/chat/use-card.mjs";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const T = (p) => pathToFileURL(`D:/Foundrydata/Data/systems/dnd5e/tokens/${p}`).href;
const d = (faces, results, modifiers = []) => ({ class: "Die", faces, modifiers, results: results.map((r) => (typeof r === "number" ? { result: r, active: true } : r)) });
const op = (o) => ({ class: "OperatorTerm", operator: o });
const n = (number) => ({ class: "NumericTerm", number });
const msgs = [
  { who: "Aria Vel", img: T("humanoid/Acolyte.webp"), flavor: "Strength", formula: "1d20 + 1", view: rollView([d(20, [13]), op("+"), n(1)], { total: 14 }) },
  { who: "Aria Vel", img: T("humanoid/Acolyte.webp"), flavor: "Dexterity · advantage", formula: "2d20kh + 4", view: rollView([d(20, [{ result: 20, active: true }, { result: 7, active: false, discarded: true }], ["kh"]), op("+"), n(4)], { total: 24 }) },
  { who: "aaaaaaaaaaaaaaaaaaaaaa", img: T("humanoid/Acolyte.webp"), flavor: useCardHtml({ actorName: "aaaa", itemName: "Wand of Storms", rarity: "epic", charges: { remaining: 1, max: 2 }, localize: L, format: (k, d) => L(k).replace(/\{(\w+)\}/g, (_, x) => d[x]) }), formula: "5d20 + 40", view: rollView([d(20, [2, 13, 3, 11, 19]), op("+"), n(40)], { total: 88 }) },
  { who: "Ogre Warlord", img: T("giant/Ettin.webp"), flavor: "Greataxe", formula: "2d12 + 5", view: { ...rollView([d(12, [8, 4]), op("+"), n(5)], { total: 17, damage: true }), type: "Slashing" } }
];
// The message as dnd5e draws it (avatar, name, subtitle, then the flavor in the header).
const card = (m) => `<li class="chat-message message flexcol dnd5e2"><header class="message-header flexrow"><h4 class="message-sender"><span class="avatar"><img src="${m.img}" alt=""></span><span class="name-stacked"><span class="title">${m.who}</span><span class="subtitle">Gamemaster</span></span></h4><span class="message-metadata"><time class="message-timestamp">now</time></span><span class="flavor-text">${m.flavor}</span></header>
<div class="message-content"><div class="dice-roll bxf-rolled" data-action="expandRoll"><div class="dice-result">${rollCardHtml(m.view, { localize: L, isGM: true })}<div class="dice-formula">${m.formula}</div><div class="dice-tooltip"></div><h4 class="dice-total">${m.view.total}</h4></div></div></div></li>`;
const page = (body, extra = "") => `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;display:flex;gap:30px;align-items:flex-start}
.dice-roll.bxf-rolled .dice-formula,.dice-roll.bxf-rolled .dice-total{display:none}</style></head><body class="${BODY_CLASSES}">${body}${extra}</body></html>`;
const chat = `<section id="chat" class="sidebar-tab chat" style="width:300px"><ol id="chat-log" class="chat-log plain">${msgs.map(card).join("")}</ol></section>`;

mkdirSync(`${root}design/previews`, { recursive: true });
const file = `${root}design/previews/roll-cards.html`;
// The real drag module, with a combat pane row as the creature (the map needs Foundry's canvas).
const rows = `<section class="bxf bxf-cp" style="width:300px;margin-top:220px;background:#0b0f1a"><ol class="bxf-cp__rows"><li data-cid="C1" style="display:flex;align-items:center;gap:8px;height:52px;padding:0 10px;color:#fff;font:600 13px Barlow;list-style:none">Goblin · 7/7</li></ol></section>`;
const script = `<script type="module">
import { createRollDrag } from "${pathToFileURL(`${root}src/ui/chat/roll-drag.mjs`).href}";
window.applied = [];
const actor = { system: { attributes: { hp: { value: 7, max: 7 } } }, applyDamage: async (n) => window.applied.push(n) };
const env = Object.assign(window, { game: { user: { isGM: true }, i18n: { localize: (k) => k, format: (k, d) => k + ":" + JSON.stringify(d) },
  combat: { combatants: { get: (id) => (id === "C1" ? { id, actor, name: "Goblin" } : null) } } } });
const drag = createRollDrag({ env });
document.addEventListener("pointerdown", (e) => { const t = e.target.closest("[data-bxf-total]"); if (t) drag.start(e, Number(t.dataset.bxfTotal), t); });
</script>`;
writeFileSync(file, page(`<div style="display:flex;flex-direction:column">${chat}</div>${rows}`, script));
const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
const p = await browser.newPage({ viewport: { width: 760, height: 700 } });
await p.goto(pathToFileURL(file).href);
await p.waitForTimeout(500);
await p.screenshot({ path: `${root}design/previews/roll-cards.png` });
const total = await p.locator("[data-bxf-total]").nth(2).boundingBox();
const row = await p.locator("[data-cid='C1']").boundingBox();
const at = (b) => [b.x + b.width / 2, b.y + b.height / 2];
// Damage: drag and let go on the row.
await p.mouse.move(...at(total)); await p.mouse.down();
await p.mouse.move(at(total)[0] + 30, at(total)[1] + 10, { steps: 4 });
await p.mouse.move(...at(row), { steps: 12 });
await p.waitForTimeout(150);
await p.screenshot({ path: `${root}design/previews/roll-cards-damage.png` });
await p.mouse.up();
// Heal: drag, hold still, then into the green slot.
await p.mouse.move(...at(total)); await p.mouse.down();
await p.mouse.move(at(total)[0] + 30, at(total)[1] + 10, { steps: 4 });
await p.mouse.move(...at(row), { steps: 12 });
await p.waitForTimeout(700);
const slot = await p.locator(".bxf-roll-heal").boundingBox();
await p.mouse.move(...at(slot), { steps: 8 });
await p.waitForTimeout(100);
await p.screenshot({ path: `${root}design/previews/roll-cards-heal.png` });
await p.mouse.up();
// Heal again, leaving the row on the way (a detour below it, through the gap) before reaching the slot.
await p.mouse.move(...at(total)); await p.mouse.down();
await p.mouse.move(at(total)[0] + 30, at(total)[1] + 10, { steps: 4 });
await p.mouse.move(...at(row), { steps: 12 });
await p.waitForTimeout(700);
const slot2 = await p.locator(".bxf-roll-heal").boundingBox();
await p.mouse.move(row.x + row.width - 4, row.y + row.height + 14, { steps: 6 });
await p.mouse.move(slot2.x - 6, slot2.y + slot2.height + 10, { steps: 6 });
const stillThere = await p.locator(".bxf-roll-heal").isVisible();
await p.mouse.move(...at(slot2), { steps: 6 });
await p.mouse.up();
// Let go in the gap between the row and the slot: nothing.
await p.mouse.move(...at(total)); await p.mouse.down();
await p.mouse.move(at(total)[0] + 30, at(total)[1] + 10, { steps: 4 });
await p.mouse.move(...at(row), { steps: 12 });
await p.waitForTimeout(700);
const slot3 = await p.locator(".bxf-roll-heal").boundingBox();
await p.mouse.move((row.x + row.width + slot3.x) / 2, slot3.y + slot3.height / 2, { steps: 6 });
await p.mouse.up();
await p.waitForTimeout(100);
const applied = await p.evaluate(() => window.applied);
const ok = applied.length === 3 && applied[0] > 0 && applied[1] === -applied[0] && applied[2] === -applied[0] && stillThere;
console.log(`applied: ${JSON.stringify(applied)}, slot stayed on the detour: ${stillThere} → ${ok ? "ok (damage, heal, heal after a detour, nothing in the gap)" : "UNEXPECTED"}`);
await browser.close();
console.log("Preview with Foundry CSS, not Foundry itself.");
