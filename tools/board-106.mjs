// Board 106 (owner 2026-12-02: "the board is very bad", aiming for a medieval quest board): board journals redone as
// a wooden notice board — planks, frame, a carved sign, parchment notices, posters with wax seals, nailed pictures.
// Drawn with CSS only (no image assets) and Foundry's own fonts. → design/review/106-quest-board.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const MAN = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/mystery-man.svg").href;
const FONT = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/fonts/").href;
const h2 = (n, t) => `<div class="h2"><i>${n}</i>${t}</div>`;
const cap = (t) => `<div class="cap2 gold">${t}</div>`;
const note = (t) => `<div class="note">${t}</div>`;
const push = (t) => `<div class="fix"><b class="gold">Decision:</b> ${t}</div>`;
const opt = (l, t, rec) => `<div class="opt${rec ? " rec" : ""}"><b>${l}</b>${rec ? '<span class="r">Recommended</span>' : ""}<div>${t}</div></div>`;

// Torn edge: a jagged polygon all round.
const torn = (() => {
  const pts = [];
  const step = (a, b, n, f) => { for (let i = 0; i <= n; i++) pts.push(f(a + ((b - a) * i) / n, i)); };
  const j = (i) => [1.2, 0, 1.8, 0.4, 1, 2.2, 0.2, 1.5][i % 8];
  step(0, 100, 14, (v, i) => `${v}% ${j(i)}%`);
  step(0, 100, 18, (v, i) => `${100 - j(i + 3)}% ${v}%`);
  step(100, 0, 14, (v, i) => `${v}% ${100 - j(i + 5)}%`);
  step(100, 0, 18, (v, i) => `${j(i + 1)}% ${v}%`);
  return `polygon(${pts.join(",")})`;
})();

