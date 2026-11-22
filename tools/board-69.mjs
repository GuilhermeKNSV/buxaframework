// Board 69 (item sheet, small items): today's real sheet next to two proposals, built on the real template + CSS
// with the proposed rules applied on top (prototype only; nothing here ships). → design/review/69-item-sheet-small.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { prepareItemSheetContext } from "../src/ui/sheets/item-sheet-context.mjs";
import { SAMPLES, sampleRules } from "../src/services/dev-samples.mjs";
import { defaultItemRules } from "../src/core/items/rules.mjs";
import { defaultEffect } from "../src/core/effects/template.mjs";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";
import { setGives } from "../src/ui/base/gives.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";
import { readGiveIcons } from "../src/core/gives/catalog.mjs";

setGives(() => ({ cfg: defaultProgressionConfig(), icons: readGiveIcons(null), L: (k) => k.split(".").pop() }));
const root = fileURLToPath(new URL("..", import.meta.url));
const pub = "D:/Foundry/Foundry Virtual Tabletop/resources/app/public/";
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
Handlebars.registerHelper("localize", localize);
Handlebars.registerHelper("or", (...a) => a.slice(0, -1).some(Boolean));
const template = Handlebars.compile(readFileSync(`${root}templates/item-sheet.hbs`, "utf8"));
const icon = (p) => pathToFileURL(pub + p).href;
const labels = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };
const fxInfo = (uuid) => ({ "Item.keen": { name: "Keen Senses", img: icon("icons/svg/eye.svg"), rarity: "rare", effect: { ...defaultEffect(), mode: "passive", modifiers: [{ target: { kind: "attribute", key: "wis", field: "value" }, mode: "flat", value: 2 }] } } })[uuid] ?? null;
const base = (o) => ({ ...defaultItemRules(), ...o });
const inc = (key, value) => ({ id: `i${key}`, target: { kind: "attribute", key, field: "value" }, mode: "flat", value, activation: "equipped", discovery: "revealed" });
const crown = SAMPLES.find((s) => s.name === "Crown of Ash");

