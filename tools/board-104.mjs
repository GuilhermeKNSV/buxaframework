// Board 104 (owner 2026-11-30: "setting up zones and configuration is ugly and bad"): a cleaner Zones tool.
// → design/review/104-zones-setup.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const MAP = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/ui/backgrounds/setup.webp").href;
const K = { roleplay: ["Roleplay", "#5fd08a", "Only moving inside; scenes for live roleplay"], forbidden: ["Forbidden", "#e07a7a", "Players can't walk in"], shop: ["Shop", "#f2ca43", "Items on the ground are for sale"], teleport: ["Teleport", "#7cc8ff", "Steps here take you to another zone"], named: ["Named", "#c8a0ff", "Shows the place's name on entering"] };
const h2 = (n, t) => `<div class="h2"><i>${n}</i>${t}</div>`;
const note = (t) => `<div class="note">${t}</div>`;
const push = (t) => `<div class="fix"><b class="gold">Decision:</b> ${t}</div>`;
const opt = (l, t, rec) => `<div class="opt${rec ? " rec" : ""}"><b>${l}</b>${rec ? '<span class="r">Recommended</span>' : ""}<div>${t}</div></div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1600px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1500px}.note{font-size:12.5px;color:#8b95a8}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:16px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px}
.cap2{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.gold{color:${GOLD}}
.fix{border-left:3px solid ${GOLD};background:#1a1f2b;padding:10px 14px;font-size:14px;line-height:1.55;max-width:470px}
.opt{border:1px solid #2c3652;background:#141a28;padding:10px 12px;font-size:13.5px;line-height:1.5;max-width:470px}.opt b{font:700 15px var(--bxf-font-display);letter-spacing:.05em;margin-right:8px}.opt.rec{border-color:${GOLD}}.opt .r{font-size:11px;color:#1a1406;background:${GOLD};padding:1px 7px;text-transform:uppercase;letter-spacing:.08em}
.scr{position:relative;width:1060px;height:620px;background:#3a2c20 url("${MAP}") center/cover;overflow:hidden;border:1px solid #1c2438;font-size:13px}
.zone{position:absolute;border:1px solid var(--z);background:color-mix(in srgb,var(--z) 18%,transparent)}
.zone.sel{box-shadow:0 0 0 2px var(--z),0 0 24px color-mix(in srgb,var(--z) 50%,transparent)}
.ztag{position:absolute;top:-1px;left:-1px;translate:0 -100%;padding:2px 8px;background:rgba(10,13,20,.9);color:var(--z);font:600 10.5px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;white-space:nowrap}
/* A: panel */
.pan{position:absolute;left:0;top:0;bottom:0;width:320px;background:rgba(10,13,20,.96);border-right:1px solid #2c3652;display:flex;flex-direction:column}
.pan .hd{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid #1c2438}.pan .hd b{font:700 14px var(--bxf-font-display);letter-spacing:.1em;text-transform:uppercase;color:${GOLD}}.pan .hd span{margin-left:auto;color:#8b95a8}
.sec{padding:10px 14px;display:flex;flex-direction:column;gap:6px;border-bottom:1px solid #1c2438}
.kinds{display:grid;grid-template-columns:1fr 1fr;gap:4px}.k{display:flex;flex-direction:column;gap:1px;padding:6px 8px;border:1px solid #2c3652;border-left:3px solid var(--z)}.k b{font-size:12.5px}.k small{font-size:10.5px;color:#8b95a8;line-height:1.3}.k.on{background:color-mix(in srgb,var(--z) 16%,#0d1220);border-color:var(--z)}
.zl{display:flex;flex-direction:column}.zr{display:flex;align-items:center;gap:8px;padding:7px 14px;border-left:3px solid var(--z)}.zr b{flex:1;font-weight:600}.zr small{color:#8b95a8;font-size:11.5px}.zr.on{background:#141a28}
.ed{padding:10px 14px 12px 17px;display:flex;flex-direction:column;gap:8px;background:#141a28;border-left:3px solid var(--z)}
.title{font:700 16px var(--bxf-font-display);letter-spacing:.04em;border-bottom:1px dashed #3a4566;padding-bottom:3px}
.chips{display:flex;flex-wrap:wrap;gap:4px}.chip{padding:3px 8px;border:1px solid #3a4566;font-size:12px}.chip.on{border-color:var(--z);color:var(--z);background:color-mix(in srgb,var(--z) 14%,transparent)}
.hint{font-size:12px;color:#c9d1e0;line-height:1.4}
.btns{display:flex;gap:6px}.btn{border:1px solid #3a4566;padding:5px 10px;font-size:12.5px;background:#0d1220}.btn.p{border-color:${GOLD};color:${GOLD}}.btn.q{border-color:transparent;color:#8b95a8}
.more{margin-top:2px;display:flex;justify-content:space-between;color:#8b95a8;font-size:12px}
/* B: card */
.card{position:absolute;width:300px;background:rgba(10,13,20,.97);box-shadow:0 10px 30px rgba(0,0,0,.6);border-top:3px solid var(--z)}
.card .ch{display:flex;align-items:center;gap:8px;padding:9px 12px}.card .ch b{flex:1;font:700 15px var(--bxf-font-display)}.card .ch span{color:#8b95a8}
.card .cb{padding:0 12px 12px;display:flex;flex-direction:column;gap:8px}
.topbar{position:absolute;top:10px;left:50%;translate:-50% 0;display:flex;gap:4px;padding:4px;background:rgba(10,13,20,.92);box-shadow:inset 0 0 0 1px #3a4566;font-size:12.5px;align-items:center}.topbar .c{padding:4px 10px;border:1px solid #2c3652;border-bottom:2px solid var(--z)}.topbar .c.on{background:color-mix(in srgb,var(--z) 20%,#0d1220)}
`;

