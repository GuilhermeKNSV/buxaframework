// Board 84 (owner 2026-11-27, after rejecting board 83's question groups: "no hand-holding questionnaire"):
// a tool-like Configure where you do not get lost. Plain section names, what is used stands out, search jumps to
// any field. Three layouts. → design/review/84-configure-tool.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";

const USED = [["Overview", "Epic Gauntlet · Lv 8"], ["Dice", "2d6 + 3 lightning"], ["Bonuses", "+1 DEX · +10% INT · +2 CON"], ["Stacks", "needs 3 Holy Power · 2 more"], ["Powers", "1 line"], ["Charges", "3 · every 3 turns"], ["Equipment", "Hands"], ["Discovery", "1 hidden · 1 locked"]];
const UNUSED = ["Visuals", "Access", "Shape", "While equipped", "Effects", "Storage", "Roleplay", "Evolutions", "Skills"];
const search = (q = "") => `<div class="srch"><i class="fa-solid fa-magnifying-glass"></i><span>${q || "Find a setting…"}</span><kbd>Ctrl F</kbd></div>`;

// A · Dimmed unused + search.
const navA = `${search()}<div class="nl">${USED.map(([n, s], i) => `<div class="nv${i === 2 ? " on" : ""}"><b>${n}</b><em>${s}</em></div>`).join("")}</div>
  <div class="nsep">Not used</div><div class="nl dim">${UNUSED.map((n) => `<div class="nv u">${n}<i>+</i></div>`).join("")}</div>`;

// B · One page with a sticky index.
const sec = (t, body, open = true) => `<div class="sec${open ? "" : " closed"}"><div class="sh"><b>${t}</b>${open ? "" : "<span>not used · <u>add</u></span>"}</div>${open ? `<div class="sb">${body}</div>` : ""}</div>`;
const field = (l, v) => `<div class="fl"><span>${l}</span><b>${v}</b></div>`;
const pageB = `<div class="pg"><div class="idx">${search()}${USED.map(([n], i) => `<div class="ix${i === 2 ? " on" : ""}">${n}</div>`).join("")}<div class="ix u">+ 9 not used</div></div>
  <div class="scroll">${sec("Dice", field("Lightning Damage", "2d6 + DEX · advantage"))}${sec("Bonuses", field("Dexterity Modifier", "+1") + field("Intelligence", "+10% · while carried") + field("Constitution", "+2 · locked"))}${sec("Stacks", field("Needs", "user · 3 Holy Power") + field("Uses up", "3 Holy Power"))}${sec("Storage", "", false)}${sec("Roleplay", "", false)}</div></div>`;

