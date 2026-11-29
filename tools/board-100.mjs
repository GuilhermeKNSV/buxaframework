// Board 100 (owner 2026-11-29): Summons (a configurable Summon sheet, summoned by items / skills, upkeep, auras,
// managing them on the scene) and the expanded Economy (several currencies, balances, exchange, item → number).
// → design/review/100-summons-economy.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const IMG = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/mystery-man.svg").href;
const MAP = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/ui/backgrounds/setup.webp").href;
const seg = (opts, on) => `<span class="seg">${opts.map((o, i) => `<span${i === on ? ' class="on"' : ""}>${o}</span>`).join("")}</span>`;
const h2 = (n, t) => `<div class="h2"><i>${n}</i>${t}</div>`;
const cap = (t) => `<div class="cap2 gold">${t}</div>`;
const note = (t) => `<div class="note">${t}</div>`;
const push = (t) => `<div class="fix"><b class="gold">Decision:</b> ${t}</div>`;
const fr = (l, v) => `<div class="fr"><span class="lbl">${l}</span>${v}</div>`;
const inp = (t) => `<span class="in">${t}</span>`;
const sw = (on) => `<span class="sw${on ? " on" : ""}"></span>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1600px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1500px}.note{font-size:12.5px;color:#8b95a8}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:14px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px}
.cap2{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.gold{color:${GOLD}}.dim{color:#8b95a8}
.fix{border-left:3px solid ${GOLD};background:#1a1f2b;padding:10px 14px;font-size:14px;line-height:1.55;max-width:520px}
.pan{background:#0d1220;border:1px solid #1c2438;padding:12px;display:flex;flex-direction:column;gap:9px}.cap{font:700 14px var(--bxf-font-sans)}
.seg{display:inline-flex;border:1px solid #2c3652;align-self:flex-start}.seg span{padding:4px 9px;font:600 12px var(--bxf-font-sans);color:#c9d1e0}.seg .on{background:${GOLD};color:#1a1406}
.fr{display:flex;align-items:center;gap:8px;font-size:13px;flex-wrap:wrap}.lbl{width:110px;font-size:12px;color:#8b95a8}.in{border:1px solid #3a4566;padding:4px 8px;font-size:12.5px}
.sw{width:30px;height:16px;border:1px solid #3a4566;position:relative;display:inline-block}.sw::after{content:"";position:absolute;left:2px;top:2px;width:10px;height:10px;background:#8b95a8}.sw.on{border-color:${GOLD}}.sw.on::after{left:16px;background:${GOLD}}
.sheet{width:520px;background:#0a0d14;border:1px solid #1c2438;display:flex;flex-direction:column}
.sh{display:flex;gap:12px;padding:12px;border-bottom:1px solid #1c2438;align-items:center}.sh img{width:56px;height:56px;background:#222;border:2px solid #7cc8ff}.sh b{display:block;font:700 20px var(--bxf-font-display);letter-spacing:.06em}.sh span{font-size:12px;color:#7cc8ff}
.badge{margin-left:auto;font-size:11px;border:1px solid #7cc8ff;color:#7cc8ff;padding:2px 8px;text-transform:uppercase;letter-spacing:.08em}
.attrs{display:flex;gap:6px;padding:12px}.attr{flex:1;border:1px solid #2c3652;padding:8px;text-align:center}.attr b{display:block;font:700 22px var(--bxf-font-display)}.attr span{font-size:11px;color:#8b95a8;text-transform:uppercase;letter-spacing:.08em}
.hp{margin:0 12px 10px;height:10px;background:#1c2438}.hp div{height:100%;width:70%;background:#c04848}
.sec{border-top:1px solid #1c2438;padding:10px 12px;display:flex;flex-direction:column;gap:6px;font-size:13px}.sec .t{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}
.aura{display:flex;align-items:center;gap:8px}.aura i{font-style:normal;width:10px;height:10px;border-radius:50%;background:var(--a)}.aura span{color:#8b95a8;margin-left:auto;font-size:12px}
.feat{display:grid;grid-template-columns:1fr auto;gap:6px 14px;font-size:13px;align-items:center}
.scene{position:relative;width:560px;height:340px;background:url(${MAP}) center/cover;border:1px solid #1c2438;overflow:hidden}
.tok{position:absolute;width:44px;height:44px;border:2px solid #fff;background:#222 url(${IMG}) center/80% no-repeat}.tok.s{border-color:#7cc8ff}
.ring{position:absolute;border-radius:50%;border:2px dashed var(--a);background:color-mix(in srgb,var(--a) 12%,transparent)}
.chip2{position:absolute;font-size:11px;background:#0a0d14e0;border:1px solid #7cc8ff;color:#e6e9f0;padding:2px 6px;white-space:nowrap}
.chat{width:300px;border-left:3px solid #7cc8ff;background:#1a1f2b;padding:8px 10px;font-size:12.5px;display:flex;flex-direction:column;gap:3px}
.curr{display:flex;flex-wrap:wrap;gap:6px}.cur{display:flex;align-items:center;gap:6px;border:1px solid var(--c);padding:4px 10px;font-size:13px;background:color-mix(in srgb,var(--c) 10%,#0d1220)}.cur img{width:18px;height:18px;background:#333}.cur b{font:700 15px var(--bxf-font-display)}.cur span{color:#8b95a8;font-size:11px}
.row2{display:flex;align-items:center;gap:8px;border:1px solid #1c2438;padding:7px 9px;font-size:13px;background:#0d1220}.row2 img{width:24px;height:24px;background:#333}.row2 b{min-width:110px}.row2 .x{margin-left:auto;color:#8b95a8;font-size:12px}
.menu{background:#0d1220;border:1px solid #3a4566;display:flex;flex-direction:column;font-size:12.5px;min-width:230px}.menu span{padding:6px 10px;border-bottom:1px solid #1c2438}.menu .g{color:${GOLD}}
`;