const z = (k) => `--z:${K[k][1]}`;
const zone = (k, x, y, w, h, name, sel) => `<div class="zone${sel ? " sel" : ""}" style="${z(k)};left:${x}px;top:${y}px;width:${w}px;height:${h}px"><span class="ztag">${K[k][0]} · ${name}</span></div>`;
const zones = (sel) => zone("roleplay", 520, 120, 260, 190, "The Gilded Tankard", sel) + zone("shop", 820, 360, 200, 170, "Kreel's Wares") + zone("forbidden", 430, 400, 220, 150, "Boss Arena");

const panel = `<div class="pan">
<div class="hd"><b>Zones</b><span>✕</span></div>
<div class="sec"><div class="cap2">New zone — pick, then draw on the map</div><div class="kinds">${Object.entries(K).map(([k, [n, , d]], i) => `<div class="k${i === 0 ? " on" : ""}" style="${z(k)}"><b>${n}</b><small>${d}</small></div>`).join("")}<div class="k" style="--z:#8b95a8"><b>Shape ▾</b><small>Rectangle · Ellipse · Polygon</small></div></div></div>
<div class="sec" style="padding-bottom:4px"><div class="cap2">On this map · 3</div></div>
<div class="zl">
<div class="zr on" style="${z("roleplay")}"><b>The Gilded Tankard</b><small>2 scenes · Live</small></div>
<div class="ed" style="${z("roleplay")}"><div class="title">The Gilded Tankard</div>
<div class="chips">${Object.entries(K).map(([k, [n]]) => `<span class="chip${k === "roleplay" ? " on" : ""}" style="${z(k)}">${n}</span>`).join("")}</div>
<div class="hint">Players inside can only move. Prepare scenes and show them live.</div>
<div class="btns"><span class="btn">Set up scenes</span><span class="btn p">■ Stop roleplay</span></div>
<div class="more"><span>Pan to it</span><span>Remove…</span></div></div>
<div class="zr" style="${z("shop")}"><b>Kreel's Wares</b><small>4 items for sale</small></div>
<div class="zr" style="${z("forbidden")}"><b>Boss Arena</b><small></small></div>
</div></div>`;

const card = `<div class="topbar"><span style="color:#8b95a8;padding:0 6px">New zone</span>${Object.entries(K).map(([k, [n]], i) => `<span class="c${i === 0 ? " on" : ""}" style="${z(k)}">${n}</span>`).join("")}<span style="color:#8b95a8;padding:0 6px">✕</span></div>
<div class="card" style="${z("roleplay")};left:790px;top:110px"><div class="ch"><b>The Gilded Tankard</b><span>⋯</span><span>✕</span></div><div class="cb">
<div class="chips">${Object.entries(K).map(([k, [n]]) => `<span class="chip${k === "roleplay" ? " on" : ""}" style="${z(k)}">${n}</span>`).join("")}</div>
<div class="hint">Players inside can only move. Prepare scenes and show them live.</div>
<div class="btns"><span class="btn">Set up scenes</span><span class="btn p">Start roleplay</span></div><div class="note">2 scenes</div></div></div>`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>104</b>Zones setup</div>
<div class="lead">The Zones tool today is a row of chips at the top and a small form floating on each zone, with plain inputs, a dropdown for the kind, and Remove as a big button. New zones also came out as a plain "Region" (fixed already: they now get the kind you picked and a name).</div>

${h2(1, "A · One Zones panel")}
<div class="row"><div class="scr">${zones(true)}${panel}</div>
<div class="col" style="max-width:470px">
${opt("A", "A panel on the left while the Zones tool is on, like the GM drawer. Top: pick what the next zone is (each kind says what it does in one line), then draw. Below: every zone on this map; click one (here or its tag on the map) to open its settings in place. Nothing floats over the map.", true)}
${push("Name is the title (click to rename). Kind is a row of coloured chips, not a dropdown. Each kind shows only its own settings (Roleplay: Set up scenes / Start; Named: title, subtitle, style; Teleport: link). Remove moves to a quiet 'Remove…' that still asks.")}
${note("Works with many zones: the list scrolls, the map stays clear, and 'Pan to it' finds a zone you can't see.")}
</div></div>

${h2(2, "B · Same idea, kept on the map")}
<div class="row"><div class="scr">${zones(true)}${card}</div>
<div class="col" style="max-width:470px">
${opt("B", "Keeps today's top bar and a card next to the zone, but tidier: coloured top edge, name as the title, kind chips, ⋯ menu for Remove. Quicker to build; the card still covers part of the map and there is no list of zones.")}
</div></div>
</div></body></html>`;

writeFileSync(`${root}design/review/104-zones-setup.html`, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
await page.goto(pathToFileURL(`${root}design/review/104-zones-setup.html`).href);
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}design/review/104-zones-setup.png`, fullPage: true });
await browser.close();
console.log("board 104 written");
