// Boards 96–98 (owner 2026-11-29): the Journal (types, layout, journals as items), Map & Tournament journals, and the
// Zones tool with Shop zones and the Economy. → design/review/96-journal.png, 97-map-tournament.png, 98-zones-shop.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const IMG = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/mystery-man.svg").href;
const MAP = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/ui/backgrounds/setup.webp").href;

const seg = (opts, on) => `<span class="seg">${opts.map((o, i) => `<span${i === on ? ' class="on"' : ""}>${o}</span>`).join("")}</span>`;
const chip = (t, c = GOLD) => `<span class="chip" style="--c:${c}">${t}</span>`;
const head = (n, title, lead) => `<div class="tag"><b>${n}</b>${title}</div><div class="lead">${lead}</div>`;
const h2 = (n, t) => `<div class="h2"><i>${n}</i>${t}</div>`;
const cap = (t, gold = true) => `<div class="cap2${gold ? " gold" : ""}">${t}</div>`;
const note = (t) => `<div class="note">${t}</div>`;
const push = (t) => `<div class="fix"><b class="gold">My pushback:</b> ${t}</div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1600px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1500px}.note{font-size:12.5px;color:#8b95a8}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:14px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px}
.cap2{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.gold{color:${GOLD}}.dim{color:#8b95a8}
.fix{border-left:3px solid ${GOLD};background:#1a1f2b;padding:10px 14px;font-size:14px;line-height:1.55;max-width:760px}
.win{display:flex;background:#0a0d14;border:1px solid #1c2438}.side{width:230px;border-right:1px solid #1c2438;padding:10px 0;flex:none;font-size:13px}
.side .q{margin:0 10px 8px;border:1px solid #2c3652;padding:5px 8px;color:#8b95a8}.side .f{padding:5px 12px;color:#8b95a8;font-size:11px;letter-spacing:.1em;text-transform:uppercase}
.side .p{padding:5px 12px 5px 22px;display:flex;gap:8px;align-items:center}.side .p.on{background:#141b2d;box-shadow:inset 3px 0 ${GOLD}}.side .p em{font-style:normal;font-size:10px;border:1px solid #2c3652;padding:0 4px;color:#8b95a8;margin-left:auto}
.main{width:560px;padding:16px 20px;display:flex;flex-direction:column;gap:10px}.main h3{margin:0;font:700 24px var(--bxf-font-display);letter-spacing:.05em}
.main p{margin:0;font-size:14px;line-height:1.6;color:#c9d1e0}.lnk{color:${GOLD};border-bottom:1px dashed ${GOLD}}.secret{background:#2a1f2b;border-left:3px solid #c8a0ff;padding:6px 10px;font-size:13px;color:#d8c8f0}
.tools{display:flex;gap:4px;border-bottom:1px solid #1c2438;padding-bottom:8px}.tools span{border:1px solid #2c3652;padding:3px 8px;font-size:12px}
.right{width:220px;border-left:1px solid #1c2438;padding:12px;display:flex;flex-direction:column;gap:6px;font-size:12.5px}.right .r{border:1px solid #1c2438;padding:5px 8px}
.pan{background:#0d1220;border:1px solid #1c2438;padding:12px;display:flex;flex-direction:column;gap:9px}.cap{font:700 14px var(--bxf-font-sans)}
.seg{display:inline-flex;border:1px solid #2c3652;align-self:flex-start}.seg span{padding:4px 10px;font:600 12px var(--bxf-font-sans);color:#c9d1e0}.seg .on{background:${GOLD};color:#1a1406}
.chip{display:inline-flex;align-items:center;border:1px solid var(--c);background:color-mix(in srgb,var(--c) 16%,#0d1220);padding:2px 8px;font-size:12px;font-weight:600;white-space:nowrap}
.types{display:grid;grid-template-columns:repeat(4,150px);gap:8px}.type{border:1px solid #2c3652;padding:10px;display:flex;flex-direction:column;gap:4px}.type b{font-size:14px}.type span{font-size:12px;color:#8b95a8;line-height:1.4}.type.on{border-color:${GOLD}}
.gal{display:grid;grid-template-columns:repeat(3,150px);gap:8px}.gal div{height:110px;background:#1a2030 url(${IMG}) center/60% no-repeat;border:1px solid #2c3652;position:relative}.gal div span{position:absolute;left:0;right:0;bottom:0;padding:3px 6px;background:#0a0d14cc;font-size:11.5px}.gal .hid{opacity:.4;border-style:dashed}
.item{display:flex;gap:10px;align-items:center;border:1px solid #2c3652;padding:8px}.item img{width:44px;height:44px;background:#222}.item div{display:flex;flex-direction:column}.item span{font-size:12px;color:#8b95a8}
.map{position:relative;width:640px;height:400px;background:url(${MAP}) center/cover;border:1px solid #1c2438;overflow:hidden}
.fog{position:absolute;background:#05070c;opacity:.92}.fog.gm{opacity:.55;background:repeating-linear-gradient(45deg,#05070c,#05070c 8px,#0d1220 8px,#0d1220 16px)}
.pin{position:absolute;display:flex;flex-direction:column;align-items:center;gap:2px;font:700 12px var(--bxf-font-sans);text-shadow:0 1px 3px #000}.pin i{font-style:normal;width:22px;height:22px;display:grid;place-items:center;background:${GOLD};color:#1a1406;transform:rotate(45deg)}.pin i b{transform:rotate(-45deg)}.pin.hid i{background:#3a4566;color:#c9d1e0;outline:1px dashed #c9d1e0}
.party{position:absolute;width:34px;height:34px;border-radius:50%;border:2px solid #5fd08a;background:#0d1220 url(${IMG}) center/80% no-repeat;box-shadow:0 0 12px #5fd08a}
.ink{position:absolute;font:italic 600 15px var(--bxf-font-sans);color:#f2e6c8;text-shadow:0 1px 3px #000}
.mtools{position:absolute;left:8px;top:8px;display:flex;flex-direction:column;gap:3px}.mtools span{width:30px;height:30px;display:grid;place-items:center;background:#0a0d14e0;border:1px solid #2c3652;font-size:13px}.mtools .on{border-color:${GOLD};color:${GOLD}}
.pop{position:absolute;background:#0d1220;border:1px solid ${GOLD};padding:8px 10px;font-size:12.5px;width:200px;box-shadow:0 8px 24px #0009}
.br{position:relative;width:760px;height:420px;background:#0a0d14;border:1px solid #1c2438}
.m{position:absolute;width:150px;display:flex;flex-direction:column;gap:2px}.m .a{display:flex;align-items:center;gap:6px;height:28px;background:#141b2d;border:1px solid #2c3652;padding:0 6px;font-size:12.5px}.m .a img{width:20px;height:20px;background:#333}.m .a.w{border-color:${GOLD};color:${GOLD}}.m .a.l{opacity:.45;text-decoration:line-through}.m .a.q{color:#8b95a8;font-style:italic}.m .a.q img{opacity:.2}
.ln{position:absolute;border:1px solid #3a4566;border-left:0}.ln.w{border-color:${GOLD}}
.champ{position:absolute;right:16px;top:150px;width:150px;display:flex;flex-direction:column;align-items:center;gap:6px;border:1px solid ${GOLD};padding:12px;background:linear-gradient(160deg,#3a3014,#0d1220);box-shadow:0 0 22px #d9b25a55}.champ img{width:64px;height:64px;background:#333}.champ b{font:700 16px var(--bxf-font-display);letter-spacing:.08em;color:${GOLD}}
.scene{position:relative;width:700px;height:400px;background:url(${MAP}) center/cover;border:1px solid #1c2438;overflow:hidden}
.zone{position:absolute;border:2px solid var(--z);background:color-mix(in srgb,var(--z) 18%,transparent)}.zone em{position:absolute;left:6px;top:4px;font-style:normal;font:700 11px var(--bxf-font-sans);letter-spacing:.08em;text-transform:uppercase;background:#0a0d14cc;padding:2px 6px;color:var(--z)}
.ctl{position:absolute;left:8px;top:8px;display:flex;flex-direction:column;gap:3px}.ctl span{width:34px;height:34px;display:grid;place-items:center;background:#0a0d14e0;border:1px solid #2c3652;font-size:12px}.ctl .on{border-color:${GOLD};color:${GOLD}}
.zbar{position:absolute;left:50px;top:8px;display:flex;gap:4px}.zbar span{background:#0a0d14e0;border:1px solid #2c3652;padding:4px 9px;font-size:12px}.zbar .on{border-color:${GOLD};color:${GOLD}}
.gi{position:absolute;width:40px;height:40px;background:#222 url(${IMG}) center/80% no-repeat;border:1px solid #f2ca43}
.price{position:absolute;font:700 11px var(--bxf-font-sans);background:#0a0d14;border:1px solid #f2ca43;color:#f2ca43;padding:1px 5px}
.tip{position:absolute;width:210px;background:#0d1220;border:1px solid #5aa0ff;padding:8px 10px;font-size:12px;display:flex;flex-direction:column;gap:4px;box-shadow:0 8px 24px #0009}.tip b{color:#5aa0ff;font-size:14px}
.menu{position:absolute;background:#0d1220;border:1px solid #3a4566;display:flex;flex-direction:column;font-size:12.5px;min-width:150px}.menu span{padding:5px 10px;border-bottom:1px solid #1c2438}.menu .g{color:${GOLD}}
.fr{display:flex;align-items:center;gap:8px;font-size:13px}.lbl{width:90px;font-size:12px;color:#8b95a8}.in{border:1px solid #3a4566;padding:4px 8px;font-size:12.5px}
.ladder{display:flex;flex-direction:column;gap:4px}.ladder .s{display:flex;align-items:center;gap:8px;border:1px solid #1c2438;background:#0d1220;padding:6px 8px;font-size:13px}.ladder img{width:26px;height:26px;background:#333}
.black{display:flex;align-items:center;justify-content:center;width:260px;height:150px;background:#000;border:1px solid #1c2438;color:#c9d1e0;font-size:13px;text-align:center}
.whisper{border-left:3px solid #e07a7a;background:#1a1f2b;padding:8px 10px;font-size:12.5px;width:300px}
`;

