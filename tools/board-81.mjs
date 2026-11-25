// Board 81 (owner 2026-11-25): the party is not a person. It starts with nothing (no storage, no equipment slots);
// the GM designs a party layout in world config (e.g. a Vehicle slot and hidden Cargo slots); equipping a carriage
// gives storage cells and unlocks cargo slots, and it grows from there. → design/review/81-party-layout.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pub = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/${p}`).href;
const GOLD = "#d9b25a";

// A slot box on a grid of 46px cells (as the designer draws them).
const C = 46;
const slot = (x, y, w, h, label, o = {}) => `<div class="sl${o.hidden ? " hid" : ""}${o.sel ? " sel" : ""}${o.img ? " full" : ""}" style="left:${x * C}px;top:${y * C}px;width:${w * C - 4}px;height:${h * C - 4}px">
  <span class="sll">${label}</span>${o.img ? `<img src="${pub(o.img)}">` : `<i class="fa-solid ${o.icon ?? "fa-box"}"></i>`}${o.hidden ? `<em>Hidden</em>` : ""}</div>`;
const grid = (cols, rows, inner) => `<div class="grid" style="width:${cols * C}px;height:${rows * C}px">${inner}</div>`;

// 1 · Designer with the Character / Party switch.
const designer = `<div class="win" style="width:900px"><div class="wh">Equipment layout<span>⋮ ✕</span></div>
<div class="dz"><div class="side"><div class="cap">Add a slot</div>
  ${[["Vehicle", "Huge · 2×3"], ["Mount", "Large · 2×2"], ["Base", "Huge · 3×2"], ["Cargo", "Large · 2×2"], ["Misc", "Small · 1×1"]].map(([n, s], i) => `<div class="add${i < 4 ? " new" : ""}"><b>${n}</b><span>${s}</span><i>+</i></div>`).join("")}
  <div class="side-note">Vehicle, Mount, Base and Cargo are new slot types; characters can use them too.</div></div>
<div class="mid"><div class="bar"><span class="seg"><span>Character</span><span class="on">Party</span></span><span class="seg"><span class="on">Main</span></span><span class="add2">+ Tab</span></div>
  <div class="note">The party has its own layout. A new world starts it empty.</div>
  ${grid(10, 5, slot(0.5, 0.5, 2, 3, "Vehicle", { icon: "fa-horse-head", sel: true }) + slot(3, 0.5, 2, 2, "Cargo", { hidden: true }) + slot(5, 0.5, 2, 2, "Cargo", { hidden: true }) + slot(3, 2.5, 2, 2, "Cargo", { hidden: true }) + slot(5, 2.5, 2, 2, "Cargo", { hidden: true }) + slot(7.5, 0.5, 2, 2, "Mount", { icon: "fa-horse" }))}</div>
<div class="right"><div class="cap">Selected slot</div><div class="f"><span>Label</span><b class="in">Vehicle</b></div><div class="f"><span>Type</span><b class="in">Vehicle ▾</b></div><div class="f"><span>Hidden</span><span class="tog"></span></div>
  <div class="cap" style="margin-top:14px">Cargo slots</div><div class="f"><span>Hidden</span><span class="tog on"></span></div><div class="hint">Shown only while an equipped item unlocks them (Configure → Equipment → While worn).</div></div></div>
<div class="wf"><span>Reset to default</span><span class="ap">Apply layout</span></div></div>`;

// 2 · The party tab: empty at the start, then with a carriage equipped.
const storageEmpty = `<div class="pn"><div class="pt">Party storage</div><div class="empty"><i class="fa-solid fa-wagon-covered"></i><b>Nothing to carry things in yet</b><span>Equip a vehicle, a mount or a base in Party equipment to get storage.</span></div></div>`;
const cells = (cols, rows, items = "") => `<div class="cells" style="grid-template-columns:repeat(${cols},40px);grid-template-rows:repeat(${rows},40px)">${Array.from({ length: cols * rows }, () => "<i></i>").join("")}${items}</div>`;
const storageFull = `<div class="pn"><div class="pt">Party storage</div>${cells(5, 4, `<img class="it" style="grid-area:1/1/3/2" src="${pub("icons/consumables/food/bread-toast-tan.webp")}"><img class="it" style="grid-area:1/2/2/3" src="${pub("icons/consumables/potions/bottle-round-corked-red.webp")}">`)}<div class="from">20 cells · from Old Carriage</div></div>`;
const eqEmpty = `<div class="pn sm"><div class="pt">Party equipment</div>${grid(5, 4, slot(0.5, 0.5, 2, 3, "Vehicle", { icon: "fa-horse-head" }) + slot(2.75, 0.5, 2, 2, "Mount", { icon: "fa-horse" }))}</div>`;
const eqFull = `<div class="pn sm"><div class="pt">Party equipment</div>${grid(5, 4, slot(0.5, 0.5, 2, 3, "Vehicle", { img: "icons/environment/settlement/wagon.webp" }) + slot(2.75, 0.5, 2, 2, "Mount", { icon: "fa-horse" }) + slot(2.75, 2.5, 1, 1, "Cargo", { icon: "fa-box" }) + slot(3.75, 2.5, 1, 1, "Cargo", { icon: "fa-box" }))}<div class="from">Cargo slots unlocked by Old Carriage</div></div>`;
const tab = (st, eq) => `<div class="win" style="width:700px"><div class="wh">The Iron Wolves<span>⋮ ✕</span></div><div class="ban"><span class="crest">⚑</span><div><b>The Iron Wolves</b><span>4 adventurers</span></div></div>
  <div class="tabs"><span class="on">Inventory</span><span>People</span><span>Skill trees</span><span>Party settings</span></div><div class="pbody">${st}${eq}</div></div>`;