// C · Split Function into its own sections + search results.
const navC = `${search("char")}<div class="res"><div class="rh">3 settings</div>
  <div class="rr"><b>Charges</b> › How many charges</div><div class="rr"><b>Charges</b> › Recharge every N turns</div><div class="rr"><b>Charges</b> › Recharge button cost</div></div>
  <div class="nl">${["Overview", "Dice", "Bonuses", "Stacks", "Powers", "Charges", "Equipment", "Discovery", "Visuals", "Access", "…"].map((n, i) => `<div class="nv c${i === 5 ? " on" : ""}${i > 7 ? " faint" : ""}">${n}${i < 8 ? `<span class="dot"></span>` : ""}</div>`).join("")}</div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1500px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1400px}.lead b,.note b{color:#fff}.note{font-size:13.5px;color:#aab2c3}
.row{display:flex;gap:30px;align-items:flex-start}.col{display:flex;flex-direction:column;gap:8px}
.cap{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.cap.gold{color:${GOLD}}
.side{width:250px;background:#0a0d14;border:1px solid #1c2438;padding:10px 0 12px}
.srch{margin:0 10px 10px;display:flex;align-items:center;gap:8px;padding:7px 9px;border:1px solid #2c3652;background:#0d1220;font-size:13px;color:#7d879a}.srch i{color:#8b95a8}.srch kbd{margin-left:auto;font:600 10px var(--bxf-font-sans);color:#7d879a;border:1px solid #2c3652;padding:0 4px}
.nv{display:flex;flex-direction:column;padding:6px 14px 6px 17px;border-left:3px solid transparent}.nv b{font-size:13.5px;font-weight:600}.nv em{font-style:normal;font-size:11.5px;color:#7d879a}.nv.on{background:#141b2c;border-left-color:${GOLD}}
.nsep{margin:10px 14px 4px;padding-top:8px;border-top:1px solid #1c2438;font:700 10.5px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#5b6478}
.nv.u{flex-direction:row;justify-content:space-between;font-size:13px;color:#5b6478;padding:4px 14px 4px 17px}.nv.u i{font-style:normal;color:#5b6478}
.nv.c{flex-direction:row;justify-content:space-between;align-items:center;font-size:13.5px}.nv.c.faint{color:#5b6478}.dot{width:6px;height:6px;background:${GOLD}}
.res{margin:0 10px 10px;border:1px solid #3a4566;background:#0d1220}.rh{padding:5px 9px;font:700 10.5px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#7d879a;border-bottom:1px solid #1c2438}.rr{padding:6px 9px;font-size:12.5px;color:#c9d1e0;border-bottom:1px solid #1c2438}.rr b{color:${GOLD}}
.pg{display:flex;width:760px;height:430px;background:#0a0d14;border:1px solid #1c2438}.idx{width:200px;border-right:1px solid #1c2438;padding:10px 0;flex:none}
.ix{padding:5px 14px;font-size:13px;color:#c9d1e0;border-left:3px solid transparent}.ix.on{border-left-color:${GOLD};color:#fff;background:#141b2c}.ix.u{color:#5b6478;margin-top:6px}
.scroll{flex:1;padding:12px 14px;overflow:hidden;display:flex;flex-direction:column;gap:10px}
.sec{border:1px solid #1c2438}.sh{display:flex;justify-content:space-between;padding:8px 10px;background:#0d1220;font-size:14px}.sh span{font-size:12px;color:#5b6478}.sh u{color:${GOLD};text-decoration:none}.sec.closed{border-style:dashed}.sec.closed .sh{background:transparent;color:#5b6478}
.sb{padding:6px 10px}.fl{display:flex;justify-content:space-between;padding:5px 0;font-size:13px;border-bottom:1px solid #141b2c}.fl span{color:#aab2c3}.fl b{font-weight:600}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>84</b>Configure as a tool</div>
<div class="lead">No questions, no wizard. The sections keep their plain names; the fix is that <b>what this item uses stands out</b>, and <b>Find a setting</b> (Ctrl F) jumps to any field by name. Same window, same live preview, nothing hidden.</div>
<div class="row">
  <div class="col"><div class="cap gold">A · Used first, the rest dimmed · recommended</div><div class="side">${navA}</div>
    <div class="note" style="width:250px">Used sections on top with one line of what is set; unused ones in a dim list below, one click to open them. "Function" is split into Dice, Bonuses, Stacks and Powers.</div></div>
  <div class="col"><div class="cap">B · One long page</div>${pageB}
    <div class="note" style="width:760px">Every used section on one scrolling page, the index on the left follows where you are. Unused sections are a single dashed line you can open. Good for seeing the whole item at once; long for rich items.</div></div>
  <div class="col"><div class="cap">C · Search first</div><div class="side">${navC}</div>
    <div class="note" style="width:250px">The list stays as today (Function split up), a dot marks sections in use, and typing shows matching settings by name; Enter jumps there.</div></div>
</div>
<div class="note">Search works in every layout. Board 83's "Save for all" is built; its sentence rows can come later if you want them.</div>
</div></body></html>`;

const file = `${root}design/review/84-configure-tool.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1580, height: 900 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(900);
await page.screenshot({ path: `${root}design/review/84-configure-tool.png`, fullPage: true });
await browser.close();
console.log("board 84 written");
