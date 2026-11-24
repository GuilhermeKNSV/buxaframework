// Board 75 (owner 2026-11-24): (1) Gives lines and skill tree nodes without their icon, text only, with the switches
// (per item in Configure, and world settings per place); (2) a better look for "Stacks to 50 · 0.1 lb".
// Mockups with Buxa's tokens and Foundry's CSS. → design/review/75-icons-off-and-stacks.png
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pub = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/${p}`).href;
const C = { str: "#e07a7a", dex: "#5fd08a", con: "#e0a35a", int: "#7cc8ff", wis: "#c8a0ff", cha: "#ff9ec8" };
const ICON = { str: "sword", dex: "wingfoot", con: "regen", int: "book", wis: "eye", cha: "sound" };

const head = (name, sub, art, rar) => `<div class="ch"><div><b class="cn" style="color:var(--bxf-rarity-${rar}-name)">${name}</b><span class="cs" style="color:var(--bxf-rarity-${rar}-name)">${sub}</span></div><img class="ca" src="${pub(art)}"></div><div class="sep"></div>`;
const give = (k, val, text, mode) => {
  if (mode === "icon") return `<div class="gl"><span class="gi" style="border-color:${C[k]}"><img src="${pub(`icons/svg/${ICON[k]}.svg`)}"></span><b style="color:var(--bxf-valid)">${val}</b> ${text}</div>`;
  if (mode === "text") return `<div class="gl t"><b style="color:var(--bxf-valid)">${val}</b> <span style="color:${C[k]}">${text}</span></div>`;
  return `<div class="gl bar" style="--c:${C[k]}"><b style="color:var(--bxf-valid)">${val}</b> ${text}</div>`;
};
const gauntlet = (mode) => `<div class="card">${head("Stormcaller's Gauntlet", "Epic Gauntlet", "icons/equipment/hand/gauntlet-armored-blue.webp", "epic")}
  ${give("dex", "+1", "Dexterity Modifier", mode)}${give("int", "+10%", "Intelligence <em>while carried</em>", mode)}${give("con", "+2", "Constitution", mode)}
  <div class="gl t"><span class="star">★</span> Strikes against wet targets arc to one more enemy.</div>
  <div class="sep"></div><div class="foot"><span>1 lb</span></div></div>`;

// Skill tree nodes: with the icon (now) and text only.
const node = (inner, cls = "") => `<div class="nd ${cls}">${inner}</div>`;
const tree = (text) => `<div class="tree">${[["+2", "STR", "str", "on big"], ["+1", "DEX", "dex", "on"], ["+5", "HP", "con", ""], ["+10%", "INT", "int", "dim"]]
  .map(([v, k, a, cls]) => node(text ? `<b>${v}</b><span style="color:${C[a]}">${k}</span>` : `<img src="${pub(`icons/svg/${ICON[a]}.svg`)}">`, cls)).join("")}</div>`;

// Configure → Display, and the world settings.
const seg = (opts, on) => `<span class="seg">${opts.map((o) => `<span${o === on ? ' class="on"' : ""}>${o}</span>`).join("")}</span>`;
const tog = (on) => `<span class="tog${on ? " on" : ""}"></span>`;
const cfg = `<div class="panel"><div class="ph">Configure → Display</div>
  <div class="f"><span>Gives icons</span>${seg(["World default", "Show", "Hide"], "World default")}</div>
  <div class="note2">Item, skill and effect. "World default" follows the setting below.</div></div>`;
const world = `<div class="panel"><div class="ph">Buxa Settings → Items</div>
  <div class="f"><span>Icons on item cards</span>${tog(true)}</div>
  <div class="f"><span>Icons on skill tree nodes</span>${tog(false)}</div>
  <div class="note2">Gives lines on item sheets and hover cards · stat nodes in skill trees. A node with its own picture keeps it.</div></div>`;

// Stacks.
const potion = (body, foot = "0.1 lb") => `<div class="card sm">${head("Herbal Draught", "Uncommon Potion", "icons/consumables/potions/bottle-bulb-corked-green.webp", "uncommon")}
  <div class="dice"><b>2d4 + 2</b> Healing <em>[4–10]</em></div>${body}<div class="sep"></div><div class="foot"><span>${foot}</span><button class="use">Use</button></div></div>`;
const now = potion("", "Stacks to 50 · 0.1 lb");
const optA = potion(`<div class="stk"><div class="stkh"><b>12</b><span>of 50 in this stack</span></div><div class="stkbar"><i style="width:24%"></i></div></div>`);
const optB = potion("").replace('<img class="ca"', '<span class="cbadge">×12<em>/50</em></span><img class="ca"');
const optC = potion(`<div class="chips"><span class="chip"><i class="fa-solid fa-layer-group"></i>Stacks to 50</span><span class="chip">0.1 lb each</span></div>`, "");

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1700px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:#d9b25a;color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1620px}.lead b,.note b{color:#fff}.note{font-size:14px;color:#aab2c3}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:14px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:#d9b25a;color:#1a1406;font-size:16px}
.rec{color:#d9b25a;font:600 13px var(--bxf-font-sans);letter-spacing:.06em}
.row{display:flex;gap:30px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px;width:300px}.col.w{width:380px}
.cap{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.cap.gold{color:#d9b25a}
.card{width:300px;background:linear-gradient(#141b30,#0b1020);border:1px solid #4a3d7a;padding:14px 16px;display:flex;flex-direction:column;gap:8px;box-sizing:border-box}
.card.sm{border-color:#2f6b45;background:linear-gradient(#10231a,#0b1210)}
.ch{display:flex;justify-content:space-between;gap:10px;position:relative}.ch>div{display:flex;flex-direction:column}
.cn{font:700 18px var(--bxf-font-display);letter-spacing:.08em;text-transform:uppercase}.cs{font-size:12.5px}
.ca{width:58px;height:58px;border:1px solid #2c3652;background:#070b15}
.sep{height:1px;background:linear-gradient(90deg,transparent,#3a4566,transparent)}
.gl{display:flex;align-items:center;gap:6px;font-size:13px;color:#e6e9f0}.gl em{color:#8b95a8;font-style:normal;font-size:11.5px}
.gi{width:16px;height:16px;border:1px solid;display:inline-flex;align-items:center;justify-content:center;background:#0d1220}.gi img{width:12px;height:12px;border:0}
.gl.bar{border-left:2px solid var(--c);padding-left:7px}
.star{color:#d9b25a;margin-right:2px}
.foot{display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:#8b95a8;min-height:24px}
.use{height:24px;padding:0 10px;border:0;border-radius:0;background:#d9b25a;color:#1a1406;font:700 11.5px var(--bxf-font-sans);width:auto}
.dice{font-size:13px}.dice b{font:700 19px var(--bxf-font-display)}.dice em{color:#8b95a8;font-style:normal;font-size:12px}
.tree{position:relative;width:300px;height:170px;background:radial-gradient(#1a1f38,#0d1020);border:1px solid #2c3652;display:grid;grid-template-columns:repeat(4,1fr);align-items:center;justify-items:center}
.nd{width:46px;height:46px;border:1px solid #3d4a6a;background:#141b2c;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px}
.nd img{width:26px;height:26px;border:0}.nd b{font:700 13px var(--bxf-font-display);line-height:1}.nd span{font:700 9.5px var(--bxf-font-sans);letter-spacing:.06em}
.nd.on{border-color:#5fd08a;box-shadow:0 0 10px rgba(95,208,138,.45)}.nd.big{width:56px;height:56px}.nd.big b{font-size:16px}.nd.dim{opacity:.45}
.panel{width:380px;border:1px solid #1c2438;background:#0a0f1b;padding:12px;display:flex;flex-direction:column;gap:10px}
.ph{font:600 14px var(--bxf-font-sans)}.note2{font-size:12px;color:#8b95a8;line-height:1.45}
.f{display:flex;align-items:center;justify-content:space-between;gap:10px}.f>span{font:600 11px var(--bxf-font-sans);letter-spacing:.08em;text-transform:uppercase;color:#8b95a8}
.seg{display:inline-flex;border:1px solid #2c3652}.seg span{padding:5px 10px;font:600 12.5px var(--bxf-font-sans);color:#c9d1e0;white-space:nowrap}.seg span.on{background:#d9b25a;color:#1a1406}
.tog{display:inline-block;width:38px;height:20px;border:1px solid #2c3652;background:#070b15;position:relative}.tog::after{content:"";position:absolute;left:3px;top:3px;width:12px;height:12px;background:#5b6478}
.tog.on{border-color:#d9b25a;background:rgba(217,178,90,.2)}.tog.on::after{left:21px;background:#d9b25a}
.stk{display:flex;flex-direction:column;gap:5px}.stkh{display:flex;align-items:baseline;gap:6px;font-size:12.5px;color:#aab2c3}.stkh b{font:700 15px var(--bxf-font-display);color:#e6e9f0}
.stkbar{height:4px;background:#1c2a22}.stkbar i{display:block;height:100%;background:var(--bxf-rarity-uncommon-name)}
.cbadge{position:absolute;right:4px;top:40px;z-index:1;padding:1px 5px;background:#070b15;border:1px solid var(--bxf-rarity-uncommon-name);font:700 12px var(--bxf-font-display);color:#e6e9f0}.cbadge em{font-style:normal;color:#8b95a8;font-size:10.5px}
.chips{display:flex;gap:6px;flex-wrap:wrap}.chip{display:inline-flex;align-items:center;gap:6px;padding:3px 8px;border:1px solid #2c4a38;font-size:12px;color:#c9d1e0}.chip i{color:var(--bxf-rarity-uncommon-name);font-size:11px}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>75</b>Icons off · and a better stack line</div>
<div class="lead"><b>1.</b> Gives lines (+2 Wisdom…) and stat nodes in skill trees can drop their icon and be text only: per item, skill or effect in Configure, with a world default for item cards and one for skill trees. <b>2.</b> "Stacks to 50 · 0.1 lb" in the card's footer gets a real place.</div>

<div class="h2"><i>1</i>Gives lines without icons</div>
<div class="row">
  <div class="col"><div class="cap">Now · with icons</div>${gauntlet("icon")}</div>
  <div class="col"><div class="cap gold">A · Text only, name in the stat's colour · recommended</div>${gauntlet("text")}<div class="note">No icon column: the value, then the name in its stat colour, so lines stay easy to tell apart.</div></div>
  <div class="col"><div class="cap">B · Text with a colour edge</div>${gauntlet("bar")}<div class="note">A thin bar in the stat colour where the icon was; the name stays white.</div></div>
</div>

<div class="h2"><i>2</i>Skill tree nodes without icons</div>
<div class="row">
  <div class="col"><div class="cap">Now · stat nodes show the stat's icon</div>${tree(false)}</div>
  <div class="col"><div class="cap gold">Text only</div>${tree(true)}<div class="note">The node shows what it gives, short: +2 STR, +10% INT. A node with its own picture keeps the picture.</div></div>
  <div class="col w"><div class="cap">Where you switch it</div>${cfg}${world}</div>
</div>

<div class="h2"><i>3</i>Stacks</div>
<div class="row">
  <div class="col"><div class="cap">Now</div>${now}<div class="note">Small grey text in the footer, mixed with the weight.</div></div>
  <div class="col"><div class="cap gold">A · A stack meter · recommended</div>${optA}<div class="note">How many are in this pile and the most it can hold, with a thin bar in the rarity colour (like charges). Not owned yet: "Stacks up to 50" and no bar.</div></div>
  <div class="col"><div class="cap">B · Count on the picture</div>${optB}<div class="note">×12/50 on the picture's corner, like the inventory grid. Compact, but easy to miss.</div></div>
  <div class="col"><div class="cap">C · Chips</div>${optC}<div class="note">"Stacks to 50" and the weight as two small chips under the dice. Clear, but says nothing about how many you have.</div></div>
</div>
</div></body></html>`;

mkdirSync(`${root}design/review`, { recursive: true });
const file = `${root}design/review/75-icons-off-and-stacks.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1780, height: 1200 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(600);
await page.screenshot({ path: `${root}design/review/75-icons-off-and-stacks.png`, fullPage: true });
await browser.close();
console.log("board 75 written");
