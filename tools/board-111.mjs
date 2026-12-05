// Board 111 (owner 2026-12-05): the Combat tab in Configure (combat dice rework). A simple sword, a sword with two
// attacks and result ranges, and the module's Combat defaults. → design/review/111-combat-tab.png
import { render, h2, note, push, opt, sel, box, seg, dmg, GOLD, PIERCE, SLASH, FIRE, MP } from "./board-combat-kit.mjs";

const nav = (combatSub) => `<div class="nav">
  <span>Overview</span><span class="on">Combat <em>${combatSub}</em></span><span>Categories <em>Sword</em></span>
  <div class="sp"></div><span class="un">Charges <em>+</em></span><span class="un">Bonuses <em>+</em></span><span class="un">Stacks <em>+</em></span><span class="un">Visuals <em>+</em></span></div>`;

const test = (stat, vs) => `<div class="grp"><div class="cap">Test</div>
  <div class="ln"><b>Roll</b><span class="v">${box("1d20", 50)} + ${sel(stat, 70)}</span><span class="btn q">Rename</span></div>
  <div class="ln"><b>Against</b><span class="v">${seg(["CD", "Actor"], 1)} they roll ${box("1d20", 50)} + ${sel(vs, 70)}</span><span></span></div>
  <div class="ln"><b>Tie</b><span class="v">${sel("Module default · attacker wins", 230)}</span><span></span></div></div>`;

const simple = `<div class="win" style="width:760px"><div class="wt">Iron Sword <small>Rare · Weapon · Configure</small></div>
<div class="cfg">${nav("1 attack")}<div class="pan">
  <div class="atk"><span class="on">Attack</span><span class="add">+ Attack</span></div>
  ${test("STR", "AGI")}
  <div class="grp"><div class="cap">Results</div>
    <div class="res"><b>Hit</b><span class="d">1d4 + STR ${dmg("piercing", PIERCE)}</span><span class="btn q">+ add</span></div>
    <div class="res"><b class="mut">Miss</b><span class="d mut">nothing</span><span class="btn q">+ add</span></div>
    <div class="res def"><b>Natural 20</b><span class="d">Module default · max damage</span><span class="btn q">Change</span></div>
    <div class="res def"><b>Natural 1</b><span class="d">Module default · roleplay only</span><span class="btn q">Change</span></div>
  </div>
  <div class="grp"><div class="cap">Cost</div><div class="ln"><b class="mut">None</b><span></span><span class="btn q">+ cost</span></div></div>
  <div class="more">More: <b>Auto-roll after a win</b> · <b>Several targets</b> · <b>Results by range</b> · <b>Dice animation</b></div>
</div></div></div>`;

const bar = (ranges) => `<div class="bar20">${Array.from({ length: 20 }, (_, i) => {
  const r = ranges.find((x) => i + 1 >= x.from && i + 1 <= x.to);
  return `<i style="background:${r ? r.c : "#1f2840"};color:${r ? "#0b0f19" : "#6b7488"}">${i + 1}</i>`;
}).join("")}</div>`;

const ranged = `<div class="win" style="width:760px"><div class="wt">Iron Sword <small>Rare · Weapon · Configure</small></div>
<div class="cfg">${nav("2 attacks")}<div class="pan">
  <div class="atk"><span class="on">Normal attack</span><span>Flame attack</span><span class="add">+ Attack</span></div>
  ${test("STR", "AGI")}
  <div class="grp"><div class="cap">Results by range</div>
    <div class="ln"><b>Uses</b><span class="v">${seg(["Die face", "Total"], 0)} <span class="mut" style="font-size:12px">the 1d20 alone, bonuses ignored</span></span><span></span></div>
    ${bar([{ from: 1, to: 15, c: "#7cc8ff" }, { from: 16, to: 20, c: GOLD }])}
    <div class="res"><b style="color:#7cc8ff">1 – 15 Sweep</b><span class="d">2d2 ${dmg("slashing", SLASH)}</span><span class="btn q">Edit</span></div>
    <div class="res"><b class="gold">16 + Strong</b><span class="d">1d10 ${dmg("slashing", SLASH)}</span><span class="btn q">Edit</span></div>
    <div class="res"><b class="mut">Miss</b><span class="d mut">nothing</span><span class="btn q">+ add</span></div>
    <div class="ln"><span></span><span class="btn o" style="justify-self:start">+ Range</span><span></span></div>
  </div>
  <div class="more">Ranges apply on a hit. Overlapping ranges are refused; a gap shows “nothing happens on 9–10”.</div>
