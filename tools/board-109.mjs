// Board 109 (owner 2026-12-05, Fixes.txt): item categories get their own tab with a better way to add, remove and
// customise them; actors get categories too ("more damage against Spider"); a die can add the proficiency modifier as
// well ("1d4 + proficiency"). → design/review/109-categories-dice.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const ICON = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;
const PICS = ["commodities/metal/ingot-iron.webp", "commodities/metal/ingot-copper.webp", "commodities/stone/ore-chunk-grey.webp", "commodities/wood/bark-brown-red.webp", "commodities/leather/fur-beige.webp", "commodities/bones/bone-simple-white.webp"].map(ICON);
const h2 = (n, t) => `<div class="h2"><i>${n}</i>${t}</div>`;
const push = (t) => `<div class="fix"><b class="gold">Decision:</b> ${t}</div>`;
const opt = (k, t, rec) => `<div class="opt${rec ? " rec" : ""}"><b>${k}</b>${rec ? '<span class="r">recommended</span>' : ""}<br>${t}</div>`;
const inp = (t, w = 160, cls = "") => `<span class="in ${cls}" style="min-width:${w}px">${t}</span>`;
const lbl = (t, ch) => `<span class="lbl${ch ? " ch" : ""}">${t}${ch ? ' <em class="undo">↺</em>' : ""}</span>`;
const stack = (n) => `<span class="stk">${PICS.slice(0, 4).map((p) => `<img src="${p}">`).join("")}</span><span class="stkn">${n}</span>`;
const nav = (rows) => rows.map(([t, s, on, ch]) => `<div class="nv${on ? " on" : ""}"><b>${t}${ch ? `<i class="cdot">${ch}</i>` : ""}</b><small>${s}</small></div>`).join("");

