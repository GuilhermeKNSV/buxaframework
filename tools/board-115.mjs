// Board 115 (owner 2026-12-05): "rework how teleport zone connection is made, rn is a pain to connect multiple from
// different scenes with just the name and it's even worse that it is in the gm drawer". Three ways to link, all in the
// Zones panel (the GM drawer form goes). → design/review/115-teleport-links.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const TP = "#7cc8ff";
const h2 = (n, t) => `<div class="h2"><i>${n}</i>${t}</div>`;
const push = (t) => `<div class="fix"><b class="gold">Decision:</b> ${t}</div>`;
const opt = (k, t, rec) => `<div class="opt${rec ? " rec" : ""}"><b>${k}</b>${rec ? '<span class="r">recommended</span>' : ""}<br>${t}</div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1600px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1500px}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:18px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px}
.gold{color:${GOLD}}
.fix{border-left:3px solid ${GOLD};background:#1a1f2b;padding:10px 14px;font-size:14px;line-height:1.55;max-width:420px}
.opt{border:1px solid #2c3652;background:#141a28;padding:10px 12px;font-size:13.5px;line-height:1.5;max-width:420px}.opt b{font:700 15px var(--bxf-font-display);letter-spacing:.05em;margin-right:8px}.opt.rec{border-color:${GOLD}}.opt .r{font-size:11px;color:#1a1406;background:${GOLD};padding:1px 7px;text-transform:uppercase;letter-spacing:.08em}
.btn{border:1px solid #3a4566;padding:5px 11px;font-size:12.5px;background:#141a28;white-space:nowrap;font-weight:600;display:inline-block}.btn.o{border-color:${GOLD};color:${GOLD}}.btn.p{background:${GOLD};color:#1a1406;border-color:${GOLD}}.btn.q{border-color:transparent;color:#8b95a8}
.panel{width:300px;background:#0b0f19;border:1px solid #2c3652;box-shadow:0 12px 40px rgba(0,0,0,.5);font-size:13px}
.panel .hd{padding:10px 12px;border-bottom:1px solid #1c2438;font:700 15px var(--bxf-font-display);letter-spacing:.05em;display:flex;justify-content:space-between}
.zr{display:flex;align-items:center;gap:8px;padding:7px 12px;border-bottom:1px solid #141b2c}.zr i{width:8px;height:8px;background:var(--z)}.zr b{font-weight:600}.zr small{display:block;color:#8b95a8;font-size:11.5px}
.ed{border-left:3px solid ${TP};background:#0f1524;padding:10px 12px;display:flex;flex-direction:column;gap:8px}
.ed .ti{font:700 17px var(--bxf-font-display);letter-spacing:.03em}
.chips{display:flex;flex-wrap:wrap;gap:4px}.chips span{border:1px solid #2c3652;padding:2px 7px;font-size:11.5px;color:#8b95a8}.chips span.on{border-color:${TP};color:${TP}}
.lnk{display:flex;align-items:center;gap:8px;border:1px solid #2c3652;background:#0b0f19;padding:7px 9px}.lnk .th{width:46px;height:30px;background:linear-gradient(135deg,#2a3a2a,#1e2a38);border:1px solid #3a4566;position:relative}.lnk .th::after{content:"";position:absolute;left:30%;top:35%;width:9px;height:7px;border:1.5px solid ${TP}}
.lnk b{font-size:13px}.lnk small{display:block;color:#8b95a8;font-size:11.5px}.lnk .sp{flex:1}
.lnk.none{border-style:dashed;color:${GOLD};justify-content:center;font-weight:600}
.lab{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#8b95a8}
.pick{width:640px;background:#0b0f19;border:1px solid ${GOLD};box-shadow:0 16px 50px rgba(0,0,0,.6);font-size:13px}
.pick .hd{display:flex;align-items:center;gap:10px;padding:10px 12px;border-bottom:1px solid #1c2438}.pick .hd b{font:700 15px var(--bxf-font-display);letter-spacing:.05em}
.srch{flex:1;border:1px solid #2c3652;background:#0d1220;padding:6px 9px;color:#8b95a8}
.pick .bd{display:grid;grid-template-columns:200px 1fr}
.sc{border-right:1px solid #1c2438;max-height:330px}.sc div{display:flex;gap:8px;align-items:center;padding:6px 10px;border-bottom:1px solid #141b2c}.sc div.on{background:#18213a;box-shadow:inset 3px 0 0 ${GOLD}}
.sc .th{width:44px;height:28px;border:1px solid #3a4566;flex:none}.sc small{display:block;color:#8b95a8;font-size:11px}
.map{position:relative;margin:10px;height:250px;border:1px solid #3a4566;background:radial-gradient(circle at 30% 40%,#3b4a35,#232f2a 60%,#1b2228)}
.map .z{position:absolute;border:2px solid ${TP};background:rgba(124,200,255,.12);font-size:11px;font-weight:700;color:#dff1ff;padding:2px 5px}
.map .z.hov{background:rgba(124,200,255,.35);box-shadow:0 0 0 3px rgba(217,178,90,.6)}
.map .z.used{border-style:dashed;opacity:.65}
.pick .ft{display:flex;align-items:center;gap:10px;padding:8px 12px;border-top:1px solid #1c2438;color:#8b95a8;font-size:12px}.pick .ft .sp{flex:1}
.cv{position:relative;width:620px;height:330px;border:1px solid #3a4566;background:radial-gradient(circle at 60% 50%,#3b4a35,#232f2a 60%,#1b2228)}
.cv .z{position:absolute;border:2px solid ${TP};background:rgba(124,200,255,.12);font-size:11px;font-weight:700;color:#dff1ff;padding:2px 5px}
.cv .z.hot{background:rgba(217,178,90,.25);border-color:${GOLD};color:#fff3d6}
.cv .banner{position:absolute;left:50%;top:10px;transform:translateX(-50%);background:#0b0f19;border:1px solid ${GOLD};padding:7px 12px;font-size:12.5px;display:flex;gap:10px;align-items:center;white-space:nowrap}
.cv .rope{position:absolute;height:2px;background:${GOLD};transform-origin:0 50%}
.cv .scn{position:absolute;right:10px;bottom:10px;background:#0b0f19;border:1px solid #2c3652;padding:6px 8px;font-size:12px;display:flex;flex-direction:column;gap:4px;width:170px}
.cv .scn span{padding:3px 6px}.cv .scn span.on{background:#18213a;box-shadow:inset 3px 0 0 ${GOLD}}
.net{width:700px;background:#0b0f19;border:1px solid #2c3652;box-shadow:0 12px 40px rgba(0,0,0,.5);font-size:13px}
.net .hd{display:flex;align-items:center;gap:10px;padding:10px 12px;border-bottom:1px solid #1c2438}.net .hd b{font:700 16px var(--bxf-font-display);letter-spacing:.05em}.net .hd .sp{flex:1}
.net .g{display:grid;grid-template-columns:1fr 40px 1fr;align-items:center;gap:0;padding:6px 12px;border-bottom:1px solid #141b2c}
.net .g .a{color:#e6e9f0}.net .g small{display:block;color:#8b95a8;font-size:11px}.net .g .ar{text-align:center;color:${GOLD};font-weight:700}
.net .grp{padding:6px 12px;background:#10162a;font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#8b95a8}
.net .slot{border:1px dashed #3a4566;color:${GOLD};padding:4px 8px;font-weight:600}
.net .slot.drop{border-style:solid;border-color:${GOLD};background:rgba(217,178,90,.12)}
.ghost{display:inline-block;border:1px solid ${GOLD};background:#18213a;padding:4px 8px;box-shadow:6px 6px 0 -1px #0b0f19,6px 6px 0 0 #3a4566;font-weight:600}
`;

