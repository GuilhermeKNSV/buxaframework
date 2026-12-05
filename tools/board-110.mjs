// Board 110 (owner 2026-12-05): an Actions tab on NPC sheets. Add dice right on the NPC ("Shoot arrow") without
// making an item first; the actions show on the token card (right-click a token) to roll with a click, and a
// right-click on one picks advantage, disadvantage or a different modifier. → design/review/110-npc-actions.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const h2 = (n, t) => `<div class="h2"><i>${n}</i>${t}</div>`;
const push = (t) => `<div class="fix"><b class="gold">Decision:</b> ${t}</div>`;
const opt = (k, t, rec) => `<div class="opt${rec ? " rec" : ""}"><b>${k}</b>${rec ? '<span class="r">recommended</span>' : ""}<br>${t}</div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1600px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1500px}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:18px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px}
.gold{color:${GOLD}}
.fix{border-left:3px solid ${GOLD};background:#1a1f2b;padding:10px 14px;font-size:14px;line-height:1.55;max-width:420px}
.opt{border:1px solid #2c3652;background:#141a28;padding:10px 12px;font-size:13.5px;line-height:1.5;max-width:420px}.opt b{font:700 15px var(--bxf-font-display);letter-spacing:.05em;margin-right:8px}.opt.rec{border-color:${GOLD}}.opt .r{font-size:11px;color:#1a1406;background:${GOLD};padding:1px 7px;text-transform:uppercase;letter-spacing:.08em}
.btn{border:1px solid #3a4566;padding:5px 11px;font-size:12.5px;background:#141a28;white-space:nowrap;font-weight:600}.btn.o{border-color:${GOLD};color:${GOLD}}.btn.q{border-color:transparent;color:#8b95a8}
.sheet{width:620px;background:#0b0f19;border:1px solid #2c3652;box-shadow:0 12px 40px rgba(0,0,0,.5)}
.sheet .top{display:flex;gap:14px;padding:14px;border-bottom:1px solid #1c2438}.por{width:70px;height:70px;border:1px solid #3a4566;background:#141a28}
.sheet .nm{font:700 22px var(--bxf-font-display);letter-spacing:.03em}.sheet .nm small{display:block;font:500 12px var(--bxf-font-sans);color:#8b95a8;letter-spacing:0}
.tabs{display:flex;gap:2px;padding:0 10px;border-bottom:1px solid #1c2438}.tabs span{padding:8px 12px;font-size:13px;color:#8b95a8;border-bottom:2px solid transparent}.tabs span.on{color:#e6e9f0;border-bottom-color:${GOLD}}
.body{padding:12px 14px;display:flex;flex-direction:column;gap:6px}
.bar{display:flex;align-items:center;gap:8px;margin-bottom:4px}.bar .sp{flex:1}.bar .hint{font-size:12px;color:#8b95a8}
.act{display:grid;grid-template-columns:1fr auto auto;align-items:center;gap:14px;padding:8px 12px;border:1px solid #1f2840;background:#0d1220}
.act b{font-size:14px;font-weight:700}.act small{display:block;color:#8b95a8;font-size:12px;margin-top:2px}.act .dice{font:600 13px var(--bxf-font-mono, monospace);color:#c9d1e0;white-space:nowrap}.act .cost{font-size:12px;color:#7aa2ff;white-space:nowrap}
.act.drag{border-color:${GOLD};box-shadow:6px 6px 0 -1px #0b0f19,6px 6px 0 0 #3a4566}
.add{border:1px dashed #3a4566;color:${GOLD};padding:8px 12px;font-size:13px;font-weight:600}
.cards{display:grid;grid-template-columns:1fr 1fr;gap:8px}.cardx{border:1px solid #1f2840;background:#0d1220;padding:10px 12px;display:flex;flex-direction:column;gap:6px}.cardx b{font:700 16px var(--bxf-font-display);letter-spacing:.03em}.cardx .ln{display:flex;justify-content:space-between;font-size:12.5px;color:#c9d1e0;border-top:1px solid #1c2438;padding-top:5px}
.tc{width:290px;background:#0b0f19;border:1px solid #2c3652;box-shadow:0 12px 40px rgba(0,0,0,.6);font-size:13px}
.tc .hd{display:flex;align-items:flex-start;padding:12px 12px 8px}.tc .hd b{font:700 17px var(--bxf-font-display);letter-spacing:.04em}.tc .hd small{display:block;color:#8b95a8;font-size:11.5px}.tc .hd .sp{flex:1}
.tc .sec{padding:8px 12px;border-top:1px solid #1c2438;display:flex;flex-direction:column;gap:6px}
.tg{display:inline-flex;border:1px solid #3a4566}.tg span{padding:4px 9px;font-size:12px;font-weight:600}.tg span.on{background:${GOLD};color:#1a1406}
.rl{display:flex;align-items:center;gap:8px;font-weight:600}.rl i{width:12px;height:12px;background:var(--z);display:inline-block}.rl .sp{flex:1}
.mt{height:5px;background:#1c2438}.mt i{display:block;height:100%;background:var(--z)}
.qb{display:flex;gap:4px}.qb span{flex:1;text-align:center;border:1px solid #3a4566;padding:3px 0;font-size:11.5px}.qb span.m{color:#f87171}.qb span.p{color:#4ade80}
.ft{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}.ft span{border:1px solid #3a4566;text-align:center;padding:5px 0;font-size:12px;font-weight:600}
.cap{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}
.ab{display:flex;align-items:center;gap:8px;border:1px solid #3a4566;padding:6px 9px;background:#0d1220}.ab b{font-weight:700;flex:1}.ab em{font-style:normal;color:#8b95a8;font-size:11.5px;font-family:var(--bxf-font-mono, monospace)}
.ab.hot{border-color:${GOLD};background:color-mix(in srgb,${GOLD} 10%,#0d1220)}
.abw{display:flex;flex-wrap:wrap;gap:4px}.abw span{border:1px solid #3a4566;padding:5px 9px;font-size:12px;font-weight:600;background:#0d1220}.abw span.more{color:#8b95a8;border-style:dashed}
.ctx{background:#0d1220;border:1px solid #3a4566;display:flex;flex-direction:column;font-size:13px;width:210px;box-shadow:0 8px 24px rgba(0,0,0,.5)}.ctx>span{padding:6px 12px;display:flex;justify-content:space-between}.ctx>span.on{background:#141a28;color:${GOLD}}.ctx .sep{border-top:1px solid #1c2438;padding:0;height:0}
.ctx .mod{display:flex;align-items:center;gap:6px;padding:6px 12px}.ctx .mod .in{border:1px solid #3a4566;padding:2px 8px;min-width:36px;text-align:center;background:#0b0f19}.ctx .k{color:#8b95a8;font-size:11.5px}
.stack{position:relative;width:520px;height:330px}.stack>*{position:absolute}
`;

