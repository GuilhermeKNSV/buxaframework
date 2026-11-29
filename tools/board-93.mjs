// Board 93 (owner 2026-11-29): teleport zones for stairs and doors ("zone" asks, "button" floats over the token),
// set against what Foundry V14 already ships (scene Levels, Region behaviours "Teleport Token" and "Change Level").
// → design/review/93-teleport-zones.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";

const seg = (opts, on) => `<span class="seg">${opts.map((o, i) => `<span${i === on ? ' class="on"' : ""}>${o}</span>`).join("")}</span>`;
const fr = (l, v) => `<div class="fr"><span class="lbl">${l}</span>${v}</div>`;
const box = (v) => `<span class="in">${v}</span>`;

// A map: ground floor left, the hidden tower top right behind a wall; two zones linked.
const map = (mode) => `<div class="map">
  <div class="room r1"><span class="rn">Ground floor</span></div>
  <div class="wall"></div>
  <div class="room r2"><span class="rn">Tower top (hidden from players)</span></div>
  <div class="zone z1"><b>Stairs up</b></div>
  <div class="zone z2"><b>Stairs down</b></div>
  <svg class="lnk" viewBox="0 0 640 300"><path d="M150 205 C 300 60, 380 60, 505 120" fill="none" stroke="${GOLD}" stroke-width="2" stroke-dasharray="6 5"/></svg>
  <div class="tok"></div>
  ${mode === "ask" ? `<div class="ask"><b>Climb the stairs?</b><span>to Stairs down</span><div class="ab"><span class="go">Go</span><span>Stay</span></div></div>` : ""}
  ${mode === "button" ? `<div class="fbtn">▲ Climb</div>` : ""}
  ${mode === "menu" ? `<div class="rmenu"><div class="mh">Stairs up</div><div class="mi on">Link to another zone…</div><div class="mi">Configure</div><div class="mi">Turn off</div><div class="mi dim">Delete zone</div></div>` : ""}
</div>`;

const cfg = `<div class="pan"><div class="cap">Teleport zone · Stairs up</div>
${fr("Name", box("Stairs up"))}
${fr("Goes to", box("Stairs down ▾"))}
${fr("Way", seg(["Both ways", "One way"], 0))}
${fr("Type", seg(["Ask when entering", "Button over the token"], 0))}
${fr("Text", box("Climb the stairs?"))}
${fr("Button", box("▲ Climb"))}
${fr("Who", seg(["Everyone", "Players only", "GM only"], 0))}
${fr("Arrive", seg(["Same spot in the zone", "Centre", "Random"], 0))}
${fr("Camera", seg(["Follow (fade)", "Cut"], 0))}
<div class="note">Text is used by "Ask"; Button by "Button over the token". Leaving and stepping back in asks again (or shows the button again).</div></div>`;

