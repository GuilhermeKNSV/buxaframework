// Board 89 (owner brief 2026-11-28, ADR 0018): formula field, damage rows Dice/Range/Fixed, calculated values,
// custom progression, GM drawer Characters. → design/review/89-formulas.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const chip = (t, k = "a") => `<span class="tok ${k}">${t}</span>`;
const seg = (opts, on) => `<span class="seg">${opts.map((o, i) => `<span${i === on ? ' class="on"' : ""}>${o}</span>`).join("")}</span>`;

// 1. Formula field
const fA = `<div class="pan"><div class="cap">Damage · Formula</div><div class="fx">${chip("FOR")}<span class="op">+</span><span class="op">(</span>${chip("Ki Efetivo", "c")}<span class="op">÷</span><span class="n">2</span><span class="op">)</span><span class="caret"></span></div>
<div class="pal"><span class="pc">Attributes</span>${chip("FOR")}${chip("RES")}${chip("Ki")}${chip("Controle")}${chip("VEL")}<span class="pc">Resources</span>${chip("Vida", "r")}${chip("Ki max", "r")}<span class="pc">Calculated</span>${chip("Ki Efetivo", "c")}<span class="pc">Math</span><span class="opb">+</span><span class="opb">−</span><span class="opb">×</span><span class="opb">÷</span><span class="opb">( )</span></div>
<div class="res">For <b>Goku</b>: FOR 12 + (Ki Efetivo 8 ÷ 2) = <b class="big">16</b></div></div>`;
const fB = `<div class="pan"><div class="cap">Damage · Formula</div><div class="fx typed">FOR + (Ki E<span class="caret"></span></div>
<div class="ac"><div class="aci on">${chip("Ki Efetivo", "c")}<span>Ki × (Controle ÷ 100)</span><em>8</em></div><div class="aci">${chip("Ki", "a")}<span>attribute</span><em>40</em></div><div class="aci">${chip("Ki max", "r")}<span>resource</span><em>80</em></div></div>
<div class="res">For <b>Goku</b>: FOR 12 + (Ki Efetivo 8 ÷ 2) = <b class="big">16</b></div></div>`;

// 2. Damage rows
const drow = (kind, body, out) => `<div class="drow"><div class="dh"><b>Soco Reforçado</b>${seg(["Dice", "Range", "Fixed"], kind)}</div><div class="db">${body}</div><div class="dout">${out}</div></div>`;
const d1 = drow(0, `<span class="in s">2</span><span>d</span><span class="in s">6</span><span>+</span><span class="sel">Strength ▾</span>`, "2d6 + FOR");
const d2 = drow(1, `<span class="lbl">From</span><span class="in s">15</span><span class="lbl">to</span><span class="in s">35</span><span>+</span><span class="sel">FOR ▾</span>`, "15–35 + FOR · rolls a number between, then adds FOR");
const d3 = drow(2, `<span class="in s">5</span><span>+</span><span class="sel">FOR ▾</span><span class="sw">Formula <i></i></span>`, "5 + FOR = 17 for Goku");
const d4 = drow(2, `<div class="fx sm">${chip("FOR")}<span class="op">+</span><span class="op">(</span>${chip("Ki Efetivo", "c")}<span class="op">÷</span><span class="n">2</span><span class="op">)</span></div><span class="sw on">Formula <i></i></span>`, "Extensive fixed · 16 for Goku");
const chat = `<div class="chat"><div class="ch"><b>Soco Reforçado</b><span>Goku</span></div><div class="cr"><span class="big">16</span><span class="cx">FOR 12 + (Ki Efetivo 8 ÷ 2)</span></div><div class="ch2"><span>Range 15–35 + FOR</span><b>27 + 12 = 39</b></div></div>`;