function board(n, title, lead, body, file) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">${head(n, title, lead)}${body}</div></body></html>`;
  writeFileSync(`${root}design/review/${file}.html`, html);
  return file;
}

// ── 96 · Journal ──────────────────────────────────────────────────────────────────────────────
const side = `<div class="side"><div class="q">Search everything… Ctrl K</div>
<div class="f">The Shattered Coast</div><div class="p">Port Varren <em>Writing</em></div><div class="p on">The Salt Guild <em>Writing</em></div><div class="p">Faces of Varren <em>Image</em></div><div class="p">Coast Map <em>Map</em></div>
<div class="f">Events</div><div class="p">The Iron Cup <em>Tournament</em></div><div class="f">GM only</div><div class="p dim">Who is the Masked One</div></div>`;
const writing = `<div class="main"><div class="tools"><span><b>B</b></span><span><i>I</i></span><span>H1</span><span>H2</span><span>• List</span><span>❝</span><span>▣ Image</span><span>[[ Link</span><span>👁 Secret</span></div>
<h3>THE SALT GUILD</h3><p>The guild runs every pier in <span class="lnk">Port Varren</span>. Its master, <span class="lnk">Odda Kreel</span>, answers only to the <span class="lnk">Iron Cup</span> champion.</p>
<div class="secret">GM only — Odda is the Masked One. Reveal block when the players find the ledger.</div>
<p>Members wear a white knot. Their warehouse sits on the <span class="lnk">Coast Map</span> as a landmark.</p></div>`;
const right = `<div class="right">${cap("Links here", false)}<div class="r">Port Varren</div><div class="r">Coast Map · landmark</div>${cap("Shown to", false)}<div class="r">Everyone · 1 secret block</div></div>`;
const types = `<div class="types">
<div class="type on"><b>Writing</b><span>Lore, NPCs, quests. Headings, images, [[links]], secret blocks.</span></div>
<div class="type"><b>Image</b><span>A gallery. Each picture can be hidden and revealed.</span></div>
<div class="type"><b>Tournament</b><span>Pick actors, build the bracket, choose winners.</span></div>
<div class="type"><b>Map</b><span>A picture with landmarks, notes, fog and the party marker.</span></div></div>`;
const gallery = `<div class="gal"><div><span>Odda Kreel</span></div><div><span>Harbour at dusk</span></div><div class="hid"><span>Hidden · the Masked One</span></div></div>`;
const asItem = `<div class="pan" style="width:420px"><div class="cap">Make it an item</div>
<div class="item"><img src="${IMG}"><div><b>Guild Ledger</b><span>Uncommon · opens “The Salt Guild”</span></div></div>
<div class="fr"><span class="lbl">Item picture</span><span class="in">▢ Browse</span></div>
${note("A normal item: inventory, drag, drop, give, loot. Double-click opens its journal. Writing, Image and Map journals can be items. This replaces the item's “Roleplay picture”: an Image journal with one picture does the same and more.")}</div>`;

