// Shared look for the combat dice rework boards 111–114 (owner 2026-12-05). Board pages only, never shipped.
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

export const root = fileURLToPath(new URL("..", import.meta.url));
export const GOLD = "#d9b25a";
export const h2 = (n, t) => `<div class="h2"><i>${n}</i>${t}</div>`;
export const note = (t) => `<div class="fix">${t}</div>`;
export const push = (t) => `<div class="fix"><b class="gold">Decision:</b> ${t}</div>`;
export const opt = (k, t, rec) => `<div class="opt${rec ? " rec" : ""}"><b>${k}</b>${rec ? '<span class="r">recommended</span>' : ""}<br>${t}</div>`;
export const sel = (t, w = "") => `<span class="sel"${w ? ` style="min-width:${w}px"` : ""}>${t}<em>▾</em></span>`;
export const box = (t, w = "") => `<span class="in"${w ? ` style="min-width:${w}px"` : ""}>${t}</span>`;
export const seg = (items, on) => `<span class="tg">${items.map((x, i) => `<span${i === on ? ' class="on"' : ""}>${x}</span>`).join("")}</span>`;
export const dmg = (t, c) => `<span style="color:${c};font-weight:600">${t}</span>`;
export const FIRE = "#ff8a4c", SLASH = "#e08a7a", PIERCE = "#e0b25a", MP = "#7aa2ff", HEAL = "#5fd08a";