</div></div></div>`;

const flame = `<div class="win" style="width:520px"><div class="wt">Flame attack <small>the second attack, same sword</small></div><div class="pan">
  ${test("INT", "AGI")}
  <div class="grp"><div class="cap">Cost</div><div class="ln"><b>Spend</b><span class="v">${box("5", 34)} ${sel(`<span style="color:${MP}">MP</span>`, 60)} when ${sel("On use", 110)}</span><span class="btn q">×</span></div>
    <div class="mut" style="font-size:12px;padding-left:88px">On use · On a win · On a loss</div></div>
  <div class="grp"><div class="cap">Results</div>
    <div class="res"><b>Hit</b><span class="d">2d6 ${dmg("fire", FIRE)} <span class="chip fx">Burn</span></span><span class="btn q">+ add</span></div>
    <div class="res"><b>Dodged</b><span class="d">half damage</span><span class="btn q">Change</span></div>
    <div class="res"><b>Natural 20</b><span class="d">double dice · <span class="chip fx">Burn ×2</span></span><span class="btn q">Change</span></div>
  </div></div></div>`;

const speed = `<div class="win" style="width:520px"><div class="wt">Slow <small>skill · cost only on a win</small></div><div class="pan">
  ${test("INT", "WIS")}
  <div class="grp"><div class="cap">Results</div>
    <div class="res"><b>Win</b><span class="d"><span class="chip cost">−5 MP</span> <span class="chip">Slow · 2 rounds</span></span><span class="btn q">+ add</span></div>
    <div class="res"><b class="mut">Loss</b><span class="d mut">nothing, no MP spent</span><span class="btn q">+ add</span></div>
  </div></div></div>`;

const stacked = `<div class="win" style="width:420px"><div class="pan">
  <div class="res"><b>▸ Normal attack</b><span class="d mut">STR vs AGI · Sweep / Strong</span><span></span></div>
  <div class="res"><b>▾ Flame attack</b><span class="d mut">INT vs AGI · 5 MP</span><span></span></div>
  <div class="mut" style="font-size:12px;padding:4px 10px">…Flame attack's settings open here…</div></div></div>`;

const def = (k, v) => `<div class="ln" style="grid-template-columns:200px 1fr"><b>${k}</b><span class="v">${v}</span></div>`;
const defaults = `<div class="win" style="width:620px"><div class="wt">Module settings <small>Combat</small></div><div class="pan">
  ${def("Item dice", seg(["Basic", "Combat"], 1) + ' <span class="mut" style="font-size:12px">Basic keeps Dice and Usage as they are</span>')}
  ${def("Natural 20", sel("Max damage", 150))}${def("Natural 1", sel("Roleplay only", 150))}
  ${def("Tie", sel("Attacker wins", 150))}${def("Dodged", sel("No damage", 150))}
  ${def("Ranges use", sel("Die face", 150))}${def("Auto-roll after a win", seg(["Off", "On"], 0))}
  ${def("A player's defense", sel("Player clicks · GM can roll", 220))}${def("Dice over tokens", seg(["Off", "On"], 1))}
  <div class="more">Every item shows these as “Module default · …” and can change any of them.</div></div></div>`;

await render("111-combat-tab", 1600, `
<div class="tag"><b>111</b>Combat tab</div>
<div class="lead">With <b>Item dice: Combat</b> on, Configure shows a <b>Combat</b> tab instead of Dice and Usage. An item has one or more attacks. Each attack is <b>Test → Results → Cost</b>. Anything left alone follows the module default, shown in dashed rows. Advanced rules sit under <b>More</b> and appear as their own section once used.</div>
${h2(1, "A simple sword: about four fields")}
<div class="row">${simple}<div class="col">${note("The sword test from your brief: <b>1d20 + STR</b> against the goblin's <b>1d20 + AGI</b>. On a hit, <b>1d4 + STR</b>. Natural 20 and 1 follow the module default until you press <b>Change</b>.")}${note("<b>Rename</b> sets the name shown over the die and in chat (“Attack”, “Slash”…). Results use the dice rows you already know, with damage types in their colours.")}</div></div>
${h2(2, "Two attacks, result ranges, costs")}
<div class="row">${ranged}<div class="col">${flame}${speed}</div></div>
<div class="row">${push("How should several attacks sit in the tab?")}${opt("A · Attack strip", "Names across the top like tabs; one attack open at a time. Stays short however many attacks there are.", true)}${opt("B · Stacked cards", "Each attack is a card you fold open. Shows all names at once, but long items scroll a lot.")}${stacked}</div>
${h2(3, "Module defaults")}
<div class="row">${defaults}<div class="col">${note("One place for the house rules. The <b>Basic / Combat</b> switch sits here too: switching never deletes anything. Old dice stay saved and come back if you switch back.")}${note("The Strong Attack's <b>1d10</b> is just your example. Any dice, fixed number or healing works in a range.")}</div></div>
`);
