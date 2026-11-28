// Board 87 (board 85 follow-up, owner 2026-11-28 "fix the remaining things"): (1) the skill tree sheet's tree tabs,
// stacked down the left with empty squares; (2) the editor's "Hidden: a shape / Hidden: nothing" choice.
// → design/review/87-tree-tabs.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const TREES = [["Mage", 3, "epic"], ["Ancient Demon Magic", 1, "masterwork"], ["Atlas of the Thousand Stars", 40, "legendary"], ["Path of the Pack", 0, "rare"]];
const pts = `<div class="pts"><b>15</b> points to spend · next at level 15 <span class="sep"></span><b class="es">2</b> Demon Essence</div>`;
const right = `<span class="bld">Build <b>Battle Healer</b> ▾</span><span class="mg">Manage skill trees</span>`;
const canvas = `<div class="cv"><div class="orb"></div></div>`;

const now = `<div class="win"><div class="hd now"><div class="stack">${TREES.slice(0, 3).map(([n, p], i) => `<span class="st${i === 2 ? " on" : ""}"><i></i>${n}<em>${p}</em></span>`).join("")}</div>${pts}${right}</div>${canvas}</div>`;
const optA = `<div class="win"><div class="tabs">${TREES.map(([n, p, r], i) => `<span class="tb${i === 2 ? " on" : ""}" style="--r:var(--bxf-rarity-${r}-name)">${n}${p ? `<em>${p}</em>` : ""}</span>`).join("")}</div><div class="hd">${pts}${right}</div>${canvas}</div>`;
const optB = `<div class="win"><div class="hd"><span class="dd">Tree <b style="color:var(--bxf-rarity-legendary-name)">Atlas of the Thousand Stars</b><em>40</em> ▾</span>${pts}${right}</div>${canvas}</div>`;
const optC = `<div class="win c"><div class="hd">${pts}${right}</div><div class="split"><div class="rail">${TREES.map(([n, p, r], i) => `<span class="rl${i === 2 ? " on" : ""}" style="--r:var(--bxf-rarity-${r}-name)">${n}${p ? `<em>${p}</em>` : ""}</span>`).join("")}</div>${canvas}</div></div>`;

