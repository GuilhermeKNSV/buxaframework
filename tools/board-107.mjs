// Board 107 (owner 2026-12-02: "the codex is very broken and ugly; no folders, bad configuration, creating quests is
// a pain"): the Codex redone — folders you make and drag into, a wider page, board settings in one tidy panel, and a
// quest sheet that reads like a form. → design/review/107-codex.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const IMG = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/ui/backgrounds/setup.webp").href;
const h2 = (n, t) => `<div class="h2"><i>${n}</i>${t}</div>`;
const cap = (t) => `<div class="cap2 gold">${t}</div>`;
const note = (t) => `<div class="note">${t}</div>`;
const push = (t) => `<div class="fix"><b class="gold">Decision:</b> ${t}</div>`;
const chips = (list, on, c = GOLD) => `<span class="chips">${list.map((t) => `<span class="chip${t === on ? " on" : ""}" style="--z:${c}">${t}</span>`).join("")}</span>`;
const inp = (t, w = 160, dim) => `<span class="in${dim ? " dim" : ""}" style="min-width:${w}px">${t}</span>`;
const lbl = (t) => `<span class="lbl">${t}</span>`;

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
.btn{border:1px solid #3a4566;padding:4px 10px;font-size:12px;background:#141a28;white-space:nowrap}.btn.p{border-color:${GOLD};color:${GOLD}}.btn.q{border-color:transparent;color:#8b95a8}
.in{border:1px solid #3a4566;padding:4px 8px;font-size:12.5px;display:inline-block;background:#0d1220}.in.dim{color:#8b95a8}
.chips{display:inline-flex;flex-wrap:wrap;gap:4px}.chip{padding:3px 8px;border:1px solid #3a4566;font-size:12px}.chip.on{border-color:var(--z);color:var(--z);background:color-mix(in srgb,var(--z) 14%,transparent)}
.lbl{font:600 10.5px var(--bxf-font-sans);letter-spacing:.08em;text-transform:uppercase;color:#8b95a8}
/* window */
.win{width:1100px;background:#0b0f19;border:1px solid #2c3652;display:flex;flex-direction:column}
.win .hd{display:flex;align-items:center;gap:10px;padding:8px 12px;border-bottom:1px solid #1c2438;font:700 13px var(--bxf-font-display);letter-spacing:.08em;text-transform:uppercase}
.win .bd{display:grid;grid-template-columns:250px 1fr;min-height:560px}
.side{border-right:1px solid #1c2438;display:flex;flex-direction:column}
.side .top{display:flex;flex-wrap:wrap;gap:4px;padding:10px}.side .top .in{flex:1 1 100%}
.tree{display:flex;flex-direction:column;font-size:13px}
.fold{display:flex;align-items:center;gap:6px;padding:6px 10px;color:#c9d1e0;font-weight:600}.fold i{font-style:normal;color:#8b95a8;width:12px}.fold .dot{width:8px;height:8px;background:var(--f)}.fold .n{margin-left:auto;color:#5d6780;font-weight:500;font-size:11px}
.ent{display:flex;align-items:center;gap:8px;padding:6px 10px 6px var(--p,28px);border-left:2px solid transparent}.ent small{margin-left:auto;color:#8b95a8;font-size:11px}.ent.on{background:#141a28;border-left-color:${GOLD}}
.ent.drag{outline:1px dashed ${GOLD};opacity:.6}.fold.drop{background:color-mix(in srgb,${GOLD} 14%,transparent);outline:1px dashed ${GOLD}}
.main{padding:14px 18px;display:flex;flex-direction:column;gap:10px}
.ttl{display:flex;align-items:center;gap:10px}.ttl b{font:700 24px var(--bxf-font-display);letter-spacing:.04em}.ttl .k{border:1px solid #3a4566;padding:1px 8px;font-size:11px;color:#8b95a8;text-transform:uppercase;letter-spacing:.08em}.ttl .sp{flex:1}
.info{display:flex;gap:18px;font-size:12px;color:#8b95a8}.info b{color:#c9d1e0;font-weight:500}
/* quest sheet */
.qs{display:grid;grid-template-columns:150px 1fr;gap:12px 16px;border:1px solid #2c3652;background:#0f1422;padding:14px}
.qs .pic{grid-row:span 3;width:150px;height:150px;background:#222 url("${IMG}") center/cover;border:1px solid #3a4566;position:relative}.qs .pic span{position:absolute;left:0;right:0;bottom:0;padding:3px;text-align:center;font-size:11px;background:rgba(10,13,20,.8)}
.f{display:flex;flex-direction:column;gap:4px}.fr{display:flex;gap:14px;flex-wrap:wrap}
.sec{grid-column:1/-1;display:flex;flex-direction:column;gap:6px;border-top:1px solid #1c2438;padding-top:10px}
.sec .h{display:flex;align-items:center;gap:8px}.sec .h b{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.sec .h .sp{flex:1}
.ob{display:grid;grid-template-columns:18px 1fr 150px 26px 26px;gap:6px;align-items:center;font-size:13px}.ob .box{width:14px;height:14px;border:1px solid #8b95a8}
.rw{display:grid;grid-template-columns:28px 1fr 90px 26px 26px;gap:6px;align-items:center;font-size:13px}.rw img{width:26px;height:26px;background:#333}.rw .k{color:#8b95a8;font-size:11px;margin-left:6px}
.ic{display:inline-grid;place-items:center;width:26px;height:26px;border:1px solid #3a4566;color:#8b95a8;font-size:12px}
.txt{grid-column:1/-1;border:1px solid #3a4566;background:#0d1220;padding:8px 10px;font-size:13px;line-height:1.45;min-height:52px}
.seg{display:inline-flex;border:1px solid #3a4566}.seg span{padding:3px 9px;font-size:12px;border-right:1px solid #3a4566}.seg span:last-child{border-right:0}.seg .on{background:${GOLD};color:#1a1406;font-weight:600}
/* board settings panel */
.bset{width:360px;background:#0d1220;border:1px solid #3a4566;box-shadow:0 10px 30px rgba(0,0,0,.6);display:grid;grid-template-columns:80px 1fr;gap:9px 12px;padding:12px 14px;align-items:center;font-size:12.5px}
.bset .t{grid-column:1/-1;font:700 12px var(--bxf-font-display);letter-spacing:.1em;text-transform:uppercase;color:${GOLD}}
.tools{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.menu{background:#0d1220;border:1px solid #3a4566;display:flex;flex-direction:column;font-size:12.5px;min-width:190px}.menu span{padding:6px 10px;border-bottom:1px solid #1c2438}
`;

const tree = `<div class="side"><div class="top">${inp("Search journals…", 150, true)}<span class="btn">+ Journal</span><span class="btn">+ Folder</span></div>
<div class="tree">
<div class="fold" style="--f:#d9b25a"><i>▾</i><span class="dot"></span>Quests<span class="n">3</span></div>
<div class="ent on">Goblin Trouble<small>Quest</small></div><div class="ent">My Wife is Missing<small>Quest</small></div><div class="ent drag">Rats in the Cellar<small>Quest</small></div>
<div class="fold drop" style="--f:#7cc8ff"><i>▾</i><span class="dot"></span>Port Varren<span class="n">4</span></div>
<div class="ent">The Salt Guild<small>Writing</small></div><div class="ent">Harbour Map<small>Map</small></div>
<div class="fold" style="--f:#c8a0ff"><i>▸</i><span class="dot"></span>Secrets (GM)<span class="n">2</span></div>
<div class="ent" style="--p:10px">Town Notice Board<small>Board</small></div>
</div></div>`;

const quest = `<div class="main">
<div class="ttl"><b>Goblin Trouble</b><span class="k">Quest</span><span class="sp"></span>${chips(["Edit", "As players see it"], "Edit")}<span class="btn q">Delete…</span></div>
<div class="info"><span>In <b>Quests</b></span><span>Shown to <b>Everyone</b></span><span>Links here <b>Port Varren, Harbour Map</b></span></div>
<div class="qs">
<div class="pic"><span>Click to change</span></div>
<div class="fr"><div class="f">${lbl("Rarity")}${chips(["Common", "Uncommon", "Rare", "Epic", "Legendary"], "Rare", "#6aa6ff")}</div></div>
<div class="fr"><div class="f">${lbl("Level")}${inp("5", 60)}</div><div class="f">${lbl("Given by")}${inp("Odda Kreel", 200)}</div><div class="f">${lbl("Status")}<span class="seg"><span>Open</span><span class="on">Accepted</span><span>Done</span><span>Failed</span></span></div></div>
<div class="fr"><div class="f">${lbl("Who moves it on")}<span class="seg"><span class="on">GM</span><span>Players</span></span></div><div class="f">${lbl("Accepted by")}<span class="seg"><span class="on">One player</span><span>The party</span></span></div></div>
<div class="txt">Something has been stealing grain from the old mill. The miller is paying for anyone brave enough to clear it out.</div>
<div class="sec"><div class="h"><b>Objectives</b><span class="sp"></span><span class="btn">+ Objective</span></div>
<div class="ob"><span class="box"></span>${inp("Find the old mill", 0)}<span class="seg"><span class="on">Tick</span><span>Count</span></span><span class="ic">👁</span><span class="ic">✕</span></div>
<div class="ob"><span class="box"></span>${inp("Kill goblins", 0)}<span class="seg"><span>Tick</span><span class="on">Count · 10</span></span><span class="ic">👁</span><span class="ic">✕</span></div>
<div class="ob" style="opacity:.6"><span class="box"></span>${inp("Who sent them? (hidden)", 0)}<span class="seg"><span class="on">Tick</span><span>Count</span></span><span class="ic">◌</span><span class="ic">✕</span></div></div>
<div class="sec"><div class="h"><b>Rewards</b><span class="sp"></span><span class="btn">+ Reward ▾</span><span class="note">or drop items, skills, journals here</span></div>
<div class="rw"><img src="${IMG}">${`<span>Gold<span class="k">money</span></span>`}${inp("50", 0)}<span class="ic">👁</span><span class="ic">✕</span></div>
<div class="rw"><img src="${IMG}"><span>Moonsteel Dagger<span class="k">item</span></span>${inp("1", 0)}<span class="ic">👁</span><span class="ic">✕</span></div>
<div class="rw"><img src="${IMG}"><span>Ranger tree<span class="k">tree points</span></span>${inp("3", 0)}<span class="ic">👁</span><span class="ic">✕</span></div>
<div class="rw" style="opacity:.6"><span class="ic">?</span><span>A surprise<span class="k">hidden</span></span>${inp("", 0, true)}<span class="ic">◌</span><span class="ic">✕</span></div></div>
</div></div>`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>107</b>Codex</div>
<div class="lead">The Codex as a tool you can live in: folders you make, name and colour, and drag journals into; the page gets the room the empty right column took; the quest editor becomes a labelled sheet; board settings move into one tidy panel.</div>

${h2(1, "The Codex window, editing a quest")}
<div class="row"><div class="win"><div class="hd">Codex<span style="flex:1"></span><span>✕</span></div><div class="bd">${tree}${quest}</div></div>
<div class="col" style="max-width:420px">
${push("<b>Folders:</b> + Folder next to + Journal. Drag a journal onto a folder (it lights up) to move it; drag a folder into another to nest it. Right-click a folder: Rename, Colour, Delete (only empty folders, or asks to move what is inside to the top). They are Foundry's own Journal folders, so the sidebar shows the same.")}
${push("<b>Two columns:</b> list and page. 'Links here' and 'Shown to' become one line under the title.")}
${push("<b>Quest sheet:</b> every field has a label; rarity is coloured chips, status is four buttons; objectives and rewards are tidy rows with an eye (hide from players) and ✕. Rewards show their picture and name (no more 'Pick…'); add them from + Reward or by dropping. 'As players see it' shows the finished quest.")}
${note("Creating a quest: + Journal → Quest opens straight into this sheet with the title field selected.")}
</div></div>

${h2(2, "Board settings")}
<div class="row">
<div class="col">${cap("Board settings opens a panel (not a wrapping row)")}<div class="tools"><span class="btn">+ Picture</span><span class="btn">+ Note</span><span class="btn">+ Poster</span><span class="btn">+ Journal or quest ▾</span><span class="btn">String</span><span class="btn p">Board settings</span></div>
<div class="bset"><span class="t">Board settings</span>
${lbl("Look")}${chips(["Planks", "Dark wood", "Cork", "Slate", "Picture"], "Planks")}
${lbl("Sign")}<span style="display:flex;gap:6px;align-items:center">${chips(["On", "Off"], "On")}${inp("Quest Board", 120)}</span>
${lbl("Wall")}${chips(["None", "Stone"], "None")}
${lbl("Pins")}${chips(["Iron nail", "Red pin", "Tape", "None"], "Iron nail")}
${lbl("Strings")}${chips(["Red", "Off"], "Red")}
${lbl("Who edits")}${chips(["GM only", "GM & players"], "GM only")}
</div></div>
<div class="col" style="max-width:420px">${push("One small panel, two columns: label, choices. It stays open while you try looks and closes with Board settings again or a click outside.")}</div>
</div>
</div></body></html>`;

writeFileSync(`${root}design/review/107-codex.html`, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
await page.goto(pathToFileURL(`${root}design/review/107-codex.html`).href);
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}design/review/107-codex.png`, fullPage: true });
await browser.close();
console.log("board 107 written");
