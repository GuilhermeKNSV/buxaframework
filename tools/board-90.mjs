// Board 90 (owner 2026-11-28): (1) framing a picture for the small boxes (DNA fields, collection, directory, pickers),
// (2) how a DNA card says which field it goes in. → design/review/90-thumb-fits.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const PINK = "#e46ba0";
const IMG = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/creatures/mammals/humanoid-wolf-dog-blue.webp").href;
const pic = (size, zoom = 100, x = 50, y = 50, extra = "") => `<span class="pic" style="width:${size}px;height:${size}px${extra}"><img src="${IMG}" style="object-position:${x}% ${y}%;transform:scale(${zoom / 100});transform-origin:${x}% ${y}%"></span>`;

const field = (z, x, y) => `<div class="fld"><span class="fl">LINEAGE</span>${pic(40, z, x, y)}<div><b>Joestar</b><small>Relic</small></div></div>`;
const card = (z, x, y) => `<div class="crd">${pic(56, z, x, y)}<b>Joestar</b><small>Relic</small></div>`;
const row = (z, x, y) => `<div class="lr">${pic(36, z, x, y)}<b>Joestar</b><span class="dn">DNA</span></div>`;

const now = `<div class="pan"><div class="cap">Now: the whole picture squeezed into each box</div><div class="row">${field(100, 50, 50)}${card(100, 50, 50)}${row(100, 50, 50)}</div></div>`;
const optA = `<div class="pan"><div class="cap">Small picture</div>
<div class="ed"><div class="big">${pic(150, 180, 40, 22)}<span class="frame"></span></div>
<div class="ctl"><span class="lbl">Zoom</span><span class="sl"><i style="width:55%"></i></span><span class="v">180%</span>
<span class="hint">Drag the picture to move it. Wheel or slider to zoom.</span><span class="btn">Reset</span></div></div>
<div class="cap2">Shows as</div><div class="row">${field(180, 40, 22)}${card(180, 40, 22)}${row(180, 40, 22)}</div></div>`;
const optB = `<div class="pan"><div class="cap">Small picture · per place</div>
<div class="tabs"><span class="on">DNA field</span><span>Collection card</span><span>Lists</span></div>
<div class="ed"><div class="big">${pic(150, 180, 40, 22)}<span class="frame"></span></div><div class="ctl"><span class="lbl">Zoom</span><span class="sl"><i style="width:55%"></i></span><span class="v">180%</span><span class="hint">Each place keeps its own framing.</span></div></div></div>`;