// [caption, name, img, rules, does something when used]
const CASES = [
  ["Nothing configured", "Grey Geode", "icons/commodities/stone/geode-raw-white.webp", base({ rarity: "common", typeLabel: "Stone" }), false],
  ["Short text", "Folded Note", "icons/sundries/scrolls/scroll-bound-black-tan.webp", base({ rarity: "common", typeLabel: "Note", description: { mode: "standard", text: "Meet me at the old mill.", pieces: [] } }), false],
  ["Long text", "Ashen Contract", "icons/sundries/documents/document-sealed-signatures-red.webp", base({ rarity: "rare", typeLabel: "Contract", description: { mode: "standard", text: "The bearer is owed one favour by the Ashen Court, named at a time of the bearer's choosing. It may not be refused, only delayed until the next new moon. Breaking the seal early voids the agreement.", pieces: [] } }), false],
  ["One bonus", "Band of Might", "icons/equipment/finger/ring-band-gold.webp", base({ rarity: "uncommon", typeLabel: "Ring", increases: [inc("str", 2)] }), false],
  ["One resource", "Red Draught", "icons/consumables/potions/bottle-round-corked-red.webp", base({ rarity: "common", typeLabel: "Potion", onUse: [{ id: "u", resource: "hp", amount: "+2d4" }] }), true],
  ["One effect", "Owl Amulet", "icons/equipment/neck/amulet-round-blue.webp", base({ rarity: "rare", typeLabel: "Amulet", attached: [{ id: "1", uuid: "Item.keen", when: "equipped", target: "self" }] }), false],
  ["Two small", "Quiet Boots", "icons/equipment/feet/boots-leather-brown.webp", base({ rarity: "uncommon", typeLabel: "Boots", increases: [inc("dex", 1)], effects: [{ id: "e", text: "Your steps make no sound.", discovery: "revealed" }] }), false],
  ["Rich (keep as is)", crown.name, crown.img.replace(/^.*?icons\//, "icons/"), sampleRules(crown), false]
];

function card(c, width) {
  const [, name, img, rules, does] = c;
  const ctx = prepareItemSheetContext({
    effectInfo: fxInfo, skillInfo: () => null, attributeLabel: (k) => labels[k] ?? k, resourceLabel: (id) => (id === "hp" ? "Health" : id),
    item: { name, img: icon(img), typeName: "Loot", weight: 1, grantedBy: null, flagRules: rules, usageFlag: null, owned: true, actor: { abilities: { str: { value: 16, mod: 3 } }, level: 5 } },
    isGM: false, framedArt: false, localize, format, targetLabel: (t) => labels[t.key] ?? t.key
  });
  return `<div class="application bxf bxf-item-sheet themed theme-dark" data-type="${rules.typeLabel ?? ""}" data-does="${does ? 1 : 0}" style="position:relative;left:auto;top:auto;width:${width}px;max-height:none"><section class="window-content">${template(ctx)}</section></div>`;
}

// The proposals, as CSS on top of today's sheet (p1 = A + B + D, p2 = A + C + D).
const PROTO = `
.p .bxf .bxf-card__head{min-height:88px;padding-right:96px}
.p .bxf .bxf-card__art{width:84px;height:84px;top:-2px;right:-2px}
.p .bxf .bxf-card__body{gap:9px}
.p .bxf .bxf-card__foot{align-items:center;min-height:28px}
.p .bxf .bxf-card__foot .bxf-btn{height:28px;padding:0 16px;margin-left:auto}
.p .bxf .bxf-card__bar{display:none}
.p .bxf .is-note{font-style:italic;font-size:14px;line-height:20px;color:var(--bxf-text-flavor);border-left:2px solid color-mix(in srgb,var(--c) 70%,transparent);padding-left:10px}
.p .bxf .is-body{font-style:normal;font-size:14.5px;line-height:22px;color:var(--bxf-text-body)}
.p .bxf .bxf-line{font-size:14.5px;align-items:center}
.p .bxf .bxf-line .bxf-giveic,.p .bxf .pic{width:22px;height:22px;flex:none}
.p .bxf .pic{display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--t);background:color-mix(in srgb,var(--t) 16%,var(--bxf-surface-0));color:var(--t);font-size:11px}
.p .bxf .pic img{width:100%;height:100%;object-fit:contain;border:0}
.p .bxf .v-up b{color:var(--bxf-valid)}.p .bxf .v-down b{color:var(--bxf-penalty)}
.p .bxf .bxf-line em{margin-left:4px}
.p .bxf .fxline b{color:var(--e)}
.p .bxf .fxline small{display:block;font-size:13px;line-height:18px;color:var(--bxf-ink-muted)}
.p .bxf .fxline small i{font-style:normal;color:var(--bxf-valid);font-weight:600}
.p .bxf .hero{display:flex;align-items:center;gap:10px}
.p .bxf .hero :is(.pic,.bxf-giveic){width:34px;height:34px;font-size:15px;flex:none}
.p .bxf .hero b{font:600 26px/1 var(--bxf-font-display);color:var(--bxf-text-strong)}
.p .bxf .hero span{font-size:15px;color:var(--bxf-text-body)}
.p .bxf .hero span small{display:block;font-size:12.5px;color:var(--bxf-ink-muted);line-height:16px}
.p .bxf .hero.v-up b{color:var(--bxf-valid)}
`;
const TRANSFORM = `
for (const app of document.querySelectorAll('.p .application')) {
  const hero = app.closest('.p').dataset.mode === 'hero';
  const body = app.querySelector('.bxf-card__body');
  const foot = body.querySelector('.bxf-card__foot');
  const meta = foot.querySelector('span');
  const type = app.dataset.type;
  // A: the type is under the name already.
  if (type && meta.textContent.startsWith(type + ' · ')) meta.textContent = meta.textContent.slice(type.length + 3);
  // A: Use sits in the footer row, only when using does something.
  const bar = app.querySelector('.bxf-card__bar');
  if (bar && app.dataset.does === '1') foot.append(bar.querySelector('.bxf-btn'));
  bar?.remove();
  const rows = [];
  // B: "when used" becomes a line like the others (value first, tone, small picture).
  const wu = body.querySelector('.bxf-whenused');
  if (wu) {
    const b = wu.querySelector('b');
    const up = b.classList.contains('is-up');
    const res = wu.querySelectorAll('span')[1].firstChild.textContent.trim();
    const line = document.createElement('div');
    line.className = 'bxf-line ' + (up ? 'v-up' : 'v-down');
    line.innerHTML = '<span class="pic" style="--t:' + (up ? 'var(--bxf-valid)' : 'var(--bxf-penalty)') + '"><i class="fa-solid fa-heart"></i></span><span><b>' + b.textContent + '</b> ' + res + '<em>when used</em></span>';
    wu.replaceWith(line);
  }
  // B: one effect is one line (no heading); 2+ keep a heading.
  const fx = body.querySelector('.bxf-itemfx');
  if (fx) {
    const rs = fx.querySelectorAll('.bxf-itemfx__row');
    if (rs.length === 1) {
      const r = rs[0];
      const t = r.querySelector('.bxf-itemfx__text');
      const name = t.querySelector('b').textContent, when = t.querySelector('em').textContent, does = [...t.querySelectorAll('.bxf-itemfx__does')].map((d) => d.textContent).join(', ');
      const line = document.createElement('div');
      line.className = 'bxf-line fxline';
      line.style.setProperty('--e', r.style.getPropertyValue('--e'));
      line.innerHTML = '<span class="pic" style="--t:var(--e)">' + r.querySelector('.bxf-itemfx__icon').innerHTML + '</span><span><b>' + name + '</b><small>' + when + ' · <i>' + does + '</i></small></span>';
      fx.replaceWith(line);
    }
  }
  // B: bonus values carry their tone.
  for (const l of body.querySelectorAll('.bxf-line--bonus, .bxf-line--increase')) l.classList.add(l.textContent.includes('-') ? 'v-down' : 'v-up');
  for (const l of body.querySelectorAll('.bxf-line')) if (!l.className.match(/star|dice|v-|fxline/)) l.classList.add(/(^|\\s)-\\d/.test(l.textContent) ? 'v-down' : 'v-up');
  // C: exactly one mechanic and no dice: it is the hero, shown big.
  const mech = [...body.querySelectorAll('.bxf-line')];
  if (hero && mech.length === 1 && !mech[0].classList.contains('fxline') && !body.querySelector('.bxf-card__main')) {
    const l = mech[0];
    const pic = l.querySelector('.pic, .bxf-giveic');
    const b = l.querySelector('b');
    const rest = l.querySelector(':scope > span:last-of-type');
    const h = document.createElement('div');
    h.className = 'hero ' + [...l.classList].filter((c) => c.startsWith('v-')).join(' ');
    if (l.classList.contains('fxline')) h.style.setProperty('--e', l.style.getPropertyValue('--e'));
    const label = rest.cloneNode(true); label.querySelector('b')?.remove();
    if (pic) h.append(pic);
    const val = document.createElement('b'); val.textContent = b.textContent; if (l.classList.contains('fxline')) { val.style.fontSize = '20px'; val.style.color = 'var(--e)'; }
    h.append(val, label);
    l.replaceWith(h);
  }
  // D: text reads as text: short = a note with an accent, long = body text.
  for (const d of body.querySelectorAll('.bxf-card__flavor')) d.classList.add(d.textContent.trim().length <= 90 ? 'is-note' : 'is-body');
  // A: no divider with nothing under it, and one divider at most between the head and two lines.
  const rules = [...body.querySelectorAll(':scope > .bxf-rule')];
  const content = [...body.children].filter((n) => !n.matches('.bxf-rule, .bxf-card__head, .bxf-card__foot, .bxf-card__warn'));
  if (!content.length) rules.forEach((r) => r.remove());
  else if (content.length <= 2) rules.slice(1).forEach((r) => r.remove());
}`;

const W = 300;
const row = (cls, mode, title, sub) => `<div class="h2"><i>${title[0]}</i>${title.slice(2)}</div><div class="note">${sub}</div>
<div class="grid ${cls}" data-mode="${mode}">${CASES.map((c) => `<div><div class="cap">${c[0]}</div>${card(c, W)}</div>`).join("")}</div>`;
const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}
<style>
body{margin:0;background:#2b2f37}
.wrap{padding:36px 40px 44px;font-family:Barlow,var(--bxf-font-sans),sans-serif;color:#e6e9f0;display:flex;flex-direction:column;gap:14px}
.tag{font:700 26px 'Barlow Condensed',var(--bxf-font-display),sans-serif;letter-spacing:.04em}
.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:#d9b25a;color:#1a1406;margin-right:12px;padding:0 6px}
.lead{font-size:16px;color:#c9d1e0;line-height:1.5;max-width:1500px}.lead b{color:#fff}
.h2{font:700 21px 'Barlow Condensed',var(--bxf-font-display),sans-serif;letter-spacing:.06em;margin-top:16px;display:flex;align-items:center;gap:10px}
.h2 i{font-style:normal;display:inline-flex;width:30px;height:30px;align-items:center;justify-content:center;background:#d9b25a;color:#1a1406;font-size:16px}
.h2.today i{background:#8b95a8}
.note{font-size:14.5px;color:#aab2c3;line-height:1.5;max-width:1700px}.note b{color:#f2f4f8}
.grid{display:grid;grid-template-columns:repeat(${CASES.length},${W}px);gap:20px;align-items:start}
.cap{font:600 12.5px Barlow,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#9aa3b5;margin-bottom:6px}
.application{width:${W}px}.window-content{display:block}
.rec{color:#d9b25a;font:600 14px Barlow,sans-serif;letter-spacing:.04em;margin-left:6px}
${PROTO}
</style></head><body class="${BODY_CLASSES}"><div class="wrap">
<div class="tag"><b>69</b>Item sheet: small items look as finished as big ones</div>
<div class="lead">Same template and CSS as today, same 8 items. <b>Today</b> on top; two proposals under it. Both share <b>A</b> (the sheet fits its content: smaller header, no lonely dividers, the type said once, Use only when using does something, inside the footer row) and <b>D</b> (text reads as text: a short line is a note with an accent bar, a long one is plain body text, not italic grey). They differ in how a single mechanic is shown: <b>B</b> one line style for everything, or <b>C</b> a lone mechanic shown big, like damage dice already are. The rich item on the right must not get worse.</div>
<div class="h2 today"><i>·</i>Today</div><div class="grid" data-mode="today">${CASES.map((c) => `<div><div class="cap">${c[0]}</div>${card(c, W)}</div>`).join("")}</div>
${row("p", "lines", "1 A + B + D: one line style", "<span class=rec>RECOMMENDED</span> Every mechanic is the same kind of line: small picture, <b>value first</b>, then what it is, then when (\"+2d4 Health when used\"). Green for gains and healing, red for losses. One effect is one line (its card still opens on hover); headings like \"Effects\" appear only for two or more.")}
${row("p", "hero", "2 A + C + D: a lone mechanic is the hero", "When an item does exactly one thing and has no dice, that thing is shown big under the name (\"+2 Strength\", \"+2d4 Health\"), the way a dagger shows 1d4 today. An effect stays a line (its name is too long to be big). Two or more things fall back to lines (as in 1).")}
<div class="note"><b>Also in the build, whichever you pick:</b> taught-move icons get the Buxa hover card instead of the browser's plain one; effect lines use the same text size as the rest; hover cards checked at 300 px and near screen edges. Full list: docs/spec/item-sheet-review.md.</div>
</div><script>${TRANSFORM}</script></body></html>`;

mkdirSync(`${root}design/review`, { recursive: true });
const file = `${root}design/review/69-item-sheet-small.html`;
writeFileSync(file, html.replace(/src="icons\//g, `src="${pathToFileURL(pub).href}icons/`));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: CASES.length * (W + 20) + 60, height: 1200 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(600);
await page.screenshot({ path: `${root}design/review/69-item-sheet-small.png`, fullPage: true });
await browser.close();
console.log("board 69 written");
