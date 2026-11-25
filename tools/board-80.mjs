// Board 80 (owner 2026-11-24, after 77–79: "ditch icons, no more icons"; picked directions 1 and 2 to board).
// Text-only item cards: (1) game tooltip, centred, colour carries meaning; (2) ledger, names left, values right.
// Both keep the dice line the owner liked (big formula, damage type written in its colour) and a tidier footer.
// → design/review/80-no-icons.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pub = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/${p}`).href;
const S = { str: "#e07a7a", dex: "#5fd08a", con: "#e0a35a", int: "#7cc8ff", wis: "#c8a0ff", hp: "#e05a5a" };

// The three sample items, as plain data both layouts read.
const ITEMS = [
  {
    name: "Stormcaller's Gauntlet", sub: "Epic Gauntlet", rar: "epic", art: "icons/equipment/hand/gauntlet-armored-blue.webp", weight: "1 lb", level: "Lv 8",
    dice: { f: "2d6 + 3", type: "Lightning", c: "#7cc8ff", range: "5–15", adv: true },
    bonus: [["+1", "Dexterity Modifier", S.dex], ["+10%", "Intelligence", S.int, "carried"], ["+2", "Constitution", S.con, "", "LOCKED"]],
    unknown: 1, powers: ["Strikes against wet targets arc to one more enemy within 10 ft."],
    charges: { n: 2, max: 3, rule: "Refills every 3 turns" }, flavor: "Forged in the eye of a dying storm."
  },
  {
    name: "Javelin", sub: "Common Weapon", rar: "common", art: "icons/weapons/polearms/javelin-simple.webp", weight: "2 lb",
    dice: { f: "1d6", mod: ["STR", S.str], type: "Piercing", c: "#c9ced8", range: "1–6 + Strength" },
    grants: [["Weapon", "slot"]], flavor: "Light shaft, iron tip, made to be thrown."
  },
  {
    name: "Herbal Draught", sub: "Uncommon Potion", rar: "uncommon", art: "icons/consumables/potions/bottle-bulb-corked-green.webp", weight: "0.1 lb",
    dice: { f: "2d4 + 2", type: "Healing", c: "#5fd08a", range: "4–10" },
    bonus: [["+2d4", "Health", S.hp, "when used"]], grants: [["+7", "Inventory cells", "equipped"], ["+2", "Skill slots"]], stack: "×12"
  }
];

const head = (it) => `<div class="ch"><div><b class="cn" style="color:var(--bxf-rarity-${it.rar}-name)">${it.name}</b><span class="cs" style="color:var(--bxf-rarity-${it.rar}-name)">${it.sub}</span></div><span class="cw"><img class="ca" src="${pub(it.art)}">${it.stack ? `<i class="cnt">${it.stack}</i>` : ""}</span></div>`;
const sep = `<div class="sep"><i></i></div>`;
const chip = (m) => (m ? `<span class="mod" style="--c:${m[1]}">+${m[0]}</span>` : "");
const adv = (d) => (d.adv ? ` · <b class="adv">Advantage</b>` : "");
const tag = (t) => (t ? ` <span class="lk">${t}</span>` : "");
const foot = (it) => `${sep}<div class="foot"><span>${it.weight}${it.level ? ` · <b class="lv">${it.level}</b>` : ""}</span><button class="use">Use</button></div>`;
const charges = (ch, centre) => (ch ? `<div class="chg${centre ? " c" : ""}"><div class="chh"><b>${ch.n}/${ch.max}</b> charges <span>· ${ch.rule}</span></div><div class="bar">${Array.from({ length: ch.max }, (_, i) => `<i class="${i < ch.n ? "on" : ""}"></i>`).join("")}</div></div>` : "");
const flavor = (it) => (it.flavor ? `<div class="fl">${it.flavor}</div>` : "");