const panelRows = (edit) => `<div class="panel"><div class="hd">ZONES<span class="gold" style="font-size:12px">Village</span></div>
<div class="zr" style="--z:#5fd08a"><i></i><span><b>Tavern stage</b><small>Roleplay · 2 scenes</small></span></div>
<div class="zr" style="--z:${TP}"><i></i><span><b>North gate</b><small>→ Forest road · South path</small></span></div>
${edit}
<div class="zr" style="--z:${TP}"><i></i><span><b>Well</b><small class="gold">Not linked</small></span></div></div>`;

const editA = `<div class="ed"><span class="ti">Cellar door</span><div class="chips"><span>Roleplay</span><span>Forbidden</span><span>Shop</span><span class="on">Teleport</span><span>Named</span></div>
<span class="lab">Goes to</span><div class="lnk"><span class="th"></span><span><b>Crypt · Stairs up</b><small>another map</small></span><span class="sp"></span><span class="btn q">Change</span></div>
<span class="lab">When a token stops in it</span><div class="chips"><span class="on">Ask</span><span>Button</span><span>Black screen</span></div>
<div class="row" style="gap:6px"><span class="btn q">Pan to</span><span class="btn q">Go there</span><span class="btn q">Remove…</span></div></div>`;

const editEmpty = `<div class="ed"><span class="ti">Cellar door</span><div class="chips"><span>Roleplay</span><span>Forbidden</span><span>Shop</span><span class="on">Teleport</span><span>Named</span></div>
<span class="lab">Goes to</span><div class="lnk none">+ Pick where it leads</div></div>`;

const pickerB = `<div class="pick"><div class="hd"><b>Where does Cellar door lead?</b><span class="srch">Search maps and zones…</span></div>
<div class="bd"><div class="sc">
<div><span class="th" style="background:linear-gradient(135deg,#3b4a35,#1b2228)"></span><span>Village<small>this map · 4 zones</small></span></div>
<div class="on"><span class="th" style="background:linear-gradient(135deg,#3a3540,#14161d)"></span><span>Crypt<small>3 zones · 1 free</small></span></div>
<div><span class="th" style="background:linear-gradient(135deg,#2e4a30,#162016)"></span><span>Forest road<small>2 zones</small></span></div>
<div><span class="th" style="background:linear-gradient(135deg,#4a3a2a,#201810)"></span><span>Mine<small>no zones · draw one</small></span></div></div>
<div><div class="map" style="background:radial-gradient(circle at 50% 50%,#3a3540,#14161d 70%)">
<div class="z hov" style="left:60px;top:150px;width:90px;height:50px">Stairs up</div>
<div class="z used" style="left:200px;top:40px;width:110px;height:60px">Altar → Chapel</div>
<div class="z" style="left:320px;top:170px;width:60px;height:50px">Pit</div></div></div></div>
<div class="ft">Hover a zone to see its name · dashed: already leads somewhere (picking it relinks it)<span class="sp"></span><span class="btn q">Cancel</span></div></div>`;

