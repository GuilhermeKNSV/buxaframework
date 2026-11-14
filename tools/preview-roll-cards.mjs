// Preview of the chat message cards (board 56 C) with Foundry's and dnd5e's CSS: the real chat hook runs in the page on
// messages built like dnd5e's (avatar, name, subtitle, flavor, roll block), including a very long name, a portrait
// that does not load, an item use with five dice, a damage roll with dnd5e's own buttons under it. Then a real drag
// test of the GM's total on a combat-pane row: let go = damage; hold → green slot = heal; a detour keeps the slot;
// letting go in the gap does nothing.
// Usage: node tools/preview-roll-cards.mjs → design/previews/roll-cards*.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { useCardHtml } from "../src/ui/chat/use-card.mjs";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const F = (k, d) => L(k).replace(/\{(\w+)\}/g, (_, x) => d[x]);
const T = (p) => pathToFileURL(`D:/Foundrydata/Data/systems/dnd5e/tokens/${p}`).href;
const use = useCardHtml({ actorName: "Non-Player Character", itemName: "Dick Dickquerson", rarity: "relic", charges: { remaining: 1, max: 2 }, localize: L, format: F });
const die = (faces, results, modifiers = []) => ({ class: "Die", faces, modifiers, results: results.map((r) => (typeof r === "number" ? { result: r, active: true } : r)) });
const op = { class: "OperatorTerm", operator: "+" };
const num = (n) => ({ class: "NumericTerm", number: n });
const msgs = [
  { id: "m1", alias: "Non-Player Character", img: T("humanoid/Acolyte.webp"), flavor: use, rolls: [{ total: 88, terms: [die(20, [2, 13, 3, 11, 19]), op, num(40)] }] },
  { id: "m2", alias: "Heisenberg", img: T("humanoid/Acolyte.webp"), flavor: "Dexterity", rolls: [{ total: 18, terms: [die(20, [18])] }] },
  { id: "m3", alias: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", img: "broken/nothing-here.webp", flavor: "Strength", rolls: [{ total: 21, terms: [die(20, [{ result: 20, active: true }, { result: 4, active: false, discarded: true }], ["kh"]), op, num(1)] }] },
  { id: "m4", alias: "Ogre Warlord", img: T("giant/Ettin.webp"), flavor: "Greataxe · Damage", damage: true, extra: '<div class="card-buttons"><button type="button">Apply damage</button></div>', rolls: [{ total: 17, terms: [die(12, [8, 4]), op, num(5)] }] }
];
const li = (m) => `<li class="chat-message message flexcol dnd5e2" data-message-id="${m.id}"><header class="message-header flexrow"><h4 class="message-sender"><span class="avatar"><img src="${m.img}" alt=""></span><span class="name-stacked"><span class="title">${m.alias}</span><span class="subtitle">Gamemaster</span></span></h4><span class="message-metadata"><time class="message-timestamp">9h 57m ago</time></span><span class="flavor-text">${m.flavor}</span></header>
<div class="message-content">${m.rolls.map((r) => `<div class="dice-roll" data-action="expandRoll"><div class="dice-result"><div class="dice-formula">formula</div><div class="dice-tooltip"><section class="tooltip-part">details of the dice</section></div><h4 class="dice-total">${r.total}</h4></div></div>`).join("")}${m.extra ?? ""}</div></li>`;

const page = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;display:flex;gap:30px;align-items:flex-start}</style></head><body class="${BODY_CLASSES}">
<section id="chat" class="sidebar-tab chat" style="width:300px"><ol id="chat-log" class="chat-log plain">${msgs.map(li).join("")}</ol></section>
<section class="bxf bxf-cp" style="width:300px;margin-top:220px;background:#0b0f1a"><ol class="bxf-cp__rows"><li data-cid="C1" style="display:flex;align-items:center;height:52px;padding:0 10px;color:#fff;font:600 13px Barlow;list-style:none">Goblin · 7/7</li></ol></section>
<script type="module">
import { installRollCards } from "${pathToFileURL(`${root}src/ui/chat/roll-cards.mjs`).href}";
import { createRollDrag } from "${pathToFileURL(`${root}src/ui/chat/roll-drag.mjs`).href}";
const en = ${JSON.stringify({ Roll: en.BUXA.Roll })};
const L = (k) => k.startsWith("BUXA.") ? k.slice(5).split(".").reduce((o, x) => o?.[x], en) ?? k : k;
window.applied = [];
const actor = { system: { attributes: { hp: { value: 7, max: 7 } } }, applyDamage: async (n) => window.applied.push(n) };
let hook = null;
const env = Object.assign(window, { Hooks: { on: (n, fn) => { hook = fn; } }, CONFIG: {}, game: { user: { isGM: true }, actors: { get: () => null }, scenes: { get: () => null },
  i18n: { localize: L, format: (k, d) => L(k).replace(/\\{(\\w+)\\}/g, (_, x) => d[x]) }, combat: { combatants: { get: (id) => (id === "C1" ? { id, actor, name: "Goblin" } : null) } } } });