// 1 · Game tooltip: centred, colour carries meaning, thin dividers between groups.
const tooltip = (it) => {
  const d = it.dice;
  const groups = [
    `<div class="t-dice"><b>${d.f}${chip(d.mod)}</b><span><i style="color:${d.c}">${d.type}</i> · ${d.range}${adv(d)}</span></div>`,
    [...(it.bonus ?? []).map(([v, n, c, note, t]) => `<div class="t-ln"><b class="v">${v}</b> <span style="color:${c}">${n}</span>${note ? ` <em>${note}</em>` : ""}${tag(t)}</div>`),
      ...(it.grants ?? []).map(([v, n, note]) => `<div class="t-ln g"><b>${v}</b> ${n ?? ""}${note ? ` <em>${note}</em>` : ""}</div>`),
      ...Array.from({ length: it.unknown ?? 0 }, () => `<div class="t-ln u">Unknown property</div>`)].join(""),
    (it.powers ?? []).map((p) => `<div class="t-ln p">${p}</div>`).join(""),
    charges(it.charges, true),
    flavor(it)
  ].filter(Boolean);
  return `<div class="card t r-${it.rar}">${head(it)}${sep}${groups.join(sep)}${foot(it)}</div>`;
};

// 2 · Ledger: names left, values lined up right; powers and flavour as text under it.
const ledger = (it) => {
  const d = it.dice;
  const rows = [
    ...(it.bonus ?? []).map(([v, n, c, note, t]) => `<div class="l-row"><span><span style="color:${c}">${n}</span>${note ? ` <em>${note}</em>` : ""}${tag(t)}</span><b class="v">${v}</b></div>`),
    ...(it.grants ?? []).map(([v, n, note]) => (n === "slot" ? `<div class="l-row"><span class="g">Slot</span><b>${v}</b></div>` : `<div class="l-row"><span class="g">${n}${note ? ` <em>${note}</em>` : ""}</span><b>${v}</b></div>`)),
    ...Array.from({ length: it.unknown ?? 0 }, () => `<div class="l-row u"><span>Unknown property</span><b>?</b></div>`)
  ].join("");
  const groups = [
    `<div class="l-dice"><b>${d.f}${chip(d.mod)}</b><span><i style="color:${d.c}">${d.type}</i> · ${d.range}${adv(d)}</span></div>`,
    rows ? `<div class="l-rows">${rows}</div>` : "",
    (it.powers ?? []).map((p) => `<div class="l-p">${p}</div>`).join(""),
    charges(it.charges, false),
    flavor(it)
  ].filter(Boolean);
  return `<div class="card l r-${it.rar}">${head(it)}${sep}${groups.join(sep)}${foot(it)}</div>`;
};

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1080px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:#d9b25a;color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5}.lead b,.note b{color:#fff}.note{font-size:13.5px;color:#aab2c3;max-width:980px}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:14px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:#d9b25a;color:#1a1406;font-size:16px}
.h2 span{font:600 12px var(--bxf-font-sans);letter-spacing:.1em;color:#d9b25a;text-transform:uppercase}
.row{display:flex;gap:28px;align-items:flex-start}
.card{width:300px;background:linear-gradient(#161b26,#0b0f18);border:1px solid #3b4252;padding:14px 16px;display:flex;flex-direction:column;gap:9px;box-sizing:border-box}
.card.r-epic{border-color:#4a3d7a;background:linear-gradient(#1b1733,#0b0c1c)}.card.r-uncommon{border-color:#2f6b45;background:linear-gradient(#10231a,#0b1210)}
.ch{display:flex;justify-content:space-between;gap:10px}.ch>div{display:flex;flex-direction:column}
.cn{font:700 18px var(--bxf-font-display);letter-spacing:.08em;text-transform:uppercase}.cs{font-size:12.5px}
.cw{position:relative;flex:none}.ca{width:58px;height:58px;border:1px solid #2c3652;background:#070b15;display:block}
.cnt{position:absolute;right:-4px;bottom:-4px;font:700 13px var(--bxf-font-display);font-style:normal;background:#070b15;border:1px solid var(--bxf-rarity-uncommon-name);padding:0 4px}
.sep{height:1px;background:linear-gradient(90deg,transparent,#3a4566,transparent);position:relative}
.foot{display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:#8b95a8;min-height:24px}.lv{color:#e07a7a;font-weight:600}
.use{height:24px;padding:0 10px;border:0;border-radius:0;background:#d9b25a;color:#1a1406;font:700 11.5px var(--bxf-font-sans);width:auto;flex:none}
.mod{display:inline-flex;align-items:center;height:18px;padding:0 5px;margin-left:7px;border:1px solid var(--c);color:var(--c);background:color-mix(in srgb,var(--c) 14%,transparent);font:700 11px var(--bxf-font-sans);letter-spacing:.04em}
.adv{color:#5fd08a;font-weight:600}
.lk{font:700 9px var(--bxf-font-sans);letter-spacing:.06em;border:1px solid #5b6478;color:#8b95a8;padding:0 4px;vertical-align:1px}
em{color:#7d879a;font-style:normal;font-size:11.5px}
.v{color:#5fd08a}
.fl{font-size:12.5px;font-style:italic;color:#9aa3b5;line-height:1.45}
.chg{display:flex;flex-direction:column;gap:5px}.chg.c{align-items:center}.chh{font-size:12.5px;color:#c9d1e0}.chh b{font:700 15px var(--bxf-font-display);color:#fff}.chh span{color:#7d879a}
.bar{display:flex;gap:3px;width:100%}.bar i{flex:1;height:4px;background:#2a2540}.bar i.on{background:var(--bxf-rarity-epic-name)}
/* 1 · tooltip */
.t .t-dice,.t .t-ln,.t .fl{text-align:center}
.t-dice{display:flex;flex-direction:column;align-items:center;gap:3px}.t-dice>b,.l-dice>b{font:700 23px var(--bxf-font-display);line-height:1;display:flex;align-items:center}
.t-dice>span,.l-dice>span{font-size:12px;color:#7d879a}.t-dice i,.l-dice i{font-style:normal;font-weight:600;font-size:13px}
.t-ln{font-size:13.5px;line-height:1.55}.t-ln.g{color:#d8c79a}.t-ln.g b{color:#d9b25a}.t-ln.u{color:#6f788a;font-style:italic}.t-ln.p{color:#e8c66a;font-size:13px;line-height:1.45}
/* 2 · ledger */
.l-dice{display:flex;flex-direction:column;gap:3px}
.l-rows{display:flex;flex-direction:column}
.l-row{display:flex;justify-content:space-between;align-items:baseline;gap:10px;font-size:13.5px;padding:3px 0;border-bottom:1px solid rgba(255,255,255,.05)}.l-row:last-child{border-bottom:0}
.l-row>b{font:700 14px var(--bxf-font-display);white-space:nowrap}.l-row .g{color:#d8c79a}.l-row.u{color:#6f788a;font-style:italic}.l-row.u b{color:#6f788a}
.l-p{font-size:13px;color:#e8c66a;line-height:1.45;padding-left:9px;border-left:2px solid rgba(217,178,90,.5)}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>80</b>Item cards without icons</div>
<div class="lead">No icons on the rows. Colour and layout do the work: values green, stat names in their stat colour, item mechanics in pale gold, powers in gold, unknown in grey. Both keep your dice line (big formula, damage type written in its colour) and a tidier footer: weight · level needed, charges as 2/3 with one short line.</div>
<div class="h2"><i>1</i>Game tooltip <span>recommended</span></div>
<div class="row">${ITEMS.map(tooltip).join("")}</div>
<div class="note">Everything centred, groups split by thin lines. Reads like loot in an RPG; long powers wrap centred too.</div>
<div class="h2"><i>2</i>Ledger</div>
<div class="row">${ITEMS.map(ledger).join("")}</div>
<div class="note">Names on the left, values lined up on the right, so two items compare at a glance. Calmer and more "modern app".</div>
</div></body></html>`;

const file = `${root}design/review/80-no-icons.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1160, height: 900 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}design/review/80-no-icons.png`, fullPage: true });
await browser.close();
console.log("board 80 written");