board("96", "Journal · a campaign codex", "One Buxa window for every journal: a tree on the left (folders, like Obsidian's vault), the page in the middle, links on the right. Four journal types, each with its own page.",
  `${h2(1, "The window (Writing page shown)")}<div class="row"><div class="col">${cap("A · One codex window (recommended)")}<div class="win">${side}${writing}${right}</div>
${note("[[Port Varren]] links to another journal; the right column lists what links here (Obsidian's backlinks). Secret blocks: GM only until revealed. Players see only journals and blocks they may see.")}</div>
<div class="col">${cap("B · Foundry's way: one window per journal")}<div class="pan" style="width:360px">${note("Each journal opens its own window, the sidebar lists them. Familiar, but no tree, no search across all, and big campaigns become a pile of windows.")}</div></div></div>
${h2(2, "New journal: pick a type")}${types}
${h2(3, "Image journal · journal as an item")}<div class="row"><div class="col">${cap("Image journal")}${gallery}${note("Click a picture: full screen, arrows go through the set. Drag to reorder. “Show to the table” as today.")}</div><div class="col">${cap("Journal as an item")}${asItem}</div></div>`, "96-journal");

// ── 97 · Map & Tournament ─────────────────────────────────────────────────────────────────────
const mapGm = `<div class="map"><div class="fog gm" style="left:420px;top:0;width:220px;height:400px"></div><div class="fog gm" style="left:0;top:300px;width:420px;height:100px"></div>
<div class="mtools"><span>✋</span><span class="on">◆</span><span>T</span><span>▧</span><span>◉</span></div>
<div class="pin" style="left:150px;top:110px"><i><b>1</b></i>Port Varren</div><div class="pin" style="left:300px;top:200px"><i><b>2</b></i>Salt Guild</div><div class="pin hid" style="left:500px;top:120px"><i><b>?</b></i>Black Spire</div>
<div class="party" style="left:110px;top:160px"></div><div class="ink" style="left:250px;top:60px">Storm season — ships stay in port</div>
<div class="pop" style="left:322px;top:226px"><b>Salt Guild</b><br><span class="dim">Opens “The Salt Guild” · visible</span><br>Hide · Move · Remove</div></div>`;
const mapPlayer = `<div class="map" style="width:420px;height:262px;background-size:640px 400px;background-position:0 0"><div class="fog" style="left:276px;top:0;width:150px;height:262px"></div><div class="fog" style="left:0;top:197px;width:276px;height:70px"></div>
<div class="pin" style="left:98px;top:72px"><i><b>1</b></i>Port Varren</div><div class="pin" style="left:197px;top:131px"><i><b>2</b></i>Salt Guild</div><div class="party" style="left:70px;top:110px;width:24px;height:24px"></div><div class="ink" style="left:160px;top:38px;font-size:12px">Storm season — ships stay in port</div></div>`;
const m = (x, y, a, b) => `<div class="m" style="left:${x}px;top:${y}px">${a}${b}</div>`;
const p = (n, cls = "") => `<div class="a ${cls}"><img src="${IMG}">${n}</div>`;
const ln = (x, y, w, h, win = false) => `<div class="ln${win ? " w" : ""}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px"></div>`;
const bracket = `<div class="br">
${m(16, 20, p("Aria Vel", "w"), p("Brakk", "l"))}${m(16, 110, p("Odda Kreel", "w"), p("Sen Tal", "l"))}${m(16, 230, p("Mira", "w"), p("Joss", "l"))}${m(16, 320, p("??? (hidden)", "q"), p("Kael"))}
${ln(166, 49, 40, 90, true)}${ln(166, 259, 40, 90)}
${m(206, 75, p("Aria Vel", "w"), p("Odda Kreel", "l"))}${m(206, 285, p("Mira"), p("winner of 4"))}
${ln(356, 104, 40, 210, true)}
${m(396, 180, p("Aria Vel"), p("—"))}${ln(546, 209, 40, 1, false)}
<div class="champ"><img src="${IMG}"><b>CHAMPION</b><span class="dim">to be decided</span></div></div>`;

