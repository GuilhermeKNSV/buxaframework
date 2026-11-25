// Board 77 (owner 2026-11-24, after audit board 76: "Dice + icons first"; "pretty and modern but don't bloat").
// (1) The dice / damage line, with and without an owner; (2) one icon style for every row (grant rows match stat rows).
// Glyphs are Foundry's and dnd5e's own filled icons. → design/review/77-dice-and-icons.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pub = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/${p}`).href;
const sys = (p) => pathToFileURL(`D:/Foundrydata/Data/systems/dnd5e/icons/svg/${p}.svg`).href;
const C = { str: "#e07a7a", dex: "#5fd08a", con: "#e0a35a", int: "#7cc8ff", wis: "#c8a0ff", cha: "#ff9ec8", gold: "#d9b25a" };
const DMG = { piercing: "#c9ced8", lightning: "#7cc8ff", healing: "#5fd08a", fire: "#ff8a4c" };

// One icon style: a filled glyph on a square tinted with the colour of what it is about.
const ico = (src, color, big = false) => `<span class="ic${big ? " big" : ""}" style="--c:${color}"><img src="${src}"></span>`;
const fa = (cls, color) => `<span class="ic" style="--c:${color}"><i class="fa-solid ${cls}"></i></span>`;

const head = (name, sub, art, rar) => `<div class="ch"><div><b class="cn" style="color:var(--bxf-rarity-${rar}-name)">${name}</b><span class="cs" style="color:var(--bxf-rarity-${rar}-name)">${sub}</span></div><img class="ca" src="${pub(art)}"></div><div class="sep"></div>`;
const card = (body, rar = "common", foot = "2 lb", w = "") => `<div class="card r-${rar} ${w}">${body}<div class="sep"></div><div class="foot"><span>${foot}</span><button class="use">Use</button></div></div>`;
const jav = (dice) => card(`${head("Javelin", "Common Weapon", "icons/weapons/polearms/javelin-simple.webp", "common")}${dice}`);
const gaunt = (dice) => card(`${head("Stormcaller's Gauntlet", "Epic Gauntlet", "icons/equipment/hand/gauntlet-armored-blue.webp", "epic")}${dice}`, "epic", "1 lb");

// ---- 1. Dice line variants ----
const now = {
  free: `<div class="dn"><b>1d6 + Strength modifier</b> <span>Piercing</span></div>`,
  own: `<div class="dn"><b>2d6 + 3</b> <span>Lightning Damage</span> <em>[5–15]</em></div><div class="adv0">Rolled with advantage</div>`
};
const stat = (k, t) => `<span class="mod" style="--c:${C[k]}">+${t}</span>`;
const adv = `<span class="tg adv"><i class="fa-solid fa-angles-up"></i>ADV</span>`;
// A · Damage icon, dice, chips (recommended)
const A = {
  free: `<div class="da">${ico(sys("damage/piercing"), DMG.piercing)}<b>1d6</b>${stat("str", "STR")}<span class="dt" style="color:${DMG.piercing}">Piercing</span><span class="rg">1–6</span></div>`,
  own: `<div class="da">${ico(sys("damage/lightning"), DMG.lightning)}<b>2d6 + 3</b><span class="dt" style="color:${DMG.lightning}">Lightning</span><span class="rg">5–15</span>${adv}</div>`
};
// B · Dice tile
const tile = (die, f, sub, color) => `<div class="db"><span class="tile" style="--c:${color}"><i class="fa-solid fa-dice-${die === "d6" ? "six" : "d20"}"></i><em>${die}</em></span><div><b>${f}</b><span>${sub}</span></div></div>`;
const B = {
  free: tile("d6", `1d6 ${stat("str", "STR")}`, `<i style="color:${DMG.piercing}">Piercing</i> · 1–6 + Strength`, DMG.piercing),
  own: tile("d6", "2d6 + 3", `<i style="color:${DMG.lightning}">Lightning</i> · 5–15 · ${adv}`, DMG.lightning)
};
// C · Like a stat row
const Cv = {
  free: `<div class="dc">${ico(sys("damage/piercing"), DMG.piercing)}<b>1d6${stat("str", "STR")}</b> Piercing</div>`,
  own: `<div class="dc">${ico(sys("damage/lightning"), DMG.lightning)}<b>2d6 + 3</b> Lightning <em>5–15</em>${adv}</div>`
};

