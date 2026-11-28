// Board 86 (owner brief 2026-11-28 "Special Fields & DNA", ADR 0017): the DNA tab on the player sheet, picking a DNA for
// a field, the DNA sheet, Header fields with types, and Inject DNA. → design/review/86-dna.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pub = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;
const GOLD = "#d9b25a";
const R = (r) => `var(--bxf-rarity-${r})`;
const N = (r) => `var(--bxf-rarity-${r}-name)`;

const DNA = {
  human: { name: "Human", r: "common", img: "environment/people/commoner.webp", fields: ["Race"] },
  wolf: { name: "Werewolf", r: "epic", img: "creatures/mammals/humanoid-wolf-dog-blue.webp", fields: ["Race", "Subrace"], temp: "3 turns" },
  vamp: { name: "Vampire", r: "legendary", img: "creatures/abilities/fang-tooth-blood-red.webp", fields: ["Race", "Subrace"] },
  dragon: { name: "Dragonkin", r: "divine", img: "creatures/reptiles/dragon-horned-blue.webp", fields: ["Race"] },
  sword: { name: "Swordsman", r: "uncommon", img: "environment/people/infantry.webp", fields: ["Class"] },
  mage: { name: "Mage", r: "rare", img: "magic/symbols/circle-ouroboros.webp", fields: ["Class"] },
  blood: { name: "Blood Mage", r: "mythical", img: "skills/melee/blade-tip-chipped-blood-red.webp", fields: ["Subclass"] }
};
const ACTIVE = { human: null, wolf: "Race", sword: "Class", vamp: "Subrace" };

const slot = (field, d, note = "") => d
  ? `<div class="fs on" style="--r:${R(d.r)}"><span class="fl">${field}</span><img src="${pub(d.img)}"><div><b style="color:${N(d.r)}">${d.name}</b><em>${d.temp ? `Temporary · ${d.temp} · back to Human` : note || "Rarity · " + d.r[0].toUpperCase() + d.r.slice(1)}</em></div><i class="fa-solid fa-chevron-down"></i></div>`
  : `<div class="fs"><span class="fl">${field}</span><span class="emp"></span><div><b class="none">None</b><em>${note}</em></div><i class="fa-solid fa-chevron-down"></i></div>`;

const card = (k) => {
  const d = DNA[k];
  const act = ACTIVE[k];
  return `<div class="dc${act ? " act" : ""}" style="--r:${R(d.r)}"><div class="art"><img src="${pub(d.img)}">${d.temp ? `<span class="tmp">${d.temp}</span>` : ""}</div>
    <b style="color:${N(d.r)}">${d.name}</b><span class="rr">${d.r[0].toUpperCase() + d.r.slice(1)}</span>
    <span class="ff">${d.fields.join(" · ")}</span>${act ? `<span class="ab">Active · ${act}</span>` : ""}</div>`;
};

const tab = `<div class="win" style="width:760px"><div class="wh">Aria Vel<span><b class="gmb">DNA settings</b> ⋮ ✕</span></div>
  <div class="tabs"><span>Character</span><span>Inventory</span><span>Skills</span><span class="on">DNA</span><span>Effects</span></div>
  <div class="body">
    <div class="fields">${slot("Race", DNA.wolf)}${slot("Class", DNA.sword)}${slot("Subrace", DNA.vamp)}${slot("Subclass", null, "1 owned fits")}</div>
    <div class="ch"><span class="cap">Collection · 7</span><span class="srch"><i class="fa-solid fa-magnifying-glass"></i>Find DNA…</span><span class="seg"><span class="on">All</span><span>Race</span><span>Class</span><span>Subrace</span><span>Subclass</span></span></div>
    <div class="grid">${Object.keys(DNA).map(card).join("")}</div>
  </div></div>`;

// Picking for a field: compatible owned DNA only.
const pick = `<div class="pop"><div class="ph">Race <span>· who can change it: the player</span></div>
  ${["human", "wolf", "vamp", "dragon"].map((k) => { const d = DNA[k]; return `<div class="pr${k === "wolf" ? " cur" : ""}" style="--r:${R(d.r)}"><img src="${pub(d.img)}"><b style="color:${N(d.r)}">${d.name}</b>${k === "wolf" ? "<em>active</em>" : ""}</div>`; }).join("")}
  <div class="pr none"><b>None</b></div></div>`;

