// Board 92 (owner fixes.txt 2026-11-29): (1) several rolls on one item ("Sweep" and "Cut", each its own attribute and
// cost) and how using the item rolls them; (2) Quick edit / mass edit that fits what is selected; (3) cropping the
// full body for the banner. → design/review/92-rolls-edit.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const IMG = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/mystery-man.svg").href;

const seg = (opts, on) => `<span class="seg">${opts.map((o, i) => `<span${i === on ? ' class="on"' : ""}>${o}</span>`).join("")}</span>`;
const roll = (name, dice, attr, cost) => `<div class="rl"><b>${name}</b><span class="d">${dice}</span><span class="sel">+ ${attr} ▾</span><span class="cost">costs <b>${cost}</b></span><span class="x">✕</span></div>`;
const cfg = `<div class="pan"><div class="cap">Dice · Sword</div>
${roll("Cut", "1d8", "Strength", "—")}${roll("Sweep", "2d4", "Agility", "5 Stamina")}${roll("Heavy blow", "2d8", "Strength", "10 Stamina")}
<div class="add">+ Add a roll</div>
<div class="fr"><span class="lbl">Using the item</span>${seg(["Each on its own", "All added", "Pick one"], 2)}</div>
<div class="note">Each on its own: every roll, every result. All added: one total. Pick one: Use (or right-click) asks which roll; each roll spends its own cost.</div></div>`;
const menu = `<div class="menu"><div class="mh"><b>Sword</b><span>Pick a roll</span></div><div class="mi"><b>Cut</b><span>1d8 + STR</span></div><div class="mi on"><b>Sweep</b><span>2d4 + AGI · 5 Stamina</span></div><div class="mi dis"><b>Heavy blow</b><span>2d8 + STR · 10 Stamina · not enough</span></div><div class="mi"><b>All of them</b><span>each on its own</span></div></div>`;
const chatEach = `<div class="chat"><b>Sword</b><div class="cr"><span>Cut</span><b>7</b><em>1d8 + 3</em></div><div class="cr"><span>Sweep</span><b>9</b><em>2d4 + 4</em></div></div>`;
const chatSum = `<div class="chat"><b>Sword</b><div class="cr big"><span>Total</span><b>16</b><em>Cut 7 + Sweep 9</em></div></div>`;

const qe = (title, rows, note) => `<div class="pan qe"><div class="cap">${title}</div>${rows.map(([l, v]) => `<div class="qr"><span class="lbl">${l}</span><span class="v">${v}</span></div>`).join("")}<div class="note">${note}</div></div>`;
const qeMixed = qe("Quick edit · 3 things (2 items, 1 NPC)", [["Name", "(each its own)"], ["Picture", "▢ Browse"]], "Different kinds: only what they all have.");
const qeItems = qe("Quick edit · 4 items", [["Rarity", "Rare ▾"], ["Type label", "Sword"], ["Weight", "3"], ["Price", "50 gp"], ["Stack", "on · max 20"], ["Shape", "2 × 1"], ["Equips in", "Main hand ▾"], ["Discovery", "Revealed ▾"], ["Powers", "+ Add a power"]], "Only items: item settings. Each row has a tick, only ticked rows change.");
const qeNpcs = qe("Quick edit · 5 NPCs", [["Level / Power", "4"], ["HP max", "30"], ["Attributes", "STR 12 · DEX 10 …"], ["Kind", "Boss ▾"], ["Drops", "Goblin loot ▾"], ["Token size", "1"], ["Vision", "on · 60 ft"]], "Only NPCs: NPC settings.");