const head = (fits) => `<div class="sheet"><div class="nm">JOESTAR</div><div class="sub">Relic Lineage <span class="dnab">✦ DNA</span>${fits.inline ?? ""}</div>${fits.below ?? ""}<div class="rl"></div><div class="pw">Fate will bring you to fight evil</div>${fits.foot ?? ""}</div>`;
const fNow = head({ below: `<div class="plain">Fits in Lineage</div>` });
const fA = head({ inline: `<span class="ftag">LINEAGE</span>` });
const fB = head({ below: `<div class="slot"><span class="sq"></span>Goes in <b>Lineage</b></div>` });
const fC = head({ foot: `<div class="rl"></div><div class="lg"><span>Field</span><b>Lineage</b></div>` });
const fA2 = head({ inline: `<span class="ftag">RACE</span><span class="ftag">SUBRACE</span>` });

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1500px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1400px}.note{font-size:12.5px;color:#8b95a8}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:14px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.rowx{display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px}
.cap2{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.gold{color:${GOLD}}
.pan{width:460px;background:#0a0d14;border:1px solid #1c2438;padding:12px;display:flex;flex-direction:column;gap:10px}.cap{font:700 14px var(--bxf-font-sans)}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.pic{display:inline-block;overflow:hidden;border:1px solid ${PINK};flex:none;background:#000}.pic img{width:100%;height:100%;object-fit:cover;display:block;border:0}
.fld{position:relative;display:flex;gap:8px;align-items:center;border:1px solid ${PINK};padding:8px;width:170px;background:linear-gradient(90deg,#2a1020,#0d1220)}.fl{position:absolute;top:-8px;left:8px;background:#0a0d14;padding:0 4px;font:700 9.5px var(--bxf-font-sans);letter-spacing:.1em;color:#aab2c3}.fld b,.crd b,.lr b{color:${PINK};font-size:13px}.fld small,.crd small{display:block;color:#8b95a8;font-size:11px}
.crd{display:flex;flex-direction:column;align-items:center;gap:3px;border:1px solid ${PINK};padding:8px;width:96px;background:#120a14}
.lr{display:flex;align-items:center;gap:8px;border:1px solid #2c3652;padding:4px 8px;width:150px}.dn{border:1px solid ${PINK};color:${PINK};font-size:9.5px;padding:0 4px}
.ed{display:flex;gap:12px}.big{position:relative;width:150px;height:150px;cursor:grab}.frame{position:absolute;inset:0;outline:2px dashed ${GOLD};outline-offset:-2px;pointer-events:none}
.ctl{display:flex;flex-direction:column;gap:6px;flex:1}.lbl{font-size:11px;color:#8b95a8;text-transform:uppercase;letter-spacing:.1em}.sl{height:4px;background:#2c3652;position:relative}.sl i{position:absolute;left:0;top:0;bottom:0;background:${GOLD}}.v{font-weight:700}.hint{font-size:12px;color:#8b95a8}.btn{align-self:flex-start;border:1px solid #3a4566;padding:3px 10px;font-size:12px}
.tabs{display:flex}.tabs span{padding:5px 10px;font-size:12px;border:1px solid #2c3652;color:#aab2c3}.tabs .on{background:${GOLD};color:#1a1406}
.sheet{width:300px;background:linear-gradient(135deg,#2a1020,#0d0a14);border:1px solid ${PINK};padding:14px 16px;display:flex;flex-direction:column;gap:6px}.nm{font:700 22px var(--bxf-font-display);letter-spacing:.12em;color:${PINK}}.sub{display:flex;align-items:center;gap:6px;flex-wrap:wrap;color:#d9a3bd;font-size:14px}
.dnab{border:1px solid ${PINK};color:${PINK};font-size:11px;padding:0 6px}.plain{font-size:12.5px;color:#aab2c3}
.ftag{border:1px solid color-mix(in srgb,${PINK} 60%,transparent);background:color-mix(in srgb,${PINK} 14%,transparent);color:#f2c2d8;font:700 10.5px var(--bxf-font-sans);letter-spacing:.1em;padding:1px 6px}
.slot{display:flex;align-items:center;gap:6px;font-size:12.5px;color:#aab2c3}.slot b{color:#f2c2d8}.sq{width:12px;height:12px;border:1px dashed ${PINK}}
.rl{height:1px;background:color-mix(in srgb,${PINK} 40%,transparent);margin:4px 0}.pw{text-align:center;color:#e8c27a;font-weight:600;font-size:13.5px}
.lg{display:flex;justify-content:space-between;font-size:13px;color:#aab2c3}.lg b{color:#f2c2d8}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>90</b>Small pictures · where a DNA goes</div>
<div class="lead">A picture that looks good on the big item card can look bad squeezed into the small square boxes (DNA fields, the collection, the directory, pickers). And the "Fits in Lineage" line under a DNA's name reads like a leftover.</div>
<div class="h2"><i>1</i>Framing the small picture (Configure → Visuals)</div>
<div class="rowx">${now}</div>
<div class="rowx">
  <div class="col"><div class="cap2 gold">A · One framing for every small box · recommended</div>${optA}<div class="note" style="max-width:460px">Drag to move, wheel to zoom, the three boxes update as you go. The big card keeps the whole picture.</div></div>
  <div class="col"><div class="cap2">B · A framing per place</div>${optB}<div class="note" style="max-width:460px">More control, three times the work for every item.</div></div>
</div>
<div class="h2"><i>2</i>On the DNA's card: where it goes</div>
<div class="rowx">
  <div class="col"><div class="cap2">Now</div>${fNow}</div>
  <div class="col"><div class="cap2 gold">A · Field tags beside the DNA badge · recommended</div>${fA}${fA2}</div>
  <div class="col"><div class="cap2">B · "Goes in" with an empty slot</div>${fB}</div>
  <div class="col"><div class="cap2">C · A row at the bottom</div>${fC}</div>
</div>
</div></body></html>`;

const file = `${root}design/review/90-thumb-fits.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1580, height: 900 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}design/review/90-thumb-fits.png`, fullPage: true });
await browser.close();
console.log("board 90 written");