const opt = (tag, title, good, bad, rec) => `<div class="op${rec ? " rec" : ""}"><div class="ot"><b>${tag}</b>${title}${rec ? '<span class="pill">Recommended</span>' : ""}</div>
<ul class="g">${good.map((x) => `<li>${x}</li>`).join("")}</ul><ul class="b">${bad.map((x) => `<li>${x}</li>`).join("")}</ul></div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1600px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1500px}.note{font-size:12.5px;color:#8b95a8}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:14px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px}
.cap2{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.gold{color:${GOLD}}
.fact{border-left:3px solid ${GOLD};background:#1a1f2b;padding:10px 14px;font-size:14px;line-height:1.55;max-width:1500px}
.ops{display:flex;gap:16px}.op{width:500px;background:#0a0d14;border:1px solid #1c2438;padding:12px 14px}.op.rec{border-color:${GOLD}}
.ot{font:700 16px var(--bxf-font-sans);display:flex;align-items:center;gap:10px}.ot b{background:#2c3652;padding:2px 8px}.op.rec .ot b{background:${GOLD};color:#1a1406}
.pill{margin-left:auto;font:700 10.5px var(--bxf-font-sans);letter-spacing:.08em;text-transform:uppercase;color:${GOLD}}
ul{margin:8px 0 0;padding-left:18px;font-size:13px;line-height:1.5}ul.g li::marker{content:"+  ";color:#6fcf8a}ul.b li::marker{content:"−  ";color:#e07a6a}ul.b{color:#aab2c3}
.map{position:relative;width:640px;height:300px;background:#20301f;border:1px solid #3a4566;overflow:hidden}
.room{position:absolute;top:20px;bottom:20px;background:#3b3a33;border:2px solid #57534a}.r1{left:20px;width:300px}.r2{left:360px;right:20px;background:#2f2e29}
.rn{position:absolute;left:8px;top:6px;font-size:11px;color:#c9c2ad}
.wall{position:absolute;left:330px;top:0;bottom:0;width:20px;background:#111}
.zone{position:absolute;width:70px;height:54px;border:2px solid ${GOLD};background:rgba(217,178,90,.14);display:flex;align-items:flex-end;justify-content:center;padding-bottom:3px}.zone b{font-size:10.5px;color:#f3e2b8}
.z1{left:115px;top:180px}.z2{left:470px;top:95px}
.lnk{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.tok{position:absolute;left:130px;top:186px;width:40px;height:40px;border-radius:50%;background:#7a8fb8;border:3px solid #e6e9f0}
.ask{position:absolute;left:60px;top:84px;width:190px;background:#0d1220;border:1px solid ${GOLD};padding:8px 10px;display:flex;flex-direction:column;gap:3px}.ask span{font-size:11.5px;color:#8b95a8}
.ab{display:flex;gap:6px;margin-top:5px}.ab span{border:1px solid #3a4566;padding:3px 12px;font:600 12px var(--bxf-font-sans);color:#e6e9f0}.ab .go{background:${GOLD};color:#1a1406;border-color:${GOLD}}
.fbtn{position:absolute;left:112px;top:146px;background:#0d1220;border:1px solid ${GOLD};padding:4px 10px;font:700 12.5px var(--bxf-font-sans);color:${GOLD}}
.rmenu{position:absolute;left:195px;top:150px;width:190px;background:#0d1220;border:1px solid #3a4566;padding:4px}.mh{font:700 12px var(--bxf-font-sans);padding:4px 6px 6px;border-bottom:1px solid #1c2438}.mi{padding:5px 6px;font-size:12.5px}.mi.on{background:#1a2238}.mi.dim{color:#e07a6a}
.pan{width:430px;background:#0a0d14;border:1px solid #1c2438;padding:12px;display:flex;flex-direction:column;gap:9px}.cap{font:700 14px var(--bxf-font-sans)}
.fr{display:flex;align-items:center;gap:10px}.lbl{font-size:12px;color:#8b95a8;width:70px;flex:none}
.in{border:1px solid #3a4566;padding:3px 8px;font-size:12.5px;flex:1}
.seg{display:inline-flex;border:1px solid #2c3652;flex-wrap:wrap}.seg span{padding:4px 9px;font:600 11.5px var(--bxf-font-sans);color:#c9d1e0}.seg .on{background:${GOLD};color:#1a1406}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>93</b>Teleport zones · stairs and hidden floors</div>
<div class="lead">Zones on the map that move a token to a linked zone: "Ask when entering" pops a yes/no with your text, "Button over the token" shows a button while the token stands in it. Link two zones by right-clicking one. Every time a token walks back in, it works again.</div>
<div class="fact"><b class="gold">Before we build: Foundry V14 changed this.</b> V14 scenes have real <b>Levels</b> (each floor with its own background and elevation) and Foundry already has map areas called <b>Regions</b> with a built-in "Teleport Token" (with a yes/no prompt and custom text) and "Change Level". So "Foundry cannot do floors" is no longer true. I checked this in the V14 source on your PC. Buxa should add what Foundry lacks (easy linking, names, the button type, a clean panel) on top of Regions, not invent a second kind of zone.</div>
<div class="h2"><i>1</i>How to build it</div>
<div class="ops">
${opt("A", "Buxa zones built on Foundry Regions", ["Works with your hidden-area maps AND V14 floors (a zone can lead to another Level)", "Right-click link, names, Ask or Button, one Buxa panel", "Regions already know who walks in and out: less code, fewer bugs", "Zones show in Foundry's Regions list too"], ["Zones are drawn with Foundry's region tool (rectangle, circle, polygon), then Buxa takes over"], true)}
${opt("B", "Only Foundry's own Teleport Token", ["Nothing to build: works today", "Has the yes/no prompt and custom text"], ["No button type", "Linking is done in Foundry's region settings (fiddly)", "Not Buxa-looking"])}
${opt("C", "Buxa-only tiles (what you described)", ["Fully ours"], ["Rebuilds what Regions already do", "Tiles are pictures, not areas: odd shapes are hard", "Does not work with V14 Levels"])}
</div>
<div class="h2"><i>2</i>On the map (option A)</div>
<div class="row">
<div class="col"><div class="cap2 gold">Right-click a zone → link it</div>${map("menu")}</div>
<div class="col"><div class="cap2 gold">Type "Ask when entering"</div>${map("ask")}</div>
<div class="col"><div class="cap2 gold">Type "Button over the token"</div>${map("button")}</div>
</div>
<div class="h2"><i>3</i>Setting up a zone</div>
<div class="row">${cfg}<div class="col" style="max-width:560px"><div class="cap2">GM drawer · Scene tab</div><div class="note" style="font-size:14px">"Teleport zones" lists the scene's zones by name, with the zone each one goes to. Click one to configure it; "+ New zone" starts Foundry's region drawing and turns the result into a Buxa zone. Players never see the zones, only the prompt or the button.</div></div></div>
</div></body></html>`;

const file = `${root}design/review/93-teleport-zones.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}design/review/93-teleport-zones.png`, fullPage: true });
await browser.close();
console.log("board 93 written");
