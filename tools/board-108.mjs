// Board 108 (owner 2026-12-05: "rework the whole multiple edit part, ugly and lacks a lot; should feel the same as
// editing an item normally; 20 materials with stack 20, type label Material, a category, a visual; actors too: 5
// bandits with base health 20 and +2 in an attribute"; plus the usual selection tools). → design/review/108-multi-edit.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const ICON = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;
const PICS = ["commodities/metal/ingot-iron.webp", "commodities/metal/ingot-copper.webp", "commodities/stone/ore-chunk-grey.webp", "commodities/wood/bark-brown-red.webp", "commodities/leather/fur-beige.webp", "commodities/bones/bone-simple-white.webp"].map(ICON);
const h2 = (n, t) => `<div class="h2"><i>${n}</i>${t}</div>`;
const cap = (t) => `<div class="cap2 gold">${t}</div>`;
const push = (t) => `<div class="fix"><b class="gold">Decision:</b> ${t}</div>`;
const opt = (k, t, rec) => `<div class="opt${rec ? " rec" : ""}"><b>${k}</b>${rec ? '<span class="r">recommended</span>' : ""}<br>${t}</div>`;
const chips = (list, on, c = GOLD) => `<span class="chips">${list.map((t) => `<span class="chip${(Array.isArray(on) ? on.includes(t) : t === on) ? " on" : ""}" style="--z:${c}">${t}</span>`).join("")}</span>`;
const inp = (t, w = 160, cls = "") => `<span class="in ${cls}" style="min-width:${w}px">${t}</span>`;
const lbl = (t, ch) => `<span class="lbl${ch ? " ch" : ""}">${t}${ch ? ' <em class="undo">↺</em>' : ""}</span>`;
const stack = (n) => `<span class="stk">${PICS.slice(0, 4).map((p) => `<img src="${p}">`).join("")}</span><span class="stkn">${n}</span>`;
const nav = (rows) => rows.map(([t, s, on, ch]) => `<div class="nv${on ? " on" : ""}"><b>${t}${ch ? `<i class="cdot">${ch}</i>` : ""}</b><small>${s}</small></div>`).join("");
const RAR = [["Junk", "#6b7280"], ["Common", "#c9d1e0"], ["Uncommon", "#4ade80"], ["Rare", "#60a5fa"], ["Epic", "#a78bfa"], ["Legendary", "#fbbf24"]];
const rar = (on, mixed) => `<span class="chips">${RAR.map(([t, c]) => `<span class="chip${t === on ? " on" : ""}${mixed?.includes(t) ? " mx" : ""}" style="--z:${c}">${t}</span>`).join("")}</span>`;

const css = `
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

const itemNav = nav([["Overview", "Rarity · type label · categories", true, 3], ["Dice", "Mixed"], ["Bonuses", "None on any"], ["Effects", "None on any"], ["Shape & stacking", "×20", false, 1], ["Equipment", "Off on all"], ["Visuals", "Mixed", false, 1], ["Storage", "None"]]);
const preview = `<div class="prev"><span class="cap2">Live preview</span><div class="flip"><span class="ic">‹</span><span><b>Iron Ingot</b> · 3 / 20</span><span class="ic">›</span><span class="sp"></span></div>
<div class="mini"><div class="t"><div><b>Iron Ingot</b><br><small>Uncommon Material</small></div><img src="${PICS[0]}"></div><div class="ln"><span>Stack</span><span>up to 20</span></div><div class="ln"><span>Category</span><span>Ore</span></div></div>
<span style="font-size:11.5px;color:#8b95a8">Each picked item, as it will look after Apply. Fields you did not touch keep that item's own value.</span></div>`;

const optionA = `<div class="win" style="width:1080px"><div class="hd">Configure · 20 items<span class="sp"></span><span style="color:#8b95a8">⋮ ✕</span></div>
<div class="cfg"><div class="cnav"><div class="who">${stack("20 items")}<div><small style="margin-top:2px">Material folder · <u>see list</u></small></div></div>${itemNav}</div>
<div class="page"><h3>Overview</h3><div class="sub">Same pages as one item. A field you change is written to all 20; the rest stay as each item has them.</div>
<div class="card">${lbl("Name")}${inp("20 different names — names stay as they are", 420, "mx")}
<div class="two"><div class="col">${lbl("Type label", true)}${inp("Material", 220, "ch")}</div><div class="col">${lbl("Picture")}${inp("20 different", 200, "mx")}</div></div>
${lbl("Rarity")}${rar(null, ["Common", "Uncommon", "Rare"])}<span style="font-size:11.5px;color:#8b95a8">Dashed = some of the 20 have it. Click one to set it on all.</span>
${lbl("Categories", true)}<span style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><span class="tagc" style="--z:#94a3b8">Crafting <em>20/20</em></span><span class="tagc" style="--z:#f59e0b">Metal <em>7/20</em></span><span class="tagc add" style="--z:#a3e635">+ Ore <em>adds to all</em></span><span class="tagc rem" style="--z:#ef4444">Weapon <em>removed from 3</em></span>${inp("Add to all or create (Enter)", 190)}<span class="btn q">Manage…</span></span>
</div>
<div class="card">${lbl("Stack size", true)}<span class="two"><span class="num"><span class="m on">Set</span><span class="m">Add</span>${inp("20", 70, "ch")}</span><span style="font-size:12px;color:#8b95a8">was 1–10</span></span></div>
</div>${preview}</div>
<div class="foot"><span class="chg">Will change: <span>Type label → Material<i>✕</i></span><span>+ Ore<i>✕</i></span><span>− Weapon<i>✕</i></span><span>Stack → 20<i>✕</i></span><span>Look: glow<i>✕</i></span></span><span class="sp"></span><span class="btn q">Cancel</span><span class="btn p">Apply to 20</span></div></div>`;