const css = `
.sw{width:14px;height:14px;display:inline-block;background:var(--z);flex:none}
.crow{display:grid;grid-template-columns:18px 1fr 150px 70px;align-items:center;gap:10px;padding:7px 10px;border:1px solid #1f2840;font-size:13.5px}.crow.on{border-color:var(--z);background:color-mix(in srgb,var(--z) 10%,transparent)}.crow small{color:#8b95a8;font-size:12px}.crow .st{justify-self:end;font-size:12px;color:#8b95a8}.crow.on .st{color:var(--z);font-weight:700}
.cgrid{display:flex;flex-wrap:wrap;gap:6px}.cg{display:inline-flex;align-items:center;gap:7px;padding:5px 10px;border:1px solid #3a4566;font-size:13px;color:#c9d1e0}.cg.on{border-color:var(--z);color:#e6e9f0;background:color-mix(in srgb,var(--z) 16%,transparent);box-shadow:0 0 0 1px var(--z)}.cg em{font-style:normal;font-size:11px;color:#8b95a8}.cg.new{border-style:dashed;color:${"${GOLD}"}}
.ctx{background:#0d1220;border:1px solid #3a4566;display:flex;flex-direction:column;font-size:13px;width:170px;box-shadow:0 8px 24px rgba(0,0,0,.5)}.ctx span{padding:6px 12px}.ctx span.d{color:#f87171;border-top:1px solid #1c2438}
.sheet{width:560px;background:#0b0f19;border:1px solid #2c3652}.sheet .top{display:flex;gap:14px;padding:14px}.sheet .por{width:84px;height:84px;border:1px solid #3a4566;border-radius:0;background:#141a28;display:grid;place-items:center}
.drow{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13px}.die{border:1px solid #3a4566;padding:5px 9px;background:#0d1220}.plus{color:#8b95a8}
.say{font:700 20px var(--bxf-font-display);letter-spacing:.03em}.say em{font-style:normal;color:#8b95a8;font-size:13px;font-family:var(--bxf-font-sans);font-weight:500;margin-left:8px}

body{margin:0;background:#2b2f37}
.wrap{width:1600px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1500px}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:18px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px}
.cap2{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.gold{color:${GOLD}}
.fix{border-left:3px solid ${GOLD};background:#1a1f2b;padding:10px 14px;font-size:14px;line-height:1.55;max-width:420px}
.opt{border:1px solid #2c3652;background:#141a28;padding:10px 12px;font-size:13.5px;line-height:1.5;max-width:420px}.opt b{font:700 15px var(--bxf-font-display);letter-spacing:.05em;margin-right:8px}.opt.rec{border-color:${GOLD}}.opt .r{font-size:11px;color:#1a1406;background:${GOLD};padding:1px 7px;text-transform:uppercase;letter-spacing:.08em}
.btn{border:1px solid #3a4566;padding:5px 11px;font-size:12.5px;background:#141a28;white-space:nowrap;font-weight:600}.btn.p{background:${GOLD};border-color:${GOLD};color:#1a1406}.btn.q{border-color:transparent;color:#8b95a8}.btn.o{border-color:${GOLD};color:${GOLD}}
.in{border:1px solid #3a4566;padding:5px 9px;font-size:13px;display:inline-block;background:#0d1220}.in.mx{color:#6f7a90;font-style:italic;border-style:dashed}.in.ch{border-color:${GOLD};box-shadow:inset 3px 0 0 ${GOLD}}
.chips{display:inline-flex;flex-wrap:wrap;gap:4px}.chip{padding:4px 10px;border:1px solid #3a4566;font-size:12.5px;color:var(--z)}.chip.on{border-color:var(--z);background:color-mix(in srgb,var(--z) 16%,transparent);box-shadow:0 0 0 1px var(--z)}.chip.mx{border-style:dashed}
.lbl{font:600 10.5px var(--bxf-font-sans);letter-spacing:.08em;text-transform:uppercase;color:#8b95a8}.lbl.ch{color:${GOLD}}.undo{font-style:normal;margin-left:6px;cursor:pointer;color:#8b95a8}
.win{background:#0b0f19;border:1px solid #2c3652;display:flex;flex-direction:column;box-shadow:0 12px 40px rgba(0,0,0,.5)}
.win .hd{display:flex;align-items:center;gap:10px;padding:9px 12px;border-bottom:1px solid #1c2438;font:700 13px var(--bxf-font-display);letter-spacing:.08em;text-transform:uppercase}.win .hd .sp{flex:1}
.cfg{display:grid;grid-template-columns:210px 1fr 300px;min-height:540px}
.cnav{border-right:1px solid #1c2438;padding:10px 0;display:flex;flex-direction:column}
.who{display:flex;align-items:center;gap:10px;padding:0 12px 10px;border-bottom:1px solid #1c2438;margin-bottom:6px}
.stk{display:inline-flex}.stk img{width:30px;height:30px;border:1px solid #3a4566;background:#141a28;margin-left:-14px}.stk img:first-child{margin-left:0}
.stkn{font:700 14px var(--bxf-font-display);letter-spacing:.04em;white-space:nowrap;margin-left:4px}
.who small{display:block;color:#8b95a8;font-size:11px;font-family:var(--bxf-font-sans);letter-spacing:0;font-weight:500}
.nv{padding:6px 12px;border-left:2px solid transparent}.nv b{display:flex;align-items:center;gap:6px;font-size:13.5px;font-weight:600}.nv small{color:#8b95a8;font-size:11px}.nv.on{background:#141a28;border-left-color:${GOLD}}
.cdot{font-style:normal;font-size:10px;background:${GOLD};color:#1a1406;padding:0 5px;font-weight:700}
.page{padding:16px 20px;display:flex;flex-direction:column;gap:12px}
.page h3{margin:0;font:700 22px var(--bxf-font-display);letter-spacing:.03em;border:0}.page .sub{color:#8b95a8;font-size:12.5px;margin-top:-8px}
.card{border:1px solid #1f2840;padding:12px 14px;display:flex;flex-direction:column;gap:7px}
.two{display:flex;gap:18px;align-items:flex-end}
.prev{border-left:1px solid #1c2438;padding:12px;display:flex;flex-direction:column;gap:8px}
.flip{display:flex;align-items:center;gap:8px;font-size:12.5px}.flip .sp{flex:1}
.ic{border:1px solid #3a4566;padding:2px 8px;font-size:12px;color:#c9d1e0}
.mini{border:1px solid #4ade80;background:linear-gradient(180deg,#132219,#0d1410);padding:12px;display:flex;flex-direction:column;gap:6px}
.mini .t{display:flex;justify-content:space-between;align-items:flex-start}.mini .t b{font:700 18px var(--bxf-font-display);letter-spacing:.04em;color:#4ade80}.mini img{width:46px;height:46px;border:1px solid #2c3652}.mini small{color:#9fb3a5;font-size:12px}
.mini .ln{border-top:1px solid #23402d;padding-top:6px;font-size:12.5px;color:#c9d1e0;display:flex;justify-content:space-between}
.foot{display:flex;align-items:center;gap:10px;padding:9px 14px;border-top:1px solid #1c2438;background:#0d1220}
.foot .sp{flex:1}
.chg{display:inline-flex;flex-wrap:wrap;gap:5px;align-items:center;font-size:12px;color:#8b95a8}.chg span{border:1px solid ${GOLD};color:${GOLD};padding:2px 7px}.chg span i{font-style:normal;margin-left:6px;color:#8b95a8}
.tagc{display:inline-flex;align-items:center;gap:6px;padding:3px 8px;border:1px solid var(--z);color:#e6e9f0;font-size:12.5px}.tagc em{font-style:normal;color:#8b95a8;font-size:11px}.tagc.add{border-style:solid;background:color-mix(in srgb,var(--z) 16%,transparent)}.tagc.rem{text-decoration:line-through;opacity:.6;border-style:dashed}
.list{border-right:1px solid #1c2438;display:flex;flex-direction:column}
.li{display:flex;align-items:center;gap:8px;padding:5px 10px;font-size:13px}.li img{width:26px;height:26px;border:1px solid #2c3652}.li .bx{width:13px;height:13px;border:1px solid #8b95a8;display:inline-grid;place-items:center;font-size:10px}.li .bx.on{background:${GOLD};border-color:${GOLD};color:#1a1406}.li.off{opacity:.45}.li.on{background:#141a28}
.sidebar{width:360px;background:#0b0f19;border:1px solid #2c3652;display:flex;flex-direction:column;font-size:13px}
.card2{display:flex;align-items:center;gap:9px;padding:6px 9px;border:1px solid #1f2840;margin:3px 8px}.card2 img{width:34px;height:34px;border:1px solid #2c3652}.card2 b{display:block;font-size:13px}.card2 small{color:#8b95a8;font-size:11px}.card2.sel{border-color:${GOLD};background:color-mix(in srgb,${GOLD} 9%,transparent)}
.selbar{display:flex;align-items:center;gap:6px;padding:7px 9px;background:#141a28;border-top:1px solid ${GOLD}}.selbar b{color:${GOLD};font-size:12.5px;margin-right:auto;white-space:nowrap}
.ghost{position:relative;display:inline-flex;align-items:center;gap:8px;padding:6px 10px;background:#141a28;border:1px solid ${GOLD};font-size:12.5px;box-shadow:6px 6px 0 -1px #0b0f19,6px 6px 0 0 #3a4566}
.kbd{border:1px solid #3a4566;padding:0 5px;font-size:11px;color:#c9d1e0;background:#0d1220}
.keys{display:grid;grid-template-columns:150px 1fr;gap:6px 12px;font-size:13px;color:#c9d1e0;align-items:center}
.num{display:inline-flex;align-items:center;gap:0}.num .m{border:1px solid #3a4566;border-right:0;font-size:11px;padding:5px 7px;color:#8b95a8}.num .m.on{background:${GOLD};color:#1a1406;border-color:${GOLD};font-weight:700}
.att{display:grid;grid-template-columns:120px 150px 90px 1fr;gap:8px 12px;align-items:center;font-size:13px}.att .now{color:#8b95a8;font-size:12px}
`;