const sheet = (tabBody, tabName = "Actions") => `<div class="sheet"><div class="top"><div class="por"></div><div class="nm">BANDIT<small>NPC · CR 1/8 · Human</small></div></div>
<div class="tabs">${["Stats", "Inventory", "Actions", "Effects", "Drops"].map((t) => `<span class="${t === tabName ? "on" : ""}">${t}</span>`).join("")}</div>
<div class="body">${tabBody}</div></div>`;

const actRow = (n, sub, dice, cost = "", cls = "") => `<div class="act ${cls}"><div><b>${n}</b><small>${sub}</small></div><span class="dice">${dice}</span><span class="cost">${cost}</span></div>`;
const rowsA = `<div class="bar"><span class="hint">Click to edit · drag onto another NPC to copy</span><span class="sp"></span></div>
${actRow("Shoot arrow", "Ranged · 80 ft · 1 target", "1d20+3 · 1d6+1 piercing")}
${actRow("Scimitar", "Melee · 5 ft", "1d20+3 · 1d6+1 slashing")}
${actRow("Dirty trick", "Save DC 11 Dex · prone", "save", "1 / fight")}
<div class="add">+ Action</div>`;
const cardsB = `<div class="cards">${[["Shoot arrow", "1d20+3", "1d6+1 piercing"], ["Scimitar", "1d20+3", "1d6+1 slashing"], ["Dirty trick", "DC 11 Dex", "prone"]].map(([n, a, b]) => `<div class="cardx"><b>${n}</b><div class="ln"><span>Hit</span><span>${a}</span></div><div class="ln"><span>Damage</span><span>${b}</span></div></div>`).join("")}<div class="add" style="display:grid;place-items:center">+ Action</div></div>`;

const card = (actions) => `<div class="tc"><div class="hd"><div><b>BANDIT</b><small>NPC</small></div><span class="sp"></span><span style="color:#8b95a8">•••</span></div>
<div class="sec"><div class="tg"><span class="on">Damage / heal</span><span>Set</span></div>
<div class="rl" style="--z:#c0485a"><i></i>Health<span class="sp"></span>11 / 11</div><div class="mt" style="--z:#c0485a"><i style="width:100%"></i></div>
<div class="qb"><span class="m">−10</span><span class="m">−5</span><span class="m">−1</span><span class="p">+1</span><span class="p">+5</span><span class="p">+10</span></div></div>
${actions}
<div class="sec"><div class="ft"><span>Effects</span><span>Give</span><span>Pins</span><span>GM</span></div></div></div>`;

