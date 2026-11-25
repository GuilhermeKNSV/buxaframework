// Board 79 (owner 2026-11-24, after board 78: "not icons only… a hybrid of both; I don't like just icons for resources or stats; bare looks cheap").
// Boxed icons stay; the words stay and take colour (like the damage type). Based on board 78: picked B without the die tile; "icons without borders and coloured
// background, just the icon — can you change their colours?". Yes: a CSS mask paints any one-colour SVG in any colour.
// Shows the whole card with bare coloured icons, at two colour rules. → design/review/79-words-and-icons.png
import { writeFileSync, readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pub = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/${p}`).href;
const sys = (p) => pathToFileURL(`D:/Foundrydata/Data/systems/dnd5e/icons/svg/${p}.svg`).href;
const S = { str: "#e07a7a", dex: "#5fd08a", con: "#e0a35a", int: "#7cc8ff", wis: "#c8a0ff" };
const GOLD = "#d9b25a", STEEL = "#aeb6c4", MUTED = "#8b95a8";

// Bare icon: the glyph alone, painted through a mask in any colour.
// Masks need same-origin pictures; in Foundry they are, here the SVG is inlined as a data URL.
const dataUrl = (src) => `data:image/svg+xml;base64,${readFileSync(fileURLToPath(src)).toString("base64")}`;
const bare = (src0, c, src = dataUrl(src0)) => `<span class="bi" style="--c:${c};-webkit-mask-image:url('${src}');mask-image:url('${src}')"></span>`;
const boxed = (src, c) => `<span class="ic" style="--c:${c}"><img src="${src}"></span>`;
const head = (name, sub, art, rar) => `<div class="ch"><div><b class="cn" style="color:var(--bxf-rarity-${rar}-name)">${name}</b><span class="cs" style="color:var(--bxf-rarity-${rar}-name)">${sub}</span></div><img class="ca" src="${pub(art)}"></div><div class="sep"></div>`;
const dice = (f, type, color, rest) => `<div class="dl"><b>${f}</b><span><i style="color:${color}">${type}</i>${rest}</span></div>`;
const chip = (k, t) => `<span class="mod" style="--c:${S[k]}">+${t}</span>`;
const adv = `<span class="tg"><i class="fa-solid fa-angles-up"></i>ADV</span>`;
const row = (icon, val, text, note = "", c = "") => `<div class="gl">${icon}<b>${val}</b> ${c ? `<span style="color:${c}">${text}</span>` : text}${note ? ` <em>${note}</em>` : ""}</div>`;
const tile = `<span class="tile"><i class="fa-solid fa-dice-six"></i><em>d6</em></span>`;

// tileOn: the die tile from board 77 B (owner's screenshot) or not.
const card = (tileOn) => {
  const I = boxed;
  const d = dice("2d6 + 3", "Lightning", "#7cc8ff", ` · 5–15 ${adv}`);
  return `<div class="card r-epic">${head("Stormcaller's Gauntlet", "Epic Gauntlet", "icons/equipment/hand/gauntlet-armored-blue.webp", "epic")}
  ${tileOn ? `<div class="dw">${tile}${d}</div>` : d}
  ${row(I(pub("icons/svg/wingfoot.svg"), S.dex), "+1", "Dexterity Modifier", "", S.dex)}
  ${row(I(pub("icons/svg/book.svg"), S.int), "+10%", "Intelligence", "", S.int)}
  ${row(I(pub("icons/svg/regen.svg"), S.con), "+2", "Constitution", '<span class="lk">LOCKED</span>', S.con)}
  ${row(I(sys("items/container"), GOLD), "+7", "Inventory cells", "equipped")}
  ${row(I(sys("items/feature"), GOLD), "+2", "Skill slots")}
  ${row(I(sys("items/weapon"), STEEL), "Weapon", "slot")}
  <div class="gl"><span class="b">★</span>Strikes against wet targets arc to one more enemy.</div>
  <div class="sep"></div><div class="foot"><span>1 lb</span><button class="use">Use</button></div></div>`;
};
const javelin = `<div class="card">${head("Javelin", "Common Weapon", "icons/weapons/polearms/javelin-simple.webp", "common")}
  ${dice(`1d6 ${chip("str", "STR")}`, "Piercing", "#c9ced8", " · 1–6 + Strength")}
  ${row(boxed(sys("items/weapon"), STEEL), "Weapon", "slot")}
  <div class="sep"></div><div class="foot"><span>2 lb</span><button class="use">Use</button></div></div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1400px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:#d9b25a;color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5}.lead b,.note b{color:#fff}.note{font-size:13.5px;color:#aab2c3}
.row{display:flex;gap:28px;align-items:flex-start}.col{display:flex;flex-direction:column;gap:8px;width:300px}
.cap{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.cap.gold{color:#d9b25a}
.card{width:300px;background:linear-gradient(#161b26,#0b0f18);border:1px solid #3b4252;padding:14px 16px;display:flex;flex-direction:column;gap:8px;box-sizing:border-box}
.card.r-epic{border-color:#4a3d7a;background:linear-gradient(#1b1733,#0b0c1c)}
.ch{display:flex;justify-content:space-between;gap:10px}.ch>div{display:flex;flex-direction:column}
.cn{font:700 18px var(--bxf-font-display);letter-spacing:.08em;text-transform:uppercase}.cs{font-size:12.5px}
.ca{width:58px;height:58px;border:1px solid #2c3652;background:#070b15}
.sep{height:1px;background:linear-gradient(90deg,transparent,#3a4566,transparent)}
.foot{display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:#8b95a8;min-height:24px}
.use{height:24px;padding:0 10px;border:0;border-radius:0;background:#d9b25a;color:#1a1406;font:700 11.5px var(--bxf-font-sans);width:auto;flex:none}
.ic{flex:none;width:18px;height:18px;display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--c);background:color-mix(in srgb,var(--c) 22%,#0b0f18)}.ic img{width:13px;height:13px;border:0}
.dw{display:flex;gap:10px;align-items:center}.tile{flex:none;width:44px;height:44px;border:1px solid #7cc8ff;background:color-mix(in srgb,#7cc8ff 14%,#0b0f18);display:flex;flex-direction:column;align-items:center;justify-content:center}.tile>i{font-size:20px;color:#7cc8ff}.tile em{font:700 9.5px var(--bxf-font-sans);font-style:normal;color:#aab2c3}
.bi{flex:none;width:16px;height:16px;background:var(--c);-webkit-mask-size:contain;mask-size:contain;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;-webkit-mask-position:center;mask-position:center}
.gl{display:flex;align-items:center;gap:7px;font-size:13px;color:#e6e9f0;min-height:20px}.gl b{color:#5fd08a}.gl em{color:#8b95a8;font-style:normal;font-size:11.5px}
.gl .b{width:16px;text-align:center;color:#d9b25a}.lk{font:700 9px var(--bxf-font-sans);letter-spacing:.06em;border:1px solid #5b6478;color:#8b95a8;padding:0 4px}
.dl{display:flex;flex-direction:column;gap:3px}.dl>b{font:700 22px var(--bxf-font-display);line-height:1;display:flex;align-items:center}
.dl>span{font-size:12px;color:#7d879a;display:flex;align-items:center;gap:5px}.dl i{font-style:normal;font-weight:600;font-size:13px}
.mod{display:inline-flex;align-items:center;height:18px;padding:0 5px;margin-left:6px;border:1px solid var(--c);color:var(--c);background:color-mix(in srgb,var(--c) 14%,transparent);font:700 11px var(--bxf-font-sans);letter-spacing:.04em}
.tg{display:inline-flex;align-items:center;gap:4px;height:17px;padding:0 5px;border:1px solid #5fd08a;color:#5fd08a;font:700 10px var(--bxf-font-sans);letter-spacing:.06em}.tg i{font-size:9px}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>79</b>Words and icons together</div>
<div class="lead">The boxed icons stay as they are today, nothing is replaced by an icon alone. The words stay too; what changes is colour: the stat name takes its stat colour, like "Lightning" on the dice line. Grant rows get the filled glyphs in the same box as stats.</div>
<div class="row">
  <div class="col"><div class="cap gold">A · Dice without the tile · recommended</div>${card(false)}<div class="note">The roll is big on its own; the card stays lean.</div></div>
  <div class="col"><div class="cap">B · Dice with the tile (your screenshot)</div>${card(true)}<div class="note">More "game", one more box on every weapon.</div></div>
  <div class="col"><div class="cap">No owner</div>${javelin}<div class="note">+STR chip until someone holds it.</div></div>
</div>
</div></body></html>`;

const file = `${root}design/review/79-words-and-icons.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1480, height: 900 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}design/review/79-words-and-icons.png`, fullPage: true });
await browser.close();
console.log("board 79 written");
