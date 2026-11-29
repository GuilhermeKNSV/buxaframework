// Board 94 (owner 2026-11-29): evolutions: see how the item looks once evolved, a reward page with real options,
// and "turn into another item/skill". → design/review/94-evolution-reward.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const GREEN = "#6fcf8a";
const IMG = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/mystery-man.svg").href;

const seg = (opts, on) => `<span class="seg">${opts.map((o, i) => `<span${i === on ? ' class="on"' : ""}>${o}</span>`).join("")}</span>`;
const card = ({ name, rar, dice, lines, accent = GREEN, isNew = [] }) => `<div class="card" style="--a:${accent}"><div class="ch"><div><b class="cn">${name}</b><span class="cr">${rar} <i>✦ Skill</i></span></div><img src="${IMG}"></div>
<div class="cd">${dice}</div>${lines.map((l, i) => `<div class="cl${isNew.includes(i) ? " new" : ""}">${isNew.includes(i) ? "<em>+ new</em>" : ""}${l}</div>`).join("")}</div>`;
const now = { name: "BASIC SPIN", rar: "Uncommon", dice: "1d3 <span>+ DEX</span>", lines: ["User can spin small things and use it to attack"] };
const evolved = { name: "PERFECT SPIN", rar: "Rare", accent: "#5aa0ff", dice: "1d3 <span>+ DEX</span> · 1d6 <span>Spin</span>", lines: ["User can spin small things and use it to attack", "+2 Dexterity while known", "Spin: the target is knocked prone (DC 13)"], isNew: [1, 2] };

const nav = (on) => `<div class="nav">${["Dice", "Bonuses", "Stacks", "Powers", "Effects on use"].map((x, i) => `<div class="ni${i === on ? " on" : ""}"><b>${x}</b>${i === 0 ? "<em>1d6 Spin</em>" : i === 1 ? "<em>1 bonus</em>" : i === 3 ? "<em>1 line</em>" : ""}</div>`).join("")}</div>`;
const bar = `<div class="rbar"><span>🎁 Reward of <b>Perfect for Spin</b></span><span class="done">Done</span></div>`;
const what = (mode) => `<div class="pan"><div class="cap">When it unlocks</div>${seg(["Upgrade this one", "Turn into another"], mode)}
${mode === 0 ? `<div class="fr"><span class="lbl">New name</span><span class="in">Perfect Spin</span></div><div class="fr"><span class="lbl">New rarity</span><span class="in">Rare ▾</span></div><div class="fr"><span class="lbl">New picture</span><span class="in">▢ Browse · keep the same</span></div><div class="note">Then add what it gains on the pages on the left: dice, bonuses, stacks, powers, effects.</div>`
  : `<div class="drop"><img src="${IMG}"><div><b>Perfect Spin</b><span>Skill · Rare · drop another to change</span></div><span class="x">✕</span></div><div class="note">The item or skill is swapped for this one when the evolution unlocks. It keeps its place (equipped, slot, hotbar). The pages on the left are hidden: the new one brings its own.</div>`}</div>`;

