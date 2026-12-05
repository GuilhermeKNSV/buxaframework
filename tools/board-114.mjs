// Board 114 (owner 2026-12-05): the dice that float over tokens (rolling, counter-tests, the next die, applying)
// and the dice animations (combat dice rework). → design/review/114-combat-dice.png
import { render, h2, note, push, opt, GOLD } from "./board-combat-kit.mjs";

const tok = (x, y, name, foe) => `<div class="tok${foe ? " foe" : ""}" style="left:${x}px;top:${y}px">${name}</div>`;
/** A die centred above a token at (x, y). */
const die = (x, y, n, { lb = "", cls = "", x: lose = false, nx = false, style = "" } = {}) =>
  `<div class="die ${cls}" style="left:${x + 10}px;top:${y - 66}px;${style}">${n}${lb ? `<span class="lb">${lb}</span>` : ""}${lose ? '<span class="x">✕</span>' : ""}${nx ? '<span class="nx">›</span>' : ""}</div>`;
const line = (x1, y1, x2, y2) => `<div class="drag" style="left:${x1}px;top:${y1}px;width:${Math.hypot(x2 - x1, y2 - y1)}px;transform:rotate(${Math.atan2(y2 - y1, x2 - x1)}rad)"></div>`;
const scene = (inner, w = 360, h = 280) => `<div class="scene" style="width:${w}px;height:${h}px">${inner}</div>`;
const fr = (cap, inner) => `<div class="frame"><div class="cap">${cap}</div>${inner}</div>`;
const A = [50, 160], G = [250, 120];

const f1 = scene(tok(...A, "Aria") + tok(...G, "Goblin", 1) + `<div class="die" style="left:60px;top:94px;color:#8b95a8;filter:blur(.6px)">13<span class="lb">Normal attack</span></div>`);
const f2 = scene(tok(...A, "Aria") + tok(...G, "Goblin", 1) + die(...A, "17", { lb: "Normal attack" }) + line(116, 122, 270, 92));
const f3 = scene(tok(...A, "Aria") + tok(...G, "Goblin", 1) + die(...A, "17", { lb: "Normal attack", cls: "win", nx: true }) + die(...G, "12", { lb: "Dodge", x: true }));
const f4 = scene(tok(...A, "Aria") + tok(...G, "Goblin", 1) + `<div class="die sm" style="left:20px;top:116px">17</div>` + die(...A, "3", { lb: "Sweep · 2d2", cls: "done", style: "left:66px" })
  + `<div style="position:absolute;left:262px;top:86px;font:700 20px var(--bxf-font-display);color:#e07a7a">−3</div>` + `<div style="position:absolute;left:76px;top:150px;font:600 11px var(--bxf-font-sans);color:#5fd08a">✓ applied</div>`);
const multi = scene(tok(40, 170, "Aria") + tok(220, 70, "Goblin", 1) + tok(270, 190, "Goblin", 1) + die(40, 170, "15", { lb: "Fireball", cls: "win" })
  + die(220, 70, "9", { lb: "Dodge", x: true }) + die(270, 190, "17", { lb: "Dodge" }) + `<div style="position:absolute;left:20px;top:252px;font-size:11.5px;color:#c9d1e0">Each goblin dodges on its own: one hit (✕), one dodged.</div>`, 370, 280);
const hidden = scene(tok(...A, "Aria") + tok(...G, "Bandit", 1) + die(...G, "???", { lb: "Hidden", style: "font-size:18px;color:#8b95a8" }));
const zoom = scene(`<div class="tok" style="left:30px;top:150px;width:44px;height:44px;font-size:9px">Aria</div>` + `<div class="die" style="left:24px;top:90px">17</div>`
  + `<div class="tok" style="left:190px;top:130px;width:130px;height:130px">Aria</div>` + `<div class="die" style="left:227px;top:68px">17</div>`
  + `<div style="position:absolute;left:24px;top:20px;font-size:12px;color:#c9d1e0;max-width:320px;line-height:1.45">Zoomed out vs zoomed in: the die keeps the same size on screen and stays just above the token as it moves.</div>`);

