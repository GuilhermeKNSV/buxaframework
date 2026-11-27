// Board 85: second audit pass (owner 2026-11-27, after board 76 covered item cards): settings windows, skill trees,
// party, GM tools. Findings only, grouped by family; fixes come per family. → design/review/85-audit-2.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = pathToFileURL(`${root}design/review/85/`).href;
const W = { "settings-attributes": 1040, "settings-inventory": 1040, "tree-editor-node": 1280, "party-people-gm": 1020, "token-menu": 1800, "tree-sheet-big": 940, "gm-drawer-items": 1200 };
// crop(file, x, y, w, h, scale): a window onto a preview, in its own pixels.
const crop = (f, x, y, w, h, s = 1) => `<div class="crop" style="width:${w * s}px;height:${h * s}px;background:url(${dir}${f}.png) -${x * s}px -${y * s}px / ${W[f] * s}px auto no-repeat"></div>`;

const families = [
  {
    n: "1", t: "Settings windows", why: "The places a GM spends the most time read like a database form.",
    items: [
      ["High", "Errors in code words", "\"fields.2.label: 1 to 40 characters\" — the Configure window already says it in words (\"CHESTPLATE · label: …\"); the settings windows do not.", crop("settings-attributes", 251, 69, 748, 60, 0.75)],
      ["High", "A cut-off choice", "The inventory mode reads \"Complex · shaped Item:\" — the select is narrower than its text.", crop("settings-inventory", 251, 190, 748, 172, 0.75)],
      ["Mid", "Fields for the other mode", "Slots (simple) and Columns / Rows (complex) all show at once; only the ones for the chosen mode matter.", ""],
      ["Mid", "Colour shows black when not set", "An attribute without its own colour shows a black swatch, though cards use its built-in colour.", crop("settings-attributes", 320, 465, 665, 55, 0.75)],
      ["Low", "\"+1 / 5\" column", "The modifier column is a bare fraction; the open row explains it, the closed row does not.", ""]
    ]
  },
  {
    n: "2", t: "Skill trees", why: "The editor is the strongest window; the sheet header is not.",
    items: [
      ["Mid", "Tree tabs stacked down the left", "Three trees take three rows beside the points line, each with a dark empty square; with more trees the header grows taller than the tree.", crop("tree-sheet-big", 33, 64, 874, 120, 0.8)],
      ["Mid", "\"Hidden: a shape / Hidden: nothing\"", "Until its needs are met, a node can be shown, a shape, or nothing — the two hidden options read like a riddle.", crop("tree-editor-node", 942, 370, 305, 90)],
      ["Low", "Always-on mouse help", "Drag / Right-drag / Wheel / Right-click chips sit on the canvas all the time, also for people who know them.", crop("tree-editor-node", 33, 712, 450, 32, 0.9)]
    ]
  },
  {
    n: "3", t: "Party and GM tools", why: "Mostly fine; a few words that only make sense to whoever built them.",
    items: [
      ["Mid", "\"normal\" / \"advanced\" subtabs", "The People subtabs are tagged normal and advanced; nothing says what an advanced subtab does (it lists what each NPC offers).", crop("party-people-gm", 295, 184, 380, 34)],
      ["Mid", "Damage / heal shorthand", "\"type −12, +5, =30 or 2d6 · wheel ±1\" under the token card's input is a cheat sheet in code.", crop("token-menu", 25, 96, 285, 48)],
      ["Low", "Thin outline icons in the GM drawer", "The drawer uses thin line icons for its actions; everything else moved to text-led rows.", crop("gm-drawer-items", 10, 290, 280, 120, 0.8)]
    ]
  }
];

const sev = { High: "#e06c6c", Mid: "#d9b25a", Low: "#8a93a6" };
const body = families.map((f) => `<section><h2><b>${f.n}</b>${f.t}<span>${f.why}</span></h2>${f.items.map(([s, t, d, v]) => `
  <div class="row"><div class="txt"><i style="color:${sev[s]};border-color:${sev[s]}">${s}</i><h3>${t}</h3><p>${d}</p></div><div class="vis">${v}</div></div>`).join("")}</section>`).join("");

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;padding:32px;background:#14161c;color:#e6e8ee;font:14px/1.45 system-ui,sans-serif;width:1400px}
h1{font:700 26px system-ui;margin:0 0 4px}.sub{color:#9aa3b5;margin:0 0 24px}
section{border:1px solid #2a2f3b;background:#1a1d25;margin-bottom:18px;padding:16px 18px}
h2{font:700 17px system-ui;margin:0 0 10px;display:flex;gap:10px;align-items:baseline}h2 b{color:#d9b25a}h2 span{font:400 13px system-ui;color:#9aa3b5}
.row{display:grid;grid-template-columns:430px 1fr;gap:20px;padding:10px 0;border-top:1px solid #252a35}
.txt i{font:700 10px system-ui;font-style:normal;text-transform:uppercase;letter-spacing:.08em;border:1px solid;padding:1px 6px}
h3{font:600 15px system-ui;margin:6px 0 2px}p{margin:0;color:#b8bfcc}.crop{border:1px solid #2f3542}
.foot{color:#9aa3b5;margin-top:8px}
</style></head><body><h1>Board 85 · Second pass: settings, trees, party, GM</h1>
<p class="sub">Browser previews with Foundry CSS. Findings only; each family gets its own fix (most are small and need no board).</p>
${body}
<p class="foot">Checked and fine: Equipment layout designer, Icons window, Party storage and settings, GM shortcut menu, token card layout, combat stat tiles, the tree editor canvas and side panel.</p>
</body></html>`;
const file = `${root}design/review/85-audit-2.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1464, height: 900 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(500);
await page.screenshot({ path: `${root}design/review/85-audit-2.png`, fullPage: true });
await browser.close();
console.log("board 85 written");