const CATS = [["Sword", "#e07a7a", 12, 0, true], ["Metal", "#e0a35a", 31, 0, true], ["Fire", "#f2ca43", 6, 0, false], ["Crafting", "#5fd08a", 40, 0, false], ["Spider", "#c8a0ff", 0, 4, false], ["Undead", "#9098a6", 2, 7, false]];
const navCfg = nav([["Overview", "Rarity · type label"], ["Categories", "Sword, Metal", true, 2], ["Dice", "1d8 + STR"], ["Bonuses", "1"], ["Equipment", "Main hand"], ["Visuals", "Glow"]]);

const pageA = `<div class="win" style="width:900px"><div class="hd">Configure · Iron Sword<span class="sp"></span><span style="color:#8b95a8">⋮ ✕</span></div>
<div class="cfg" style="grid-template-columns:210px 1fr;min-height:420px"><div class="cnav">${navCfg}</div>
<div class="page"><h3>Categories</h3><div class="sub">Click a category to put this item in it or take it out. Bonuses can point at a whole category (“+10% damage to Sword”).</div>
<div class="two" style="align-items:center">${inp("Find or make a category…", 300)}<span class="btn o">+ New category</span></div>
${CATS.map(([n, c, it, ac, on]) => `<div class="crow${on ? " on" : ""}" style="--z:${c}"><span class="sw"></span><b>${n}</b><small>${it} items${ac ? ` · ${ac} actors` : ""}</small><span class="st">${on ? "In ✓" : "—"}</span></div>`).join("")}
<span style="font-size:12px;color:#8b95a8">Right-click a row: Rename · Colour · Delete (asks; says how many items and actors lose it).</span>
</div></div></div>`;