const css = `
@font-face { font-family: "Modesto Condensed"; src: url("${FONT}modesto-condensed/modesto-condensed.woff2"); }
@font-face { font-family: "Amiri"; src: url("${FONT}amiri/amiri-regular.woff2"); }
@font-face { font-family: "Amiri"; font-style: italic; src: url("${FONT}amiri/amiri-italic.woff2"); }
@font-face { font-family: "Amiri"; font-weight: 700; src: url("${FONT}amiri/amiri-bold.woff2"); }
body{margin:0;background:#2b2f37}
.wrap{width:1600px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1500px}.note{font-size:12.5px;color:#8b95a8}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:16px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px}
.cap2{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.gold{color:${GOLD}}
.fix{border-left:3px solid ${GOLD};background:#1a1f2b;padding:10px 14px;font-size:14px;line-height:1.55;max-width:470px}
.opt{border:1px solid #2c3652;background:#141a28;padding:10px 12px;font-size:13.5px;line-height:1.5;max-width:470px}.opt b{font:700 15px var(--bxf-font-display);letter-spacing:.05em;margin-right:8px}.opt.rec{border-color:${GOLD}}.opt .r{font-size:11px;color:#1a1406;background:${GOLD};padding:1px 7px;text-transform:uppercase;letter-spacing:.08em}
.btn{border:1px solid #3a4566;padding:4px 10px;font-size:12px;background:#141a28;color:#e6e9f0}
.menu{background:#0d1220;border:1px solid #3a4566;display:flex;flex-direction:column;font-size:12.5px;min-width:210px}.menu span{padding:6px 10px;border-bottom:1px solid #1c2438;display:flex;justify-content:space-between;gap:12px}.menu em{font-style:normal;color:#8b95a8}.menu .g{color:${GOLD};font:600 10.5px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase}
/* ── The board ── */
.wall{padding:40px 26px 26px;background:repeating-linear-gradient(0deg,transparent 0 38px,rgba(0,0,0,.35) 38px 41px),repeating-linear-gradient(90deg,#585d65 0 70px,#4b5058 70px 73px),#4a4e55;}
.qb{position:relative;width:940px;height:600px;
  background:
    repeating-linear-gradient(0deg, rgba(0,0,0,.28) 0 2px, transparent 2px 58px),
    repeating-linear-gradient(90deg, rgba(255,255,255,.03) 0 1px, transparent 1px 9px),
    linear-gradient(180deg,#8a4f2a,#7a4322 40%,#8c532c 70%,#6e3b1d);
  box-shadow: inset 0 0 0 14px #4a2a14, inset 0 0 0 16px #2d190b, inset 0 0 60px rgba(0,0,0,.55), 0 12px 30px rgba(0,0,0,.6);}
.qb.dark{background:repeating-linear-gradient(0deg, rgba(0,0,0,.35) 0 2px, transparent 2px 58px),linear-gradient(180deg,#4b3424,#3d2a1d 60%,#4a3322);}
.qb::before,.qb::after{content:"";position:absolute;width:70px;height:70px;border:6px solid #3a3a3e;border-right:0;border-bottom:0;left:6px;top:6px;filter:drop-shadow(0 2px 2px #000)}
.qb::after{left:auto;right:6px;transform:scaleX(-1)}
.sign{position:absolute;left:50%;top:-14px;translate:-50% 0;padding:6px 42px;background:linear-gradient(180deg,#9a6438,#7b4a26);box-shadow:inset 0 0 0 2px #4a2a14,0 6px 10px rgba(0,0,0,.5);font:400 38px "Modesto Condensed",serif;letter-spacing:.06em;color:#2a160a;text-shadow:0 1px 0 rgba(255,220,170,.35)}
.nail{position:absolute;width:9px;height:9px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#e6e6e6,#8a8a8a 45%,#3d3d3d);box-shadow:0 1px 2px #000}
.pc{position:absolute;background:linear-gradient(160deg,#f1dfb3,#e2c58c 55%,#d6b475);color:#3a2513;clip-path:${torn};filter:drop-shadow(0 5px 6px rgba(0,0,0,.55));padding:22px 20px;font:400 15px/1.35 "Amiri",serif}
.pc h4{margin:0 0 6px;font:400 30px/1 "Modesto Condensed",serif;letter-spacing:.04em;text-align:center;color:#2a160a}
.pc .k{display:block;text-align:center;font:700 10px var(--bxf-font-sans);letter-spacing:.18em;text-transform:uppercase;color:#7a5530}
.pc .rw{margin-top:8px;font-style:italic;border-top:1px dashed rgba(58,37,19,.4);padding-top:6px}
.pc .sig{display:block;text-align:right;font-style:italic;margin-top:6px}
.poster{position:absolute;background:linear-gradient(180deg,#f3e4bf,#e6cf9a);color:#2a160a;padding:14px 16px 16px;box-shadow:inset 0 0 0 2px #6a4a28,inset 0 0 0 6px #f3e4bf,inset 0 0 0 7px #6a4a28,0 6px 10px rgba(0,0,0,.55);font:400 14px/1.3 "Amiri",serif;text-align:center}
.qb .poster h4{color:#2a160a;margin:2px 0 8px;font:400 40px/1 "Modesto Condensed",serif;letter-spacing:.05em}
.poster .pic{height:120px;margin:0 auto 8px;width:120px;border:2px solid #4a2a14;background:#d9c08a url("${MAN}") center/80% no-repeat}
.seal{position:absolute;width:44px;height:44px;border-radius:50%;background:radial-gradient(circle at 40% 35%,var(--s1),var(--s2) 70%);box-shadow:0 2px 4px rgba(0,0,0,.5),inset 0 0 0 4px rgba(0,0,0,.15);display:grid;place-items:center;color:rgba(0,0,0,.35);font:700 16px serif}
.stamp{position:absolute;padding:2px 10px;border:3px solid #9b1c1c;color:#9b1c1c;font:400 22px "Modesto Condensed",serif;letter-spacing:.1em;rotate:-14deg;opacity:.85}
.frame{position:absolute;padding:8px;background:linear-gradient(135deg,#5c3a1e,#3e2612);box-shadow:0 6px 10px rgba(0,0,0,.55)}
.frame .img{width:100%;height:100%;background:#cbb38a url("${MAN}") center/70% no-repeat}
.scrap{position:absolute;background:#eadbb6;color:#3a2513;padding:10px 12px;font:italic 400 15px/1.3 "Amiri",serif;box-shadow:0 4px 6px rgba(0,0,0,.5);clip-path:${torn}}
.sel{outline:2px dashed ${GOLD};outline-offset:4px}
.grip{position:absolute;width:12px;height:12px;background:${GOLD};right:-10px;bottom:-10px}
`;
const R = { common: ["#b9b9b9", "#6d6d6d"], uncommon: ["#5fd08a", "#1f6b3a"], rare: ["#6aa6ff", "#22437a"], epic: ["#b58cff", "#4e2a85"], legendary: ["#f0b85a", "#8a5212"] };
const seal = (x, y, r, ch = "✶") => `<span class="seal" style="left:${x}px;top:${y}px;--s1:${R[r][0]};--s2:${R[r][1]}">${ch}</span>`;
const nail = (x, y) => `<i class="nail" style="left:${x}px;top:${y}px"></i>`;