// DNA sheet: the item card with a DNA header mark and its fields.
const sheet = `<div class="card" style="--r:${R("epic")}"><div class="chd"><div><span class="mark">DNA</span><b class="cn" style="color:${N("epic")}">Werewolf</b><span class="cs" style="color:${N("epic")}">Epic · Race, Subrace</span></div><img class="ca" src="${pub(DNA.wolf.img)}"></div>
  <div class="sep"></div>
  <div class="lg"><div><span style="color:#e05a5a">Health max</span><b>+10%</b></div><div><span style="color:#5fd08a">Agility</span><b>+5</b></div><div><span>Regeneration <em>while active</em></span><b>+2/turn</b></div></div>
  <div class="sep"></div>
  <div class="sub">Skills</div><div class="sk"><span style="--r:${R("epic")}">Lunar Howl</span><span style="--r:${R("rare")}">Rend</span><span style="--r:${R("uncommon")}">Scent</span></div>
  <div class="sub">Skill tree</div><div class="tr"><b>Path of the Pack</b><em>12 nodes</em></div>
  <div class="sub">Evolution</div><div class="ev"><b style="color:${N("legendary")}">Ancient Werewolf</b><em>2 of 3 quests</em><div class="bar"><i style="width:66%"></i></div></div>
  <div class="sep"></div><div class="fl2">The moon remembers your name.</div></div>`;

// Header fields with a type, in Player sheet settings.
const row = (label, type, who) => `<div class="hr"><span class="in">${label}</span><span class="seg"><span${type === "text" ? ' class="on"' : ""}>Text</span><span${type === "dna" ? ' class="on"' : ""}>DNA</span></span>${type === "dna" ? `<span class="who"><em>Who can change it</em><span class="seg"><span${who === "player" ? ' class="on"' : ""}>Player</span><span${who === "gm" ? ' class="on"' : ""}>GM</span><span${who === "effect" ? ' class="on"' : ""}>Items & skills</span></span></span>` : ""}</div>`;
const fieldsCfg = `<div class="panel"><div class="ph2">Player sheet settings → Header fields</div>${row("Name", "text")}${row("Race", "dna", "player")}${row("Class", "dna", "gm")}${row("Subrace", "dna", "effect")}${row("Title", "text")}
  <div class="pr2"><span>DNA tab</span><span class="seg"><span class="on">Everyone</span><span>GM only</span></span></div></div>`;

