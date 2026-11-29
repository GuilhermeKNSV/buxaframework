// Board 91 (owner fixes.txt 2026-11-29): the character's Skill trees tab (only this tree's points; Builds and Manage
// moved to the top of the sheet, only while the tab is open) and "show only N nodes ahead" (world + from a node on).
// → design/review/91-trees.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const GREEN = "#58c06a";

const winHead = (extra) => `<div class="wh"><b>PLAYER CHARACTER: JORDAN JOST</b><span class="sp"></span>${extra}<span class="hb">⧗ DNA settings</span><span class="ic">⋮</span><span class="ic">✕</span></div>`;
const tabs = `<div class="tabs"><span>BASIC</span><span>STATS</span><span>INVENTORY</span><span>DNA</span><span class="on">SKILL TREES</span></div>`;
const canvas = `<div class="cv"><div class="tree">${["", "", "", "", ""].map(() => `<i></i>`).join("")}</div></div>`;
const now = `<div class="win">${winHead("")}${tabs}<div class="tt"><span class="ttab on" style="--r:${GREEN}">SPIN</span></div><div class="hd"><b class="n">0</b> points to spend <span class="sep"></span><b class="n g">0</b> Spin point<span class="sel">Build <b>Not saved</b> ▾</span><span class="btn">Manage skill trees</span></div>${canvas}</div>`;
const optA = `<div class="win">${winHead(`<span class="hb">Build: <b>Not saved</b> ▾</span><span class="hb gm">Manage skill trees</span>`)}${tabs}<div class="tt"><span class="ttab on" style="--r:${GREEN}">SPIN</span><em class="pts"><b class="g">0</b> Spin points</em></div>${canvas}</div>`;
const optB = `<div class="win">${winHead("")}${tabs}<div class="tt"><span class="ttab on" style="--r:${GREEN}">SPIN</span><em class="pts"><b class="g">0</b> Spin points</em><span class="sp"></span><span class="mini">Build ▾</span><span class="mini gm">⚙</span></div>${canvas}</div>`;

