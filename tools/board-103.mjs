// Board 103 (owner 2026-11-30): roleplay zones get visual-novel scenes — set up per zone, shown live by the GM.
// → design/review/103-roleplay-stage.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const MAP = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/ui/backgrounds/setup.webp").href;
const MAN = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/mystery-man.svg").href;
const h2 = (n, t) => `<div class="h2"><i>${n}</i>${t}</div>`;
const cap = (t) => `<div class="cap2 gold">${t}</div>`;
const note = (t) => `<div class="note">${t}</div>`;
const push = (t) => `<div class="fix"><b class="gold">Decision:</b> ${t}</div>`;
const opt = (l, t, rec) => `<div class="opt${rec ? " rec" : ""}"><b>${l}</b>${rec ? '<span class="r">Recommended</span>' : ""}<div>${t}</div></div>`;
const seg = (items, on) => `<span class="seg">${items.map((t) => `<span${t === on ? ' class="on"' : ""}>${t}</span>`).join("")}</span>`;
const fr = (l, v) => `<div class="fr"><span class="lbl">${l}</span>${v}</div>`;
const inp = (t, w = 150, dim) => `<span class="in${dim ? " dim" : ""}" style="min-width:${w}px">${t}</span>`;
// A character on a stage: x/y in % of the stage, h = height in %.
const ch = (x, h, name, { gray, lit, flip, z = 2, cls = "" } = {}) => `<div class="ch${gray ? " gray" : ""}${lit ? " lit" : ""} ${cls}" style="left:${x}%;height:${h}%;z-index:${z}"><img src="${MAN}" style="${flip ? "transform:scaleX(-1)" : ""}">${name ? `<span class="nm">${name}</span>` : ""}</div>`;
const table = (x, w, z = 5) => `<div class="prop" style="left:${x}%;width:${w}%;z-index:${z}"></div>`;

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
.fr{display:flex;align-items:center;gap:8px;font-size:12.5px;flex-wrap:wrap}.lbl{width:78px;font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:#8b95a8}
.seg{display:inline-flex;border:1px solid #3a4566}.seg span{padding:3px 9px;font-size:12px;border-right:1px solid #3a4566}.seg span:last-child{border-right:0}.seg .on{background:${GOLD};color:#1a1406;font-weight:600}
.in{border:1px solid #3a4566;padding:3px 8px;font-size:12px;display:inline-block}.in.dim{color:#8b95a8}
.btn{border:1px solid #3a4566;padding:4px 10px;font-size:12px;background:#141a28}.btn.p{background:${GOLD};color:#1a1406;border-color:${GOLD};font-weight:600}
/* zone box */
.zbox{width:250px;background:#0a0d14;box-shadow:inset 0 0 0 1px #5fd08a;padding:9px;display:flex;flex-direction:column;gap:7px;font-size:12.5px}.zbox .t{color:#5fd08a;font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase}
/* stage */
.stage{position:relative;overflow:hidden;background:#222 url("${MAP}") center/cover}
.stage .dim{position:absolute;inset:0;background:rgba(5,8,14,.45)}
.ch{position:absolute;bottom:4%;translate:-50% 0;display:flex;flex-direction:column;align-items:center}
.ch img{height:100%;filter:drop-shadow(0 6px 10px rgba(0,0,0,.6))}
.ch.gray img{filter:grayscale(1) brightness(.6) drop-shadow(0 6px 10px rgba(0,0,0,.6))}
.ch.lit img{filter:drop-shadow(0 0 10px ${GOLD}aa) drop-shadow(0 6px 10px rgba(0,0,0,.6))}
.ch .nm{position:absolute;bottom:-2px;padding:2px 10px;background:rgba(10,13,20,.9);font:700 11px var(--bxf-font-display);letter-spacing:.12em;text-transform:uppercase;box-shadow:inset 0 -2px 0 ${GOLD}}
.ch.sel{outline:1px dashed ${GOLD};outline-offset:2px}
.prop{position:absolute;bottom:2%;height:22%;background:linear-gradient(#6b4a2e,#3e2a18);box-shadow:0 6px 12px rgba(0,0,0,.5)}
/* editor window */
.win{width:1060px;background:#0b0f19;border:1px solid #2c3652;display:flex;flex-direction:column}
.win .hd{display:flex;align-items:center;gap:10px;padding:8px 12px;border-bottom:1px solid #1c2438;font:700 13px var(--bxf-font-display);letter-spacing:.08em;text-transform:uppercase}
.win .bd{display:grid;grid-template-columns:170px 1fr 250px;min-height:420px}
.side{border-right:1px solid #1c2438;padding:10px;display:flex;flex-direction:column;gap:4px;font-size:12.5px}
.side .sc{padding:6px 8px;border:1px solid transparent;display:flex;gap:6px;align-items:center}.side .sc.on{border-color:${GOLD};background:#1a1f2b}.side .sc i{font-style:normal;color:#8b95a8;font-size:11px}
.mid{padding:10px;display:flex;flex-direction:column;gap:8px}.mid .bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.insp{border-left:1px solid #1c2438;padding:10px;display:flex;flex-direction:column;gap:8px}
.layers{display:flex;flex-direction:column;font-size:12px;border:1px solid #1c2438}.layers span{padding:4px 8px;border-bottom:1px solid #1c2438;display:flex;gap:6px}.layers span.on{background:#1a1f2b;color:${GOLD}}.layers em{margin-left:auto;font-style:normal;color:#8b95a8}
.ft{display:flex;align-items:center;gap:8px;padding:8px 12px;border-top:1px solid #1c2438;font-size:12.5px}.ft .u{color:#f2ca43}.ft .sp{flex:1}
/* live bar */
.live{display:flex;align-items:center;gap:6px;padding:5px;background:rgba(10,13,20,.92);box-shadow:inset 0 0 0 1px #3a4566;font-size:12.5px}.live .dot{width:8px;height:8px;background:#e07a7a;margin:0 4px}
.lb{position:absolute;left:50%;bottom:10px;translate:-50% 0;z-index:20}
.player{position:absolute;inset:0}
`;

const editorStage = `<div class="stage" style="width:100%;aspect-ratio:16/9"><div class="dim"></div>
${ch(22, 62, "Aria Vel", { z: 2 })}${ch(50, 66, "Innkeeper", { z: 2, cls: "sel" })}${table(38, 26, 5)}${ch(78, 60, "Kreel", { flip: true, z: 2 })}</div>`;

const editor = `<div class="win"><div class="hd">Scenes · The Gilded Tankard<span style="flex:1"></span><span class="btn">Preview</span><span>✕</span></div>
<div class="bd">
<div class="side"><div class="cap2">Scenes</div>
<div class="sc">1 · Arrival <i>3</i></div><div class="sc on">2 · At the bar <i>4</i></div><div class="sc">3 · The deal <i>2</i></div>
<span class="btn" style="align-self:flex-start;margin-top:6px">+ Scene</span>
<div class="note" style="margin-top:8px">Drag to reorder · right-click: rename, duplicate, delete</div></div>
<div class="mid"><div class="bar">${fr("Background", seg(["This map", "Image"], "This map"))}${fr("Dim", inp("45 %", 60))}${fr("Change in", seg(["Fade", "Crossfade", "Slide"], "Crossfade") + inp("0.6 s", 50))}</div>
${editorStage}
<div class="bar"><span class="btn">+ Actor</span><span class="btn">+ Image</span><span class="note">Drag an actor from the sidebar onto the stage, or an image from the file picker. Drag to move, corner to resize.</span></div></div>
<div class="insp"><div class="cap2">Innkeeper</div>
${fr("Name", inp("Innkeeper", 130, true))}
${fr("Show name", seg(["On", "Off"], "On"))}
${fr("Picture", inp("Showcase", 100) + '<span class="btn">Change</span>')}
${fr("Flip", seg(["No", "Yes"], "No"))}
${fr("Enters", seg(["←", "↓", "→", "None"], "→"))}
<div class="cap2" style="margin-top:4px">Layers (top = front)</div>
<div class="layers"><span>Table <em>image</em></span><span class="on">Innkeeper <em>actor</em></span><span>Aria Vel <em>actor</em></span><span>Kreel <em>actor</em></span></div>
<div class="note">Drag a row, or use ↑ ↓. The table sits in front of the Innkeeper.</div></div>
</div>
<div class="ft"><span class="u">● Unsaved changes</span><span class="sp"></span><span class="btn">Discard</span><span class="btn p">Save</span></div></div>`;

const liveBar = `<div class="live"><span class="dot"></span><span class="btn">◀</span><span class="in" style="min-width:150px">2 / 3 · At the bar ▾</span><span class="btn">▶</span><span class="btn">Skip</span><span class="btn" style="border-color:${GOLD};color:${GOLD}">Voice priority</span><span class="btn">Hide</span><span class="btn">Stop</span></div>`;

const playerFull = `<div class="stage" style="width:560px;aspect-ratio:16/9"><div class="dim"></div>
${ch(22, 62, "Aria Vel", { gray: true })}${ch(50, 66, "Innkeeper", { lit: true })}${table(38, 26)}${ch(78, 60, "Kreel", { gray: true, flip: true })}</div>`;
const playerLetter = `<div class="stage" style="width:560px;aspect-ratio:16/9"><div style="position:absolute;left:0;right:0;top:20%;bottom:20%;background:rgba(5,8,14,.75)"></div>
<div style="position:absolute;left:0;right:0;top:20%;bottom:20%;overflow:hidden">${ch(22, 90, "Aria Vel")}${ch(50, 95, "Innkeeper")}${ch(78, 88, "Kreel", { flip: true })}</div></div>`;
const gmLive = `<div class="stage" style="width:560px;aspect-ratio:16/9"><div class="dim"></div>
${ch(22, 62, "Aria Vel", { gray: true })}${ch(50, 66, "Innkeeper", { lit: true })}${table(38, 26)}${ch(78, 60, "Kreel", { gray: true, flip: true })}<div class="lb">${liveBar}</div></div>`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>103</b>Roleplay stage</div>
<div class="lead">A roleplay zone gets its own scenes, like a visual novel: characters and props on a stage over the map. The GM sets them up once, then starts roleplay, moves between scenes and picks who is speaking. Nothing moves tokens or changes the map.</div>

${h2(1, "Where it lives")}
<div class="row">
<div class="col">${cap("Zone box (Zones tool), roleplay zone")}<div class="zbox"><span class="t">Roleplay · The Gilded Tankard</span>${inp("The Gilded Tankard", 220)}${inp("Roleplay ▾", 220)}<div style="display:flex;gap:6px"><span class="btn">Set up scenes</span><span class="btn p">Start roleplay</span></div><span class="note">3 scenes</span></div></div>
<div class="col">${cap("GM drawer → Scene tab")}<div class="zbox" style="box-shadow:inset 0 0 0 1px #3a4566"><span class="t" style="color:#8b95a8">Roleplay</span><div style="display:flex;justify-content:space-between;align-items:center"><span>The Gilded Tankard</span><span class="btn p">Start</span></div><div style="display:flex;justify-content:space-between;align-items:center"><span>Old Chapel</span><span class="btn">Set up</span></div></div></div>
<div class="col">${push("Set up and Start are separate buttons. Start is also in the GM drawer so you don't need the Zones tool open during play. A zone without scenes can't start (the button says so).")}
${note("Existing roleplay zones keep working: their only saved data is the kind, so they simply start with no scenes. The movement lock inside the zone stays as it is.")}</div>
</div>

${h2(2, "Scene editor")}
<div class="row">${editor}
<div class="col" style="max-width:420px">
${push("One window: scenes on the left, the stage in the middle, the picked character or image on the right. Layers is a list you drag (top = front), so 'table in front of the innkeeper' is one drag.")}
${note("Actors use their Showcase picture, else their full-body art, else their token. A Change button picks another picture for this scene only. Each actor can be placed once per scene (a second copy would make Voice Priority ambiguous); images can repeat.")}
${note("Saved with the zone (a flag on its Region), so it survives reloads and every GM sees the same scenes.")}
</div></div>

${h2(3, "What players see")}
<div class="row">
<div class="col">${cap("A · Stage over the whole map")}${playerFull}</div>
<div class="col">${cap("B · Letterbox band")}${playerLetter}</div>
</div>
<div class="row">${opt("A", "The stage covers the map area; Foundry's sidebar and chat stay usable. With 'This map' as background the map shows through, dimmed. Feels like a visual novel.", true)}${opt("B", "A cinematic band in the middle, map visible above and below. Characters are cut off at the band and it looks small on laptops.")}</div>
${note("Who sees it: players with a token inside the zone (the same rule as the roleplay lock), checked live — a player who walks in while it runs sees it, one who leaves stops seeing it. The GM always sees it. A player who reloads sees the current scene.")}

${h2(4, "Live controls (GM only)")}
<div class="row">
<div class="col">${cap("GM view while live: Voice priority on, Innkeeper speaking")}${gmLive}</div>
<div class="col" style="max-width:520px">
${push("One bar at the bottom: ◀ / scene list / ▶, Skip (ends the transition and entrances at once), Voice priority, Hide (players see the map again, the scene is kept) and Stop. Nothing advances on its own.")}
${opt("Voice priority", "Characters go grey; click one to light it (with a soft gold glow), click another to move the light, click it again to turn it off. Images and props never go grey. Everyone sees the same.")}
${note("Transitions: Fade, Crossfade or Slide with a duration, set for the zone; a scene can override its own. Character entrances: from the left, bottom, right or none, with a stagger; the player's 'Reduce motion' setting (My settings) turns all of it into a simple fade.")}
</div></div>

${h2(5, "Extras")}
<div class="row">
${opt("In this version", "<b>Hide / show one character live</b> (right-click it on the stage) · <b>the speaker's glow</b> (part of Voice priority). Both are small and useful from day one.", true)}
${opt("Later", "<b>Dialogue box</b> with speaker and a line of text · <b>expressions</b> (switch a character's picture live; Looks already holds alternate pictures) · <b>ambience / sound cues</b> (the playlist tools can do this today) · <b>layout presets</b>.")}
</div>
</div></body></html>`;

writeFileSync(`${root}design/review/103-roleplay-stage.html`, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
await page.goto(pathToFileURL(`${root}design/review/103-roleplay-stage.html`).href);
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}design/review/103-roleplay-stage.png`, fullPage: true });
await browser.close();
console.log("board 103 written");
