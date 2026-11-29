// Board 95 (owner 2026-11-29): Categories (GM tags that other things can point at) and Forms (a skill type that turns
// on a state: transformation, stance, mode). → design/review/95-categories-forms.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const GREEN = "#6fcf8a";
const IMG = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/mystery-man.svg").href;

const seg = (opts, on) => `<span class="seg">${opts.map((o, i) => `<span${i === on ? ' class="on"' : ""}>${o}</span>`).join("")}</span>`;
const chip = (name, c, x = true) => `<span class="chip" style="--c:${c}">${name}${x ? "<i>✕</i>" : ""}</span>`;
const nav = (items, on) => `<div class="nav">${items.map(([b, e], i) => `<div class="ni${i === on ? " on" : ""}"><b>${b}</b>${e ? `<em>${e}</em>` : ""}</div>`).join("")}</div>`;
const fr = (l, v) => `<div class="fr"><span class="lbl">${l}</span>${v}</div>`;
const inp = (t) => `<span class="in">${t}</span>`;

// 1 · Categories
const catOverview = `<div class="pan"><div class="cap">Categories</div><div class="note">Type to find one or create it on the spot. Colours and renames live in World settings → Categories (one list, used everywhere).</div><div class="chips" style="min-height:110px">${chip("Sword", "#e07a7a")}${chip("Martial Arts", "#e0a35a")}<span class="add">+ add<span class="pop"><span class="q">fir|</span><span class="o">${chip("Fire", "#ff8a4a", false)}</span><span class="o new">+ Create “fir”</span></span></span></div></div>`;
const bonusRow = (who, what, val, extra = "") => `<div class="brow"><span class="bw">${who}</span><span class="bt">${what}</span><span class="bv">${val}</span>${extra}</div>`;
const catBonusesA = `<div class="pan"><div class="cap">Bonuses <span class="dim">· while known</span></div>
${bonusRow("Dexterity", "value", "+2")}
${bonusRow(`Things in ${chip("Sword", "#e07a7a", false)}`, "damage", "+2")}
${bonusRow(`Things in ${chip("Fire", "#ff8a4a", false)}`, "damage", "+10%")}
${bonusRow(`Things in ${chip("Magic", "#7cc8ff", false)}`, "cost", "−2")}
${bonusRow(`Things in ${chip("Ranged", "#5fd08a", false)}`, "roll", "+1")}
${bonusRow(`Against ${chip("Undead", "#c8a0ff", false)}`, "damage", "+25%")}
<div class="pick"><span class="cap2">Gives to…</span><span class="tile">Attributes</span><span class="tile">Resources</span><span class="tile">Stats</span><span class="tile on">A category</span></div>
<div class="note">A category is one more choice in the same “Gives to” picker. Parts it can change: damage, healing, roll, cost, uses. “Against” checks the target's categories (from its DNA, form or items).</div></div>`;
const catBonusesB = `<div class="win small">${nav([["Overview"], ["Dice"], ["Bonuses"], ["Categories", "3 rules"]], 3)}<div class="mid narrow"><div class="pan"><div class="cap">Category rules</div>
${bonusRow(chip("Sword", "#e07a7a", false), "damage", "+2")}${bonusRow(chip("Fire", "#ff8a4a", false), "damage", "+10%")}${bonusRow(chip("Magic", "#7cc8ff", false), "cost", "−2")}
<div class="note">Its own page. Clearer on its own, but a second place for bonuses: a GM has to know which page to open.</div></div></div></div>`;
const catWhen = `<div class="pan"><div class="cap">Only when using a category</div>
<div class="brow"><span class="bw">When</span><span class="bt" style="width:auto">the character uses</span><span class="bv">${chip("Fire", "#ff8a4a", false)}</span></div>
<div class="brow"><span class="bw">Do</span><span class="bt">give stack</span><span class="bv">Burning Soul ×1</span></div>
<div class="note">The existing stack rule “used” gets an optional category. Same for an item that only works with a category of items.</div></div>`;