const inject = `<div class="dlg"><div class="dh">Inject DNA?</div><div class="ij"><img src="${pub(DNA.dragon.img)}" style="border-color:${R("divine")}"><div><b style="color:${N("divine")}">Dragonkin</b><em>into Aria Vel's collection</em></div></div>
  <label class="ck"><span class="tg on"></span>Make it active in <b>Race</b> now</label><div class="db"><span class="b q">Cancel</span><span class="b p">Inject</span></div></div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1700px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1600px}.lead b,.note b{color:#fff}.note{font-size:13.5px;color:#aab2c3}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:14px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:28px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px}
.cap{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}
.win{background:#0a0d14;border:1px solid #2c3652}.wh{display:flex;justify-content:space-between;align-items:center;padding:9px 12px;font:700 14px var(--bxf-font-display);letter-spacing:.06em;text-transform:uppercase;border-bottom:1px solid #1c2438}.wh>span{color:#8b95a8;display:flex;gap:10px;align-items:center}
.gmb{font:600 11.5px var(--bxf-font-sans);letter-spacing:.04em;text-transform:none;color:${GOLD};border:1px solid #6b5a2e;padding:3px 8px}
.tabs{display:flex;gap:20px;padding:9px 14px;border-bottom:1px solid #1c2438;font:700 11.5px var(--bxf-font-sans);letter-spacing:.08em;text-transform:uppercase;color:#8b95a8}.tabs .on{color:#fff;border-bottom:2px solid ${GOLD};padding-bottom:5px}
.body{padding:14px;display:flex;flex-direction:column;gap:12px}
.fields{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.fs{position:relative;display:flex;align-items:center;gap:10px;padding:8px 10px 8px 8px;border:1px solid #2c3652;background:#0d1220}.fs.on{border-color:color-mix(in srgb,var(--r) 70%,#2c3652);background:linear-gradient(90deg,color-mix(in srgb,var(--r) 16%,#0d1220),#0d1220 70%)}
.fs .fl{position:absolute;top:-8px;left:8px;padding:0 5px;background:#0a0d14;font:700 10px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#aab2c3}
.fs img{width:40px;height:40px;border:1px solid var(--r);object-fit:cover}.fs .emp{width:40px;height:40px;border:1px dashed #3a4566}
.fs div{display:flex;flex-direction:column;flex:1;min-width:0}.fs b{font:700 15px var(--bxf-font-display);letter-spacing:.04em}.fs b.none{color:#6f788a}.fs em{font-style:normal;font-size:11.5px;color:#8b95a8}.fs>i{color:#6f788a;font-size:11px}
.ch{display:flex;align-items:center;gap:10px}.srch{flex:1;display:flex;gap:8px;align-items:center;padding:5px 9px;border:1px solid #2c3652;background:#0d1220;font-size:12.5px;color:#7d879a}
.seg{display:inline-flex;border:1px solid #2c3652}.seg span{padding:4px 9px;font:600 12px var(--bxf-font-sans);color:#c9d1e0}.seg span.on{background:${GOLD};color:#1a1406}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.dc{position:relative;display:flex;flex-direction:column;align-items:center;gap:2px;padding:10px 8px;border:1px solid color-mix(in srgb,var(--r) 45%,#1c2438);background:radial-gradient(ellipse at top,color-mix(in srgb,var(--r) 14%,#0d1220),#0a0d14 75%);text-align:center}
.dc.act{box-shadow:inset 0 0 0 1px var(--r),0 0 12px color-mix(in srgb,var(--r) 35%,transparent)}
.dc .art{position:relative}.dc img{width:56px;height:56px;border:1px solid var(--r);object-fit:cover;margin-bottom:4px}
.tmp{position:absolute;left:50%;bottom:0;transform:translateX(-50%);white-space:nowrap;padding:0 5px;background:#0a0d14;border:1px dashed #7cc8ff;color:#7cc8ff;font:700 9.5px var(--bxf-font-sans)}
.dc b{font:700 14px var(--bxf-font-display);letter-spacing:.04em}.rr{font-size:11px;color:#8b95a8}.ff{font-size:11px;color:#aab2c3}
.ab{margin-top:3px;padding:1px 6px;background:color-mix(in srgb,var(--r) 30%,#0a0d14);border:1px solid var(--r);font:700 10px var(--bxf-font-sans);letter-spacing:.06em;text-transform:uppercase}
.pop{width:260px;background:#0a0d14;border:1px solid #3a4566;box-shadow:0 10px 30px #000a}.ph{padding:8px 10px;font:700 12px var(--bxf-font-sans);border-bottom:1px solid #1c2438}.ph span{font-weight:400;color:#8b95a8}
.pr{display:flex;align-items:center;gap:8px;padding:6px 10px;border-bottom:1px solid #141b2c}.pr img{width:28px;height:28px;border:1px solid var(--r)}.pr b{font:700 13.5px var(--bxf-font-display);flex:1}.pr em{font-style:normal;font-size:10.5px;color:#8b95a8;text-transform:uppercase}.pr.cur{background:#141b2c}.pr.none b{color:#6f788a;font-weight:600}
.card{width:320px;background:linear-gradient(color-mix(in srgb,var(--r) 18%,#161b26),#0b0f18 60%);border:1px solid var(--r);padding:14px 16px;display:flex;flex-direction:column;gap:8px}
.chd{display:flex;justify-content:space-between;gap:10px}.chd>div{display:flex;flex-direction:column}.mark{align-self:flex-start;font:700 9.5px var(--bxf-font-sans);letter-spacing:.2em;color:var(--r);border:1px solid var(--r);padding:0 5px;margin-bottom:5px}
.cn{font:700 19px var(--bxf-font-display);letter-spacing:.08em;text-transform:uppercase}.cs{font-size:12.5px}.ca{width:62px;height:62px;border:1px solid var(--r);object-fit:cover}
.sep{height:1px;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--r) 60%,#3a4566),transparent)}
.lg div{display:flex;justify-content:space-between;padding:4px 0;font-size:14px;border-bottom:1px solid #ffffff0d}.lg div:last-child{border:0}.lg b{color:#5fd08a;font:600 15px var(--bxf-font-display)}.lg em{font-style:normal;font-size:11.5px;color:#7d879a}
.sub{font:700 10.5px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8;margin-top:2px}
.sk{display:flex;gap:6px;flex-wrap:wrap}.sk span{padding:3px 8px;border:1px solid var(--r);font-size:12.5px;background:color-mix(in srgb,var(--r) 14%,transparent)}
.tr,.ev{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px;font-size:13.5px}.tr em,.ev em{font-style:normal;font-size:11.5px;color:#7d879a}.bar{width:100%;height:4px;background:#1c2438}.bar i{display:block;height:100%;background:var(--bxf-rarity-legendary)}
.fl2{font-style:italic;font-size:13px;color:#9aa3b5;border-left:2px solid var(--r);padding-left:9px}
.panel{width:640px;background:#0a0d14;border:1px solid #1c2438;padding:12px;display:flex;flex-direction:column;gap:8px}.ph2{font:600 13px var(--bxf-font-sans);color:#c9d1e0}
.hr{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:6px 0;border-bottom:1px solid #141b2c}.in{width:120px;border:1px solid #2c3652;background:#0d1220;padding:5px 8px;font-size:13px}
.who{display:flex;align-items:center;gap:8px}.who em{font-style:normal;font-size:11.5px;color:#8b95a8}
.pr2{display:flex;justify-content:space-between;align-items:center;padding-top:6px;font:600 12.5px var(--bxf-font-sans)}
.dlg{width:340px;background:#0a0d14;border:1px solid #3a4566;box-shadow:0 10px 30px #000a;padding:14px;display:flex;flex-direction:column;gap:12px}
.dh{font:700 15px var(--bxf-font-display);letter-spacing:.08em;text-transform:uppercase}.ij{display:flex;gap:10px;align-items:center}.ij img{width:48px;height:48px;border:1px solid}.ij div{display:flex;flex-direction:column}.ij b{font:700 16px var(--bxf-font-display);letter-spacing:.04em}.ij em{font-style:normal;font-size:12px;color:#8b95a8}
.ck{display:flex;align-items:center;gap:8px;font-size:13px}.tg{flex:none;width:34px;height:18px;border:1px solid #2c3652;background:#070b15;position:relative}.tg::after{content:"";position:absolute;left:3px;top:3px;width:10px;height:10px;background:#5b6478}.tg.on{border-color:${GOLD}}.tg.on::after{left:19px;background:${GOLD}}
.db{display:flex;justify-content:flex-end;gap:8px}.b{padding:6px 12px;border:1px solid #2c3652;font-weight:600;font-size:13px}.b.q{border-color:transparent;color:#aab2c3}.b.p{background:${GOLD};color:#1a1406;border-color:${GOLD}}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>86</b>Special Fields and DNA</div>
<div class="lead">DNA is a Buxa entity like skills: it uses the same rules (bonuses, effects, stacks, skills, skill trees, evolutions), but it lives in its own <b>collection</b>, never in the inventory, and can never be dropped or given. A header field can be <b>Text</b> (as today) or <b>DNA</b>: then it holds one active DNA from the collection. A DNA works only while it is active in a field.</div>

<div class="h2"><i>1</i>The DNA tab</div>
<div class="row"><div class="col">${tab}</div>
<div class="col"><div class="cap">Click a field</div>${pick}<div class="note" style="width:260px">Only owned DNA that fits this field. Whether the player may change it is set per field; if not, the field shows a lock and only the GM, an item or a skill can change it.</div></div></div>
<div class="note">The fields sit on top, each with its active DNA (rarity frame, name in its colour). A temporary one says how long and what comes back. The collection below has search and a filter per field; active DNA glow and say where they are active. The GM sees a <b>DNA settings</b> button in the sheet's title bar (this actor's fields, owned DNA, temporary sources, who may switch, tab visibility); right-click a DNA for Remove / Make active.</div>

<div class="h2"><i>2</i>The DNA sheet</div>
<div class="row"><div class="col">${sheet}</div>
<div class="col" style="width:420px"><div class="note">The item card in its rarity, with a DNA mark and the fields it fits under the name. What it gives reads like any card (ledger rows, no icons); then its skills, its skill tree and its evolution with progress. Configure is the same window as items, with a <b>Fits in</b> part (pick fields) and its passive rules marked "while active".</div></div></div>

<div class="h2"><i>3</i>Header fields get a type · Inject DNA</div>
<div class="row"><div class="col">${fieldsCfg}</div><div class="col"><div class="cap">Drag a DNA onto a character or token (GM)</div>${inject}<div class="note" style="width:340px">An item that gives DNA (a Werewolf Claw) is still an item: it drops, moves and equips as usual; its DNA part (give, make active, evolve, temporary) is set in its own Configure.</div></div></div>
</div></body></html>`;

const file = `${root}design/review/86-dna.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1780, height: 1200 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(900);
await page.screenshot({ path: `${root}design/review/86-dna.png`, fullPage: true });
await browser.close();
console.log("board 86 written");