const board = (dark = false, sel = false) => `<div class="wall"><div class="qb${dark ? " dark" : ""}"><div class="sign">Quest Board</div>
<div class="pc" style="left:40px;top:70px;width:230px;rotate:-2deg"><span class="k">Quest</span><h4>My wife is missing</h4>She left for the mill at dawn and never came back. Search the old road north of the village.<div class="rw">Reward: 40 gold · Farmer's Charm</div></div>${nail(150, 74)}
${seal(232, 250, "uncommon")}
<div class="poster${sel ? " sel" : ""}" style="left:310px;top:60px;width:200px;rotate:1.5deg"><h4>Wanted</h4><div class="pic"></div><b>Kreel the Unbroken</b><br>For banditry on the king's road.<div style="margin-top:6px;font:400 22px 'Modesto Condensed',serif">500 gold</div>${sel ? '<i class="grip"></i>' : ""}</div>${nail(406, 64)}
${seal(470, 300, "legendary", "♛")}
<div class="pc" style="left:545px;top:80px;width:210px;rotate:2deg"><span class="k">Quest</span><h4>Rats in the Cellar</h4>The tavern's cellar is overrun. Bring back proof.<div class="rw">Reward: free room, 10 gold</div></div>${nail(648, 84)}
<span class="stamp" style="left:610px;top:200px">Accepted</span>
<div class="frame" style="left:780px;top:70px;width:120px;height:150px;rotate:-3deg"><div class="img"></div></div>${nail(836, 74)}
<div class="scrap" style="left:560px;top:300px;width:190px;rotate:-4deg">Meet me behind the chapel at midnight. Come alone.<span class="sig">— a friend</span></div>${nail(652, 302)}
<div class="pc" style="left:80px;top:330px;width:240px;rotate:1deg;opacity:.55"><span class="k">Quest · hidden from players</span><h4>The Ash Dragon</h4>Only you see this one until you show it.</div>
<div class="frame" style="left:790px;top:330px;width:110px;height:110px;rotate:4deg"><div class="img"></div></div>${nail(842, 334)}
</div></div>`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>106</b>Medieval quest board</div>
<div class="lead">Board journals redone as a real notice board: wooden planks in a frame with a carved sign, quests as parchment notices with a wax seal in their rarity colour (no more pink frames), posters for Wanted and Bounty, pictures framed and nailed, small scraps for notes. Everything can be resized. Drawn with CSS and Foundry's own fonts, so nothing to install.</div>

${h2(1, "The board")}
<div class="row">
<div class="col">${cap("A · Wooden planks in a frame, carved sign (on a stone wall)")}${board(false, true)}</div>
<div class="col" style="max-width:470px">
${opt("A", "Warm planks, a dark frame with iron corners, the title carved on a sign at the top (you type it). The stone wall round it is optional.", true)}
${opt("B · Dark wood", "The same board in dark oak, for grim places (thieves' guild, dungeon outpost).")}
${push("Board settings → Look: Planks, Dark wood, Cork, Slate or your own picture; Wall: none / stone; Sign: the title text, or no sign. Pins: iron nails (new default), round pins, tape or none.")}
${note("The faded notice is one you hid from players (as today, GM only).")}
</div></div>

${h2(2, "What you pin, and how it looks")}
<div class="row">
<div class="col" style="max-width:470px">
${opt("Quest", "Parchment notice with torn edges: 'Quest' kicker, the title in carved letters, the first lines of its goal, the reward line, and a wax seal in its rarity colour. An 'Accepted' stamp when the party took it; 'Done' when finished.", true)}
${opt("Poster", "For Wanted / Bounty / Call to arms: framed paper, big title, a picture box (drop any picture or actor), a line of text and a price. You write the words.", true)}
${opt("Picture", "Framed and nailed. Drag its corner to resize; right-click → Frame: wood / none, Fit: cover / whole picture. Fixes pictures that broke or were cropped.", true)}
${opt("Note", "A small torn scrap in handwriting-style italics.", true)}
</div>
<div class="col">${cap("Right-click a thing (GM / editors)")}<div class="menu"><span class="g">Look</span><span>Parchment <em>✓</em></span><span>Poster</span><span>Scrap</span><span class="g">Seal</span><span>Rarity colour <em>✓</em></span><span>None</span><span class="g">Arrange</span><span>Bring to front</span><span>Send to back</span><span>Edit text…</span><span>Hide from players</span><span>Remove</span></div></div>
<div class="col" style="max-width:420px">
${push("Every thing gets a size: drag the gold corner when it is selected (like turning, which stays on the top corner). Text wraps to the new width; pictures scale. A quest notice reads from the quest itself, so changing the quest updates the notice.")}
${note("Players still click a thing to open it, and Take works as before.")}
</div></div>
</div></body></html>`;

writeFileSync(`${root}design/review/106-quest-board.html`, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
await page.goto(pathToFileURL(`${root}design/review/106-quest-board.html`).href);
await page.waitForTimeout(1200);
await page.screenshot({ path: `${root}design/review/106-quest-board.png`, fullPage: true });
await browser.close();
console.log("board 106 written");