const crop = `<div class="pan"><div class="cap">Banner · full body</div><div class="ban"><img src="${IMG}" style="object-position:50% 20%;transform:scale(1.6);transform-origin:50% 20%"><span class="bf"></span><span class="bn">JORDAN JOST</span></div>
<div class="fr"><span class="lbl">Zoom</span><span class="sl"><i style="width:40%"></i></span><b>160%</b></div><div class="note">Drag the picture inside the banner frame, wheel to zoom. Saved with the look, so each look can sit differently.</div></div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1600px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1500px}.note{font-size:12.5px;color:#8b95a8}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:14px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px}
.cap2{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.gold{color:${GOLD}}
.pan{width:520px;background:#0a0d14;border:1px solid #1c2438;padding:12px;display:flex;flex-direction:column;gap:10px}.pan.qe{width:330px}.cap{font:700 14px var(--bxf-font-sans)}
.rl{display:grid;grid-template-columns:110px 60px 1fr auto 18px;gap:8px;align-items:center;border:1px solid #1c2438;padding:6px 8px}.rl b{font-size:13px}.d{font:700 15px var(--bxf-font-display)}.sel{border:1px solid #3a4566;padding:3px 8px;font-size:12px}.cost{font-size:12px;color:#8b95a8}.cost b{color:#7fb4ff}.x{color:#8b95a8}
.add{font-size:12.5px;color:#8b95a8;border:1px dashed #2c3652;padding:6px 8px}
.fr{display:flex;align-items:center;gap:10px}.lbl{font-size:12px;color:#8b95a8;width:110px;flex:none}
.seg{display:inline-flex;border:1px solid #2c3652}.seg span{padding:4px 10px;font:600 12px var(--bxf-font-sans);color:#c9d1e0}.seg .on{background:${GOLD};color:#1a1406}
.menu{width:250px;background:#0d1220;border:1px solid #3a4566;padding:6px}.mh{display:flex;justify-content:space-between;padding:4px 6px 8px;border-bottom:1px solid #1c2438}.mh span{font-size:11px;color:#8b95a8}
.mi{display:flex;flex-direction:column;padding:6px}.mi span{font-size:11.5px;color:#8b95a8}.mi.on{background:#1a2238}.mi.dis{opacity:.45}
.chat{width:220px;background:#0d1220;border:1px solid #3a4566;padding:8px 10px;display:flex;flex-direction:column;gap:6px}.cr{display:flex;align-items:baseline;gap:8px}.cr span{width:52px;font-size:12px;color:#aab2c3}.cr b{font:700 20px var(--bxf-font-display);color:${GOLD}}.cr em{font-style:normal;font-size:11.5px;color:#8b95a8}.cr.big b{font-size:28px}
.qr{display:flex;justify-content:space-between;align-items:center;border-top:1px solid #1c2438;padding-top:6px}.qr .v{font-size:12.5px;border:1px solid #2c3652;padding:2px 8px}
.ban{position:relative;height:120px;overflow:hidden;background:#141a28;border:1px solid #3a4566}.ban img{position:absolute;right:20px;top:0;height:100%;width:160px;object-fit:cover}.bf{position:absolute;right:20px;top:0;width:160px;height:100%;outline:2px dashed ${GOLD};outline-offset:-2px}.bn{position:absolute;left:16px;bottom:14px;font:700 22px var(--bxf-font-display);letter-spacing:.12em}
.sl{flex:1;height:4px;background:#2c3652;position:relative}.sl i{position:absolute;left:0;top:0;bottom:0;background:${GOLD}}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>92</b>Several rolls · quick edit · banner crop</div>
<div class="lead">An item (or skill) can hold several rolls, each with its own dice, attribute and cost, so a sword has Cut and Sweep without making two skills. Quick edit and mass edit show what fits what is selected. The banner's full body can be framed.</div>
<div class="h2"><i>1</i>Several rolls on one item</div>
<div class="row"><div class="col"><div class="cap2 gold">Item configuration · Dice</div>${cfg}</div>
<div class="col"><div class="cap2 gold">"Pick one": Use or right-click asks</div>${menu}</div>
<div class="col"><div class="cap2">Chat · each on its own</div>${chatEach}<div class="cap2" style="margin-top:8px">Chat · all added</div>${chatSum}</div></div>
<div class="h2"><i>2</i>Quick edit and mass edit fit what is selected</div>
<div class="row">${qeMixed}${qeItems}${qeNpcs}</div>
<div class="h2"><i>3</i>Framing the full body in the banner</div>
<div class="row">${crop}</div>
</div></body></html>`;

const file = `${root}design/review/92-rolls-edit.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}design/review/92-rolls-edit.png`, fullPage: true });
await browser.close();
console.log("board 92 written");