// ── Summons ───────────────────────────────────────────────────────────────────────────────────
const sheet = `<div class="sheet"><div class="sh"><img src="${IMG}"><div><b>SPIRIT WOLF</b><span>Summon · called by Aria Vel · 3 turns left · −5 MP each turn</span></div><span class="badge">Summon</span></div>
<div class="attrs"><div class="attr"><b>14</b><span>Strength</span></div><div class="attr"><b>18</b><span>Agility</span></div></div><div class="hp"><div></div></div>
<div class="sec"><div class="t">Skills</div><div>Pounce · 1d8 + STR · Howl (allies +1 to hit)</div></div>
<div class="sec"><div class="t">Auras</div><div class="aura" style="--a:#5fd08a"><i></i>Pack spirit · allies · +2 damage while in range<span>3 squares</span></div><div class="aura" style="--a:#e07a7a"><i></i>Chilling howl · enemies · 1 Frost stack each turn<span>2 squares</span></div></div>
${note("No Inventory, Equipment or Resources here: this wolf does not use them, so they are not shown at all.")}</div>`;
const gmCfg = `<div class="pan" style="width:340px"><div class="cap">Summon settings (GM only)</div>
<div class="feat"><span>Attributes</span>${sw(true)}<span>HP</span>${sw(true)}<span>Resources</span>${sw(false)}<span>Skills</span>${sw(true)}<span>Effects and stacks</span>${sw(true)}<span>Inventory</span>${sw(false)}<span>Equipment</span>${sw(false)}<span>Auras</span>${sw(true)}</div>
<div class="cap" style="margin-top:6px">Aura</div>
${fr("Range", `${inp("3")} squares`)}${fr("Who", seg(["Allies", "Enemies", "Everyone", "Summoner", "Category"], 0))}
${fr("Gives", inp("Pack Spirit (effect)"))}${fr("How", seg(["While inside", "On entering", "Each turn", "Lingers 2 turns"], 0))}
${note("Allies and enemies follow the token disposition (friendly / hostile), so it works without D&D rules. Add as many auras as you want.")}</div>`;
const summonPage = `<div class="pan" style="width:340px"><div class="cap">Item or skill → Summons page</div>
${fr("Summons", `<span class="in">Spirit Wolf ▾</span>`)}
${fr("How many", seg(["One", "Several (max 3)", "New replaces old"], 0))}
${fr("Cost to call", `${inp("10")} ${inp("MP ▾")}`)}
${fr("Lasts", seg(["Until dismissed", "Some turns"], 1))} ${fr("Turns", inp("3"))}
${fr("Keep-up", `${inp("5")} ${inp("MP ▾")} <span class="dim">each turn</span>`)}
${fr("Needs item", `${inp("Wolf Totem ▾")} ${seg(["Owned", "Equipped", "Used up on call", "Used each turn"], 1)}`)}
${fr("Ends when", seg(["Can't pay", "Item gone", "Summoner down"], 0))}
${note("The cost uses the item's own Cost to use (already built). Skill trees unlock it like any skill.")}</div>`;
const scene = `<div class="scene"><div class="ring" style="--a:#5fd08a;left:170px;top:60px;width:220px;height:220px"></div><div class="ring" style="--a:#e07a7a;left:205px;top:95px;width:150px;height:150px"></div>
<div class="tok" style="left:120px;top:150px"></div><div class="tok s" style="left:258px;top:148px"></div><div class="tok" style="left:400px;top:120px;border-color:#e07a7a"></div>
<div class="chip2" style="left:236px;top:122px">Spirit Wolf · Aria · 3 turns · −5 MP</div></div>`;
const chat = `<div class="chat"><b>Aria Vel calls Spirit Wolf</b><span class="dim">−10 MP · lasts 3 turns · −5 MP each turn</span></div><div class="chat" style="border-color:#e07a7a"><b>Spirit Wolf fades</b><span class="dim">Aria could not pay 5 MP at the start of her turn.</span></div>`;