installRollCards({ env, enabled: () => true, drag: createRollDrag({ env }) });
const msgs = ${JSON.stringify(msgs.map((m) => ({ id: m.id, alias: m.alias, img: m.img, damage: m.damage, rolls: m.rolls })))};
for (const m of msgs) {
  const rolls = m.rolls.map((r) => ({ constructor: { name: m.damage ? "DamageRoll" : "D20Roll" }, total: r.total, options: {}, toJSON: () => ({ terms: r.terms }) }));
  hook({ alias: m.alias, speaker: { alias: m.alias }, author: { avatar: m.img }, rolls, flags: {}, isContentVisible: true }, document.querySelector('[data-message-id="' + m.id + '"]'));
}
window.done = true;
</script></body></html>`;

mkdirSync(`${root}design/previews`, { recursive: true });
const file = `${root}design/previews/roll-cards.html`;
writeFileSync(file, page);
const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
const p = await browser.newPage({ viewport: { width: 760, height: 760 }, deviceScaleFactor: 2 });
await p.goto(pathToFileURL(file).href);
await p.waitForFunction(() => window.done === true);
await p.waitForTimeout(300);
const box = await p.locator("#chat").boundingBox();
await p.screenshot({ path: `${root}design/previews/roll-cards.png`, clip: box });
// Problems: anything wider than its card, and the name must be cut.
const problems = await p.evaluate(() => {
  const out = [];
  for (const card of document.querySelectorAll(".bxf-msg")) {
    const r = card.getBoundingClientRect();
    for (const el of card.querySelectorAll("*")) { const e = el.getBoundingClientRect(); if (e.width && (e.right > r.right + 1 || e.left < r.left - 1)) out.push(`sticks out: ${el.className}`); }
  }
  const n = document.querySelector('[data-message-id="m3"] .bxf-msg__name');
  if (n.scrollWidth <= n.clientWidth) out.push("long name is not cut");
  if (!document.querySelector('[data-message-id="m3"] .bxf-msg__face').src.endsWith("icons/svg/mystery-man.svg")) out.push("broken portrait not replaced");
  if (!document.querySelector('[data-message-id="m4"] .card-buttons')?.offsetHeight) out.push("dnd5e buttons hidden");
  return out;
});
console.log(problems.length ? `problems:\n - ${problems.join("\n - ")}` : "cards: ok (nothing sticks out, long name cut, portrait fallback, dnd5e buttons kept)");
// Clicking the tile opens the dice details.
await p.locator('[data-message-id="m2"] .bxf-msg__tile').click();
console.log(`details open: ${await p.locator('[data-message-id="m2"] .dice-roll').isVisible()}`);
await p.locator('[data-message-id="m2"] .bxf-msg__tile').click();
const total = await p.locator('[data-message-id="m4"] [data-bxf-total]').boundingBox();
const row = await p.locator("[data-cid='C1']").boundingBox();
const at = (b) => [b.x + b.width / 2, b.y + b.height / 2];
const grab = async () => { await p.mouse.move(...at(total)); await p.mouse.down(); await p.mouse.move(at(total)[0] + 30, at(total)[1] + 10, { steps: 4 }); await p.mouse.move(...at(row), { steps: 12 }); };
await grab(); await p.waitForTimeout(150); await p.mouse.up();
await grab(); await p.waitForTimeout(700);
const slot = await p.locator(".bxf-roll-heal").boundingBox();
await p.mouse.move(...at(slot), { steps: 8 }); await p.screenshot({ path: `${root}design/previews/roll-cards-heal.png` }); await p.mouse.up();
await grab(); await p.waitForTimeout(700);
const slot2 = await p.locator(".bxf-roll-heal").boundingBox();
await p.mouse.move(row.x + row.width - 4, row.y + row.height + 14, { steps: 6 });
await p.mouse.move(slot2.x - 6, slot2.y + slot2.height + 10, { steps: 6 });
const stillThere = await p.locator(".bxf-roll-heal").isVisible();
await p.mouse.move(...at(slot2), { steps: 6 }); await p.mouse.up();
await grab(); await p.waitForTimeout(700);
const slot3 = await p.locator(".bxf-roll-heal").boundingBox();
await p.mouse.move((row.x + row.width + slot3.x) / 2, slot3.y + slot3.height / 2, { steps: 6 }); await p.mouse.up();
await p.waitForTimeout(100);
const applied = await p.evaluate(() => window.applied);
const ok = JSON.stringify(applied) === "[17,-17,-17]" && stillThere;
console.log(`drag: ${JSON.stringify(applied)}, slot stayed on the detour: ${stillThere} → ${ok ? "ok" : "UNEXPECTED"}`);
await browser.close();
console.log("Preview with Foundry and dnd5e CSS, not Foundry itself.");
process.exit(problems.length || !ok ? 1 : 0);
