// Board 88 (owner 2026-11-28): better text writing (toolbar: bold, italic, bullets, divider, colour on a part),
// decoration texts the same, and power (★ line) styles + colour. → design/review/88-text-powers.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const RAW = `* Para um Saiyajin, cada batalha é uma oportunidade de **crescimento**.\n\n* Quando pressionados, despertam {red}forças adormecidas{/}.\n---\nPoucos negam sua capacidade de evolução.`;
const tools = `<div class="tb"><b>B</b><i>I</i><span>• List</span><span>— Divider</span><span class="clr">A <u></u><em class="sw"><s style="background:#e05a5a"></s><s style="background:#e0a94a"></s><s style="background:#58b368"></s><s style="background:#5aa0e0"></s><s style="background:#b07ae0"></s><s class="pk">+</s></em></span></div>`;
const out = `<div class="pv"><div class="li">Para um Saiyajin, cada batalha é uma oportunidade de <strong>crescimento</strong>.</div><div class="gap"></div><div class="li">Quando pressionados, despertam <span style="color:#e05a5a">forças adormecidas</span>.</div><div class="hr"></div><div>Poucos negam sua capacidade de evolução.</div></div>`;
const area = (t) => `<div class="ta">${t.replace(/\n/g, "<br>")}</div>`;

const now = `<div class="pan"><div class="cap">Description</div>${area(RAW.replace(/\{red\}|\{\/\}/g, ""))}<div class="note">Plain box. Formatting works, but you have to know the codes.</div></div>`;
const optA = `<div class="pan"><div class="cap">Description</div>${tools}${area(RAW.replace("{red}", '<mark>{red}').replace("{/}", "{/}</mark>"))}<div class="cap2">Shows as</div>${out}</div>`;
const optB = `<div class="pan wide"><div class="cap">Description</div>${tools}<div class="two">${area(RAW)}${out}</div></div>`;
const optC = `<div class="pan"><div class="cap">Description</div>${tools}<div class="ta wys">${out}</div><div class="note">You see the result while you type; no codes. Select a word, press A, pick a colour.</div></div>`;

const deco = `<div class="pan wide"><div class="cap">Decorations</div><div class="drow"><span class="k">Text</span><div class="dta">${tools}${area("Humans are the most **adaptable** race.\n* Born anywhere\n* Learn anything")}</div><span class="sel">Before the dice ▾</span></div><div class="note">A text decoration gets the same box and toolbar, any length, many lines.</div></div>`;

const card = (inner, tag) => `<div class="col"><div class="cap2${tag ? " gold" : ""}">${tag ?? ""}</div><div class="card"><div class="nm">HUMAN</div><div class="sub">Common Race</div><div class="rl"></div>${inner}</div></div>`;
const P1 = "Immune to human racism", P2 = "Easy to evolve into another race";
const sLine = card(`<div class="pw line">${P1}</div><div class="pw line">${P2}</div>`, "Now · Line");
const sMark = card(`<div class="pw mark" style="--c:#e0a94a"><i>★</i>${P1}</div><div class="pw mark" style="--c:#5aa0e0"><i>◆</i>${P2}</div>`, "Marker · a symbol in its colour");
const sBox = card(`<div class="pw box" style="--c:#e0a94a">${P1}</div><div class="pw box" style="--c:#58b368">${P2}</div>`, "Box · tinted panel");
const sBan = card(`<div class="pw ban" style="--c:#b07ae0"><b>Trait</b>${P1}</div><div class="pw ban" style="--c:#e05a5a"><b>Gift</b>${P2}</div>`, "Banner · a small title above");
const sGlow = card(`<div class="pw glow" style="--c:#e0a94a">${P1}</div><div class="pw glow" style="--c:#b07ae0">${P2}</div>`, "Glow · centred, for big powers");