// ── Economy ───────────────────────────────────────────────────────────────────────────────────
const balances = `<div class="pan" style="width:420px"><div class="cap">On the character sheet</div><div class="curr">
<span class="cur" style="--c:#f2ca43"><img src="${IMG}"><b>125</b> Gold</span><span class="cur" style="--c:#c0c0c0"><img src="${IMG}"><b>32</b> Silver</span><span class="cur" style="--c:#c8a0ff"><img src="${IMG}"><b>7</b> Soul Shards</span><span class="cur" style="--c:#5aa0ff"><img src="${IMG}"><b>340</b> Arena Points</span></div>
<span class="in" style="align-self:flex-start">Exchange…</span>
${note("Only the currencies the GM turned on. Many currencies wrap; a zero balance can be hidden.")}</div>`;
const econCfg = `<div class="pan" style="width:520px"><div class="cap">Buxa settings → Economy</div>
${fr("Money is", seg(["Numbers", "Coin items", "Both"], 2))}
<div class="row2"><img src="${IMG}"><b>Gold</b><span>= 5 Silver</span><span class="x">item: Gold Coin · Turn item into number ✓</span></div>
<div class="row2"><img src="${IMG}"><b>Silver</b><span>= 5 Copper</span><span class="x">item: Silver Coin ✓</span></div>
<div class="row2"><img src="${IMG}"><b>Copper</b><span class="dim">base of its group</span><span class="x">item: Copper Coin ✓</span></div>
<div class="row2"><img src="${IMG}"><b>Soul Shards</b><span class="dim">no exchange</span><span class="x">numbers only</span></div>
<div class="row2"><img src="${IMG}"><b>Arena Points</b><span class="dim">no exchange</span><span class="x">numbers only · tournament rewards</span></div>
<span class="in" style="align-self:flex-start">+ Currency</span>
${note("A currency is in an exchange group (Gold/Silver/Copper) or stands alone (Soul Shards). Shops, prices, quest rewards and GM rewards pick which currency they use.")}</div>`;
const convert = `<div class="col">${cap("Right-click a coin item")}<div class="menu"><span class="g">Convert 150 Gold Coin → +150 Gold</span><span>Inspect</span><span>Drop</span></div>
${cap("Exchange (player)")}<div class="pan" style="width:300px">${fr("From", `${inp("23")} ${inp("Silver ▾")}`)}${fr("To", inp("Gold ▾"))}<div style="font-size:13px">You get <b>4 Gold</b>; <b>3 Silver</b> stay (not enough for another Gold).</div><span class="in" style="align-self:flex-start;border-color:${GOLD};color:${GOLD}">Exchange</span></div></div>`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>100</b>Summons · Expanded economy</div>
<div class="lead">A Summon is a creature, spirit, banner or totem a player calls with an item or skill. Its sheet shows only what the GM turned on. The Economy grows from coin items to named currencies with balances on the sheet, exchange groups, and coin items that turn into numbers.</div>
${h2(1, "Summons")}
<div class="row"><div class="col">${cap("Summon sheet (what players see)")}${sheet}</div><div class="col">${gmCfg}</div><div class="col">${summonPage}</div></div>
<div class="row"><div class="col">${cap("On the scene (GM, or the summoner hovering)")}${scene}</div><div class="col">${cap("Chat")}${chat}</div>
<div class="col">${push("A Summon is a new kind next to NPC, Boss and Mob (an NPC actor underneath), not a brand-new actor type. That keeps tokens, HP, conditions, combat and other modules working. A new actor type would break dnd5e features and many modules.")}
${push("Each call places its own token copy, so two wolves are two separate creatures. Players can't create tokens in Foundry, so the GM has to be online when someone summons (same as dropping loot).")}
${push("Auras are checked when tokens move and at each turn, by the GM's client. Ranges show as rings while the GM or the summoner hovers the summon, never all the time.")}</div></div>
${h2(2, "Expanded economy")}
<div class="row"><div class="col">${econCfg}</div><div class="col">${balances}${push("Today's coin ladder becomes one exchange group (Gold / Silver / Copper) with “Turn item into number” on. Existing shop prices keep working; you can switch the world to numbers only whenever you want.")}</div>${convert}</div>
</div></body></html>`;

writeFileSync(`${root}design/review/100-summons-economy.html`, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
await page.goto(pathToFileURL(`${root}design/review/100-summons-economy.html`).href);
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}design/review/100-summons-economy.png`, fullPage: true });
await browser.close();
console.log("board 100 written");
