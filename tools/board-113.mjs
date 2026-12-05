// Board 113 (owner 2026-12-05): the hotbar half-circle menu and the inventory right-click for items with tests and
// several attacks (combat dice rework). → design/review/113-combat-hotbar.png
import { render, h2, note, push, opt, GOLD } from "./board-combat-kit.mjs";

const SLOT = 50, GAP = 4;
const slots = (open, tag = {}) => `<div style="position:absolute;left:20px;bottom:16px;display:flex;gap:${GAP}px">${Array.from({ length: 8 }, (_, i) => `<div style="width:${SLOT}px;height:${SLOT}px;box-sizing:border-box;border:1px solid ${i === open ? GOLD : "#3a4566"};background:${i >= 2 && i < 5 ? "#2a3346" : "#11161f"};position:relative;font-size:10px;color:#8b95a8;display:flex;align-items:flex-end;justify-content:center;padding-bottom:2px">${["", "", "Potion", "Sword", "Fire"][i] ?? ""}${tag[i] ? `<span style="position:absolute;top:-1px;left:-1px;background:${GOLD};color:#1a1406;font:700 9px var(--bxf-font-sans);padding:0 3px">${tag[i]}</span>` : ""}</div>`).join("")}</div>`;
const cx = 20 + 3 * (SLOT + GAP) + SLOT / 2; // the sword slot's centre (slot 4)

/** Text pills laid out on a half circle above the slot. t: 0..1 opening progress. */
function pills(items, { rx = 165, ry = 125, t = 1, hover = -1 } = {}) {
  const n = items.length;
  return items.map((it, i) => {
    const a = Math.PI - (Math.PI * (i + 0.5)) / n;
    const x = cx + Math.cos(a) * rx * t, y = 300 - 16 - SLOT / 2 - Math.sin(a) * ry * t;
    const on = i === hover;
    const style = it.danger ? `border-color:#6b3a3a;color:#e07a7a` : on ? `background:${GOLD};color:#1a1406;border-color:${GOLD};transform:translate(-50%,-50%) scale(1.08)` : "";
    return `<div style="position:absolute;left:${x}px;top:${y}px;transform:translate(-50%,-50%);opacity:${t < 1 ? 0.35 + t * 0.5 : 1};border:1px solid #3a4566;background:#0b0f19;padding:5px 11px;font:700 12.5px var(--bxf-font-sans);white-space:nowrap;box-shadow:0 6px 16px rgba(0,0,0,.6);${style}">${it.t}</div>`;
  }).join("");
}
const modes = (x, y) => `<div style="position:absolute;left:${x}px;top:${y}px;transform:translateX(-50%);display:flex;border:1px solid ${GOLD};background:#0b0f19;font:600 11.5px var(--bxf-font-sans)">${["Normal", "Advantage", "Disadvantage", "+ Bonus"].map((m, i) => `<span style="white-space:nowrap;padding:4px 9px;${i === 0 ? `background:${GOLD};color:#1a1406` : "color:#c9d1e0"}">${m}</span>`).join("")}</div>`;
const stage = (inner, w = 420 + 0 * 1, h = 300) => `<div class="scene" style="width:${w}px;height:${h}px;background-image:none;background:#161b23">${inner}</div>`;
const shifted = (html) => html;

const ITEMS = [{ t: "Normal attack" }, { t: "Flame attack" }, { t: "Roll dice only" }, { t: "Remove", danger: true }];
const closed = stage(shifted(slots(-1)));
const opening = stage(shifted(slots(3)) + pills(ITEMS, { t: 0.55 }));
const hovering = stage(shifted(slots(3)) + pills(ITEMS, { hover: 0 }) + modes(cx, 26), 420, 300);

/** B: a real half-donut, one segment per choice. */
function donut() {
  const R = 130, r = 62, c = { x: 200, y: 250 }, n = ITEMS.length;
  const pt = (rad, a) => `${c.x + Math.cos(a) * rad},${c.y - Math.sin(a) * rad}`;
  const segs = ITEMS.map((it, i) => {
    const a0 = Math.PI - (Math.PI * i) / n - 0.015, a1 = Math.PI - (Math.PI * (i + 1)) / n + 0.015, mid = (a0 + a1) / 2;
    const fill = i === 0 ? GOLD : "#0b0f19", txt = i === 0 ? "#1a1406" : it.danger ? "#e07a7a" : "#e6e9f0";
    return `<path d="M${pt(R, a0)} A${R},${R} 0 0 1 ${pt(R, a1)} L${pt(r, a1)} A${r},${r} 0 0 0 ${pt(r, a0)} Z" fill="${fill}" stroke="#3a4566"/>
      <text x="${c.x + Math.cos(mid) * 96}" y="${c.y - Math.sin(mid) * 96 + 4}" fill="${txt}" font-size="11.5" font-weight="700" text-anchor="middle" font-family="var(--bxf-font-sans)">${it.t.replace(" attack", "")}</text>`;
  }).join("");
  return stage(`<svg width="420" height="300" style="position:absolute;left:0;top:0">${segs}</svg>` + `<div style="position:absolute;left:175px;top:225px;width:50px;height:50px;border:1px solid ${GOLD};background:#2a3346;box-sizing:border-box;font-size:10px;color:#8b95a8;display:flex;align-items:flex-end;justify-content:center">Sword</div>`);
}

