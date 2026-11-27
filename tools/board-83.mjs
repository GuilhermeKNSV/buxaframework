// Board 83 (owner 2026-11-27): "the item/skill/effect and stack configuration screen is too hard to understand, I get
// lost all the time" + "add a Save for all button: overwrite every copy of that item (scene, inventories…)".
// (1) a sidebar that asks questions and only lists what the item uses; (2) rows that read as sentences;
// (3) Save for all and what it asks before overwriting. → design/review/83-configure-clearer.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pub = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/${p}`).href;
const GOLD = "#d9b25a";

const navNow = ["Overview", "Function", "Discovery", "Visuals", "Access", "Charges", "Shape & stacking", "Equipment", "While equipped", "Effects", "Storage", "Roleplay", "Evolutions", "Skills"]
  .map((n, i) => `<div class="nv${i === 1 ? " on" : ""}">${n}<b>${["", "!", "3", "", "1 secret", "3", "×20", "2", "2", "3", "2", "1", "3", "1"][i]}</b></div>`).join("");

const group = (q, items) => `<div class="ng"><div class="nq">${q}</div>${items.map(([n, sub, on]) => `<div class="nv2${on ? " on" : ""}"><span>${n}</span><em>${sub}</em></div>`).join("")}</div>`;
const navNew = `${group("What is it?", [["Name & rarity", "Epic Gauntlet · level 8"]])}
  ${group("What does it do?", [["Rolls", "2d6 + 3 lightning", true], ["Bonuses", "+1 DEX, +10% INT, +2 CON"], ["Stacks", "needs 3 Holy Power · gives Bleed"], ["Powers", "1 ★ line"]])}
  ${group("How is it used?", [["Charges", "3, refill every 3 turns"], ["Worn", "Hands slot"]])}
  ${group("Who sees what?", [["Secrets", "1 hidden, 1 locked"]])}
  <div class="addp">+ Add a part</div>`;

const card = (icon, t, s, used) => `<div class="pc${used ? " used" : ""}"><i class="fa-solid ${icon}"></i><b>${t}</b><span>${s}</span>${used ? "<em>in use</em>" : ""}</div>`;
const picker = `<div class="pick"><div class="pkh">Add a part <span>What else should it do?</span></div><div class="pkg">
  ${card("fa-dice-d20", "Rolls dice", "Damage, healing, any roll", true)}${card("fa-arrow-trend-up", "Gives a bonus", "+2 STR while worn", true)}
  ${card("fa-layer-group", "Uses stacks", "Holy Power, Bleed…", true)}${card("fa-bolt", "Has charges", "Uses that refill", true)}
  ${card("fa-shirt", "Can be worn", "Which slot it goes in", true)}${card("fa-box-open", "Holds items", "A bag with its own grid")}
  ${card("fa-wand-sparkles", "Puts an effect on", "Poisoned for 3 turns")}${card("fa-seedling", "Grows over time", "Evolutions, quests")}
  ${card("fa-book-open", "Teaches a skill", "Learned when used")}${card("fa-scroll", "Shows a picture", "A letter, a map")}
  ${card("fa-eye-slash", "Keeps a secret", "Hidden until found")}${card("fa-palette", "Looks different", "Frame, glow, colours")}
</div></div>`;

// Stacks rows: now (button rows) vs as sentences with editable words.
const segRow = (lab, parts) => `<div class="sr"><span class="sl" style="color:${lab[1]}">${lab[0]}</span><div class="sp">${parts}</div></div>`;
const seg = (opts, on) => `<span class="sg">${opts.map((o) => `<span${o === on ? ' class="on"' : ""}>${o}</span>`).join("")}</span>`;
const box = (v) => `<span class="bx">${v}</span>`;
const stacksNow = `<div class="panel">${segRow(["NEEDS", "#d9b25a"], `${seg(["user", "target"], "user")} has ${box("◎ Holy Power")} ${seg(["at least", "exactly", "at most"], "at least")} ${box("3")} if not: ${seg(["can't be used", "works without the rest"], "can't be used")}`)}
  ${segRow(["USE UP", "#e07a7a"], `${box("3")} ${box("◎ Holy Power")} from ${seg(["user", "target"], "user")} (0 = all)`)}
  ${segRow(["IF", "#7cc8ff"], `${seg(["user", "target"], "target")} has ${box("Bleed")} ${seg(["at least", "exactly", "at most"], "at least")} ${box("3")} → ${seg(["+ damage", "give", "use them up"], "+ damage")} ${box("1d6")} ${seg(["per stack"], "per stack")}`)}</div>`;
