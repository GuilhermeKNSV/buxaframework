// Board 76: audit of item-facing surfaces that still look plain (owner 2026-11-24: "rework every one that is still
// obsolete... pretty and modern but don't bloat"). Findings only, grouped by family; no fixes proposed yet.
// Usage: node tools/board-76.mjs → design/review/76-plain-audit.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = pathToFileURL(`${root}design/review/76/`).href;
// crop(file, x, y, w, h, scale): a window onto a screenshot, in the screenshot's own pixels.
const crop = (f, x, y, w, h, s = 1) => `<div class="crop" style="width:${w * s}px;height:${h * s}px;background:url(${dir}${f}) -${x * s}px -${y * s}px / ${f === "items.png" ? 2380 * s : 900 * s}px auto no-repeat"></div>`;
const img = (f, w) => `<img class="shot" src="${dir}${f}" style="width:${w}px">`;

const families = [
  {
    n: "1", t: "Dice and damage", why: "The roll is the most important line on a weapon, and it is the plainest.",
    items: [
      ["High", "Modifier spelled out as the title", "Without an owner (compendium, sidebar, hover) the big line reads \"1d6 + Strength modifier\" and the damage type shrinks to a caption.", img("owner-weapon.png", 300)],
      ["Mid", "\"Rolled with advantage\" is a grey sentence", "Sits under the dice as small plain text; it is a rule, not a remark.", crop("items.png", 1583, 155, 345, 55)],
      ["Low", "Range in square brackets", "[5–15] is typed text after the damage type, not a quiet range chip.", ""]
    ]
  },
  {
    n: "2", t: "Icons", why: "Two icon styles meet on the same card.",
    items: [
      ["High", "Grant icons are thin outlines", "Slot, cells, skill and passive slots, key, lock and bag are 1px line drawings in an empty box. The stat icons next to them are filled game-style glyphs on a tinted square.", crop("items.png", 809, 351, 333, 83) + img("owner-slot.png", 200)],
      ["Mid", "Three different bullets", "★ for text lines, ◇ for unknown properties, ◇ again in the hover card for stats. No rule for which is which.", crop("items.png", 1196, 988, 351, 113)],
      ["Ref", "The style the rest should match", "Filled glyph, tinted square, colour from the stat itself.", crop("gives-icons-attributes.png", 236, 120, 500, 82)]
    ]
  },
  {
    n: "3", t: "Grant and slot rows", why: "Read like sentence fragments.",
    items: [
      ["High", "\"Weapon equipment slot\"", "A bold word plus a lowercase grey note. Should name the slot like a chip, not a sentence.", ""],
      ["Low", "Grey \"while equipped / while carried\" notes", "Fine in meaning, but every row repeats it in the same grey; reads as noise when there are three rows.", ""]
    ]
  },
  {
    n: "4", t: "Meta and footer", why: "Leftover plain lines at the bottom of every card.",
    items: [
      ["Mid", "\"Requires Level 14 · you are 12\"", "A red sentence floating above the footer. A small level badge would say it faster.", crop("items.png", 1970, 333, 351, 54)],
      ["Mid", "\"1 lb\" alone in the corner", "The only thing in the footer on most cards; looks forgotten.", ""],
      ["Mid", "Charges explained in a paragraph", "\"2 of 3 charges\" then three lines of how it recharges. The bar already says how many; the rule could be one short line.", crop("items.png", 1583, 405, 345, 95)]
    ]
  },
  {
    n: "5", t: "Hover card", why: "A flatter copy of the card; it got none of the recent polish.",
    items: [
      ["Mid", "Same content, older look", "Requirement first in red, charges paragraph, diamond bullets, no stat icons, \"×2\" glued to the name.", crop("tooltip-right.png", 100, 60, 300, 412, 0.8)]
    ]
  }
];

const sev = { High: "#e06c6c", Mid: "#d9b25a", Low: "#8a93a6", Ref: "#5fbf7f" };
const body = families.map((f) => `<section><h2><b>${f.n}</b>${f.t}<span>${f.why}</span></h2>${f.items.map(([s, t, d, v]) => `
  <div class="row"><div class="txt"><i style="color:${sev[s]};border-color:${sev[s]}">${s}</i><h3>${t}</h3><p>${d}</p></div><div class="vis">${v}</div></div>`).join("")}</section>`).join("");

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;padding:32px;background:#14161c;color:#e6e8ee;font:14px/1.45 "Signika",system-ui,sans-serif;width:1400px}
h1{font:700 26px system-ui;margin:0 0 4px;letter-spacing:.02em}.sub{color:#9aa3b5;margin:0 0 24px}
section{border:1px solid #2a2f3b;background:#1a1d25;margin-bottom:18px;padding:16px 18px}
h2{font:700 17px system-ui;margin:0 0 10px;display:flex;gap:10px;align-items:baseline}h2 b{color:#d9b25a}h2 span{font:400 13px system-ui;color:#9aa3b5}
.row{display:grid;grid-template-columns:430px 1fr;gap:20px;padding:10px 0;border-top:1px solid #252a35}
.txt i{font:700 10px system-ui;font-style:normal;text-transform:uppercase;letter-spacing:.08em;border:1px solid;padding:1px 6px}
h3{font:600 15px system-ui;margin:6px 0 2px}p{margin:0;color:#b8bfcc}
.vis{display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap}.crop,.shot{border:1px solid #2f3542}
.foot{color:#9aa3b5;margin-top:8px}
</style></head><body><h1>Board 76 · What still looks plain</h1>
<p class="sub">Audit of item cards, hover cards, inventory and icons (browser previews with Foundry CSS, plus your two screenshots). Findings only; fixes come as one board per family.</p>
${body}
<p class="foot">Already good, left alone: card frames and rarity, Gives stat lines, stack badge, inventory grid and its ×N counts, TEACHES block, PASSIVE / LOCKED tags. Not audited yet: Configure windows, Settings, skill tree editor, party and GM tools (second pass).</p>
</body></html>`;
const file = `${root}design/review/76-plain-audit.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1464, height: 900 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(500);
await page.screenshot({ path: `${root}design/review/76-plain-audit.png`, fullPage: true });
await browser.close();
console.log("Wrote design/review/76-plain-audit.png");