// 2 · Forms
const formNav = nav([["Form", "5 turns · −10 Stamina"], ["Overview"], ["Dice"], ["Bonuses", "STR ×2 · while on"], ["Stacks"], ["DNA", "becomes Saiyan God"], ["Effects"]], 0);
const formPage = `<div class="mid"><div class="pan"><div class="cap">How long it lasts</div>${seg(["Until ended", "Some turns"], 1)}${fr("Turns", inp("5"))}
${fr("Keep-up cost", `${inp("10")}${inp("Stamina ▾")}<span class="dim">each turn · ends when it can't be paid</span>`)}
<div class="cap2">Also ends when</div><div class="chips">${chip("Another form starts", GOLD, false)}${chip("HP below 25%", "#8b95a8", false)}<span class="add">+ condition</span></div>
<div class="note">The player can always end it from the sheet. Ending undoes everything the form changed: bonuses, effects, DNA, look, skills.</div></div>
<div class="pan"><div class="cap">Look while on</div><div class="looks"><span class="lk"><img src="${IMG}"><em>Token</em></span><span class="lk"><img src="${IMG}"><em>Portrait</em></span>${fr("Animation", inp("Flash ▾"))}</div>
<div class="note">Empty = keeps the character's look. When it ends, the look the character had comes back, even if another form or look card changed it meanwhile.</div></div>
<div class="pan"><div class="cap">Skills and items while on</div>
<div class="brow"><span class="bw">Turns on</span><span class="bv">Kamehameha</span></div>
<div class="brow"><span class="bw">Turns off</span><span class="bv">${chip("Ranged", "#5fd08a", false)} <span class="dim">everything in it</span></span></div></div></div>`;
const formB = `<div class="pan" style="width:420px"><div class="cap">B · A form only switches an effect on</div>
<div class="brow"><span class="bw">On use</span><span class="bt">apply effect</span><span class="bv">Super Saiyan (state)</span></div>
<div class="note">Everything (bonuses, look, DNA, cost) is set up on a separate effect. Reuses the effect window, but one form is split over two windows and the preview can't show the whole form.</div></div>`;
const sheetChip = `<div class="active"><img src="${IMG}"><div><b>SUPER SAIYAN GOD</b><span>3 of 5 turns left · −10 Stamina each turn</span><span class="gains">STR ×2 · Saiyan God DNA · Kamehameha</span></div><span class="end">End</span></div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1600px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1500px}.note{font-size:12.5px;color:#8b95a8}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:14px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px}
.cap2{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.gold{color:${GOLD}}.dim{color:#8b95a8;font-size:12px;font-weight:400}
.fix{border-left:3px solid ${GOLD};background:#1a1f2b;padding:10px 14px;font-size:14px;line-height:1.55;max-width:1500px}
.win{display:flex;background:#0a0d14;border:1px solid #1c2438}.nav{width:200px;border-right:1px solid #1c2438;padding:10px 0;flex:none}.ni{padding:7px 14px;display:flex;flex-direction:column}.ni b{font-size:13.5px}.ni em{font-style:normal;font-size:11px;color:#8b95a8}.ni.on{background:#141b2d;box-shadow:inset 3px 0 ${GOLD}}
.mid{width:540px;padding:12px;display:flex;flex-direction:column;gap:10px}.mid.narrow{width:330px}
.pan{background:#0d1220;border:1px solid #1c2438;padding:12px;display:flex;flex-direction:column;gap:9px;width:440px;box-sizing:border-box}.mid .pan{width:auto}.cap{font:700 14px var(--bxf-font-sans)}
.fr{display:flex;align-items:center;gap:8px}.lbl{font-size:12px;color:#8b95a8;width:96px;flex:none}.in{border:1px solid #3a4566;padding:4px 8px;font-size:12.5px;min-width:44px}
.seg{display:inline-flex;border:1px solid #2c3652;align-self:flex-start}.seg span{padding:4px 10px;font:600 12px var(--bxf-font-sans);color:#c9d1e0}.seg .on{background:${GOLD};color:#1a1406}
.chips{display:flex;flex-wrap:wrap;gap:6px;align-items:flex-start}
.chip{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--c);background:color-mix(in srgb,var(--c) 16%,#0d1220);color:#e6e9f0;padding:2px 8px;font-size:12px;font-weight:600;white-space:nowrap}.chip i{font-style:normal;color:#8b95a8;font-size:10px}
.add{position:relative;border:1px dashed #3a4566;padding:2px 8px;font-size:12px;color:#c9d1e0}
.pop{position:absolute;left:0;top:26px;width:180px;background:#141b2d;border:1px solid #3a4566;display:flex;flex-direction:column;box-shadow:0 8px 24px rgba(0,0,0,.55);z-index:2}.pop .q{padding:5px 8px;border-bottom:1px solid #2c3652}.pop .o{padding:5px 8px}.pop .new{color:${GOLD};font-weight:600}
.brow{display:flex;align-items:center;gap:10px;border-top:1px solid #1c2438;padding-top:6px;font-size:13px}.bw{flex:1;display:flex;gap:6px;align-items:center}.bt{color:#8b95a8;width:70px}.bv{font-weight:700;min-width:50px;text-align:right;display:flex;gap:6px;align-items:center;justify-content:flex-end}
.pick{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.tile{border:1px solid #2c3652;padding:4px 9px;font-size:12px}.tile.on{border-color:${GOLD};color:${GOLD}}
.looks{display:flex;gap:12px;align-items:center}.lk{display:flex;flex-direction:column;align-items:center;gap:3px;font-size:11px;color:#8b95a8}.lk em{font-style:normal}.lk img{width:52px;height:52px;background:#222;border:1px solid #2c3652}
.active{display:flex;align-items:center;gap:12px;width:520px;border:1px solid #f2ca43;background:linear-gradient(100deg,color-mix(in srgb,#f2ca43 24%,#0d1220),#0d1220 70%);padding:10px 12px;box-shadow:0 0 18px color-mix(in srgb,#f2ca43 30%,transparent)}
.active img{width:46px;height:46px;background:#333}.active div{display:flex;flex-direction:column;gap:2px;flex:1}.active b{font:700 17px var(--bxf-font-display);letter-spacing:.08em;color:#f2ca43}.active span{font-size:12.5px;color:#c9d1e0}.active .gains{color:#8b95a8;font-size:11.5px}.end{flex:none;border:1px solid #3a4566;padding:4px 12px;font-weight:700;font-size:12px}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>95</b>Categories · Forms</div>
<div class="lead">Categories are your own tags. Anything that gives bonuses can point at a whole category instead of one item. Forms are a new skill type that switches a state on (transformation, stance, mode) and undoes all of it when it ends. Both reuse the pages you already know: no new isolated editors.</div>
<div class="h2"><i>1</i>Categories: tag things, then point bonuses at the tag</div>
<div class="row">
<div class="col"><div class="cap2 gold">On every item and skill (Overview page)</div>${catOverview}</div>
<div class="col"><div class="cap2 gold">A · A category is a target in Bonuses (recommended)</div>${catBonusesA}</div>
<div class="col"><div class="cap2 gold">B · Its own page</div>${catBonusesB}<div class="cap2 gold" style="margin-top:6px">Both: conditions</div>${catWhen}</div>
</div>
<div class="h2"><i>2</i>Forms: a skill type with one “Form” page; the other pages count while it is on</div>
<div class="row">
<div class="col"><div class="cap2 gold">A · Form page first, Bonuses / Stacks / DNA / Effects count while on (recommended)</div><div class="win">${formNav}${formPage}</div></div>
<div class="col"><div class="cap2 gold">B · For comparison</div>${formB}
<div class="cap2 gold" style="margin-top:14px">On the sheet and hotbar while on</div>${sheetChip}
<div class="note" style="max-width:520px">Chat says when a form starts and ends (and why it ended). Turns count on the character's turn, like timed effects. DNA changes are temporary: the DNA that was there comes back and nothing the character owns is lost.</div>
<div class="fix" style="max-width:500px"><b class="gold">My pushback:</b> one form at a time by default (a new form ends the old one), with a per-form “can stack with other forms” switch. Stacking two transformations by accident is where the look and DNA restore gets confusing.</div></div>
</div>
<div class="note">Skill trees: a form is a normal skill, so a tree node that teaches a skill can teach a form. Category bonuses work however the skill was learned.</div>
</div></body></html>`;

const file = `${root}design/review/95-categories-forms.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}design/review/95-categories-forms.png`, fullPage: true });
await browser.close();
console.log("board 95 written");