const css = `
body{margin:0;background:#2b2f37}
.wrap{padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1500px}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:18px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px}
.gold{color:${GOLD}}.mut{color:#8b95a8}.cap{font:600 11px var(--bxf-font-sans);letter-spacing:.12em;text-transform:uppercase;color:#8b95a8}
.fix{border-left:3px solid ${GOLD};background:#1a1f2b;padding:10px 14px;font-size:14px;line-height:1.55;max-width:420px}
.opt{border:1px solid #2c3652;background:#141a28;padding:10px 12px;font-size:13.5px;line-height:1.5;max-width:420px}.opt b{font:700 15px var(--bxf-font-display);letter-spacing:.05em;margin-right:8px}.opt.rec{border-color:${GOLD}}.opt .r{font-size:11px;color:#1a1406;background:${GOLD};padding:1px 7px;text-transform:uppercase;letter-spacing:.08em}
.sel,.in{display:inline-flex;align-items:center;gap:8px;justify-content:space-between;border:1px solid #3a4566;background:#0d1220;padding:3px 8px;font-size:12.5px;color:#e6e9f0;white-space:nowrap}.sel em{font-style:normal;color:#8b95a8;font-size:10px}
.tg{display:inline-flex;border:1px solid #3a4566}.tg span{padding:3px 9px;font-size:12px;font-weight:600;color:#8b95a8}.tg span.on{background:${GOLD};color:#1a1406}
.btn{border:1px solid #3a4566;padding:4px 10px;font-size:12px;background:#141a28;white-space:nowrap;font-weight:600}.btn.o{border-color:${GOLD};color:${GOLD}}.btn.q{border-color:transparent;color:#8b95a8;padding:4px 4px}
.win{background:#0b0f19;border:1px solid #2c3652;box-shadow:0 12px 40px rgba(0,0,0,.5)}
.win>.wt{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid #1c2438;font:700 17px var(--bxf-font-display);letter-spacing:.04em}.win>.wt small{font:500 12px var(--bxf-font-sans);color:#8b95a8;letter-spacing:0}
.cfg{display:grid;grid-template-columns:170px 1fr}.nav{border-right:1px solid #1c2438;padding:10px 0;display:flex;flex-direction:column;gap:1px}
.nav span{padding:7px 14px;font-size:13px;color:#c9d1e0;display:flex;justify-content:space-between}.nav span em{font-style:normal;color:#8b95a8;font-size:11.5px}.nav span.on{background:#141a28;border-left:2px solid ${GOLD};color:#fff}.nav span.un{color:#6b7488}.nav .sp{height:10px}
.pan{padding:12px 16px;display:flex;flex-direction:column;gap:10px}
.atk{display:flex;gap:0;border-bottom:1px solid #1c2438}.atk span{padding:7px 14px;font-size:13px;font-weight:600;color:#8b95a8;border-bottom:2px solid transparent}.atk span.on{color:#fff;border-bottom-color:${GOLD}}.atk span.add{color:${GOLD}}
.grp{display:flex;flex-direction:column;gap:6px}.grp>.cap{display:flex;align-items:center;gap:10px}.grp>.cap:after{content:"";flex:1;height:1px;background:#1c2438}
.ln{display:grid;grid-template-columns:78px 1fr auto;align-items:center;gap:10px;font-size:13px;min-height:28px}.ln>b{font-weight:600;color:#c9d1e0}.ln .v{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.res{display:grid;grid-template-columns:110px 1fr auto;align-items:center;gap:10px;padding:6px 10px;border:1px solid #1f2840;background:#0d1220;font-size:13px}.res>b{font-weight:700}.res .d{font:600 13px var(--bxf-font-mono,monospace)}
.res.def{border-style:dashed;background:transparent}.res.def .d{font-family:var(--bxf-font-sans);color:#8b95a8;font-weight:500}
.chip{display:inline-block;border:1px solid #3a4566;padding:1px 7px;font-size:11.5px;font-weight:600;color:#c9d1e0}.chip.fx{border-color:#ff8a4c;color:#ff8a4c}.chip.cost{border-color:${MP};color:${MP}}
.more{font-size:12.5px;color:#8b95a8;padding-top:4px}.more b{color:${GOLD};font-weight:600}
.bar20{display:grid;grid-template-columns:repeat(20,1fr);gap:1px;height:22px}.bar20 i{font-style:normal;font-size:10px;display:flex;align-items:center;justify-content:center;color:#0b0f19;font-weight:700}
.tip{width:330px;background:#0b0f19;border:1px solid #2c3652;box-shadow:0 12px 40px rgba(0,0,0,.6);font-size:13px}.tip .hd{padding:10px 12px 8px;border-bottom:1px solid #1c2438}.tip .hd b{font:700 17px var(--bxf-font-display);letter-spacing:.04em;color:#7cc8ff}.tip .hd small{display:block;color:#8b95a8;font-size:11.5px}.tip .bd{padding:8px 12px;display:flex;flex-direction:column;gap:7px}
.scene{position:relative;background:#1b2028;background-image:linear-gradient(#262c36 1px,transparent 1px),linear-gradient(90deg,#262c36 1px,transparent 1px);background-size:50px 50px;border:1px solid #2c3652;overflow:hidden}
.tok{position:absolute;width:76px;height:76px;border:2px solid #5aa0ff;background:#2a3346;display:flex;align-items:flex-end;justify-content:center;font-size:11px;font-weight:700;padding-bottom:3px;box-sizing:border-box}.tok.foe{border-color:#e07a7a;background:#3a2a2a}
.die{position:absolute;width:56px;height:56px;border:2px solid #c9d1e0;background:#0d1220;display:flex;align-items:center;justify-content:center;font-family:var(--bxf-font-display);font-size:26px;font-weight:700;color:#fff;box-sizing:border-box;box-shadow:0 6px 16px rgba(0,0,0,.6)}
.die .lb{position:absolute;bottom:100%;left:50%;transform:translateX(-50%);margin-bottom:5px;font-family:var(--bxf-font-sans);font-size:11px;font-weight:700;letter-spacing:.06em;white-space:nowrap;background:#0b0f19;border:1px solid #2c3652;padding:1px 6px;color:#e6e9f0}
.die .x{position:absolute;right:-12px;top:-12px;width:22px;height:22px;background:#c94141;color:#fff;font-family:var(--bxf-font-sans);font-size:14px;font-weight:700;display:flex;align-items:center;justify-content:center}
.die .nx{position:absolute;left:100%;top:50%;transform:translateY(-50%);margin-left:6px;width:20px;height:30px;border:1px solid #3a4566;background:#0b0f19;color:${GOLD};font-size:13px !important;display:flex;align-items:center;justify-content:center}
.die.sm{width:34px;height:34px;font-size:15px !important;opacity:.75}.die.win{border-color:${GOLD};box-shadow:0 0 0 2px rgba(217,178,90,.25),0 6px 16px rgba(0,0,0,.6)}.die.done{opacity:.55}
.drag{position:absolute;height:0;border-top:2px dashed ${GOLD};transform-origin:0 0}
.frame{display:flex;flex-direction:column;gap:6px;max-width:370px}.frame>.cap{color:#c9d1e0}
`;

/** Writes design/review/<file>.html and its PNG screenshot. */
export async function render(file, width, inner) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head>
<body class="${BODY_CLASSES}"><div class="wrap" style="width:${width}px">${inner}</div></body></html>`;
  const path = `${root}design/review/${file}.html`;
  writeFileSync(path, html);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: width + 80, height: 900 } });
  await page.goto(pathToFileURL(path).href);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${root}design/review/${file}.png`, fullPage: true });
  await browser.close();
  console.log(`${file} written`);
}