const w = (t, kind = "") => `<span class="wd ${kind}">${t}</span>`;
const sentence = (n, body, tone) => `<div class="sn"><span class="sni" style="background:${tone}">${n}</span><p>${body}</p><span class="snx">⋯</span></div>`;
const stacksNew = `<div class="panel">
  ${sentence(1, `Only usable if ${w("the user")} has ${w("at least 3")} ${w("Holy Power", "st")}.`, "#d9b25a")}
  ${sentence(2, `When used, ${w("spend 3")} ${w("Holy Power", "st")} from ${w("the user")}.`, "#e07a7a")}
  ${sentence(3, `On hit, if ${w("the target")} has ${w("at least 3")} ${w("Bleed", "st")}: ${w("+1d6 damage")} ${w("per stack")}.`, "#7cc8ff")}
  <div class="snadd">+ Add a rule</div>
  <div class="hint">Every gold word is a choice: click it to change it. The sentence always says exactly what will happen.</div></div>`;

// Save for all.
const foot = `<div class="ft"><span class="ok">● Unsaved changes</span><span class="sp2"></span><span class="b q">Discard</span><span class="b">Save for all <em>14</em></span><span class="b p">Save changes</span></div>`;
const dialog = `<div class="dlg"><div class="dh">Save for all copies?</div>
  <p>Every <b>Stormcaller's Gauntlet</b> gets these rules, name and picture:</p>
  <div class="where"><div><b>1</b> world item</div><div><b>9</b> in inventories <span>Aria, Bram, the Party +4</span></div><div><b>3</b> on the map <span>Ruins, Camp</span></div><div><b>1</b> inside a bag</div></div>
  <div class="keep"><b>Each copy keeps</b> its quantity, charges used, where it sits or is worn, and what its owner has found out (secrets).</div>
  <label class="ow"><span class="tg"></span>Also overwrite the <b>2 copies with their own changes</b> <span>(Aria's copy, Camp chest)</span></label>
  <div class="dbtn"><span class="b q">Cancel</span><span class="b p">Save for all 14</span></div></div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1700px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1600px}.lead b,.note b{color:#fff}.note{font-size:13.5px;color:#aab2c3}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:14px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:28px;align-items:flex-start}.col{display:flex;flex-direction:column;gap:8px}
.cap{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.cap.gold{color:${GOLD}}
.side{width:230px;background:#0a0d14;border:1px solid #1c2438;padding:10px 0}
.nv{display:flex;justify-content:space-between;padding:7px 14px;font-size:13.5px;color:#c9d1e0}.nv b{font:700 10.5px var(--bxf-font-sans);color:#aab2c3;background:#1c2438;padding:1px 5px}.nv.on{background:#141b2c;border-left:3px solid ${GOLD}}
.ng{padding:4px 0 8px}.nq{padding:6px 14px 4px;font:700 10.5px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:${GOLD}}
.nv2{display:flex;flex-direction:column;padding:6px 14px 6px 17px;border-left:3px solid transparent}.nv2 span{font-size:13.5px;color:#e6e9f0}.nv2 em{font-style:normal;font-size:11.5px;color:#7d879a}.nv2.on{background:#141b2c;border-left-color:${GOLD}}
.addp{margin:6px 14px 0;padding:8px;border:1px dashed #3a4566;text-align:center;font-size:13px;color:${GOLD}}
.pick{width:560px;background:#0a0d14;border:1px solid #2c3652;padding:14px}.pkh{font:700 15px var(--bxf-font-sans);margin-bottom:10px}.pkh span{font-weight:400;font-size:12.5px;color:#8b95a8;margin-left:8px}
.pkg{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.pc{position:relative;border:1px solid #2c3652;background:#0d1220;padding:10px;display:flex;flex-direction:column;gap:3px}.pc i{color:${GOLD};font-size:16px;margin-bottom:3px}.pc b{font-size:13px}.pc span{font-size:11.5px;color:#8b95a8}
.pc.used{opacity:.45}.pc em{position:absolute;right:6px;top:6px;font:700 9px var(--bxf-font-sans);font-style:normal;text-transform:uppercase;letter-spacing:.08em;color:#8b95a8}
.panel{width:620px;background:#0a0d14;border:1px solid #2c3652;padding:12px 14px;display:flex;flex-direction:column;gap:10px}
.sr{display:flex;gap:10px;align-items:flex-start;padding-bottom:8px;border-bottom:1px solid #1c2438}.sl{width:58px;font:700 11px var(--bxf-font-sans);letter-spacing:.08em;padding-top:5px}.sp{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12.5px;color:#aab2c3;flex:1}
.sg{display:inline-flex;border:1px solid #2c3652}.sg span{padding:3px 8px;font-size:12px;color:#c9d1e0}.sg span.on{background:${GOLD};color:#1a1406}.bx{border:1px solid #2c3652;background:#0d1220;padding:3px 8px;font-size:12px;font-weight:600}
.sn{display:flex;gap:10px;align-items:flex-start;padding:8px 10px;border:1px solid #1c2438;background:#0d1220}.sni{flex:none;width:20px;height:20px;display:flex;align-items:center;justify-content:center;color:#15100a;font:700 11px var(--bxf-font-sans)}
.sn p{margin:0;font-size:14.5px;line-height:1.6;flex:1}.snx{color:#5b6478}
.wd{color:${GOLD};border-bottom:1px dashed color-mix(in srgb,${GOLD} 60%,transparent);font-weight:600;cursor:pointer}.wd.st{color:#c8a0ff;border-bottom-color:#c8a0ff88}
.snadd{font-size:13px;color:${GOLD};padding:4px 2px}.hint{font-size:12px;color:#8b95a8}
.ft{width:760px;display:flex;align-items:center;gap:10px;padding:10px 14px;background:#0a0d14;border:1px solid #1c2438;font-size:13px}.ok{color:${GOLD};font-size:12.5px}.sp2{flex:1}
.b{padding:6px 12px;border:1px solid #2c3652;font-weight:600;color:#e6e9f0}.b.q{border-color:transparent;color:#aab2c3}.b.p{background:${GOLD};color:#1a1406;border-color:${GOLD}}.b em{font-style:normal;margin-left:4px;padding:0 5px;background:#1c2438;font-size:11px}
.dlg{width:520px;background:#0a0d14;border:1px solid #3a4566;box-shadow:0 10px 40px #000a;padding:16px;display:flex;flex-direction:column;gap:10px;font-size:13.5px;color:#c9d1e0}
.dh{font:700 16px var(--bxf-font-display);letter-spacing:.06em;color:#fff;text-transform:uppercase}.dlg p{margin:0}.dlg p b{color:#fff}
.where{display:grid;grid-template-columns:1fr 1fr;gap:6px}.where div{border:1px solid #1c2438;background:#0d1220;padding:7px 9px}.where b{font:700 16px var(--bxf-font-display);color:#fff;margin-right:4px}.where span{display:block;font-size:11.5px;color:#7d879a}
.keep{font-size:12.5px;color:#aab2c3;border-left:2px solid #5fd08a;padding-left:9px}.keep b{color:#5fd08a}
.ow{display:flex;align-items:center;gap:8px;font-size:13px}.ow span{color:#7d879a}.ow b{color:#fff}.tg{flex:none;width:34px;height:18px;border:1px solid #2c3652;background:#070b15;position:relative}.tg::after{content:"";position:absolute;left:3px;top:3px;width:10px;height:10px;background:#5b6478}
.dbtn{display:flex;justify-content:flex-end;gap:8px}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>83</b>Configure you can find your way in</div>
<div class="lead">Today the left list has 14 sections for every item, whether it uses them or not, and many rows are strips of buttons you have to decode. Three changes, one rule behind them: <b>show only what this item uses, and say it in words.</b> Same window, same live preview on the right.</div>

<div class="h2"><i>1</i>The left list asks questions and shows only what is used</div>
<div class="row">
  <div class="col"><div class="cap">Now · 14 sections, always</div><div class="side">${navNow}</div></div>
  <div class="col"><div class="cap gold">After · grouped by question, each line says what is set</div><div class="side">${navNew}</div></div>
  <div class="col"><div class="cap gold">+ Add a part</div>${picker}<div class="note" style="width:560px">A new item starts with just "Name & rarity". Everything else is added from these cards, each saying what it is for. Parts already used are dimmed. Removing a part takes it out of the list again. Skills and effects get their own cards (Cost, Cooldown, Duration…).</div></div>
</div>

<div class="h2"><i>2</i>Rules read as sentences</div>
<div class="row">
  <div class="col"><div class="cap">Now · Stacks</div>${stacksNow}</div>
  <div class="col"><div class="cap gold">After · one sentence per rule</div>${stacksNew}</div>
</div>
<div class="note">Clicking a gold word opens a small menu right there (user / target, at least / exactly / at most, a number, a stack). The same for Charges ("Refills fully every 3 of your turns in combat") and Bonuses ("+2 Strength while worn").</div>

<div class="h2"><i>3</i>Save for all</div>
<div class="row">
  <div class="col"><div class="cap">The footer, on every Configure window (items, skills, effects)</div>${foot}
  <div class="note" style="width:760px">"Save changes" keeps today's behaviour: the world item is saved, copies follow it for the rules they have not changed. <b>Save for all</b> overwrites every copy, wherever it is: world item, every inventory (also tokens on scenes), loot on the map, inside bags and corpses. Opened from a copy, it pushes that copy's rules to everything, the world item included.</div></div>
  <div class="col"><div class="cap gold">It always asks first</div>${dialog}</div>
</div>
</div></body></html>`;

const file = `${root}design/review/83-configure-clearer.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1780, height: 1200 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(900);
await page.screenshot({ path: `${root}design/review/83-configure-clearer.png`, fullPage: true });
await browser.close();
console.log("board 83 written");
