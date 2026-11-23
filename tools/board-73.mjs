// Board 73 (owner 2026-11-23): Configure → Roleplay → Image. The item's sheet becomes a picture (a letter, a written
// page, a map). Three presentations and the Configure tab. Mockups with Buxa's tokens and Foundry's CSS.
// → design/review/73-roleplay-image.png
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pub = "D:/Foundry/Foundry Virtual Tabletop/resources/app/public/";
const url = (p) => pathToFileURL(pub + p).href;

// Stand-ins for the GM's own pictures: a letter (parchment with ink) and a map (a painting).
const letter = (w, h) => `<div class="pic letter" style="width:${w}px;height:${h}px;background-image:url('${url("ui/parchment.jpg")}')">
  <p class="ink">To whoever finds this,</p><p class="ink">The Ashen Court lied about the fire. The archive under the old mill still holds the ledger. Bring it to the lighthouse before the new moon, and tell no one you saw my seal.</p><p class="ink sig">— M.</p><span class="seal"></span></div>`;
const map = (w, h, extra = "") => `<div class="pic" style="width:${w}px;height:${h}px;background-image:url('${url("ui/backgrounds/setup.webp")}');background-size:cover;background-position:center${extra}"></div>`;

const bar = (title, more = "") => `<div class="wbar"><span class="wt">${title}</span>${more}<i class="fa-solid fa-xmark x"></i></div>`;
const flip = (label = "Item") => `<button class="flip"><i class="fa-solid fa-rotate"></i>${label}</button>`;

// A: the window is the picture.
const optA = `<div class="win" style="width:420px">${bar("Sealed Letter")}<div class="wbody">${letter(420, 520)}${flip()}</div></div>`;
// B: a prop on the table.
const optB = `<div class="table"><div class="prop">${letter(360, 450)}</div><div class="propname"><b>Sealed Letter</b><span>Rare · Letter</span></div>${flip()}</div>`;
// C: zoom and pan (maps).
const optC = `<div class="win" style="width:560px">${bar("Map of the Ashen Vale", '<span class="zoom"><button><i class="fa-solid fa-minus"></i></button><b>180%</b><button><i class="fa-solid fa-plus"></i></button><button><i class="fa-solid fa-expand"></i></button></span>')}
  <div class="wbody pan">${map(560, 380, ";background-size:180%;background-position:35% 40%")}<span class="hint"><i class="fa-solid fa-hand"></i> drag to move · wheel to zoom</span>${flip()}</div></div>`;