board("97", "Map journal · Tournament journal", "The Map journal is a picture you write on, pin landmarks to, hide under fog and track the party on. The Tournament journal builds a bracket from actors and moves winners forward with one click.",
  `${h2(1, "Map journal")}<div class="row"><div class="col">${cap("GM sees everything (fog striped, hidden pin dashed)")}${mapGm}
${note("Tools: ✋ move · ◆ landmark (links a Writing journal; click opens it) · T text on the map · ▧ fog brush (paint to hide, Shift to reveal) · ◉ party marker (GM moves it).")}</div>
<div class="col">${cap("Players see only what is revealed")}${mapPlayer}${note("Fog is solid black. Hidden landmarks and notes are not there at all. The party marker shows to everyone.")}</div></div>
${h2(2, "Tournament journal")}<div class="row"><div class="col">${cap("The bracket (GM)")}${bracket}</div>
<div class="col" style="width:420px"><div class="pan"><div class="cap">How it is run</div>
${note("1. Drop actors (or pick from a list); size 4, 8, 16, 32, or any (byes added).<br>2. Shuffle or drag them into slots.<br>3. Click a name to make it the winner: it moves to the next round, the other greys out.<br>4. Right-click a name or a match: hide / reveal. Hidden reads “???” for players.<br>5. The last winner lands in the Champion card with a gold flare, shown to everyone.")}
</div>${push("Your bracket picture did not come through with this message. This is a standard left-to-right bracket; send the picture again and I will match it before building.")}</div></div>`, "97-map-tournament");