// Dice animations: end states drawn as stills.
const wing = (flip) => `<svg width="34" height="30" style="position:absolute;top:8px;${flip ? "right:-30px;transform:scaleX(-1)" : "left:-30px"}"><path d="M32 18 C22 2, 8 2, 2 10 C10 10, 12 14, 6 18 C14 18, 16 22, 12 26 C20 24, 28 22, 32 18Z" fill="#fff6d8" stroke="#e8c96a"/></svg>`;
const horn = (l) => `<svg width="14" height="16" style="position:absolute;top:-14px;${l ? "left:4px" : "right:4px;transform:scaleX(-1)"}"><path d="M2 16 C2 8, 6 2, 13 0 C9 5, 9 10, 10 16Z" fill="#c94141"/></svg>`;
const tail = `<svg width="30" height="26" style="position:absolute;right:-26px;bottom:-8px"><path d="M0 6 C14 6, 12 22, 24 20" stroke="#c94141" stroke-width="3" fill="none"/><path d="M22 14 L29 20 L21 24Z" fill="#c94141"/></svg>`;
const crack = `<svg width="56" height="56" style="position:absolute;left:-2px;top:-2px"><path d="M10 4 L24 22 L18 30 L32 40 L28 54 M24 22 L40 16 M32 40 L50 44" stroke="#e6e9f0" stroke-width="1.6" fill="none"/></svg>`;
const anim = (name, what, dieHtml) => `<div style="width:170px;display:flex;flex-direction:column;align-items:center;gap:8px;padding:30px 8px 10px;border:1px solid #1f2840;background:#141a28">
  <div style="position:relative;width:56px;height:56px;isolation:isolate">${dieHtml}</div><b style="font:700 14px var(--bxf-font-display);letter-spacing:.04em;margin-top:6px">${name}</b><span class="mut" style="font-size:11.5px;text-align:center;line-height:1.4">${what}</span></div>`;
const d = (n, style, extra = "") => `<div class="die" style="position:relative;left:0;top:0;${style}">${n}${extra}</div>`;

const good = [
  anim("Angel", "turns gold, floats up, halo and wings", d(20, `background:linear-gradient(#ffe9a8,#d9b25a);color:#3a2a06;border-color:#fff3c4;box-shadow:0 0 22px #ffd36a;transform:translateY(-6px)`, `<span style="position:absolute;top:-16px;left:10px;width:32px;height:8px;border:2px solid #ffe9a8;border-radius:50%"></span>${wing(0)}${wing(1)}`)),
  anim("Emerald", "turns green and glows", d(19, `border-color:#5fd08a;color:#bff5d2;box-shadow:0 0 18px #5fd08a`)),
  anim("Starburst", "gold rays burst out behind it", d(18, `border-color:${GOLD}`, `<span style="position:absolute;inset:-18px;z-index:-1;background:repeating-conic-gradient(rgba(255,211,106,.55) 0 8deg,transparent 8deg 30deg);border-radius:50%"></span>`)),
  anim("Crown", "a small crown drops onto it", d(20, `border-color:${GOLD}`, `<svg width="30" height="18" style="position:absolute;top:-20px;left:11px"><path d="M1 17 L3 4 L9 11 L15 1 L21 11 L27 4 L29 17Z" fill="${GOLD}"/></svg>`)),
  anim("Rise", "grows and rises, sparkles", d(17, `transform:scale(1.18) translateY(-4px);border-color:#7cc8ff;box-shadow:0 0 14px #7cc8ff`, `<span style="position:absolute;right:-14px;top:-10px;color:#9fe3ff">✦</span><span style="position:absolute;left:-12px;top:2px;color:#9fe3ff;font-size:12px">✦</span>`))
];
const bad = [
  anim("Devil", "turns red, glows, horns and a tail", d(1, `background:#3a0d0d;border-color:#ff6b6b;color:#ffb3b3;box-shadow:0 0 20px #c94141`, `${horn(1)}${horn(0)}${tail}`)),
  anim("Shatter", "cracks, then breaks apart", d(1, `background:#1a1f2b;color:#8b95a8`, crack)),
  anim("Skull", "dims, a small skull rises", d(2, `opacity:.6;filter:grayscale(1)`, `<span style="position:absolute;top:-26px;left:18px;font-size:18px;opacity:1;filter:none">☠</span>`)),
  anim("Melt", "sags and drips down", d(1, `border-color:#a68cff;border-bottom-width:6px;transform:scaleY(.9) translateY(4px)`, `<span style="position:absolute;bottom:-14px;left:12px;width:6px;height:12px;background:#a68cff"></span><span style="position:absolute;bottom:-9px;left:34px;width:5px;height:8px;background:#a68cff"></span>`)),
  anim("Storm cloud", "a grey cloud rains on it", d(3, `border-color:#6b7488;color:#9098a6`, `<span style="position:absolute;top:-30px;left:2px;width:52px;height:18px;background:#555d6b"></span><span style="position:absolute;top:-10px;left:8px;color:#7cc8ff;font-size:10px;letter-spacing:6px">' ' '</span>`))
];
const other = [
  anim("Shake", "shakes in place", d(11, `transform:rotate(-6deg)`, `<span style="position:absolute;left:-12px;top:20px;color:#8b95a8">‹</span><span style="position:absolute;right:-12px;top:20px;color:#8b95a8">›</span>`)),
  anim("Pulse", "beats once, bigger then back", d(12, `box-shadow:0 0 0 6px rgba(201,209,224,.18)`)),
  anim("Spin", "flips around before showing", d(9, `transform:perspective(200px) rotateY(35deg)`)),
  anim("Grow", "slowly grows while shown", d(14, `transform:scale(1.25)`))
];