const pageB = `<div class="win" style="width:640px"><div class="hd">Configure · Iron Sword — Categories<span class="sp"></span></div>
<div class="page"><div class="cap2">In</div><div class="cgrid">${CATS.filter((x) => x[4]).map(([n, c, it]) => `<span class="cg on" style="--z:${c}"><span class="sw"></span>${n}<em>${it}</em></span>`).join("")}</div>
<div class="cap2">Not in</div><div class="cgrid">${CATS.filter((x) => !x[4]).map(([n, c, it, ac]) => `<span class="cg" style="--z:${c}"><span class="sw"></span>${n}<em>${it + ac}</em></span>`).join("")}<span class="cg new">+ New</span></div>
<span style="font-size:12px;color:#8b95a8">Click a chip to move it between In and Not in. Right-click: Rename · Colour · Delete.</span></div></div>`;

const ctx = `<div class="ctx"><span>Rename</span><span>Colour</span><span>Show items in it</span><span class="d">Delete…</span></div>`;

const manager = `<div class="sidebar" style="width:340px"><div style="display:flex;gap:2px;padding:8px"><span class="btn" style="flex:1;text-align:center">Items</span><span class="btn" style="flex:1;text-align:center">Effects</span><span class="btn p" style="flex:1;text-align:center">Categories</span></div>
<div style="padding:4px 8px 8px" class="two">${inp("Search categories", 200)}<span class="btn o">+</span></div>
${CATS.map(([n, c, it, ac]) => `<div class="card2" style="--z:${c}"><span class="sw"></span><div style="flex:1"><b>${n}</b><small>${it} items${ac ? ` · ${ac} actors` : ""}</small></div></div>`).join("")}
<span style="padding:8px 10px;font-size:11.5px;color:#8b95a8">Click one: the items and actors in it. Drag an item onto a category to add it.</span></div>`;

const sheetA = `<div class="sheet"><div class="hd" style="display:flex;padding:9px 12px;font:700 13px var(--bxf-font-display);letter-spacing:.08em;border-bottom:1px solid #1c2438">GIANT CAVE SPIDER · MOB</div>
<div class="top"><div class="por"><img src="${ICON("svg/mystery-man.svg")}" style="width:70px"></div><div class="col" style="flex:1"><span class="lbl">Name</span><b style="font:700 20px var(--bxf-font-display)">Giant Cave Spider</b>
<span class="lbl">Categories</span><span class="cgrid"><span class="cg on" style="--z:#c8a0ff"><span class="sw"></span>Spider ✕</span><span class="cg on" style="--z:#7cc8ff"><span class="sw"></span>Beast ✕</span><span class="cg new">+ Add</span></span></div></div></div>`;

const bonus = `<div class="card" style="width:520px"><span class="cap2">Item → Bonuses (exists today; now matches tagged actors too)</span>
<div class="drow"><span class="die">More damage</span><span class="plus">against</span><span class="cg on" style="--z:#c8a0ff"><span class="sw"></span>Spider</span><span class="die">+ 25 %</span></div>
<span style="font-size:12px;color:#8b95a8">Hits on a target count it as Spider when the actor is tagged Spider — or, as before, through its DNA, forms or summon setup. Several targets: all must be Spider.</span></div>`;