const seg = (opts, on) => `<span class="seg">${opts.map((o, i) => `<span${i === on ? ' class="on"' : ""}>${o}</span>`).join("")}</span>`;
const hidNow = `<div class="pan"><div class="cap">Until its needs are met</div>${seg(["Always shown", "Hidden: a shape", "Hidden: nothing"], 0)}</div>`;
const hidA = `<div class="pan"><div class="cap">Before it can be learned</div>${seg(["Shown", "As a ?", "Not shown"], 1)}<div class="say">Players see a dark ? where it is, not what it is.</div></div>`;
const tile = (k, on) => `<span class="tl${on ? " on" : ""}"><span class="nd ${k}">${k === "show" ? "⛨" : k === "q" ? "?" : ""}</span><b>${{ show: "Shown", q: "As a ?", none: "Not shown" }[k]}</b></span>`;
const hidB = `<div class="pan"><div class="cap">Before it can be learned</div><div class="tiles">${tile("show")}${tile("q", true)}${tile("none")}</div></div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1600px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1500px}.note{font-size:13.5px;color:#aab2c3}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:14px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:26px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px;width:740px}
.cap2{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.cap2.gold{color:${GOLD}}
.win{background:#0a0d14;border:1px solid #2c3652}
.hd{display:flex;align-items:center;gap:12px;padding:10px 12px;flex-wrap:wrap}
.stack{display:flex;flex-direction:column;gap:4px}.st{display:flex;align-items:center;gap:8px;padding:5px 8px;border:1px solid #2c3652;font:600 13px var(--bxf-font-sans)}.st i{width:22px;height:22px;background:#1a1d2a;border:1px solid #3a4566}.st em{font-style:normal;background:${GOLD};color:#1a1406;padding:0 5px;font-size:11px}.st.on{border-color:${GOLD}}
.pts{font-size:12.5px;color:#aab2c3;display:flex;align-items:center;gap:6px}.pts b{font:700 20px var(--bxf-font-display);color:#fff}.pts .es{font-size:15px;color:#e07a7a}.sep{width:2px;height:18px;background:#e07a7a;margin:0 4px}
.bld,.mg{border:1px solid #2c3652;padding:5px 10px;font-size:12.5px}.bld{margin-left:auto}
.tabs{display:flex;gap:0;border-bottom:1px solid #1c2438;padding:0 12px;overflow:hidden}.tb{display:flex;align-items:center;gap:6px;padding:9px 12px;font:700 12px var(--bxf-font-sans);letter-spacing:.06em;text-transform:uppercase;color:#8b95a8;white-space:nowrap}.tb.on{color:var(--r);border-bottom:2px solid var(--r)}.tb em{font-style:normal;background:#2a2416;color:${GOLD};padding:0 5px;font-size:10.5px;letter-spacing:0}
.dd{display:flex;align-items:center;gap:8px;border:1px solid #3a4566;padding:6px 10px;font-size:12.5px;color:#aab2c3}.dd b{font:700 14px var(--bxf-font-display);letter-spacing:.04em}.dd em{font-style:normal;background:#2a2416;color:${GOLD};padding:0 5px;font-size:11px}
.split{display:flex}.rail{width:190px;border-right:1px solid #1c2438;display:flex;flex-direction:column}.rl{display:flex;justify-content:space-between;padding:9px 12px;font:600 13px var(--bxf-font-sans);color:#c9d1e0;border-left:3px solid transparent}.rl.on{color:var(--r);border-left-color:var(--r);background:#141b2c}.rl em{font-style:normal;color:${GOLD};font-size:11px}
.cv{height:200px;flex:1;background:radial-gradient(#1a1f38,#0d1020);display:flex;align-items:center;justify-content:center}.orb{width:150px;height:150px;border-radius:50%;border:1px dashed #3a4566;box-shadow:inset 0 0 40px #2c3652}
.pan{width:330px;background:#0a0d14;border:1px solid #1c2438;padding:12px;display:flex;flex-direction:column;gap:8px}.cap{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}
.seg{display:inline-flex;flex-wrap:wrap;border:1px solid #2c3652;align-self:flex-start}.seg span{padding:6px 12px;font:600 12.5px var(--bxf-font-sans);color:#c9d1e0}.seg span.on{background:${GOLD};color:#1a1406}
.say{font-size:12px;color:#8b95a8}
.tiles{display:flex;gap:8px}.tl{display:flex;flex-direction:column;align-items:center;gap:6px;padding:8px 10px;border:1px solid #2c3652;width:92px}.tl.on{border-color:${GOLD};background:#1e1a10}.tl b{font:600 12px var(--bxf-font-sans)}
.nd{width:40px;height:40px;display:flex;align-items:center;justify-content:center;font-size:20px}.nd.show{border:1px solid #c084fc;background:#2a1f3d;color:#fff}.nd.q{border:1px solid #4a5162;background:#121521;color:#8b95a8;font-weight:700}.nd.none{border:1px dashed #2c3652}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>87</b>Skill tree tabs · hidden nodes</div>
<div class="lead">Two leftovers from audit board 85. The tree list on a character's Skill trees page grows down the left with empty squares, so the header gets taller than the tree with more trees; and the editor's choice for nodes whose needs are not met reads like a riddle.</div>
<div class="h2"><i>1</i>Trees on the character's Skill trees page</div>
<div class="row">
  <div class="col"><div class="cap2">Now</div>${now}</div>
  <div class="col"><div class="cap2 gold">A · One row of tabs in their rarity colour · recommended</div>${optA}<div class="note">Like the sheet's own tabs; the points line gets its own row. Many trees: the row scrolls sideways.</div></div>
  <div class="col"><div class="cap2">B · A tree picker</div>${optB}<div class="note">One line however many trees; the others are one click away (a menu).</div></div>
  <div class="col"><div class="cap2">C · A list beside the tree</div>${optC}<div class="note">Room for long names and many trees; the tree gets narrower.</div></div>
</div>
<div class="h2"><i>2</i>Tree editor: a node before it can be learned</div>
<div class="row">
  <div class="col" style="width:350px"><div class="cap2">Now</div>${hidNow}</div>
  <div class="col" style="width:350px"><div class="cap2 gold">A · Plain words + one line · recommended</div>${hidA}</div>
  <div class="col" style="width:350px"><div class="cap2">B · Three small pictures of the node</div>${hidB}</div>
</div>
</div></body></html>`;

const file = `${root}design/review/87-tree-tabs.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}design/review/87-tree-tabs.png`, fullPage: true });
await browser.close();
console.log("board 87 written");