const listA = `<div class="sec"><span class="cap">Actions</span>
<div class="ab hot"><b>Shoot arrow</b><em>+3 · 1d6+1</em></div>
<div class="ab"><b>Scimitar</b><em>+3 · 1d6+1</em></div>
<div class="ab"><b>Dirty trick</b><em>DC 11 · 1/fight</em></div></div>`;
const wrapB = `<div class="sec"><span class="cap">Actions</span><div class="abw"><span>Shoot arrow</span><span>Scimitar</span><span>Dirty trick</span><span class="more">+2</span></div></div>`;

const menu = `<div class="ctx"><span>Roll</span><span class="on">Advantage</span><span>Disadvantage</span><div class="sep"></div>
<div class="mod">Modifier <span class="in">+3</span><span class="k">this roll</span></div><div class="sep"></div><span>Roll to GM only</span><span>Edit action…</span></div>`;

const html = `<!DOCTYPE html><html><head>${foundryHead()}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap">
<div class="tag"><b>110</b>NPC ACTIONS</div>
<div class="lead">An <b>Actions</b> tab on NPC, mob, boss and summon sheets: <b>+ Action</b>, name it “Shoot arrow”, add dice and costs in the <b>same editor items use</b>. No item to make first. The actions then sit on the token card (right-click the token): click to roll, right-click for advantage, disadvantage or another modifier.</div>

${h2(1, "The Actions tab")}
<div class="row">${sheet(rowsA)}<div class="col">${opt("A · Rows", "One line each: name, what it reaches (range, targets, save), the dice at a glance, cost or uses. Click a row: the item Configure window opens on it (dice, cost, name, picture). Drag a row onto another NPC sheet to copy it.", true)}${push("Called <b>Actions</b>, not Macro: Foundry already has Macros (the scripts on its hotbar).")}</div></div>
<div class="row">${sheet(cardsB)}<div class="col">${opt("B · Cards", "Two per row, Hit and Damage lines. Easier to scan for 2–4 actions, but takes more room and long names wrap.")}</div></div>

${h2(2, "On the token card")}
<div class="row">${card(listA)}<div class="col">${opt("A · A list above the buttons", "Each action is a row with its bonus and damage. Click: rolls straight away (hidden as ??? to players, like every NPC roll). Up to 5 rows show; more scroll inside the section.", true)}${push("Shows only with <b>one</b> NPC selected (several: no Actions section). Players never see it, except on a summon they own.")}</div>
<div class="stack">${card(listA).replace('class="tc"', 'class="tc" style="left:0;top:0"')}<div style="left:250px;top:120px">${menu}</div></div></div>
<div class="row">${card(wrapB)}<div class="col">${opt("B · Compact chips", "Names only, wrapping; a +2 chip opens the rest. The card stays almost as small as today, but the bonus and damage are not visible before the roll.")}</div></div>

${h2(3, "Right-click an action")}
<div class="row"><div class="col">${menu}</div><div class="col">${push("<b>Roll / Advantage / Disadvantage</b>, a <b>Modifier</b> box for this roll only (type +5 or −2), <b>Roll to GM only</b>, and <b>Edit action…</b> (opens the editor). Same choices as right-clicking a die elsewhere in Buxa.")}</div></div>

${h2(4, "How it is kept")}
<div class="row"><div class="col">${push("Each action is saved on the NPC as a <b>hidden Buxa item</b>: not in the inventory, no weight or slots, never dropped, given, looted or put on the corpse. So every existing rule works on it unchanged: dice, cost, chat card, ??? rolls, hotbar. It copies with the actor, compendium and unlinked tokens.")}</div>
<div class="col">${push("An item you already have (a real Longbow) can be shown here too: right-click it in the inventory → <b>Show in actions</b>. It stays a normal item.")}</div></div>
</div></body></html>`;

writeFileSync(`${root}design/review/110-npc-actions.html`, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
await page.goto(pathToFileURL(`${root}design/review/110-npc-actions.html`).href);
await page.waitForTimeout(900);
await page.screenshot({ path: `${root}design/review/110-npc-actions.png`, fullPage: true });
await browser.close();
console.log("board 110 written");
