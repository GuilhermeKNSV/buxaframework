// Board 99 (owner 2026-11-29): the Board (a bulletin board journal), the Quest journal (real player quests with
// objectives, separate from item quests), and Named zones (the place name on entering). → design/review/99-board-quest-named.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const IMG = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/mystery-man.svg").href;
const ART = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/ui/backgrounds/setup.webp").href;
const seg = (opts, on) => `<span class="seg">${opts.map((o, i) => `<span${i === on ? ' class="on"' : ""}>${o}</span>`).join("")}</span>`;
const h2 = (n, t) => `<div class="h2"><i>${n}</i>${t}</div>`;
const cap = (t) => `<div class="cap2 gold">${t}</div>`;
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
.fix{border-left:3px solid ${GOLD};background:#1a1f2b;padding:10px 14px;font-size:14px;line-height:1.55;max-width:600px}
.pan{background:#0d1220;border:1px solid #1c2438;padding:12px;display:flex;flex-direction:column;gap:9px}.cap{font:700 14px var(--bxf-font-sans)}
.seg{display:inline-flex;border:1px solid #2c3652;align-self:flex-start}.seg span{padding:4px 10px;font:600 12px var(--bxf-font-sans);color:#c9d1e0}.seg .on{background:${GOLD};color:#1a1406}
.fr{display:flex;align-items:center;gap:8px;font-size:13px;flex-wrap:wrap}.lbl{width:96px;font-size:12px;color:#8b95a8}.in{border:1px solid #3a4566;padding:4px 8px;font-size:12.5px}
/* the board */
.board{position:relative;width:900px;height:540px;border:10px solid #5a3b22;box-shadow:inset 0 0 40px #0008,0 10px 30px #0009;background-color:#a8763f;background-image:radial-gradient(circle at 20% 30%,#c4925a 0 1.5px,transparent 2.5px),radial-gradient(circle at 70% 60%,#8e6131 0 1.5px,transparent 2.5px);background-size:13px 13px,17px 17px}
.pinned{position:absolute;box-shadow:3px 6px 10px #0007}
.pinned::before{content:"";position:absolute;top:-7px;left:50%;width:14px;height:14px;margin-left:-7px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#ff8a8a,#b3261e);box-shadow:1px 2px 3px #0008;z-index:2}
.paper{background:#f3ead2;color:#2a2218;padding:14px 14px;font:500 13px/1.45 Georgia,serif;width:180px}.paper b{display:block;font:700 15px Georgia,serif;margin-bottom:4px}
.polaroid{background:#f6f3ea;padding:8px 8px 26px;width:170px}.polaroid div{height:120px;background:url(${ART}) center/cover}.polaroid span{position:absolute;bottom:6px;left:0;right:0;text-align:center;font:italic 600 12px Georgia,serif;color:#333}
.sticky{background:#f2d65c;color:#3a2f05;width:130px;height:110px;padding:10px;font:600 13px/1.35 "Comic Sans MS",cursive}
.itemcard{background:#0d1220;border:1px solid #5aa0ff;width:150px;padding:8px;display:flex;gap:8px;align-items:center;color:#e6e9f0;font-size:12px}.itemcard img{width:36px;height:36px;background:#333}.itemcard b{display:block;color:#5aa0ff;font-size:13px}
.poster{width:200px;background:#efe4c4;color:#2a2218;border:3px double #8a5a2b;padding:10px;font:500 12px/1.4 Georgia,serif;text-align:center}.poster h4{margin:2px 0 4px;font:700 17px Georgia,serif;letter-spacing:.06em;text-transform:uppercase;color:#5b1f12}.poster .rw{font-weight:700;color:#5b1f12}
.string{position:absolute;height:2px;background:#c62828;transform-origin:0 50%;box-shadow:0 1px 2px #0006}
.menu{position:absolute;background:#0d1220;border:1px solid #3a4566;display:flex;flex-direction:column;font-size:12.5px;min-width:150px;z-index:5}.menu span{padding:5px 10px;border-bottom:1px solid #1c2438}.menu .g{color:${GOLD}}
.tools{position:absolute;left:-10px;top:-46px;display:flex;gap:4px}.tools span{background:#0d1220;border:1px solid #2c3652;padding:4px 9px;font-size:12px}
/* quest */
.quest{width:470px;background:linear-gradient(160deg,color-mix(in srgb,#5aa0ff 18%,#0d1220),#0d1220 55%);border:1px solid #5aa0ff;padding:16px;display:flex;flex-direction:column;gap:10px;position:relative}
.qh{display:flex;gap:12px}.qh img{width:84px;height:84px;object-fit:cover}.qh b{display:block;font:700 22px var(--bxf-font-display);letter-spacing:.06em;color:#5aa0ff}.qh span{font-size:13px;color:#5aa0ff}
.qd{font-size:13.5px;line-height:1.55;color:#c9d1e0}
.obj{display:flex;align-items:center;gap:10px;border-top:1px solid #1c2438;padding-top:7px;font-size:13.5px}.obj .box{width:14px;height:14px;border:1px solid #8b95a8;flex:none}.obj.done .box{background:#5fd08a;border-color:#5fd08a}.obj.done span:not(.box){color:#8b95a8;text-decoration:line-through}.obj .n{margin-left:auto;font-weight:700}.obj .pm{display:flex;gap:2px}.obj .pm i{font-style:normal;width:22px;height:22px;display:grid;place-items:center;border:1px solid #2c3652;font-size:12px}.obj.q{color:#8b95a8;font-style:italic}
.bar{height:4px;background:#1c2438}.bar div{height:100%;background:#5aa0ff}
.rw2{display:flex;gap:8px;flex-wrap:wrap}.rw2 span{display:flex;align-items:center;gap:6px;border:1px solid #2c3652;padding:4px 8px;font-size:12.5px}.rw2 img{width:22px;height:22px;background:#333}.rw2 .q{color:#8b95a8;font-style:italic}
.accept{align-self:flex-end;background:${GOLD};color:#1a1406;font-weight:700;padding:7px 18px;font-size:13px}
.stamp{position:absolute;right:150px;bottom:14px;border:4px solid #5fd08a;color:#5fd08a;font:800 26px var(--bxf-font-display);letter-spacing:.12em;padding:6px 14px;transform:rotate(-12deg);opacity:.9;box-shadow:0 0 20px #5fd08a55}
.tracker{width:250px;background:#0a0d14e8;border:1px solid #2c3652;padding:8px 10px;display:flex;flex-direction:column;gap:5px;font-size:12.5px}.tracker b{color:#5aa0ff;font-size:13px}
/* named zone */
.screen{position:relative;width:500px;height:280px;background:url(${ART}) center/cover;border:1px solid #1c2438;overflow:hidden}
.nzA{position:absolute;left:0;right:0;top:92px;display:flex;flex-direction:column;align-items:center;gap:4px;text-shadow:0 2px 10px #000}
.nzA b{font:700 34px var(--bxf-font-display);letter-spacing:.18em;color:#f2e6c8}.nzA .ln{width:280px;height:1px;background:linear-gradient(90deg,transparent,#f2e6c8,transparent)}.nzA span{font:italic 14px Georgia,serif;color:#e6d8b0}
.nzB{position:absolute;left:18px;top:18px;padding:8px 16px;background:linear-gradient(90deg,#0a0d14dd,transparent);border-left:3px solid ${GOLD}}.nzB b{display:block;font:700 20px var(--bxf-font-display);letter-spacing:.1em}.nzB span{font-size:12px;color:#c9d1e0}
.nzC{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:space-between}.nzC .bar2{height:46px;background:#000}.nzC .t{position:absolute;left:0;right:0;bottom:8px;text-align:center;font:700 22px var(--bxf-font-display);letter-spacing:.3em;color:#fff}
`;

const board = `<div class="board">
<div class="tools"><span>+ Journal</span><span>+ Picture</span><span>+ Note</span><span>+ Quest</span><span>Drop items / skills</span><span>String</span><span>Board settings</span></div>
<div class="string" style="left:215px;top:120px;width:250px;transform:rotate(18deg)"></div>
<div class="string" style="left:470px;top:200px;width:200px;transform:rotate(-30deg)"></div>
<div class="pinned paper" style="left:40px;top:40px;transform:rotate(-4deg)"><b>The Salt Guild</b>Runs every pier in Port Varren. Master: Odda Kreel. Ask about the white knot.</div>
<div class="pinned polaroid" style="left:420px;top:160px;transform:rotate(5deg)"><div></div><span>Seen at the docks</span></div>
<div class="pinned sticky" style="left:660px;top:50px;transform:rotate(3deg)">Who paid the guard? Ledger page 3 missing!</div>
<div class="pinned poster" style="left:120px;top:250px;transform:rotate(2deg)"><div class="dim" style="color:#5b1f12">WANTED · Rare · Lv 5</div><h4>Goblin trouble</h4>Clear the old mill of goblins.<div class="rw">Reward: 50 Gold · ???</div></div>
<div class="pinned itemcard" style="left:650px;top:330px;transform:rotate(-3deg)"><img src="${IMG}"><div><b>Rusty Key</b>Uncommon · take it</div></div>
<div class="menu" style="left:330px;top:70px"><span class="g">Open</span><span>Take (adds it to your journals)</span></div>
</div>`;

const boardCfg = `<div class="pan" style="width:330px"><div class="cap">Board settings</div>
<div class="fr"><span class="lbl">Who may edit</span>${seg(["GM only", "GM & players"], 0)}</div>
<div class="fr"><span class="lbl">Background</span>${seg(["Cork", "Wood", "Slate", "Picture"], 0)}</div>
<div class="fr"><span class="lbl">Pins</span>${seg(["Red pin", "Tape", "None"], 0)}</div>
<div class="fr"><span class="lbl">Strings</span>${seg(["Red", "Off"], 0)}</div>
<div class="cap" style="margin-top:6px">One pinned thing (right-click, GM)</div>
<div class="fr"><span class="lbl">Players can</span>${seg(["Look", "Take"], 1)}</div>
<div class="fr"><span class="lbl">Turn</span><span class="in">−4°</span> <span class="dim">or drag its corner</span></div>
<div class="fr"><span class="lbl">Hidden</span>${seg(["No", "Yes"], 0)}</div>
${note("Take: a journal becomes readable for that player (it stays on the board for the others); an item goes into their inventory and leaves the board; a skill is learned. Look: they can open it, nothing more.")}</div>`;

const quest = `<div class="quest"><div class="qh"><img src="${ART}"><div><b>GOBLIN TROUBLE</b><span>Rare quest · Level 5</span><div class="dim" style="font-size:12px">Given by Odda Kreel</div></div></div>
<div class="qd">Something has been stealing grain from the old mill. The miller is paying for anyone brave enough to clear it out.</div>
<div class="cap2">Objectives</div>
<div class="obj done"><span class="box"></span><span>Find the old mill</span></div>
<div class="obj"><span class="box"></span><span>Kill goblins</span><span class="n">3 / 10</span><span class="pm"><i>−</i><i>+</i></span></div>
<div class="bar"><div style="width:30%"></div></div>
<div class="obj q"><span class="box"></span><span>??? (hidden by the GM)</span></div>
<div class="cap2">Rewards</div>
<div class="rw2"><span><img src="${IMG}">50 Gold</span><span><img src="${IMG}">Moonsteel Dagger</span><span class="q">???</span></div>
<span class="accept">Accept quest</span>
<div class="stamp">ACCEPTED</div></div>`;

const questCfg = `<div class="pan" style="width:330px"><div class="cap">Quest settings (GM)</div>
<div class="fr"><span class="lbl">Rarity</span><span class="in">Rare ▾</span><span class="lbl" style="width:auto">Level</span><span class="in">5</span></div>
<div class="fr"><span class="lbl">Objective</span>${seg(["Tick", "Counter"], 1)}<span class="in">10</span></div>
<div class="fr"><span class="lbl">Players advance</span>${seg(["No", "Yes"], 1)}</div>
<div class="fr"><span class="lbl">Each part</span>${seg(["Shown", "Hidden"], 0)}</div>
<div class="fr"><span class="lbl">Reward</span>${seg(["Item", "Skill", "Coins", "???"], 0)}</div>
<div class="fr"><span class="lbl">Accept by</span>${seg(["Each player", "The party"], 0)}</div>
<div class="fr"><span class="lbl">Status</span>${seg(["Open", "Accepted", "Done", "Failed"], 1)}</div>
${note("Done: the GM can hand out the rewards with one button (items into inventories, coins added), or just mark it done.")}</div>`;

const tracker = `<div class="tracker"><div class="cap2">Pinned quests</div><b>Goblin trouble</b><span>Kill goblins · 3 / 10</span><div class="bar"><div style="width:30%"></div></div><b style="margin-top:4px">The missing ledger</b><span>Talk to the guard</span></div>`;

const named = (k) => `<div class="screen">${k === "A" ? `<div class="nzA"><div class="ln"></div><b>BASIC VILLAGE</b><div class="ln"></div><span>A quiet place at the edge of the woods</span></div>`
  : k === "B" ? `<div class="nzB"><b>ABANDONED MINE</b><span>Danger · Level 6</span></div>` : `<div class="nzC"><div class="bar2"></div><div class="bar2"></div><div class="t">FOREST OF SHADOWS</div></div>`}</div>`;
const namedCfg = `<div class="pan" style="width:330px"><div class="cap">Named zone (Zones tool → Named)</div>
<div class="fr"><span class="lbl">Name</span><span class="in">Basic Village</span></div><div class="fr"><span class="lbl">Subtitle</span><span class="in">A quiet place…</span></div>
<div class="fr"><span class="lbl">Style</span>${seg(["Center", "Corner", "Cinematic"], 0)}</div>
<div class="fr"><span class="lbl">Colour</span><span class="in">#f2e6c8</span><span class="lbl" style="width:auto">Seconds</span><span class="in">4</span></div>
<div class="fr"><span class="lbl">Sound</span><span class="in">Browse…</span></div>
<div class="fr"><span class="lbl">Shows</span>${seg(["Every entry", "First time"], 0)}</div>
${note("Only the player who walks in sees it (and the GM if they want). It never blocks clicks and fades by itself.")}</div>`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>99</b>Board · Quest journal · Named zone</div>
<div class="lead">The Board is a new journal type: a real bulletin board where journals, pictures, notes, quests, items and skills are pinned, dragged and turned freely. Quest journals are real player quests with objectives, separate from item quests. Named zones announce a place when a token walks in.</div>
${h2(1, "Board (a journal type in the codex)")}<div class="row"><div class="col" style="margin-top:46px">${board}</div><div class="col">${boardCfg}${push("Your reference picture did not come through with this message (again). This is a cork board; send it and I will match it.")}</div></div>
${h2(2, "Quest journal")}<div class="row"><div class="col">${cap("What players see (after Accept, the stamp lands)")}${quest}</div><div class="col">${questCfg}</div><div class="col">${cap("Pinned on screen (their own list, apart from item quests)")}${tracker}
${push("“Accept by the party” vs each player: I'd default to each player, with a party switch per quest. A quest on the Board shows as a poster; clicking it opens this page.")}</div></div>
${h2(3, "Named zone: the place name on entering")}<div class="row"><div class="col">${cap("A · Center (recommended default)")}${named("A")}</div><div class="col">${cap("B · Corner")}${named("B")}</div><div class="col">${cap("C · Cinematic bars")}${named("C")}</div><div class="col">${namedCfg}</div></div>
${note("Each named zone picks its own style, so a village can use Center and a boss arena Cinematic.")}
</div></body></html>`;

writeFileSync(`${root}design/review/99-board-quest-named.html`, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
await page.goto(pathToFileURL(`${root}design/review/99-board-quest-named.html`).href);
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}design/review/99-board-quest-named.png`, fullPage: true });
await browser.close();
console.log("board 99 written");