// 3. Progression settings
const calc = (n, t, f, v) => `<div class="crow"><span class="cn">${n}</span><span class="ct">${t}</span><div class="fx sm">${f}</div><span class="cv">${v}</span><span class="eye">Sheet</span></div>`;
const calcs = `<div class="pan wide"><div class="cap">Calculated values</div><div class="note">Named formulas the sheet shows and other formulas can use.</div>
${calc("Ki Efetivo", "KIE", `${chip("Ki")}<span class="op">×</span><span class="op">(</span>${chip("Controle")}<span class="op">÷</span><span class="n">100</span><span class="op">)</span>`, "8")}
${calc("Movimentação", "MOV", `<span class="n">30</span><span class="op">+</span><span class="op">(</span>${chip("VEL")}<span class="op">×</span><span class="n">10</span><span class="op">)</span>`, "90")}
${calc("Esquiva", "ESQ", `${chip("VEL")}`, "6")}
<div class="add">+ Add a calculated value</div></div>`;
const attrRow = (n, link) => `<div class="arow"><span class="cn">${n}</span><span class="sel">${link} ▾</span></div>`;
const attrs = `<div class="pan"><div class="cap">Attributes</div><div class="note">Linked to D&amp;D or Buxa only.</div>${attrRow("FOR", "Strength (D&amp;D)")}${attrRow("RES", "Constitution (D&amp;D)")}${attrRow("Ki", "Buxa only")}${attrRow("Controle", "Buxa only")}${attrRow("VEL", "Dexterity (D&amp;D)")}</div>`;
const resMax = `<div class="pan"><div class="cap">Resource · Vida</div><div class="frow"><span class="lbl">Max</span>${seg(["Number", "Formula"], 1)}</div><div class="fx sm"><span class="n">10</span><span class="op">+</span><span class="op">(</span>${chip("RES")}<span class="op">×</span><span class="n">2</span><span class="op">)</span></div><div class="frow"><span class="lbl">Initiative</span>${seg(["Attribute", "Formula"], 1)}</div><div class="fx sm">${chip("VEL")}</div><div class="frow"><span class="lbl">Damage reduction</span>${seg(["Set per character", "Formula"], 0)}</div></div>`;
const prog = `<div class="pan"><div class="cap">Progression</div>
<div class="frow"><span class="lbl">Shows</span>${seg(["Level", "Own name"], 1)}</div>
<div class="frow"><span class="lbl">Name</span><span class="in">Power Level</span></div>
<div class="frow"><span class="lbl">Set by</span>${seg(["GM", "Formula"], 1)}</div>
<div class="fx sm"><span class="op">(</span>${chip("FOR")}<span class="op">+</span>${chip("RES")}<span class="op">+</span>${chip("Ki")}<span class="op">+</span>${chip("VEL")}<span class="op">)</span><span class="op">÷</span><span class="n">100</span></div>
<div class="frow"><span class="lbl">Attribute points</span><span class="tg on"><i></i></span><span class="mut">from the GM only (no levels)</span></div></div>`;
const head = `<div class="sheet"><div class="pl"><span class="pln">POWER LEVEL</span><b>12</b></div><div class="nm">Goku</div></div>`;

