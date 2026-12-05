// Board 112 (owner 2026-12-05): how attacks, tests and results read in the inventory hover preview, the item sheet
// and the chat card (combat dice rework). → design/review/112-combat-preview.png
import { render, h2, note, push, opt, dmg, GOLD, PIERCE, SLASH, FIRE, MP } from "./board-combat-kit.mjs";

const head = `<div class="hd"><b>Iron Sword</b><small>Rare · Weapon · Sword</small></div>`;
const L = (a, b) => `<div style="display:flex;justify-content:space-between;gap:10px"><b style="font-weight:700">${a}</b><span class="mut" style="font-size:12px">${b}</span></div>`;
const S = (t) => `<div style="font:500 12.5px var(--bxf-font-mono,monospace);color:#c9d1e0;padding-left:10px;border-left:2px solid #1f2840">${t}</div>`;

const tipA = `<div class="tip">${head}<div class="bd">
  ${L("Normal attack", "STR vs AGI")}${S(`<span style="color:#7cc8ff">1–15</span> Sweep 2d2 ${dmg("slashing", SLASH)}<br><span class="gold">16+</span> Strong 1d10 ${dmg("slashing", SLASH)}`)}
  ${L("Flame attack", `INT vs AGI · <span style="color:${MP}">5 MP</span>`)}${S(`Hit 2d6 ${dmg("fire", FIRE)} · <span style="color:${FIRE}">Burn</span>`)}
  <div class="mut" style="font-size:11.5px;border-top:1px solid #1c2438;padding-top:6px">A long sword, nicked from use.</div></div></div>`;

const tipB = `<div class="tip">${head}<div class="bd" style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
  <div style="border:1px solid #1f2840;padding:7px"><b>Normal</b><div class="mut" style="font-size:11.5px">STR vs AGI</div><div style="font-size:12px">2d2 / 1d10</div></div>
  <div style="border:1px solid #1f2840;padding:7px"><b>Flame</b><div class="mut" style="font-size:11.5px">INT · <span style="color:${MP}">5 MP</span></div><div style="font-size:12px">2d6 ${dmg("fire", FIRE)}</div></div></div></div>`;

const tipC = `<div class="tip">${head}<div class="bd">${L("Normal attack", "STR vs AGI")}${L("Flame attack", `INT vs AGI · <span style="color:${MP}">5 MP</span>`)}
  <div class="mut" style="font-size:11.5px">Hold Shift for results</div></div></div>`;

const simpleTip = `<div class="tip">${`<div class="hd"><b style="color:#c9d1e0">Dagger</b><small>Common · Weapon</small></div>`}<div class="bd">
  ${L("Attack", "DEX vs AGI")}${S(`Hit 1d4 + DEX ${dmg("piercing", PIERCE)}`)}</div></div>`;

const blk = (name, test, cost, rows) => `<div style="border:1px solid #1f2840;background:#0d1220">
  <div style="display:flex;align-items:baseline;gap:10px;padding:8px 12px;border-bottom:1px solid #1c2438"><b style="font:700 16px var(--bxf-font-display);letter-spacing:.03em">${name}</b><span class="mut" style="font-size:12.5px">${test}</span><span style="flex:1"></span>${cost}</div>
  <div style="padding:6px 12px;display:flex;flex-direction:column;gap:4px">${rows.map(([k, v, m]) => `<div style="display:grid;grid-template-columns:110px 1fr;font-size:13px${m ? ";color:#8b95a8" : ""}"><span style="font-weight:600">${k}</span><span>${v}</span></div>`).join("")}</div></div>`;

const sheet = `<div class="win" style="width:600px"><div class="wt">Iron Sword <small>Rare · Weapon</small></div>
  <div class="atk" style="padding:0 10px"><span>Details</span><span class="on">Attacks</span><span>Description</span></div>
  <div class="pan">
  ${blk("Normal attack", "1d20 + STR vs their 1d20 + AGI", "", [["1 – 15 Sweep", `2d2 ${dmg("slashing", SLASH)}`], ["16 + Strong", `1d10 ${dmg("slashing", SLASH)}`], ["Natural 20", "max damage", 1], ["Natural 1", "roleplay", 1]])}
  ${blk("Flame attack", "1d20 + INT vs their 1d20 + AGI", `<span class="chip cost">5 MP on use</span>`, [["Hit", `2d6 ${dmg("fire", FIRE)} · <span style="color:${FIRE}">Burn</span>`], ["Dodged", "half damage"], ["Natural 20", "double dice · Burn ×2", 1]])}
  </div></div>`;

const chat = `<div class="win" style="width:330px;font-size:13px"><div class="wt" style="font-size:15px">Aria · Normal attack</div>
  <div class="pan" style="gap:6px">
  <div style="display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px;text-align:center">
    <div><div class="mut" style="font-size:11px">Aria</div><div style="font-family:var(--bxf-font-display);font-size:28px;font-weight:700;line-height:1.1;color:${GOLD}">17</div><div class="mut" style="font-size:11px">14 + 3</div></div>
    <span class="mut">vs</span>
    <div><div class="mut" style="font-size:11px">Goblin</div><div style="font-family:var(--bxf-font-display);font-size:28px;font-weight:700;line-height:1.1">12</div><div class="mut" style="font-size:11px">10 + 2 <span style="color:#c94141;font-weight:700">✕</span></div></div></div>
  <div style="border-top:1px solid #1c2438;padding-top:6px"><b>Hit · Sweep</b> <span class="mut">(die face 14)</span></div>
  <div style="display:flex;justify-content:space-between"><span>2d2 ${dmg("slashing", SLASH)}</span><b>3</b></div>
  <div style="display:flex;justify-content:space-between;color:#5fd08a;font-size:12px"><span>Applied to Goblin</span><span class="btn q">Undo</span></div></div></div>`;

await render("112-combat-preview", 1600, `
<div class="tag"><b>112</b>Hover preview, item sheet, chat</div>
<div class="lead">A player should know what an item does before using it. The hover preview gives one line per attack: its name, what it tests, its cost, and in short what it does. The item sheet shows the full picture, but never the settings. Text only, no icons, damage types in their colours.</div>
${h2(1, "Inventory hover preview")}
<div class="row">${tipA}${tipB}${tipC}<div class="col">${simpleTip}${note("A simple item stays two lines. Items with no test (Basic, or a potion) look like today.")}</div></div>
<div class="row">${push("How much does the hover preview show?")}${opt("A · Line per attack", "Name + test + cost, then its results in short. Readable at a glance, grows by about two lines per attack.", true)}${opt("B · Mini cards", "One small card per attack, side by side. Compact, but squeezes the results to almost nothing.")}${opt("C · Names only", "Attack names and tests; results only while holding Shift. Smallest, but hides what the item does.")}</div>
${h2(2, "Item sheet: an Attacks section")}
<div class="row">${sheet}<div class="col">${note("Each attack is a block: the test in words, then <b>when → what happens</b>. Module defaults (Natural 20 / 1) are shown muted, so the player knows them without the item saying anything special.")}${note("Players never see the settings, only what happens. The GM edits through Configure as now.")}</div></div>
${h2(3, "Chat card")}
<div class="row">${chat}<div class="col">${note("Both rolls side by side with their dice and bonuses, the loser marked ✕, then which result happened and why (“die face 14”). Applying from the die or the card writes <b>Applied to Goblin</b> on the card, so it can't happen twice; the GM can undo.")}${note("Hidden rolls keep today's rule: players see ??? where the GM hid it.")}</div></div>
`);