// 3 · Party settings: starting storage can be 0.
const settings = `<div class="win" style="width:520px"><div class="wh">The Iron Wolves<span>⋮ ✕</span></div><div class="pbody col">
  <div class="cap">Starting storage</div><div class="row2"><div><span class="mini">Columns</span><b class="in w">0</b></div><span class="x">×</span><div><span class="mini">Rows</span><b class="in w">0</b></div></div>
  <div class="hint">Cells the party has with nothing equipped. 0 × 0: no storage until they equip something that gives cells.</div>
  <div class="sum"><span>Now</span><b>0</b> starting <span>+</span> <b>20</b> from Old Carriage <span>=</span> <b class="g">20 cells</b></div>
  <div class="hint">Equipment slots come from the party layout (world config → Equipment layout → Party).</div></div></div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1700px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note2{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1600px}.lead b{color:#fff}.note2{font-size:13.5px;color:#aab2c3;max-width:none}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:14px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:28px;align-items:flex-start;flex-wrap:wrap}.colx{display:flex;flex-direction:column;gap:8px}
.capx{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.capx.gold{color:${GOLD}}
.win{background:#0a0d14;border:1px solid #2c3652;box-shadow:0 10px 30px rgba(0,0,0,.5)}
.wh{display:flex;justify-content:space-between;padding:10px 12px;font:700 14px var(--bxf-font-display);letter-spacing:.06em;text-transform:uppercase;border-bottom:1px solid #1c2438}.wh span{color:#8b95a8}
.dz{display:grid;grid-template-columns:190px 1fr 230px;min-height:330px}
.side{border-right:1px solid #1c2438;padding:10px}.right{border-left:1px solid #1c2438;padding:10px 12px}.mid{padding:10px 14px;display:flex;flex-direction:column;gap:8px}
.cap{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8;margin-bottom:6px}
.add{display:flex;align-items:center;gap:6px;padding:6px 0;border-bottom:1px solid #1c2438;font-size:13px}.add span{margin-left:auto;color:#8b95a8;font-size:11.5px}.add i{color:${GOLD};font-style:normal}.add.new b{color:${GOLD}}
.side-note,.hint,.note{font-size:12px;color:#8b95a8;line-height:1.45;margin-top:8px}.note{margin-top:0}
.bar{display:flex;gap:10px;align-items:center}.seg{display:inline-flex;border:1px solid #2c3652}.seg span{padding:5px 12px;font:600 12.5px var(--bxf-font-sans);color:#c9d1e0}.seg span.on{background:${GOLD};color:#1a1406}
.add2{border:1px solid #2c3652;padding:5px 10px;font-size:12.5px}
.grid{position:relative;background-image:linear-gradient(#1c2438 1px,transparent 1px),linear-gradient(90deg,#1c2438 1px,transparent 1px);background-size:${C}px ${C}px;border:1px solid #2c3652}
.sl{position:absolute;margin:2px;border:1px solid #3d4a6a;background:#141b2c;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:3px}
.sl .sll{position:absolute;left:4px;top:3px;font:700 9.5px var(--bxf-font-sans);letter-spacing:.06em;text-transform:uppercase;color:#aab2c3}
.sl i{color:#6f7a90;font-size:18px}.sl.sel{border-color:${GOLD}}.sl.hid{border-style:dashed;background:transparent;opacity:.75}.sl.hid em{font:600 9px var(--bxf-font-sans);font-style:normal;color:#8b95a8;text-transform:uppercase;letter-spacing:.08em}
.sl.full{border-color:#5fd08a;background:#10231a}.sl img{width:80%;height:auto;border:0}
.f{display:flex;justify-content:space-between;align-items:center;margin:6px 0;font-size:12px;color:#8b95a8}.f>span:first-child{text-transform:uppercase;letter-spacing:.08em;font-weight:600;font-size:11px}
.in{display:inline-block;border:1px solid #2c3652;background:#0d1220;padding:5px 8px;font:500 13px var(--bxf-font-sans);color:#e6e9f0;min-width:110px}.in.w{min-width:60px}
.tog{display:inline-block;width:38px;height:20px;border:1px solid #2c3652;background:#070b15;position:relative}.tog::after{content:"";position:absolute;left:3px;top:3px;width:12px;height:12px;background:#5b6478}.tog.on{border-color:${GOLD};background:rgba(217,178,90,.2)}.tog.on::after{left:21px;background:${GOLD}}
.wf{display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-top:1px solid #1c2438;font-size:13px;color:#aab2c3}.ap{background:${GOLD};color:#1a1406;padding:6px 12px;font-weight:700}
.ban{display:flex;gap:12px;align-items:center;padding:12px 14px;background:linear-gradient(90deg,#3a2f17,#0a0d14)}.crest{width:44px;height:44px;border:2px solid ${GOLD};display:flex;align-items:center;justify-content:center;color:${GOLD};font-size:22px}.ban b{display:block;font:700 18px var(--bxf-font-sans)}.ban span{font-size:12.5px;color:#c9d1e0}
.tabs{display:flex;gap:22px;padding:10px 16px;border-bottom:1px solid #1c2438;font:700 12px var(--bxf-font-sans);letter-spacing:.08em;text-transform:uppercase;color:#8b95a8}.tabs .on{color:#fff;border-bottom:2px solid ${GOLD};padding-bottom:6px}
.pbody{display:flex;gap:18px;padding:16px;align-items:flex-start}.pbody.col{flex-direction:column;gap:8px}
.pn{border:1px solid #4a3f25;padding:24px 12px 12px;position:relative;flex:1;display:flex;flex-direction:column;gap:8px;align-items:center}.pn.sm{flex:none}
.pt{position:absolute;top:-12px;left:50%;transform:translateX(-50%);background:linear-gradient(#2a2416,#151209);border:1px solid #6b5a2e;padding:3px 14px;font:700 12.5px var(--bxf-font-display);letter-spacing:.12em;text-transform:uppercase;color:${GOLD};white-space:nowrap}
.empty{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;padding:40px 18px;color:#8b95a8;font-size:12.5px;max-width:260px}.empty i{font-size:30px;color:#5b6478}.empty b{color:#e6e9f0;font-size:14px}
.cells{display:grid;gap:0;border:1px solid #2c3652;position:relative}.cells>i{border:1px solid #1c2438}.cells .it{width:100%;height:100%;object-fit:cover;border:1px solid #5fd08a;background:#10231a}
.from{font-size:11.5px;color:#8b95a8}
.row2{display:flex;align-items:flex-end;gap:10px}.mini{display:block;font-size:11px;color:#8b95a8;text-transform:uppercase;letter-spacing:.08em;margin-bottom:4px}.x{color:#8b95a8;padding-bottom:6px}
.sum{font-size:13px;color:#c9d1e0;display:flex;gap:6px;align-items:baseline;padding:8px 10px;border:1px solid #1c2438;background:#0d1220}.sum span{color:#8b95a8}.sum .g{color:#5fd08a}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>81</b>The party starts with nothing</div>
<div class="lead">The party is not a person: no sword or helmet slots. It starts with <b>no storage and no equipment slots</b>. You design its slots in world config (a Vehicle slot, hidden Cargo slots). Equipping a carriage gives storage cells and unlocks the cargo slots; a bigger wagon or a base later gives more. All of this uses what items can already do (cells while worn, unlock hidden slots).</div>

<div class="h2"><i>1</i>World config → Equipment layout: Character / Party</div>
<div class="row"><div class="colx">${designer}</div>
<div class="colx" style="width:420px"><div class="note2">A switch at the top picks which layout you edit. The party layout starts empty. <b style="color:#fff">New slot types</b> Vehicle, Mount, Base and Cargo (in gold), so a carriage item can say "goes in a Vehicle slot". Cargo slots are set to Hidden here: they appear only while the carriage is equipped.</div></div></div>

<div class="h2"><i>2</i>The party tab, before and after the carriage</div>
<div class="row">
  <div class="colx"><div class="capx">Start of the game</div>${tab(storageEmpty, eqEmpty)}</div>
  <div class="colx"><div class="capx gold">Old Carriage equipped</div>${tab(storageFull, eqFull)}</div>
</div>
<div class="note2">With nothing equipped the storage shows one line saying how to get some, not an empty grid. The carriage (Configure → Equipment: Vehicle slot · While worn: +20 cells, unlocks Cargo) makes a 20-cell storage and 2 cargo slots appear.</div>

<div class="h2"><i>3</i>Party settings</div>
<div class="row"><div class="colx">${settings}</div>
<div class="colx" style="width:520px"><div class="note2">"Party storage size" becomes <b style="color:#fff">Starting storage</b> and can be 0 × 0 (the default for new parties). A line under it adds it up: starting cells plus what equipped items give.</div></div></div>
</div></body></html>`;

const file = `${root}design/review/81-party-layout.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1780, height: 1200 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(900);
await page.screenshot({ path: `${root}design/review/81-party-layout.png`, fullPage: true });
await browser.close();
console.log("board 81 written");