// ── 98 · Zones & Shop ─────────────────────────────────────────────────────────────────────────
const scene = `<div class="scene"><div class="ctl"><span>☗</span><span>▭</span><span class="on">Z</span><span>✎</span></div>
<div class="zbar"><span class="on">▭ Draw</span><span>⬠ Polygon</span><span>Roleplay</span><span>Forbidden</span><span>Shop</span><span>Teleport</span></div>
<div class="zone" style="--z:#5fd08a;left:60px;top:70px;width:230px;height:170px"><em>Roleplay · Market Square</em></div>
<div class="zone" style="--z:#e07a7a;left:420px;top:60px;width:240px;height:140px"><em>Forbidden · Boss Arena</em></div>
<div class="zone" style="--z:#f2ca43;left:110px;top:270px;width:250px;height:110px"><em>Shop · Kreel's Wares</em></div>
<div class="zone" style="--z:#7cc8ff;left:520px;top:280px;width:100px;height:80px"><em>Teleport</em></div>
<div class="pop" style="left:300px;top:150px;width:220px;border-color:#e07a7a"><b>Boss Arena</b> · Forbidden<br><span class="dim">Only teleporters get in. Black screen and back for anyone walking in; the GM is told.</span><br>Rename · Type · Remove</div></div>`;
const shop = `<div class="scene" style="width:520px;height:300px">
<div class="zone" style="--z:#f2ca43;left:20px;top:20px;width:480px;height:260px"><em>Shop · Kreel's Wares</em></div>
<div class="gi" style="left:90px;top:120px"></div><div class="price" style="left:86px;top:164px">12 Gold</div>
<div class="gi" style="left:200px;top:120px"></div><div class="price" style="left:192px;top:164px">3 ◈ tokens</div>
<div class="tip" style="left:250px;top:40px"><b>Moonsteel Dagger</b><span class="dim">Rare · Dagger</span><span>1d6 + DEX · +1 Dexterity</span><span class="gold">12 Gold · right-click to buy</span></div>
<div class="menu" style="left:110px;top:190px"><span class="g">Buy for 12 Gold</span><span>Inspect</span></div></div>`;
const gmMenu = `<div class="pan" style="width:300px"><div class="cap">Shop item (GM right-click)</div>
<div class="fr"><span class="lbl">Price</span><span class="in">12</span>${seg(["Economy", "An item"], 0)}</div>
<div class="fr"><span class="lbl">Currency</span><span class="in">Gold ▾</span></div>
<div class="fr"><span class="lbl">Stock</span>${seg(["One", "Unlimited"], 0)}</div>
${note("“An item”: drop the item it costs (Monster Token, Dragon Scale…). Also here: Remove from shop · Edit item.")}</div>`;
const economy = `<div class="pan" style="width:360px"><div class="cap">Buxa settings → Economy</div><div class="ladder">
<div class="s"><img src="${IMG}"><b>Copper</b><span class="dim" style="margin-left:auto">base</span></div>
<div class="s"><img src="${IMG}"><b>Silver</b><span class="dim" style="margin-left:auto">= 5 Copper</span></div>
<div class="s"><img src="${IMG}"><b>Gold</b><span class="dim" style="margin-left:auto">= 5 Silver</span></div></div>
<span class="in" style="align-self:flex-start">+ drop a coin item</span>
${note("Coins are your own items. Paying 12 Gold with 11 Gold and 6 Silver works: Buxa breaks coins and gives change.")}</div>`;