const field = (l, c) => `<div class="f"><span>${l}</span><div class="ctl">${c}</div></div>`;
const seg = (opts, on) => `<span class="seg">${opts.map((o) => `<span${o === on ? ' class="on"' : ""}>${o}</span>`).join("")}</span>`;
const tog = (on) => `<span class="tog${on ? " on" : ""}"></span>`;
const config = `<div class="win cfg" style="width:980px">${bar("Configure · Sealed Letter")}<div class="ed">
  <div class="nav"><span>Overview</span><span>Function</span><span>Discovery</span><span>Visuals</span><span class="on"><i class="fa-solid fa-feather-pointed"></i>Roleplay</span><span>Evolutions</span></div>
  <div class="main">
    <h2>Roleplay</h2><p class="desc">The item as a thing in the story. A picture replaces its sheet: a letter, a written page, a map.</p>
    <div class="card2"><div class="c2h"><b>Image</b>${tog(true)}</div>
      <div class="c2b">
        <div class="imgrow"><span class="thumb" style="background-image:url('${url("ui/parchment.jpg")}')"></span><span class="path">worlds/ashen/handouts/sealed-letter.webp</span><button class="btn">Browse</button></div>
        ${field("Shown as", seg(["The picture", "On the table", "Zoom and pan"], "The picture"))}
        ${field("Fit", seg(["Whole picture", "Fill the window"], "Whole picture"))}
        ${field("Window", seg(["Picture's size", "Small", "Large"], "Picture's size"))}
        ${field("Players can see the item card", tog(false))}
        ${field("Title", `${seg(["Item name", "None", "Custom"], "Item name")}`)}
      </div></div>
    <div class="card2 soon"><div class="c2h"><b>More roleplay pieces later</b></div><div class="c2b"><p class="desc">Text to read, a voice line, a sound… each its own card here.</p></div></div>
  </div>
  <div class="prev"><div class="cap">Live preview · Player</div>${letter(240, 300)}</div>
</div></div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1700px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:#d9b25a;color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1620px}.lead b,.note b{color:#fff}.note{font-size:14px;color:#aab2c3}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:12px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:#d9b25a;color:#1a1406;font-size:16px}
.rec{color:#d9b25a;font:600 13px var(--bxf-font-sans);letter-spacing:.06em}
.row{display:flex;gap:34px;align-items:flex-start}
.col{display:flex;flex-direction:column;gap:8px}.col .note{max-width:560px}
.win{background:#0d1220;border:1px solid #46526f;box-shadow:0 22px 50px rgba(0,0,0,.55);display:flex;flex-direction:column}
.wbar{height:32px;display:flex;align-items:center;gap:10px;padding:0 10px;background:#07090f;border-bottom:1px solid #1c2438;font:600 13px var(--bxf-font-display);letter-spacing:.06em;text-transform:uppercase}
.wt{flex:1}.x{color:#8b95a8}
.wbody{position:relative;overflow:hidden}
.pic{display:block;background-size:cover;background-position:center}
.letter{position:relative;padding:46px 44px;box-sizing:border-box;background-size:cover}
.ink{margin:0 0 14px;font:italic 500 19px/1.5 Georgia,serif;color:#3b2a16;text-shadow:none}.sig{text-align:right;margin-top:20px}
.seal{position:absolute;right:38px;bottom:40px;width:54px;height:54px;border-radius:50%;background:radial-gradient(circle at 40% 35%,#c0392b,#6b1010);box-shadow:0 2px 4px rgba(0,0,0,.4)}
.flip{position:absolute;right:10px;bottom:10px;height:28px;display:inline-flex;align-items:center;gap:6px;padding:0 10px;border:1px solid rgba(255,255,255,.25);background:rgba(7,9,15,.75);color:#e6e9f0;font:600 12px var(--bxf-font-sans);border-radius:0}
.table{position:relative;width:520px;height:600px;background:radial-gradient(70% 60% at 50% 45%,#3a2c22,#1a130e 75%);border:1px solid #46526f;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px}
.prop{transform:rotate(-2.2deg);box-shadow:0 18px 40px rgba(0,0,0,.7),0 2px 6px rgba(0,0,0,.6)}
.propname{display:flex;flex-direction:column;align-items:center;gap:2px}.propname b{font:600 15px var(--bxf-font-display);letter-spacing:.08em;text-transform:uppercase;color:var(--bxf-rarity-rare-name)}.propname span{font-size:12px;color:#aab2c3}
.zoom{display:inline-flex;align-items:center;gap:4px;font:600 12px var(--bxf-font-sans);text-transform:none;letter-spacing:0}
.zoom button{width:24px;height:22px;padding:0;border:1px solid #2c3652;background:#141b2c;color:#e6e9f0;border-radius:0;font-size:11px}.zoom b{min-width:40px;text-align:center}
.pan{cursor:grab}.hint{position:absolute;left:10px;bottom:10px;padding:4px 8px;background:rgba(7,9,15,.7);font-size:12px;color:#d7e0cf}
.cfg .ed{display:grid;grid-template-columns:140px minmax(0,1fr) 250px}
.nav{display:flex;flex-direction:column;padding:8px 0;border-right:1px solid #1c2438}.nav span{padding:9px 14px;font:600 13.5px var(--bxf-font-sans);color:var(--bxf-ink-muted);display:flex;gap:8px;align-items:center}
.nav span.on{background:var(--bxf-surface-2);color:#fff;box-shadow:inset 3px 0 var(--bxf-accent)}.nav i{color:var(--bxf-accent)}
.main{padding:14px 16px;display:flex;flex-direction:column;gap:10px}.main h2{margin:0;font:600 22px var(--bxf-font-sans);border:0}
.desc{margin:0;font-size:13px;color:var(--bxf-ink-muted)}
.card2{border:1px solid #1c2438;background:#0a0f1b}.card2.soon{opacity:.55;border-style:dashed}
.c2h{display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border-bottom:1px solid #1c2438;font-size:14px}
.c2b{padding:12px;display:flex;flex-direction:column;gap:10px}
.imgrow{display:flex;align-items:center;gap:8px}.thumb{width:44px;height:44px;background-size:cover;border:1px solid #2c3652}.path{flex:1;height:30px;display:flex;align-items:center;padding:0 8px;border:1px solid #2c3652;background:#070b15;font-size:13px;color:#c9d1e0}
.btn{height:30px;padding:0 12px;border:1px solid #2c3652;background:#141b2c;color:#e6e9f0;border-radius:0;font:600 13px var(--bxf-font-sans)}
.f{display:grid;grid-template-columns:150px minmax(0,1fr);align-items:center;gap:10px}.f>span{font:600 11px var(--bxf-font-sans);letter-spacing:.08em;text-transform:uppercase;color:#8b95a8}
.seg{display:inline-flex;border:1px solid #2c3652}.seg span{padding:5px 10px;font:600 12.5px var(--bxf-font-sans);color:#c9d1e0;white-space:nowrap}.seg span.on{background:#d9b25a;color:#1a1406}
.tog{display:inline-block;width:38px;height:20px;border:1px solid #2c3652;background:#070b15;position:relative}.tog::after{content:"";position:absolute;left:3px;top:3px;width:12px;height:12px;background:#5b6478}
.tog.on{border-color:#d9b25a;background:rgba(217,178,90,.2)}.tog.on::after{left:21px;background:#d9b25a}
.prev{padding:14px;border-left:1px solid #1c2438;display:flex;flex-direction:column;gap:8px}.prev .letter{padding:22px 20px}.prev .ink{font-size:10px;margin-bottom:6px}.prev .seal{width:26px;height:26px;right:18px;bottom:18px}
.cap{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>73</b>Roleplay · the item as a picture</div>
<div class="lead">A new Configure tab, <b>Roleplay</b>, for the item as a thing in the story. Its first piece is <b>Image</b>: opening the item shows a picture instead of its card (a letter, a written page, a map). The item keeps its icon in the inventory and on the hotbar, and its hover card stays the normal one. The GM can always flip to the card; players only if the GM allows it.</div>
<div class="h2"><i>A</i>The window is the picture <span class="rec">RECOMMENDED</span></div>
<div class="row"><div class="col">${optA}<div class="note">No frame or card: the window takes the picture's shape, its title is the item's name. One small "Item" button (bottom right) flips to the card.</div></div>
<div class="col">${optC}<div class="note"><b>C · Zoom and pan</b> (an option of A, for maps): the mouse wheel zooms, dragging moves, the window bar has − / + and "fit". Good for maps and big pages; a short letter does not need it.</div></div></div>
<div class="h2"><i>B</i>A prop on the table</div>
<div class="row"><div class="col">${optB}<div class="note">The picture lies slightly turned on a dark table, with the item's name and rarity under it. More atmosphere, but it takes more room and is less clear for big maps.</div></div>
<div class="col"><div class="cap">Configure → Roleplay</div>${config}<div class="note">The tab: the picture, how it is shown (A, B or A with zoom), fit, window size, whether players may flip to the card, and the title. Later pieces (text to read, a sound) get their own cards here.</div></div></div>
</div></body></html>`;

mkdirSync(`${root}design/review`, { recursive: true });
const file = `${root}design/review/73-roleplay-image.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1780, height: 1200 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(600);
await page.screenshot({ path: `${root}design/review/73-roleplay-image.png`, fullPage: true });
await browser.close();
console.log("board 73 written");