// 4. GM drawer
const ch = (n, pl, pts) => `<div class="gr"><span class="av"></span><b>${n}</b><span class="pll">PL <b>${pl}</b></span><span class="pts">${pts} pts</span></div>`;
const drawer = `<div class="pan gm"><div class="gtabs"><span>Items</span><span class="on">Characters</span><span>Effects</span><span>Scene</span></div>
<div class="gcap">2 selected</div>${ch("Goku", 12, 3)}${ch("Vegeta", 14, 0)}
<div class="gsec">Progression</div><div class="frow"><span class="lbl">Power Level</span><span class="in s">−</span><span class="in s">+</span><span class="mut">formula: shown only</span></div>
<div class="gsec">Attributes</div><div class="gat"><span class="sel">Ki ▾</span>${seg(["Give points", "Set value"], 1)}<span class="in s">40</span><span class="btn">Apply</span></div>
<div class="gsec">Points</div><div class="gat"><span class="sel">Attribute points ▾</span><span class="in s">+5</span><span class="btn">Give</span></div></div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1640px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1500px}.note{font-size:12.5px;color:#8b95a8}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:14px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px}
.cap2{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.cap2.gold{color:${GOLD}}
.pan{width:400px;background:#0a0d14;border:1px solid #1c2438;padding:12px;display:flex;flex-direction:column;gap:8px}.pan.wide{width:640px}
.cap{font:700 14px var(--bxf-font-sans);color:#fff}
.fx{display:flex;flex-wrap:wrap;align-items:center;gap:4px;min-height:34px;padding:5px 8px;background:#05070c;border:1px solid #3a4566;font-size:14px}.fx.sm{min-height:28px;padding:3px 6px;font-size:13px}.fx.typed{font:14px ui-monospace,Consolas,monospace;color:#dfe5f0}
.tok{display:inline-flex;align-items:center;height:22px;padding:0 7px;font:600 12.5px var(--bxf-font-sans);border:1px solid}.tok.a{color:#e8c27a;border-color:#6b5730;background:#2a2416}.tok.r{color:#e07a8a;border-color:#6b3040;background:#2a1620}.tok.c{color:#8ab8ff;border-color:#2f4f80;background:#141f33}
.op{color:#aab2c3;font-weight:600;padding:0 1px}.n{color:#fff;font-weight:600}.caret{width:1px;height:18px;background:#fff;display:inline-block}
.pal{display:flex;flex-wrap:wrap;gap:4px;align-items:center}.pc{width:100%;font:600 10.5px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#6f788a;margin-top:2px}.opb{border:1px solid #2c3652;padding:2px 9px;font-weight:700;color:#c9d1e0}
.res{font-size:13px;color:#aab2c3;border-top:1px solid #1c2438;padding-top:8px}.res b{color:#fff}.big{font:700 20px var(--bxf-font-display)!important;color:${GOLD}!important}
.ac{border:1px solid #3a4566;background:#0d1220}.aci{display:flex;align-items:center;gap:8px;padding:6px 8px;font-size:12px;color:#8b95a8}.aci.on{background:#1a2238}.aci span:nth-child(2){flex:1}.aci em{font-style:normal;color:#fff;font-weight:600}
.seg{display:inline-flex;border:1px solid #2c3652}.seg span{padding:4px 10px;font:600 12px var(--bxf-font-sans);color:#c9d1e0}.seg span.on{background:${GOLD};color:#1a1406}
.drow{width:440px;background:#0a0d14;border:1px solid #1c2438;padding:10px 12px;display:flex;flex-direction:column;gap:8px}.dh{display:flex;justify-content:space-between;align-items:center}.db{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:13px;color:#aab2c3}.dout{font-size:12px;color:#8b95a8}
.in{border:1px solid #2c3652;background:#05070c;padding:4px 8px;font-size:13px;color:#fff}.in.s{min-width:28px;text-align:center}.sel{border:1px solid #3a4566;padding:4px 8px;font-size:12.5px;color:#dfe5f0}.lbl{font-size:12px;color:#8b95a8}
.sw{display:inline-flex;align-items:center;gap:6px;margin-left:auto;font-size:12px;color:#aab2c3}.sw i{width:26px;height:14px;border:1px solid #3a4566;display:inline-block;position:relative}.sw i::after{content:"";position:absolute;left:2px;top:2px;width:8px;height:8px;background:#6f788a}.sw.on i{border-color:${GOLD}}.sw.on i::after{left:14px;background:${GOLD}}
.chat{width:300px;background:#0d1220;border:1px solid #3a4566;padding:10px 12px;display:flex;flex-direction:column;gap:6px}.ch{display:flex;justify-content:space-between;font-size:13px}.ch span{color:#8b95a8}.cr{display:flex;align-items:baseline;gap:10px}.cr .big{font-size:28px!important}.cx{font-size:12px;color:#aab2c3}.ch2{display:flex;justify-content:space-between;font-size:12px;color:#8b95a8;border-top:1px solid #1c2438;padding-top:6px}.ch2 b{color:#fff}
.crow{display:grid;grid-template-columns:110px 44px 1fr 34px 44px;gap:8px;align-items:center}.cn{font-weight:600;font-size:13px}.ct{font-size:11px;color:#8b95a8}.cv{font-weight:700;color:${GOLD};text-align:right}.eye{font-size:11px;color:#8b95a8}.add{font-size:12.5px;color:#8b95a8;border-top:1px dashed #2c3652;padding-top:8px}
.arow{display:flex;justify-content:space-between;align-items:center;border-top:1px solid #1c2438;padding-top:6px}
.frow{display:flex;align-items:center;gap:10px}.frow .lbl{width:120px}.mut{font-size:11.5px;color:#6f788a}.tg{width:26px;height:14px;border:1px solid ${GOLD};position:relative;display:inline-block}.tg i{position:absolute;left:14px;top:2px;width:8px;height:8px;background:${GOLD}}
.sheet{width:260px;background:linear-gradient(#141a28,#0b0f18);border:1px solid #3a4566;padding:12px;display:flex;gap:12px;align-items:center}.pl{display:flex;flex-direction:column;align-items:center;border:1px solid ${GOLD};padding:4px 10px}.pln{font:700 9.5px var(--bxf-font-sans);letter-spacing:.12em;color:${GOLD}}.pl b{font:700 22px var(--bxf-font-display)}.nm{font:700 20px var(--bxf-font-display);letter-spacing:.08em}
.gm{width:360px}.gtabs{display:flex;gap:2px}.gtabs span{flex:1;text-align:center;padding:6px 0;font-size:11.5px;color:#8b95a8;border-bottom:2px solid transparent}.gtabs .on{color:${GOLD};border-color:${GOLD}}
.gcap{font-size:11.5px;color:#8b95a8}.gr{display:flex;align-items:center;gap:8px;font-size:13px}.av{width:22px;height:22px;background:#2c3652}.gr b{flex:1}.pll{font-size:11.5px;color:#8b95a8}.pll b{color:${GOLD}}.pts{font-size:11.5px;color:#8b95a8;width:44px;text-align:right}
.gsec{font:600 10.5px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#6f788a;border-top:1px solid #1c2438;padding-top:6px}.gat{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.btn{border:1px solid ${GOLD};color:${GOLD};padding:4px 10px;font-size:12px;font-weight:600}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>89</b>Formulas · Buxa attributes · custom progression</div>
<div class="lead">Your brief, in the Buxa way: one kind of formula box used everywhere, names instead of code, a live answer for a real character, and formulas only where you switch them on (no spreadsheet). Plan: docs/adr/0018.</div>
<div class="h2"><i>1</i>The formula box (damage, resources, initiative, DR, calculated values, Power Level)</div>
<div class="row">
  <div class="col"><div class="cap2 gold">A · Click to build · recommended</div>${fA}<div class="note" style="max-width:400px">Click names and signs; the box shows coloured tags (gold attribute, red resource, blue calculated). You can also type.</div></div>
  <div class="col"><div class="cap2">B · Type with suggestions</div>${fB}<div class="note" style="max-width:400px">Faster for people who like typing; harder for first-timers.</div></div>
</div>
<div class="h2"><i>2</i>Damage rows: Dice · Range · Fixed, and the chat</div>
<div class="row">${d1}${d2}</div>
<div class="row">${d3}${d4}${chat}</div>
<div class="h2"><i>3</i>Progression settings</div>
<div class="row">${attrs}${resMax}</div>
<div class="row">${calcs}</div>
<div class="row"><div class="col">${prog}</div><div class="col"><div class="cap2">The sheet: Power Level instead of Level</div>${head}</div></div>
<div class="h2"><i>4</i>GM drawer · Characters</div>
<div class="row">${drawer}<div class="note" style="max-width:520px">Pick tokens, then: change Power Level (when the GM sets it), give an attribute points or set its value, give points to spend. Works on several characters at once.</div></div>
<div class="note">Each number gets its own Number / Formula choice where you set it, instead of five world switches. Levels, points and Power Level stay independent (setups A–D).</div>
</div></body></html>`;

const file = `${root}design/review/89-formulas.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1720, height: 900 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}design/review/89-formulas.png`, fullPage: true });
await browser.close();
console.log("board 89 written");