const canvasC = `<div class="cv"><div class="banner"><b class="gold">Linking Cellar door</b> click a zone, here or on another map <span class="btn q">Esc</span></div>
<div class="z" style="left:70px;top:190px;width:90px;height:60px">Cellar door</div>
<div class="rope" style="left:160px;top:215px;width:260px;transform:rotate(-24deg)"></div>
<div class="z hot" style="left:400px;top:90px;width:100px;height:56px">Well</div>
<div class="scn"><b style="font-size:11px;letter-spacing:.08em;color:#8b95a8">OTHER MAPS</b><span class="on">Village (here)</span><span>Crypt</span><span>Forest road</span></div></div>`;

const netD = `<div class="net"><div class="hd"><b>TELEPORT LINKS</b><span class="srch">Search…</span><span class="sp"></span><span class="btn">Not linked first</span></div>
<div class="grp">Not linked · 3</div>
<div class="g"><span class="a">Cellar door<small>Village</small></span><span class="ar">→</span><span class="slot drop">Drop a zone here</span></div>
<div class="g"><span class="a">Well<small>Village</small></span><span class="ar">→</span><span class="slot">Drop a zone here</span></div>
<div class="g"><span class="a">Pit<small>Crypt</small></span><span class="ar">→</span><span class="slot">Drop a zone here</span></div>
<div class="grp">Linked · 4</div>
<div class="g"><span class="a">North gate<small>Village</small></span><span class="ar">⇄</span><span class="a">South path<small>Forest road</small></span></div>
<div class="g"><span class="a">Altar<small>Crypt</small></span><span class="ar">⇄</span><span class="a">Chapel<small>Village</small></span></div>
<div style="padding:8px 12px"><span class="ghost">Stairs up · Crypt</span></div></div>`;

const html = `<!doctype html><html><head>${foundryHead()}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap">
<div class="tag"><b>115</b>Teleport links, made in the Zones panel</div>
<div class="lead">Today a zone is linked in the GM drawer by picking a name from one long list of every map's regions. Here the link moves into the <b>Zones panel</b> (where teleport zones are drawn). A teleport zone shows where it goes as a small card (map picture + zone name). Linking stays both ways, and a zone that already led somewhere is unlinked from its old partner. The GM drawer's teleport form goes away.</div>

${h2("A", "In the panel: what a teleport zone shows")}
<div class="row">${panelRows(editA)}${panelRows(editEmpty)}<div class="col">${push("Every option below starts from this: <b>Goes to</b> is a card (map picture, zone name), or <b>+ Pick where it leads</b>. Ask / Button / Black screen become chips. <b>Go there</b> opens the other map on that zone, to check it.")}${push("Rows on the list say <b>→ Map · Zone</b>, and <b>Not linked</b> in gold, so the ones still to do stand out.")}</div></div>

${h2("B", "Picker with map previews")}
<div class="row">${pickerB}<div class="col">${opt("B · Pick from a map preview", "Clicking the card opens a picker: maps on the left (this one first, search by map or zone name), the chosen map's picture on the right with its zones drawn on it. Click a zone: linked. No map loads, so nothing lags, and a zone is found by <b>where it is</b>, not by its name.", true)}${push("A map with no zones says so (\"draw one\"). Zones that already lead somewhere are dashed; picking one asks before relinking.")}</div></div>

${h2("C", "Click it on the canvas")}
<div class="row">${canvasC}<div class="col">${opt("C · Link mode on the map", "\"Pick where it leads\" turns on link mode: a gold line follows the pointer from the zone; click any zone on this map. For another map, pick it in the corner list: Foundry opens that map and you click the zone there, then you are back. Most direct, but every other map has to load (slow on big maps), and only the GM moves.")}</div></div>

${h2("D", "One list of every link")}
<div class="row">${netD}<div class="col">${opt("D · Teleport links window", "One window (button in the Zones panel) with every teleport zone of every map: not linked first, then linked pairs. Drag a zone onto a \"Drop a zone here\" slot to link. Best for wiring many at once, but zones are still found by name.")}${push("Can be added later on top of B: the same window, with each slot opening B's picker instead of dragging.")}</div></div>
</div></body></html>`;

writeFileSync(`${root}design/review/115-teleport-links.html`, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
await page.goto(pathToFileURL(`${root}design/review/115-teleport-links.html`).href);
await page.waitForTimeout(900);
await page.screenshot({ path: `${root}design/review/115-teleport-links.png`, fullPage: true });
await browser.close();
console.log("board 115 written");