const ruleRow = (a, b, c, eff) => `<div class="ln" style="grid-template-columns:auto auto auto 1fr auto"><span class="sel">${a}<em>▾</em></span><span class="sel">${b}<em>▾</em></span><span class="in" style="min-width:44px">${c}</span><span class="v">→ <span class="sel" style="min-width:140px">${eff}<em>▾</em></span></span><span class="btn q">×</span></div>`;
const rules = `<div class="win" style="width:600px"><div class="wt">Normal attack · Dice animation <small>under More in the Combat tab</small></div><div class="pan">
  ${ruleRow("Die face", "is", "20", "Angel")}${ruleRow("Die face", "is", "1", "Devil")}${ruleRow("Total", "15 or more", "", "Emerald")}${ruleRow("Damage", "is the max", "", "Crown")}
  <div class="ln" style="grid-template-columns:auto 1fr"><span class="btn o">+ Animation</span><span></span></div>
  <div class="grp"><div class="cap">Or a simple look instead of a preset</div><div class="v" style="display:flex;gap:6px;flex-wrap:wrap">${["Colour", "Glow", "Grow", "Shrink", "Shake", "Pulse", "Float"].map((x) => `<span class="chip">${x}</span>`).join("")}</div></div></div></div>`;

await render("114-combat-dice", 1600, `
<div class="tag"><b>114</b>Dice over tokens, and animations</div>
<div class="lead">With <b>Dice over tokens</b> on, every test or dice roll shows a small square die above the token that rolled, a bit smaller than the token. Numbers flicker for a moment, then the result lands with its name on top. Dice follow the token, never the camera, and keep their size at any zoom. Chat still gets the full card.</div>
${h2(1, "A sword attack, step by step")}
<div class="row">${fr("1 · Rolling: numbers flicker", f1)}${fr("2 · Result; drag the die onto the goblin", f2)}${fr("3 · The goblin dodges; the loser gets ✕", f3)}${fr("4 · › rolls the next die; drag to apply", f4)}</div>
<div class="row">${note("Step 2 is the brief's flow: drag the test die onto who you're attacking. That actor gets asked to roll its counter-test (a player clicks; NPCs roll for the GM with a click, or right away if the GM turns that on).")}${note("Step 3: the winner's die gets a gold edge, the loser's a small red ✕. The <b>›</b> beside the die rolls the next one (damage). With <b>Auto-roll after a win</b> on, it rolls by itself.")}${note("Step 4: the old die slides aside, small. The damage die dropped on the goblin applies it, turns grey with <b>✓ applied</b>, and can't be applied again (the GM can undo on the chat card).")}</div>
${h2(2, "Several targets, hidden rolls, zoom")}
<div class="row">${fr("Fireball on two goblins (Several targets on)", multi)}${fr("Hidden roll: players see ???", hidden)}${fr("Same size at any zoom", zoom)}</div>
<div class="row">${push("Where does an old die go when the next one rolls?")}${opt("A · Slides aside, small", "The previous die shrinks to the left of the token; the new one takes its place. Shows the whole action at a glance.", true)}${opt("B · Fades away", "Only the newest die stays over the token. Cleaner, but you lose the test result once damage rolls.")}${note("Dice vanish on their own after a short while (a setting), or when the token's turn ends.")}</div>
${h2(3, "Dice animations: 5 good, 5 bad, 4 others")}
<div class="cap">Good</div><div class="row" style="gap:10px">${good.join("")}</div>
<div class="cap">Bad</div><div class="row" style="gap:10px">${bad.join("")}</div>
<div class="cap">Others</div><div class="row" style="gap:10px">${other.join("")}</div>
${h2(4, "Choosing animations for a roll")}
<div class="row">${rules}<div class="col">${note("Each attack's rolls get a <b>Dice animation</b> list: <b>when</b> (die face / total / damage, is · or more · or less · between) → <b>which animation</b>. Presets from the gallery, or a simple look (colour, glow, grow…).")}${note("Animations are only for show: they never change the result. Less motion when the player's system asks for it.")}</div></div>
`);