const prevA = `<div class="prev"><div class="ph"><span>LIVE PREVIEW</span>${seg(["Now", "Evolved"], 1)}${seg(["Player", "GM"], 0)}</div><div class="after">After <b>Perfect for Spin</b></div>${card(evolved)}<div class="note">On the Evolutions page and while editing a reward the preview switches to Evolved by itself. New lines say "+ new".</div></div>`;
const prevB = `<div class="prev"><div class="ph"><span>LIVE PREVIEW</span>${seg(["Player", "GM"], 0)}</div><div class="mini"><img src="${IMG}"><b>Basic Spin</b><span>Uncommon · 1d3 + DEX</span></div><div class="arrow">▼ Perfect for Spin</div>${card(evolved)}</div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1600px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1500px}.note{font-size:12.5px;color:#8b95a8}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:14px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px}
.cap2{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.gold{color:${GOLD}}
.fix{border-left:3px solid ${GREEN};background:#1a1f2b;padding:10px 14px;font-size:14px;line-height:1.55;max-width:1500px}
.win{display:flex;background:#0a0d14;border:1px solid #1c2438}.nav{width:190px;border-right:1px solid #1c2438;padding:10px 0}.ni{padding:7px 14px;display:flex;flex-direction:column}.ni b{font-size:13.5px}.ni em{font-style:normal;font-size:11px;color:#8b95a8}.ni.on{background:#141b2d;box-shadow:inset 3px 0 ${GOLD}}
.mid{width:520px;padding:12px;display:flex;flex-direction:column;gap:10px}.rbar{display:flex;justify-content:space-between;align-items:center;border:1px solid ${GOLD};background:#2a2614;padding:8px 12px;font-size:13.5px}.done{background:${GOLD};color:#1a1406;padding:3px 10px;font-weight:700;font-size:12px}
.pan{background:#0d1220;border:1px solid #1c2438;padding:12px;display:flex;flex-direction:column;gap:9px}.cap{font:700 14px var(--bxf-font-sans)}
.fr{display:flex;align-items:center;gap:10px}.lbl{font-size:12px;color:#8b95a8;width:90px;flex:none}.in{border:1px solid #3a4566;padding:4px 8px;font-size:12.5px;flex:1}
.seg{display:inline-flex;border:1px solid #2c3652;align-self:flex-start}.seg span{padding:4px 10px;font:600 12px var(--bxf-font-sans);color:#c9d1e0}.seg .on{background:${GOLD};color:#1a1406}
.drop{display:flex;align-items:center;gap:10px;border:1px dashed ${GOLD};padding:8px}.drop img{width:40px;height:40px;background:#222}.drop div{display:flex;flex-direction:column;flex:1}.drop span{font-size:11.5px;color:#8b95a8}.drop .x{flex:none}
.prev{width:360px;border-left:1px solid #1c2438;padding:12px;display:flex;flex-direction:column;gap:8px}.ph{display:flex;align-items:center;gap:8px}.ph>span{font:700 11px var(--bxf-font-sans);letter-spacing:.1em;color:#8b95a8;margin-right:auto}
.after{font-size:12px;color:#8b95a8}.after b{color:#e6e9f0}
.card{border:1px solid var(--a);background:linear-gradient(160deg,color-mix(in srgb,var(--a) 22%,#0d1220),#0d1220 60%);padding:12px;display:flex;flex-direction:column;gap:8px}
.ch{display:flex;justify-content:space-between}.ch img{width:58px;height:58px;background:#333}.cn{display:block;font:700 20px var(--bxf-font-display);letter-spacing:.08em;color:var(--a)}.cr{font-size:13px;color:var(--a)}.cr i{font-style:normal;border:1px solid var(--a);padding:0 5px;font-size:11px;margin-left:6px}
.cd{font:700 22px var(--bxf-font-display)}.cd span{color:var(--a)}.cl{font-size:13px;color:#c9d1e0;border-top:1px solid #1c2438;padding-top:6px}.cl.new{color:#e6e9f0}.cl em{font-style:normal;color:${GREEN};font-weight:700;margin-right:6px;font-size:11.5px}
.mini{display:flex;align-items:center;gap:8px;border:1px solid #2c3652;padding:6px;opacity:.75}.mini img{width:28px;height:28px;background:#333}.mini span{font-size:11.5px;color:#8b95a8;margin-left:auto}
.arrow{font-size:12px;color:${GOLD};text-align:center}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>94</b>Evolutions · see the result · real reward options</div>
<div class="lead">While making an evolution you see the item as it will be once evolved. The reward page shows every part a reward can add, plus "Turn into another" to swap the item or skill for a different one.</div>
<div class="fix"><b style="color:${GREEN}">Bug, fixed already:</b> the reward page hid Bonuses, Stacks and Powers (an old rule from before the left menu was split), so it looked like it only had Dice. They show again.</div>
<div class="h2"><i>1</i>Reward page: what changes when it unlocks</div>
<div class="row">
<div class="col"><div class="cap2 gold">Upgrade this one (default)</div><div class="win">${nav(0)}<div class="mid">${bar}${what(0)}</div></div></div>
<div class="col"><div class="cap2 gold">Turn into another</div><div class="win">${nav(-1).replace(/class="ni/g, 'class="ni" style="opacity:.25" data-x="')}<div class="mid">${bar}${what(1)}</div></div></div>
</div>
<div class="h2"><i>2</i>Seeing the evolved item</div>
<div class="row">
<div class="col"><div class="cap2 gold">A · Now / Evolved switch (recommended)</div>${prevA}</div>
<div class="col"><div class="cap2 gold">B · Before shrinks, after shows in full</div>${prevB}</div>
<div class="col"><div class="cap2">For reference: now</div><div style="width:320px">${card(now)}</div></div>
</div>
</div></body></html>`;

const file = `${root}design/review/94-evolution-reward.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}design/review/94-evolution-reward.png`, fullPage: true });
await browser.close();
console.log("board 94 written");