const optionB = `<div class="win" style="width:860px"><div class="hd">Configure · 20 items<span class="sp"></span><span style="color:#8b95a8">✕</span></div>
<div style="display:grid;grid-template-columns:220px 1fr;min-height:380px"><div class="list"><div style="padding:8px 10px" class="cap2">Picked · 20 <span style="float:right" class="gold">All</span></div>
${["Iron Ingot", "Copper Ingot", "Iron Ore Chunk", "Log", "Raw Leather", "Bone"].map((n, i) => `<div class="li${i === 0 ? " on" : ""}${i === 4 ? " off" : ""}"><span class="bx${i === 4 ? "" : " on"}">${i === 4 ? "" : "✓"}</span><img src="${PICS[i]}">${n}</div>`).join("")}<div class="li" style="color:#8b95a8">+ 14 more</div></div>
<div class="page"><div style="display:flex;gap:2px;border-bottom:1px solid #1c2438">${["Overview", "Dice", "Stacking", "Visuals", "Categories"].map((t, i) => `<span style="padding:6px 12px;font-size:13px;${i === 0 ? `border-bottom:2px solid ${GOLD};color:${GOLD}` : "color:#8b95a8"}">${t}</span>`).join("")}</div>
<div class="card">${lbl("Type label", true)}${inp("Material", 220, "ch")}${lbl("Rarity")}${rar(null, ["Common", "Uncommon"])}</div><span style="font-size:12px;color:#8b95a8">Untick an item on the left to leave it out. Click a name to preview it.</span></div></div>
<div class="foot"><span class="chg">2 changes</span><span class="sp"></span><span class="btn q">Cancel</span><span class="btn p">Apply to 19</span></div></div>`;

const actor = `<div class="win" style="width:1080px"><div class="hd">Edit · 5 actors<span class="sp"></span><span style="color:#8b95a8">⋮ ✕</span></div>
<div class="cfg" style="grid-template-columns:210px 1fr 300px;min-height:430px"><div class="cnav"><div class="who"><span class="stk">${[1, 2, 3].map(() => `<img src="${ICON("svg/mystery-man.svg")}">`).join("")}</span><div><span class="stkn">5 mobs</span><small>Bandit · Bandit Archer · …</small></div></div>
${nav([["Basics", "Kind · categories", false, 1], ["Resources", "Health, mana…", true, 1], ["Attributes", "6 attributes", false, 1], ["Proficiencies", "Mixed"], ["Token", "Size · bars · name"], ["Vision", "Range · angle"], ["Loot & drops", "Mixed"]])}</div>
<div class="page"><h3>Resources</h3><div class="sub">The same fields as the mob sheet. Set writes one number to all; Add moves each one by that much.</div>
<div class="card"><div class="att"><b>Health max</b><span class="num"><span class="m on">Set</span><span class="m">Add</span>${inp("20", 60, "ch")}</span><span class="now">now 12–18</span><span class="chg"><span>→ 20</span></span>
<b>Mana max</b><span class="num"><span class="m on">Set</span><span class="m">Add</span>${inp("—", 60, "mx")}</span><span class="now">now 0–4</span><span></span></div></div>
<div class="cap2" style="margin-top:4px">Attributes page (same window)</div>
<div class="card"><div class="att"><b>Strength mod</b><span class="num"><span class="m on">Set</span><span class="m">Add</span>${inp("+2", 60, "ch")}</span><span class="now">now +0 / +1</span><span class="chg"><span>→ +2</span></span>
<b>Dexterity mod</b><span class="num"><span class="m">Set</span><span class="m on">Add</span>${inp("+1", 60, "ch")}</span><span class="now">now +0 – +3</span><span class="chg"><span>+1 each</span></span></div></div>
<div class="card">${lbl("Categories", true)}<span style="display:flex;gap:6px;align-items:center"><span class="tagc add" style="--z:#f87171">+ Humanoid <em>adds to all</em></span><span class="tagc" style="--z:#a78bfa">Bandit <em>5/5</em></span>${inp("Add to all or create", 170)}</span><span style="font-size:11.5px;color:#8b95a8">Actor categories (your list) are new: an item can then deal more against “Spider”.</span></div>
</div><div class="prev"><span class="cap2">Live preview</span><div class="flip"><span class="ic">‹</span><span><b>Bandit Archer</b> · 2 / 5</span><span class="ic">›</span></div>
<div class="mini" style="border-color:#f87171;background:linear-gradient(180deg,#22131a,#140d10)"><div class="t"><div><b style="color:#f87171">Bandit Archer</b><br><small>Mob · Humanoid, Bandit</small></div><img src="${ICON("svg/mystery-man.svg")}"></div><div class="ln"><span>Health</span><span>20 / 20</span></div><div class="ln"><span>STR</span><span>+2</span></div><div class="ln"><span>DEX</span><span>+4 <span style="color:${GOLD}">(+1)</span></span></div></div></div></div>
<div class="foot"><span class="chg">Will change: <span>Health max → 20<i>✕</i></span><span>STR → +2<i>✕</i></span><span>DEX +1<i>✕</i></span><span>+ Humanoid<i>✕</i></span></span><span class="sp"></span><span class="btn q">Cancel</span><span class="btn p">Apply to 5</span></div></div>`;

const side = `<div class="sidebar"><div style="padding:8px 10px" class="cap2">Material · 26</div>
${["Iron Ingot", "Copper Ingot", "Iron Ore Chunk", "Log", "Raw Leather", "Bone"].map((n, i) => `<div class="card2${i >= 1 && i <= 4 ? " sel" : ""}"><img src="${PICS[i]}"><div><b>${n}</b><small>Common · Material</small></div></div>`).join("")}
<div class="selbar"><b>4 picked</b><span class="btn o">Edit…</span><span class="btn">Move to…</span><span class="btn">⧉</span><span class="btn">🗑</span><span class="btn q">✕</span></div></div>`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap">
<div class="tag"><b>108</b>Edit many at once — items and actors</div>
<div class="lead">Today it is a separate list of 8 fields with tick boxes. The owner wants it to feel like editing one item, with everything one item has. Below: two ways to do that, the same for actors, and the selection tools that open it.</div>

${h2("A", "The real Configure window, for many")}
<div class="row">${optionA}<div class="col">${opt("A · Same window", "Picking 20 items opens <b>Configure</b> itself, with every page (Overview, Dice, Stacking, Visuals, Categories…). Shared values show as they are; different ones show <i>dashed</i> (“20 different”). Changing a field marks it gold with ↺ to undo; the footer lists every change, each with ✕. Apply writes only those. Preview flips through the 20.", true)}
${push("Nothing new to learn: it is the window you already use. Categories add to all or remove from all (counts show who has what). Numbers get Set or Add.")}</div></div>

${h2("B", "Same pages, the picked list on the left")}
<div class="row">${optionB}<div class="col">${opt("B · List + tabs", "The picked items stay visible on the left with tick boxes: untick one to leave it out, click one to preview it. Pages become tabs on top. Closer to today's window; less like Configure.")}</div></div>

${h2(3, "Actors: the same, with the mob sheet's fields")}
<div class="row">${actor}<div class="col">${push("5 bandits: Health max <b>Set 20</b>, Strength <b>Set +2</b>. Add moves each one (DEX +1 each). Pages: Basics, Resources, Attributes, Proficiencies, Token, Vision, Loot. Actor categories arrive here too (later step: bonuses against a category).")}</div></div>

${h2(4, "Picking: the usual tools")}
<div class="row">${side}
<div class="col"><div class="ghost">${stack("")}Moving 4 items</div><span style="font-size:12px;color:#8b95a8">Dragging one picked card carries all of them (folder, tab or panel).</span></div>
<div class="col"><div class="keys"><span><span class="kbd">Ctrl</span> + click</span><span>pick / unpick one</span><span><span class="kbd">Shift</span> + click</span><span>pick everything up to it (done)</span><span><span class="kbd">Ctrl</span> + <span class="kbd">A</span></span><span>pick all in this list or panel</span><span><span class="kbd">Esc</span> / click away</span><span>clear</span><span><span class="kbd">Del</span></span><span>delete the picked (asks)</span><span>Bar</span><span>Edit… · Move to… · Duplicate · Delete</span></div>
${push("The bar shows only while something is picked. Move to… lists folders and tabs, for when dragging is awkward.")}</div></div>
</div></body></html>`;

writeFileSync(`${root}design/review/108-multi-edit.html`, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
await page.goto(pathToFileURL(`${root}design/review/108-multi-edit.html`).href);
await page.waitForTimeout(900);
await page.screenshot({ path: `${root}design/review/108-multi-edit.png`, fullPage: true });
await browser.close();
console.log("board 108 written");