const dieNow = `<div class="card" style="width:640px"><span class="cap2">Today · one modifier</span><div class="drow"><span class="die">1</span>d<span class="die">4</span><span class="plus">+</span><span class="die">Attribute ▾</span><span class="die">Strength ▾</span><span class="plus">+</span><span class="die">0</span></div></div>`;
const dieA = `<div class="card" style="width:640px"><span class="cap2">A · “Also add” a proficiency</span><div class="drow"><span class="die">1</span>d<span class="die">4</span><span class="plus">+</span><span class="die">Strength ▾</span><span class="plus">+</span><span class="die" style="border-color:${GOLD}">Swords ▾</span><span class="plus">+</span><span class="die">0</span></div>
<div class="say">1d4 + 5<em>Strength +3 · Swords +2</em></div><span style="font-size:12px;color:#8b95a8">The first box: an attribute or None. The new box: a proficiency or None. Both add. The card, tooltip and roll show where each number comes from.</span></div>`;
const dieB = `<div class="card" style="width:640px"><span class="cap2">B · a list of modifiers</span><div class="drow"><span class="die">1</span>d<span class="die">4</span><span class="plus">+</span><span class="tagc" style="--z:#7cc8ff">Strength ✕</span><span class="tagc" style="--z:${GOLD}">Swords ✕</span><span class="btn q">+ Add modifier</span><span class="plus">+</span><span class="die">0</span></div>
<div class="say">1d4 + 5<em>Strength +3 · Swords +2</em></div><span style="font-size:12px;color:#8b95a8">Any mix of attributes and proficiencies (up to 3). More freedom, one more click each.</span></div>`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap">
<div class="tag"><b>109</b>Categories (items and actors) · proficiency on dice</div>
<div class="lead">Today a category is one small field in Configure: type to add, no way to delete or recolour there. Owner: give categories their own tab with real add / remove / customise; tag actors too so an item can deal more against “Spider”; let a die add the proficiency modifier on top.</div>

${h2(1, "Categories get their own page in Configure")}
<div class="row">${pageA}<div class="col">${opt("A · Rows", "Its own <b>Categories</b> page. Every category is a row: colour, name, how many items and actors use it, In / —. Click a row to put the item in or out. Find-or-make box on top; right-click a row to rename, recolour or delete.", true)}${ctx}</div></div>
<div class="row">${pageB}<div class="col">${opt("B · Chips", "Same page, but chips: In on top, Not in below, + New. Smaller, less information (no item counts by name).")}</div></div>

${h2(2, "One list for the whole world")}
<div class="row">${manager}<div class="col">${opt("Categories tab in the Items sidebar", "Next to Items and Effects. Add, rename, recolour, delete in one place; click one to see what is in it; drag items onto it. Replaces the small window in Buxa settings (that button opens this tab).", true)}${push("Deleting asks and says “Sword is on 12 items and 0 actors; they lose it.” Undo is offered once.")}</div></div>

${h2(3, "Actors get categories")}
<div class="row">${sheetA}<div class="col">${push("A row of chips under the name on NPC, mob, boss and summon sheets (and players'). GM adds and removes; players see their own. Also in Edit many actors → Basics, and right-click → Quick edit.")}</div></div>
<div class="row">${bonus}</div>

${h2(4, "A die adds a proficiency too")}
<div class="row"><div class="col">${dieNow}${dieA}${dieB}</div><div class="col">${opt("A · Also add", "Keeps today's row and adds one box: “+ Swords”. Covers “1d4 + STR + proficiency” directly.", true)}${opt("B · Modifier list", "Chips you add and remove. Allows two attributes, two proficiencies… Rarely needed.")}${push("“Proficiency” here is a Buxa proficiency (Swords, Archery…) with its own modifier, as on the Proficiency tab.")}</div></div>
</div></body></html>`;

writeFileSync(`${root}design/review/109-categories-dice.html`, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
await page.goto(pathToFileURL(`${root}design/review/109-categories-dice.html`).href);
await page.waitForTimeout(900);
await page.screenshot({ path: `${root}design/review/109-categories-dice.png`, fullPage: true });
await browser.close();
console.log("board 109 written");