const row = (t, st, c) => `<div class="prow"><span class="star" style="color:${c}">★</span><span class="in">${t}</span><span class="pill">Revealed</span><span class="cdot" style="background:${c}"></span><span class="sel">${st} ▾</span><span class="ic">✎</span><span class="ic">🗑</span></div>`;
const cfg = `<div class="pan wide"><div class="cap">Unique effects</div>${row(P1, "Marker", "#e0a94a")}${row(P2, "Box", "#58b368")}<div class="note">Colour and style sit on the row (no need to open ✎). The world sets the default style in Item display.</div></div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1640px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1500px}.note{font-size:12.5px;color:#8b95a8}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:14px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap}
.col{display:flex;flex-direction:column;gap:8px}
.cap2{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.cap2.gold{color:${GOLD}}
.pan{width:370px;background:#0a0d14;border:1px solid #1c2438;padding:12px;display:flex;flex-direction:column;gap:8px}.pan.wide{width:560px}
.cap{font:700 14px var(--bxf-font-sans);color:#fff}
.ta{background:#05070c;border:1px solid #2c3652;padding:8px 10px;font:12.5px/1.55 ui-monospace,Consolas,monospace;color:#c9d1e0;min-height:96px}.ta mark{background:none;color:#e05a5a}
.ta.wys{font:13.5px/1.5 var(--bxf-font-sans)}.ta.wys .pv{padding:0;border:0;background:none}
.tb{display:flex;gap:2px;align-items:center;flex-wrap:wrap}.tb>*{display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 9px;border:1px solid #2c3652;background:#121725;font:600 12px var(--bxf-font-sans);color:#c9d1e0;font-style:normal}.tb i{font-style:italic}
.tb .clr{position:relative}.tb u{width:12px;height:3px;background:#e05a5a;display:inline-block}
.sw{display:inline-flex;gap:3px;margin-left:6px;border:0!important;background:none!important;padding:0!important}.sw s{width:14px;height:14px;display:inline-block;text-decoration:none}.sw .pk{border:1px dashed #4a5162;color:#8b95a8;font-size:10px;text-align:center;line-height:13px}
.pv{background:#0d1220;border:1px solid #1c2438;padding:10px 12px;font-size:13.5px;line-height:1.5;color:#dfe5f0}.pv .li{position:relative;padding-left:16px}.pv .li::before{content:"";position:absolute;left:3px;top:.62em;width:5px;height:5px;background:currentColor;opacity:.7}.pv .gap{height:.6em}.pv .hr{height:1px;background:#3a4566;margin:8px 0}
.two{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.drow{display:flex;gap:8px;align-items:flex-start}.k{border:1px solid #3a4566;padding:3px 8px;font-size:12px}.dta{flex:1;display:flex;flex-direction:column;gap:6px}.sel{border:1px solid #3a4566;padding:5px 9px;font-size:12.5px;white-space:nowrap}
.card{width:300px;background:linear-gradient(#141a28,#0b0f18);border:1px solid #3a4566;padding:14px 16px;display:flex;flex-direction:column;gap:8px}.nm{font:700 20px var(--bxf-font-display);letter-spacing:.12em}.sub{font-size:13px;color:#aab2c3;margin-top:-6px}.rl{height:1px;background:#2c3652;margin:4px 0}
.pw{font-size:14px;line-height:20px;color:#dfe5f0}
.pw.line{padding-left:10px;border-left:2px solid #8a7340}
.pw.mark{display:flex;gap:8px}.pw.mark i{font-style:normal;color:var(--c)}
.pw.box{padding:6px 10px;background:color-mix(in srgb,var(--c) 12%,transparent);border:1px solid color-mix(in srgb,var(--c) 45%,transparent)}
.pw.ban b{display:block;font:700 10.5px var(--bxf-font-sans);letter-spacing:.12em;text-transform:uppercase;color:var(--c)}.pw.ban{border-top:1px solid color-mix(in srgb,var(--c) 50%,transparent);padding-top:4px}
.pw.glow{text-align:center;color:var(--c);font-weight:600;text-shadow:0 0 12px color-mix(in srgb,var(--c) 60%,transparent);padding:4px 0}
.prow{display:flex;align-items:center;gap:8px;padding:8px 0;border-top:1px solid #1c2438}.prow .in{flex:1;border:1px solid #2c3652;background:#05070c;padding:6px 9px;font-size:13px}.pill{border:1px solid #3a4566;padding:3px 7px;font-size:11.5px}.cdot{width:16px;height:16px}.ic{color:#8b95a8;font-size:13px}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>88</b>Writing tools · power styles</div>
<div class="lead">Descriptions now keep lines, bullets, dividers, bold and italic. This board: how you write them without knowing codes, colour on just a part, decoration texts with many lines, and powers that look like more than one plain line.</div>
<div class="h2"><i>1</i>Writing a description (also effects, skills, DNA)</div>
<div class="row">
  <div class="col"><div class="cap2">Now</div>${now}</div>
  <div class="col"><div class="cap2 gold">A · Toolbar + "shows as" under it · recommended</div>${optA}<div class="note" style="max-width:370px">Buttons put the marks in for you (select a word, press B). Text stays plain and safe.</div></div>
  <div class="col"><div class="cap2">B · Write left, result right</div>${optB}<div class="note">Same toolbar; needs a wide window.</div></div>
  <div class="col"><div class="cap2">C · Write on the result itself</div>${optC}</div>
</div>
<div class="h2"><i>2</i>Decoration texts</div>
<div class="row">${deco}</div>
<div class="h2"><i>3</i>Powers (★ lines): styles and colour</div>
<div class="row">${sLine}${sMark}${sBox}${sBan}${sGlow}</div>
<div class="row" style="margin-top:6px"><div class="col"><div class="cap2 gold">Each power row: colour + style right there</div>${cfg}</div></div>
<div class="note">Pick any styles you like (several can be kept); each power can use its own.</div>
</div></body></html>`;

const file = `${root}design/review/88-text-powers.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1720, height: 900 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}design/review/88-text-powers.png`, fullPage: true });
await browser.close();
console.log("board 88 written");