const node = (k, n = "") => `<span class="nd ${k}">${n}</span>`;
const link = `<span class="ln"></span>`;
const row = (cells) => `<div class="rw">${cells.join(link)}</div>`;
const fogTree = (ahead) => {
  const seen = (i) => i <= ahead;
  return `<div class="fog">${row([node("own", "★"), ...[1, 2, 3, 4].map((i) => node(seen(i) ? "next" : "q", seen(i) ? "" : "?"))])}${row([node(seen(1) ? "next" : "q", seen(1) ? "" : "?"), ...[2, 3].map((i) => node(seen(i) ? "next" : "q", seen(i) ? "" : "?"))])}</div>`;
};
const worldOpt = `<div class="pan"><div class="cap">Tree settings</div><div class="fr"><span class="lbl">Nodes players can see</span><span class="seg"><span>All</span><span class="on">Only ahead</span></span></div><div class="fr"><span class="lbl">How far ahead</span><span class="in">1</span><span class="mut">node in each direction</span></div><div class="note">Everything further reads "?". Learning a node shows the next ones.</div></div>`;
const nodeOpt = `<div class="pan"><div class="cap">Node · Hidden branch</div><div class="fr"><span class="lbl">Past this node</span><span class="seg"><span>Like the tree</span><span class="on">Only ahead</span></span><span class="in">1</span></div><div class="note">From this node on, nodes behind it act hidden and show only 1 ahead. The tree setting still applies elsewhere.</div></div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1600px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1500px}.note{font-size:12.5px;color:#8b95a8}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:14px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px}
.cap2{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.gold{color:${GOLD}}
.win{width:500px;background:#0a0d14;border:1px solid #2c3652}
.wh{display:flex;align-items:center;gap:6px;padding:8px 10px;border-bottom:1px solid #1c2438;font-size:11.5px}.wh b{font:700 11.5px var(--bxf-font-display);letter-spacing:.08em}.sp{flex:1}
.hb{border:1px solid ${GOLD};color:${GOLD};padding:3px 8px;font-size:11px;font-weight:600}.hb b{color:#fff}.hb.gm{border-color:#3a4566;color:#c9d1e0}.ic{color:#8b95a8;padding:0 3px}
.tabs{display:flex;gap:18px;padding:8px 12px;border-bottom:1px solid #1c2438;font:700 11px var(--bxf-font-sans);letter-spacing:.08em;color:#8b95a8}.tabs .on{color:#fff;border-bottom:2px solid ${GOLD}}
.tt{display:flex;align-items:center;gap:10px;padding:8px 12px;border-bottom:1px solid #1c2438}.ttab{font:700 12px var(--bxf-font-sans);letter-spacing:.06em;color:var(--r);border-bottom:2px solid var(--r);padding-bottom:4px}
.pts{font-style:normal;font-size:12.5px;color:#aab2c3}.pts b,.n{font:700 18px var(--bxf-font-display);color:#fff}.g{color:${GREEN}!important}
.hd{display:flex;align-items:center;gap:8px;padding:8px 12px;font-size:12px;color:#aab2c3}.sep{width:2px;height:16px;background:${GREEN};margin:0 4px}.sel,.btn{border:1px solid #3a4566;padding:4px 8px;font-size:11.5px}.sel{margin-left:auto}.sel b{color:#fff}
.mini{border:1px solid #3a4566;padding:3px 8px;font-size:11.5px;color:#c9d1e0}
.cv{height:170px;background:radial-gradient(#141a2c,#080b12);display:flex;align-items:center;justify-content:center}.tree{display:flex;gap:16px}.tree i{width:26px;height:26px;border-radius:50%;border:2px solid #4a5162;background:#1a1f2c}
.pan{width:440px;background:#0a0d14;border:1px solid #1c2438;padding:12px;display:flex;flex-direction:column;gap:10px}.cap{font:700 14px var(--bxf-font-sans)}
.fr{display:flex;align-items:center;gap:10px}.lbl{font-size:12px;color:#8b95a8;width:130px}.mut{font-size:12px;color:#8b95a8}
.seg{display:inline-flex;border:1px solid #2c3652}.seg span{padding:4px 10px;font:600 12px var(--bxf-font-sans);color:#c9d1e0}.seg .on{background:${GOLD};color:#1a1406}
.in{border:1px solid #2c3652;background:#05070c;padding:3px 10px;font-weight:700}
.fog{display:flex;flex-direction:column;gap:14px;padding:14px;background:#080b12;border:1px solid #1c2438;width:300px}.rw{display:flex;align-items:center}.ln{width:16px;height:2px;background:#3a4566}
.nd{width:30px;height:30px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:13px}.nd.own{border:2px solid ${GOLD};background:#2a2416;color:${GOLD}}.nd.next{border:2px solid #8b95a8;background:#1a1f2c}.nd.q{border:2px dashed #3a4566;color:#4a5162;background:#0d1018}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>91</b>Skill trees: the tab, and nodes further ahead</div>
<div class="lead">From your fixes list: the Skill trees tab shows only the points this tree uses, Builds and Manage leave the tab body, and a tree can show only the nodes just ahead (the rest are "?"), for the whole tree or from one node on.</div>
<div class="h2"><i>1</i>The character's Skill trees tab</div>
<div class="row">
  <div class="col"><div class="cap2">Now</div>${now}<div class="note" style="max-width:500px">"points to spend" shows even when this tree only takes Spin points; Build and Manage sit on the tree.</div></div>
  <div class="col"><div class="cap2 gold">A · Build and Manage up in the window bar · recommended</div>${optA}<div class="note" style="max-width:500px">Both buttons appear next to DNA settings only while the Skill trees tab is open (Manage only for the GM). The tree row shows only the points this tree uses.</div></div>
  <div class="col"><div class="cap2">B · Small buttons at the end of the tree row</div>${optB}<div class="note" style="max-width:500px">Stays in the tab, takes no extra row.</div></div>
</div>
<div class="h2"><i>2</i>Show only N nodes ahead</div>
<div class="row">
  <div class="col"><div class="cap2 gold">For the whole tree (tree settings)</div>${worldOpt}</div>
  <div class="col"><div class="cap2 gold">From one node on (node settings)</div>${nodeOpt}</div>
  <div class="col"><div class="cap2">What players see with 1 ahead (★ learned)</div>${fogTree(1)}<div class="cap2" style="margin-top:6px">With 2 ahead</div>${fogTree(2)}</div>
</div>
</div></body></html>`;

const file = `${root}design/review/91-trees.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}design/review/91-trees.png`, fullPage: true });
await browser.close();
console.log("board 91 written");