board("98", "Zones tool · Shop zones · Economy", "A Zones button in the scene's left toolbar shows every zone coloured by type, and draws new ones. Zones are Foundry Regions underneath (walls, levels and imported maps keep working). Teleport zones join the same tool.",
  `${h2(1, "The Zones tool (GM)")}<div class="row"><div class="col">${scene}${note("While the tool is on: every zone with its name and type. Off: zones are invisible and just do their job.")}</div>
<div class="col" style="width:520px"><div class="pan"><div class="cap">What each type does</div>${note(`${chip("Roleplay", "#5fd08a")} inside: walking only. Inventory, item use, skills, hotbar and attack rolls are refused with a short notice.<br>${chip("Forbidden", "#e07a7a")} walking in is stopped: black flash, token back where it was, whisper to the GM. A Buxa teleporter gets in.<br>${chip("Shop", "#f2ca43")} ground items inside are for sale.<br>${chip("Teleport", "#7cc8ff")} today's teleport zones, now drawn here too.`)}</div>
${push("Forbidden: I would stop the move before the token enters (Foundry lets a module refuse a move) instead of letting it walk in and pulling it back. Same black flash and GM warning, but the token never stands inside, and no one sees what is in there.")}
${push("Roleplay: chat, emotes and movement stay; a GM can still do anything inside. A zone can't stop someone typing a dice command in chat.")}</div></div>
${h2(2, "Shop zone")}<div class="row"><div class="col">${cap("Players: hover to inspect, right-click to buy")}${shop}${note("Price tag under each item. Players can't drag a shop item; buying puts it in their inventory and takes the price.")}</div><div class="col">${cap("GM")}${gmMenu}</div><div class="col">${cap("Economy")}${economy}</div></div>`, "98-zones-shop");

const browser = await chromium.launch();
for (const f of ["96-journal", "97-map-tournament", "98-zones-shop"]) {
  const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
  await page.goto(pathToFileURL(`${root}design/review/${f}.html`).href);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${root}design/review/${f}.png`, fullPage: true });
  await page.close();
}
await browser.close();
console.log("boards 96-98 written");