const one = stage(shifted(slots(-1, { 5: "Flame" })) + `<div style="position:absolute;left:20px;top:20px;font-size:12.5px;color:#c9d1e0;line-height:1.5;max-width:380px">Drag <b>Flame attack</b> out of the ring onto an empty slot: that slot uses only Flame attack and carries a small <b class="gold">Flame</b> tag.</div>`);

const menuRow = (t, sub, cls = "") => `<div style="display:flex;justify-content:space-between;gap:20px;padding:6px 12px;font-size:13px;${cls}"><span>${t}</span><span class="mut">${sub}</span></div>`;
const invMenu = `<div class="row" style="gap:0;align-items:flex-start"><div class="win" style="width:230px;padding:4px 0">
  ${menuRow("Use", "")}${menuRow("Normal attack", "▸", `background:#141a28;border-left:2px solid ${GOLD}`)}${menuRow("Flame attack", "▸")}${menuRow("Roll dice only", "▸")}
  <div style="border-top:1px solid #1c2438;margin:4px 0"></div>${menuRow("Equip", "")}${menuRow("Configure", "")}${menuRow("Drop", "")}</div>
  <div class="win" style="width:170px;padding:4px 0;margin-top:30px">${menuRow("Normal", "", `background:#141a28`)}${menuRow("Advantage", "")}${menuRow("Disadvantage", "")}${menuRow("Roll with a bonus", "")}</div></div>`;

await render("113-combat-hotbar", 1600, `
<div class="tag"><b>113</b>Hotbar half-circle and inventory menu</div>
<div class="lead"><b>Left-click</b> a slot does what it always did: use the first attack with a normal roll. <b>Right-click</b> fans a half circle out of the slot: the item's attacks, <b>Roll dice only</b> (skip the test), and <b>Remove</b>. Hovering an attack shows its roll modes in a strip above the ring. Items without a test show only Roll dice and Remove.</div>
${h2(1, "Opening and hovering (A: text on an arc)")}
<div class="row"><div class="frame"><div class="cap">Closed</div>${closed}</div><div class="frame"><div class="cap">Opening · 160 ms, fanning out</div>${opening}</div><div class="frame"><div class="cap">Hover Normal attack</div>${hovering}</div></div>
<div class="row">${note("Opening: the choices slide out from the slot along the arc, one after another (about 20 ms apart). Hover: the choice turns gold and grows slightly. Click outside or press Esc to close. Less motion when the player's system asks for reduced motion.")}${note("<b>Remove</b> is always last, set apart in a muted red, so it's never clicked by accident while aiming for an attack.")}${note("Roll modes: <b>Normal / Advantage / Disadvantage / + Bonus</b>. If the GM made this attack always roll with advantage, Advantage is lit and the reason shows on the chat card.")}</div>
${h2(2, "Ring style")}
<div class="row"><div class="frame"><div class="cap">A · Text on an arc</div>${hovering}</div><div class="frame"><div class="cap">B · Half-donut segments</div>${donut()}</div></div>
<div class="row">${push("Which half circle?")}${opt("A · Text on an arc", "Separate labels laid out on a curve. Long names (“Flame attack”) stay readable; any number of choices fit.", true)}${opt("B · Half-donut", "One solid ring cut into slices. Looks more like a game wheel, but names must be short and more than 5 choices get cramped.")}</div>
${h2(3, "One attack in its own slot, and the inventory")}
<div class="row"><div class="frame"><div class="cap">An attack dragged to its own slot</div>${one}</div><div class="frame"><div class="cap">Inventory right-click: the usual menu plus attacks</div>${invMenu}</div>
<div class="col">${note("The inventory keeps its normal menu. New lines at the top: each attack, and Roll dice only, each opening the roll modes. Same choices as the ring, so players learn it once.")}</div></div>
`);