// ---- 2. Icons ----
const row = (icon, val, text, note = "") => `<div class="gl">${icon}<b>${val}</b> ${text}${note ? ` <em>${note}</em>` : ""}</div>`;
const oldIc = (d, c) => `<span class="oic" style="--c:${c}"><svg viewBox="0 0 24 24"><path d="${d}"/></svg></span>`;
const P = { worn: "M7 4l5 3 5-3 3 4-3 3v9H7v-9L4 8z", cells: "M4 4h16v16H4zM4 12h16M12 4v16", skill: "M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z", passive: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 3", key: "M14 10a4 4 0 1 0-1.2 2.8L20 20M17 17l2-2M15 19l1.5-1.5" };
const g = C.gold;
const before = card(`${head("Herbal Draught", "Uncommon Potion", "icons/consumables/potions/bottle-bulb-corked-green.webp", "uncommon")}
  ${row(ico(pub("icons/svg/wingfoot.svg"), C.dex), "+1", "Dexterity")}
  ${row(oldIc(P.cells, "#5fd08a"), "+7", "Inventory cells", "while equipped")}
  ${row(oldIc(P.skill, "#5fd08a"), "+2", "Skill slots", "while carried")}
  ${row(oldIc(P.passive, "#5fd08a"), "+3", "Passive slots", "while carried")}
  ${row(oldIc(P.worn, "#8b95a8"), "Weapon", "", "equipment slot")}
  ${row(oldIc(P.key, "#5fd08a"), "Old Cellar Door", "opens")}
  <div class="gl"><span class="b">◇</span><i class="unk">Unknown property</i></div>
  <div class="gl"><span class="b gold">★</span>Heals a little more at night.</div>`, "uncommon", "0.1 lb");
const after = card(`${head("Herbal Draught", "Uncommon Potion", "icons/consumables/potions/bottle-bulb-corked-green.webp", "uncommon")}
  ${row(ico(pub("icons/svg/wingfoot.svg"), C.dex), "+1", "Dexterity")}
  ${row(ico(sys("items/container"), g), "+7", "Inventory cells", "equipped")}
  ${row(ico(sys("items/feature"), g), "+2", "Skill slots")}
  ${row(ico(pub("icons/svg/aura.svg"), g), "+3", "Passive slots")}
  ${row(ico(sys("items/weapon"), "#c9ced8"), "Weapon", "slot")}
  ${row(fa("fa-key", g), "Opens", "Old Cellar Door")}
  <div class="gl"><span class="ic dim"><i class="fa-solid fa-question"></i></span><i class="unk">Unknown property</i></div>
  <div class="gl"><span class="ic" style="--c:${g}"><i class="fa-solid fa-star"></i></span>Heals a little more at night.</div>`, "uncommon", "0.1 lb");

const set = [
  [sys("items/equipment"), "Armor slot"], [sys("items/weapon"), "Weapon slot"], [sys("items/container"), "Inventory cells"], [sys("items/feature"), "Skill slots"],
  [pub("icons/svg/aura.svg"), "Passive slots"], [pub("icons/svg/item-bag.svg"), "Gives a bag"], [pub("icons/svg/padlock.svg"), "Who can open"], ["fa:fa-key", "Opens a lock"],
  [sys("items/spell"), "Teaches"], [pub("icons/svg/upgrade.svg"), "Unlocks"], ["fa:fa-star", "Item power"], ["fa:fa-question", "Unknown"]
].map(([s, t]) => `<div class="si">${s.startsWith("fa:") ? fa(s.slice(3), t === "Unknown" ? "#5b6478" : g).replace('class="ic"', 'class="ic big"') : ico(s, t.endsWith("slot") ? "#c9ced8" : g, true)}<span>${t}</span></div>`).join("");
const dmg = Object.entries({ piercing: "#c9ced8", slashing: "#c9ced8", bludgeoning: "#c9ced8", fire: "#ff8a4c", cold: "#9fe3ff", lightning: "#7cc8ff", thunder: "#a0b4ff", acid: "#b5e04a", poison: "#8fd14f", necrotic: "#a68cff", radiant: "#ffd36a", psychic: "#ff8ad8", force: "#d27cff", healing: "#5fd08a" })
  .map(([k, c]) => `<div class="si">${ico(sys(`damage/${k}`), c, true)}<span>${k[0].toUpperCase() + k.slice(1)}</span></div>`).join("");

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1700px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:#d9b25a;color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1620px}.lead b,.note b{color:#fff}.note{font-size:13.5px;color:#aab2c3}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:14px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:#d9b25a;color:#1a1406;font-size:16px}
.row{display:flex;gap:28px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px;width:300px}
.cap{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.cap.gold{color:#d9b25a}
.card{width:300px;background:linear-gradient(#161b26,#0b0f18);border:1px solid #3b4252;padding:14px 16px;display:flex;flex-direction:column;gap:8px;box-sizing:border-box}
.card.r-epic{border-color:#4a3d7a;background:linear-gradient(#1b1733,#0b0c1c)}.card.r-uncommon{border-color:#2f6b45;background:linear-gradient(#10231a,#0b1210)}
.ch{display:flex;justify-content:space-between;gap:10px}.ch>div{display:flex;flex-direction:column}
.cn{font:700 18px var(--bxf-font-display);letter-spacing:.08em;text-transform:uppercase}.cs{font-size:12.5px}
.ca{width:58px;height:58px;border:1px solid #2c3652;background:#070b15}
.sep{height:1px;background:linear-gradient(90deg,transparent,#3a4566,transparent)}
.foot{display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:#8b95a8;min-height:24px}
.use{height:24px;padding:0 10px;border:0;border-radius:0;background:#d9b25a;color:#1a1406;font:700 11.5px var(--bxf-font-sans);width:auto;flex:none}
.ic{flex:none;width:18px;height:18px;display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--c);background:color-mix(in srgb,var(--c) 22%,#0b0f18)}
.ic img{width:13px;height:13px;border:0}.ic i{font-size:9.5px;color:#fff}.ic.big{width:34px;height:34px}.ic.big img{width:24px;height:24px}.ic.big i{font-size:16px}
.ic.dim{--c:#4a5162;opacity:.8}.ic.dim i{color:#8b95a8}
.oic{flex:none;width:16px;height:16px;border:1px solid var(--c);display:inline-flex;align-items:center;justify-content:center}.oic svg{width:12px;height:12px;fill:none;stroke:var(--c);stroke-width:1.6}
.gl{display:flex;align-items:center;gap:6px;font-size:13px;color:#e6e9f0;min-height:20px}.gl b{color:var(--bxf-valid,#5fd08a)}.gl em{color:#8b95a8;font-style:normal;font-size:11.5px}
.gl .b{width:16px;text-align:center;color:#8b95a8}.gl .b.gold{color:#d9b25a}.unk{color:#8b95a8}
.dn b{font:700 19px var(--bxf-font-display)}.dn span{font-size:12.5px}.dn em{color:#8b95a8;font-style:normal;font-size:12px}.adv0{font-size:11px;color:#8b95a8}
.mod{display:inline-flex;align-items:center;height:18px;padding:0 5px;margin-left:5px;border:1px solid var(--c);color:var(--c);background:color-mix(in srgb,var(--c) 14%,transparent);font:700 11px var(--bxf-font-sans);letter-spacing:.04em;vertical-align:3px}
.tg{display:inline-flex;align-items:center;gap:4px;height:18px;padding:0 5px;border:1px solid #5fd08a;color:#5fd08a;font:700 10px var(--bxf-font-sans);letter-spacing:.06em}.tg i{font-size:9px}
.da{display:flex;align-items:center;gap:7px;flex-wrap:wrap}.da .ic{width:24px;height:24px}.da .ic img{width:17px;height:17px}.da b{font:700 21px var(--bxf-font-display);line-height:1}.da .mod{margin-left:-2px;vertical-align:0}
.dt{font:600 13px var(--bxf-font-sans)}.rg{margin-left:auto;color:#7d879a;font-size:11.5px}.da .tg{margin-left:0}
.db{display:flex;gap:10px;align-items:center}.tile{flex:none;width:44px;height:44px;border:1px solid var(--c);background:color-mix(in srgb,var(--c) 14%,#0b0f18);display:flex;flex-direction:column;align-items:center;justify-content:center}
.tile>i{font-size:20px;color:var(--c)}.tile em{font:700 9.5px var(--bxf-font-sans);font-style:normal;color:#aab2c3;letter-spacing:.06em}
.db>div{display:flex;flex-direction:column;gap:3px}.db b{font:700 21px var(--bxf-font-display);line-height:1}.db>div>span{font-size:12px;color:#8b95a8;display:flex;align-items:center;gap:5px}.db i{font-style:normal;font-weight:600}
.dc{display:flex;align-items:center;gap:6px;font-size:13px}.dc b{font:700 15px var(--bxf-font-display)}.dc em{color:#7d879a;font-style:normal;font-size:11.5px;margin-left:auto}
.sets{display:grid;grid-template-columns:repeat(12,1fr);gap:10px;width:1180px}.si{display:flex;flex-direction:column;align-items:center;gap:5px;font-size:11.5px;color:#aab2c3;text-align:center}
.sets.d{grid-template-columns:repeat(14,1fr);width:1180px}
`;

const variant = (cap, v, note, gold = false) => `<div class="col"><div class="cap${gold ? " gold" : ""}">${cap}</div>${jav(v.free)}${gaunt(v.own)}<div class="note">${note}</div></div>`;
const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>77</b>Dice line · one icon style</div>
<div class="lead"><b>1.</b> The roll line: the dice stay big, the modifier becomes a small chip in the stat's colour, the damage type gets its icon and colour. Top card: no owner (compendium, sidebar). Bottom: owned, rolled with advantage. <b>2.</b> Every row icon becomes a filled glyph on a tinted square, like the stat icons. Glyphs come from Foundry and dnd5e, so nothing new to download.</div>

<div class="h2"><i>1</i>The dice line</div>
<div class="row">
  ${variant("Now", now, "The modifier is spelled out as the title; advantage is a grey sentence; the range sits in brackets.")}
  ${variant("A · Damage icon, dice, chips · recommended", A, "One line: damage icon, the dice, <b>+STR</b> as a chip, the type in its colour, the range quiet on the right. Advantage is a small chip. Owned, the modifier turns into its number.", true)}
  ${variant("B · Dice tile", B, "A die tile on the left, formula big, the rest underneath. The most \"game\" look, but a second line on every weapon.")}
  ${variant("C · Same as a stat row", Cv, "Looks exactly like the +2 Wisdom rows. Quietest; the roll no longer stands out from the bonuses.")}
</div>

<div class="h2"><i>2</i>One icon style</div>
<div class="row">
  <div class="col"><div class="cap">Now · two styles and three bullets</div>${before}<div class="note">Stat icons are filled glyphs; grant icons are thin outlines; ◇ and ★ as bullets.</div></div>
  <div class="col"><div class="cap gold">After · one style</div>${after}<div class="note">Every row: a filled glyph on a square. Stat colour for stats, gold for item mechanics, steel for slots, grey ? for unknown. Notes shortened: "while carried" is the default, so only "equipped" is said.</div></div>
  <div class="col" style="width:600px"><div class="cap">Item mechanics</div><div class="sets" style="grid-template-columns:repeat(6,1fr);width:600px">${set}</div>
  <div class="cap" style="margin-top:14px">Damage types (dnd5e's own icons)</div><div class="sets d" style="grid-template-columns:repeat(7,1fr);width:600px">${dmg}</div>
  <div class="note">Hover cards use the same icons instead of ◇ and ★.</div></div>
</div>
</div></body></html>`;

const file = `${root}design/review/77-dice-and-icons.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1780, height: 1200 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}design/review/77-dice-and-icons.png`, fullPage: true });
await browser.close();
console.log("board 77 written");
