// Board 72 (owner 2026-11-22): the right-click on a token, reworked. Replaces Foundry's token HUD; quick resource
// editing; options that open their own small panels (GM: combat, hide, front/back…); Kill only here for a downed NPC;
// a slim version for players. Mockups with Buxa's tokens and Foundry's CSS. → design/review/72-token-menu.png
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pub = "D:/Foundry/Foundry Virtual Tabletop/resources/app/public/";
const icon = (p) => pathToFileURL(pub + p).href;
const R = (r) => `var(--bxf-rarity-${r})`;

// A token on the mock scene. x, y in grid cells (100 px).
const tok = (x, y, img, { sel = false, down = false, size = 1, name = "" } = {}) => `<div class="tok${sel ? " sel" : ""}${down ? " down" : ""}" style="left:${x * 100}px;top:${y * 100}px;width:${size * 100}px;height:${size * 100}px"><img src="${icon(img)}" alt="">${down ? '<span class="tok-x"><i class="fa-solid fa-skull"></i></span>' : ""}${name ? `<span class="tok-n">${name}</span>` : ""}</div>`;

// One resource row. o: { name, icon, color, v, max, open (quick buttons), temp }
function bar(o) {
  const pct = Math.max(0, Math.min(100, Math.round((o.v / o.max) * 100)));
  return `<div class="rb${o.open ? " open" : ""}${o.v === 0 ? " zero" : ""}" style="--rc:${o.color}">
    <div class="rb-top"><i class="fa-solid fa-${o.icon} rb-ic"></i><span class="rb-n">${o.name}</span>${o.temp ? `<span class="rb-t">+${o.temp} temp</span>` : ""}<span class="rb-v${o.typing ? " typing" : ""}">${o.typing ? `<span class="caret">${o.typing}</span>` : `<b>${o.v}</b> / ${o.max}`}</span></div>
    <div class="rb-bar"><i style="width:${pct}%"></i>${o.preview ? `<i class="rb-prev" style="left:${Math.round((o.preview / o.max) * 100)}%;width:${pct - Math.round((o.preview / o.max) * 100)}%"></i>` : ""}</div>
    ${o.open ? `<div class="rb-q"><button>−10</button><button>−5</button><button>−1</button><span class="rb-gap"></span><button>+1</button><button>+5</button><button>+10</button></div>` : ""}
  </div>`;
}
const chip = (ic, label, { n = "", on = false, danger = false, gm = false } = {}) => `<button class="opt${on ? " on" : ""}${danger ? " danger" : ""}${gm ? " gm" : ""}"><i class="fa-solid fa-${ic}"></i><span>${label}</span>${n ? `<b>${n}</b>` : ""}</button>`;
const head = (name, sub, color, { gm = true, many = "" } = {}) => `<div class="tm-h" style="--n:${color}"><span class="tm-name">${many || name}</span><span class="tm-sub">${sub}</span>${gm ? '<button class="tm-more" aria-label="Foundry tools"><i class="fa-solid fa-ellipsis"></i></button>' : ""}</div>`;
const mode = (on = "dmg") => `<div class="tm-mode"><span class="seg"><span${on === "dmg" ? ' class="on"' : ""}>Damage / heal</span><span${on === "set" ? ' class="on"' : ""}>Set</span></span><span class="tm-hint">type −12, +5, =30 or 2d6 · wheel ±1</span></div>`;

// The option panels (open beside the card).
const panel = (title, rows) => `<div class="pn"><div class="pn-h">${title}</div>${rows}</div>`;
const prow = (ic, label, extra = "", cls = "") => `<button class="pr ${cls}"><i class="fa-solid fa-${ic}"></i><span>${label}</span>${extra}</button>`;
const gmPanel = panel("GM", `${prow("swords", "Add to combat", '<kbd>C</kbd>')}${prow("dice-d20", "Roll initiative")}${prow("eye-slash", "Hide from players", '<kbd>H</kbd>')}
  <div class="pr-pair">${prow("arrow-up", "To front")}${prow("arrow-down", "To back")}</div>
  <div class="pr-step"><i class="fa-solid fa-up-down"></i><span>Elevation</span><button>−</button><b>0 ft</b><button>+</button></div>
  ${prow("crosshairs", "Target")}${prow("masks-theater", "Looks")}${prow("id-card", "Open sheet")}${prow("gear", "Token settings")}`);
const fxPanel = panel("Effects · 3", `
  <div class="fx" style="--e:${R("epic")}"><img src="${icon("icons/svg/fire.svg")}" alt=""><span class="fx-n">Burning<small>2 turns</small></span></div>
  <div class="fx" style="--e:${R("rare")}"><img src="${icon("icons/svg/blood.svg")}" alt=""><span class="fx-n">Bleed<small>stack · 2 turns each</small></span><span class="fx-s"><button>−</button><b>3</b><button>+</button></span></div>
  <div class="fx" style="--e:${R("uncommon")}"><img src="${icon("icons/svg/regen.svg")}" alt=""><span class="fx-n">Blessed<small>until removed</small></span></div>
  <div class="pn-add"><button><i class="fa-solid fa-plus"></i>Give effect</button><button><i class="fa-solid fa-layer-group"></i>Give stack</button></div>`);
const pinsPanel = panel("Pinned · 3", `<div class="pins">
  <button class="pin" style="--e:${R("rare")}"><img src="${icon("icons/svg/fire.svg")}" alt=""><span>Fire Bolt</span></button>
  <button class="pin" style="--e:${R("uncommon")}"><img src="${icon("icons/svg/regen.svg")}" alt=""><span>Healing Word</span></button>
  <button class="pin" style="--e:${R("common")}"><img src="${icon("icons/svg/shield.svg")}" alt=""><span>Shield</span></button></div>`);

const heroBars = (open = 0, extra = {}) => [
  bar({ name: "Health", icon: "heart", color: "var(--bxf-orb-health)", v: 34, max: 52, temp: 5, open: open === 0, ...(extra[0] ?? {}) }),
  bar({ name: "Mana", icon: "droplet", color: "var(--bxf-orb-mana)", v: 18, max: 30, open: open === 1, ...(extra[1] ?? {}) }),
  bar({ name: "Stamina", icon: "bolt", color: "#5fd08a", v: 9, max: 12, open: open === 2 })
].join("");

// A: card beside the token.
const cardA = (o = {}) => `<div class="tm" style="left:${o.x}px;top:${o.y}px">${head(o.name ?? "Aria Vell", o.sub ?? "Level 5 · Ranger", o.color ?? "var(--bxf-text-strong)", o)}
  ${o.player ? "" : mode(o.mode)}${o.bars ?? heroBars(o.open ?? 0, o.extra)}
  <div class="tm-opts">${o.opts ?? `${chip("wand-sparkles", "Effects", { n: "3", on: o.fx })}${chip("gift", "Give")}${chip("thumbtack", "Pins", { n: "3", on: o.pins })}${chip("crown", "GM", { on: o.gmOn, gm: true })}`}</div></div>`;

const scene = (w, h, inner, cap) => `<div class="cap">${cap}</div><div class="scene" style="width:${w}px;height:${h}px">${inner}</div>`;

// Scenes.
const sA = scene(820, 440, `${tok(1, 1, "icons/environment/people/archer.webp", { sel: true, name: "Aria" })}${tok(3, 3, "icons/creatures/reptiles/dragon-horned-blue.webp", { size: 1 })}${tok(5, 1, "icons/environment/people/cleric-grey.webp")}
  ${cardA({ x: 212, y: 40, gmOn: true })}<div class="flyout" style="left:508px;top:40px">${gmPanel}</div>`, "A · Card beside the token (recommended) · GM, the GM options open");
const sA2 = scene(820, 440, `${tok(1, 1, "icons/environment/people/archer.webp", { sel: true, name: "Aria" })}${tok(5, 2, "icons/environment/people/cleric-grey.webp")}
  ${cardA({ x: 212, y: 40, fx: true, open: 0, extra: [{ typing: "−12", preview: 22 }] })}<div class="flyout" style="left:508px;top:40px">${fxPanel}</div>`, "A · typing −12 on Health (the bar shows what it will take); Effects open");

// B: a strip under the token.
const strip = (x, y) => `<div class="tb" style="left:${x}px;top:${y}px">
  <div class="tb-bars"><div class="tbb" style="--rc:var(--bxf-orb-health)"><i style="width:65%"></i><span>34 / 52</span></div><div class="tbb" style="--rc:var(--bxf-orb-mana)"><i style="width:60%"></i><span>18 / 30</span></div></div>
  <div class="tb-row"><button><i class="fa-solid fa-wand-sparkles"></i></button><button><i class="fa-solid fa-gift"></i></button><button><i class="fa-solid fa-thumbtack"></i></button><button class="gm on"><i class="fa-solid fa-crown"></i></button><button><i class="fa-solid fa-ellipsis"></i></button></div></div>`;
const quickPop = (x, y) => `<div class="qp" style="left:${x}px;top:${y}px"><div class="qp-h"><i class="fa-solid fa-heart"></i>Health <b>34 / 52</b></div>${mode()}<div class="rb-q"><button>−10</button><button>−5</button><button>−1</button><span class="rb-gap"></span><button>+1</button><button>+5</button><button>+10</button></div></div>`;
const sB = scene(820, 440, `${tok(2, 1, "icons/environment/people/archer.webp", { sel: true, name: "Aria" })}${tok(5, 2, "icons/creatures/reptiles/dragon-horned-blue.webp")}
  ${strip(170, 206)}${quickPop(430, 120)}<div class="flyout" style="left:430px;top:252px;transform:scale(.92);transform-origin:top left">${pinsPanel}</div>`, "B · A strip under the token: bars and icons; a bar or an icon opens a small pop-up");

// C: radial.
const radial = (cx, cy) => {
  const items = [["wand-sparkles", 0], ["gift", 45], ["thumbtack", 90], ["crown", 135], ["eye-slash", 180], ["swords", 225], ["arrow-up", 270], ["ellipsis", 315]];
  return items.map(([ic, a]) => { const r = 92; const x = cx + Math.cos((a - 90) * Math.PI / 180) * r - 17; const y = cy + Math.sin((a - 90) * Math.PI / 180) * r - 17; return `<button class="rd" style="left:${x}px;top:${y}px"><i class="fa-solid fa-${ic}"></i></button>`; }).join("")
    + `<svg class="arcs" style="left:${cx - 72}px;top:${cy - 72}px" width="144" height="144" viewBox="0 0 144 144"><circle cx="72" cy="72" r="66" fill="none" stroke="rgba(0,0,0,.5)" stroke-width="6"/><circle cx="72" cy="72" r="66" fill="none" stroke="var(--bxf-orb-health)" stroke-width="6" stroke-dasharray="${Math.round(414 * 0.65 / 2)} 414" transform="rotate(90 72 72)"/><circle cx="72" cy="72" r="66" fill="none" stroke="var(--bxf-orb-mana)" stroke-width="6" stroke-dasharray="${Math.round(414 * 0.6 / 2)} 414" transform="rotate(270 72 72) scale(1 -1) translate(0 -144)"/></svg><span class="arcv" style="left:${cx - 40}px;top:${cy + 70}px">34 / 52 · 18 / 30</span>`;
};
const sC = scene(820, 440, `${tok(3, 1, "icons/environment/people/archer.webp", { sel: true, name: "Aria" })}${radial(350, 150)}`, "C · Radial around the token: fast, but bars only fit as thin arcs and options still need pop-ups");

// Player slim; downed NPC; several tokens.
const playerCard = cardA({ x: 212, y: 40, player: true, gm: false, open: 1, opts: `${chip("wand-sparkles", "Effects", { n: "2" })}${chip("thumbtack", "Pins", { n: "3", on: true })}${chip("id-card", "Sheet")}` });
const sP = scene(820, 360, `${tok(1, 1, "icons/environment/people/archer.webp", { sel: true, name: "Aria" })}${playerCard}<div class="flyout" style="left:508px;top:40px">${pinsPanel}</div>`, "Player · their own token: their resources (spending mana), effects (see, end their own helpful ones), pins, sheet. No GM, no give, no kill.");
const npcBars = bar({ name: "Health", icon: "heart", color: "var(--bxf-orb-health)", v: 0, max: 136 });
const sK = scene(820, 360, `${tok(1, 1, "icons/creatures/reptiles/dragon-horned-blue.webp", { sel: true, down: true, name: "Young Drake" })}
  ${cardA({ x: 212, y: 40, name: "Young Drake", sub: "Boss · Level 9", color: R("legendary"), bars: npcBars, opts: `${chip("skull", "Kill", { danger: true })}${chip("wand-sparkles", "Effects", { n: "1" })}${chip("crown", "GM", { gm: true })}` })}
  <div class="note" style="left:512px;top:150px"><b>At 0 HP</b> the card leads with <b>Kill</b> (red, apart from the rest). The hover button on the map goes away. After the kill: <b>Loot</b>; a kill that did not finish: <b>Retry</b>.</div>`, "A downed NPC, mob or boss · GM");
const sM = scene(820, 360, `${tok(1, 1, "icons/creatures/abilities/bear-roar-bite-brown.webp", { sel: true })}${tok(2, 1, "icons/creatures/abilities/bear-roar-bite-brown.webp", { sel: true })}${tok(1, 2, "icons/creatures/abilities/bear-roar-bite-brown.webp", { sel: true })}
  ${cardA({ x: 312, y: 40, many: "3 Brown Bears", sub: "selected · changes go to all", bars: bar({ name: "Health", icon: "heart", color: "var(--bxf-orb-health)", v: 25, max: 34, open: true }).replace("<b>25</b> / 34", "<b>12–34</b>"), opts: `${chip("wand-sparkles", "Effects")}${chip("gift", "Give")}${chip("crown", "GM", { gm: true })}` })}`, "Several tokens selected · one click changes all of them");

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1760px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:#d9b25a;color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note2{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1680px}.lead b{color:#fff}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:14px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:#d9b25a;color:#1a1406;font-size:16px}
.rec{color:#d9b25a;font:600 13px var(--bxf-font-sans);letter-spacing:.06em}
.grid2{display:grid;grid-template-columns:repeat(2,820px);gap:22px 28px}
.cap{color:#aab2c3;font:600 13px var(--bxf-font-sans);margin-bottom:6px;max-width:820px}
.scene{position:relative;overflow:hidden;border:1px solid #46526f;background-color:#8a8d90;background-image:linear-gradient(rgba(0,0,0,.22) 1px,transparent 1px),linear-gradient(90deg,rgba(0,0,0,.22) 1px,transparent 1px);background-size:100px 100px}
.tok{position:absolute;display:flex;align-items:center;justify-content:center}.tok img{width:92%;height:92%;object-fit:contain;border:0}
.tok.sel{outline:2px solid #ff9829;outline-offset:-2px}.tok.down img{filter:grayscale(.8) brightness(.7)}
.tok-x{position:absolute;right:6px;top:6px;width:22px;height:22px;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.7);color:#e05a5a;font-size:12px}
.tok-n{position:absolute;bottom:-20px;left:50%;transform:translateX(-50%);font:600 12px var(--bxf-font-sans);color:#fff;text-shadow:0 1px 2px #000;white-space:nowrap}
/* A: the card */
.tm{position:absolute;width:286px;display:flex;flex-direction:column;background:color-mix(in srgb,var(--bxf-surface-0) 96%,transparent);border:1px solid var(--bxf-line-strong);box-shadow:0 14px 30px rgba(0,0,0,.55)}
.tm-h{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;padding:8px 10px 6px;border-bottom:1px solid var(--bxf-line)}
.tm-name{font:600 15px var(--bxf-font-display);letter-spacing:.05em;text-transform:uppercase;color:var(--n);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tm-sub{grid-column:1;font-size:12px;color:var(--bxf-ink-faint)}
.tm-more{grid-row:1/3;grid-column:2;width:26px;height:26px;border:0;background:none;color:var(--bxf-ink-faint);font-size:13px;padding:0}
.tm-mode{display:flex;flex-direction:column;gap:3px;padding:7px 10px 0}
.seg{display:inline-flex;border:1px solid var(--bxf-line-strong);align-self:flex-start}.seg span{padding:3px 8px;font:600 11.5px var(--bxf-font-sans);color:var(--bxf-ink-muted)}.seg span.on{background:var(--bxf-accent);color:var(--bxf-accent-ink)}
.tm-hint{font-size:11px;color:var(--bxf-ink-faint)}
.rb{padding:7px 10px 6px;display:flex;flex-direction:column;gap:4px;border-bottom:1px solid color-mix(in srgb,var(--bxf-line) 60%,transparent)}
.rb.open{background:color-mix(in srgb,var(--rc) 8%,transparent)}
.rb-top{display:flex;align-items:center;gap:6px;font-size:12.5px;color:var(--bxf-ink-muted)}.rb-ic{color:var(--rc);width:14px;font-size:11px}
.rb-n{font-weight:600}.rb-t{font-size:11px;color:#7cc8ff}.rb-v{margin-left:auto;font:500 12.5px var(--bxf-font-sans);color:var(--bxf-ink-muted);padding:1px 6px;border:1px solid transparent}
.rb-v b{color:var(--bxf-text-strong);font-weight:700}.rb-v.typing{border-color:var(--bxf-accent);background:var(--bxf-surface-1);color:var(--bxf-text-strong);font-weight:700}
.caret::after{content:"";display:inline-block;width:1px;height:12px;margin-left:1px;background:var(--bxf-text-strong);vertical-align:-1px}
.rb-bar{position:relative;height:6px;background:rgba(0,0,0,.45);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--rc) 35%,transparent)}.rb-bar i{position:absolute;left:0;top:0;bottom:0;background:var(--rc)}
.rb-bar .rb-prev{background:repeating-linear-gradient(135deg,#e05a5a 0 3px,#7a2323 3px 6px)}
.rb.zero .rb-v b{color:#e05a5a}
.rb-q{display:flex;gap:3px}.rb-q button{flex:1;height:24px;padding:0;border:1px solid var(--bxf-line-strong);background:var(--bxf-surface-1);color:var(--bxf-ink);font:600 11.5px var(--bxf-font-sans);border-radius:0}
.rb-q button:nth-child(-n+3){color:#ff9a9a}.rb-q button:nth-last-child(-n+3){color:#8fe3a9}.rb-gap{width:6px}
.tm-opts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;padding:8px 10px 10px}
.opt{min-width:0;height:30px;line-height:1;display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:0 4px;white-space:nowrap;border:1px solid var(--bxf-line-strong);background:var(--bxf-surface-1);color:var(--bxf-ink);font:600 12.5px var(--bxf-font-sans);border-radius:0}
.opt i{font-size:11px;color:var(--bxf-ink-faint)}.opt b{color:var(--bxf-accent);font-weight:600}
.opt.on{border-color:var(--bxf-accent);background:color-mix(in srgb,var(--bxf-accent) 14%,var(--bxf-surface-1))}.opt.on i{color:var(--bxf-accent)}
.opt.gm i{color:#d9b25a}
.opt.danger{grid-column:1/-1;justify-content:center;height:32px;border-color:#c0392b;background:#5a1414;color:#ffd5d5;letter-spacing:.08em;text-transform:uppercase;font-weight:700}.opt.danger i{color:#ffb3b3}
.flyout{position:absolute}
.pn{width:236px;background:color-mix(in srgb,var(--bxf-surface-0) 96%,transparent);border:1px solid var(--bxf-line-strong);box-shadow:0 14px 30px rgba(0,0,0,.55);display:flex;flex-direction:column;padding-bottom:6px}
.pn-h{padding:8px 10px;font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:var(--bxf-ink-muted);border-bottom:1px solid var(--bxf-line)}
.pr{display:flex;align-items:center;justify-content:flex-start;gap:9px;height:32px;line-height:1;padding:0 10px;border:0;background:none;color:var(--bxf-ink);font:500 13px var(--bxf-font-sans);text-align:left;border-radius:0;width:100%}
.pr:hover{background:var(--bxf-surface-1)}.pr i{width:16px;color:var(--bxf-ink-faint);font-size:12px}.pr kbd{margin-left:auto;font:600 10.5px var(--bxf-font-sans);color:var(--bxf-ink-faint);border:1px solid var(--bxf-line);padding:0 4px}
.pr-pair{display:grid;grid-template-columns:1fr 1fr}
.pr-step{display:flex;align-items:center;gap:8px;height:32px;padding:0 10px;font-size:13px;color:var(--bxf-ink)}.pr-step i{width:16px;color:var(--bxf-ink-faint);font-size:12px}.pr-step span{flex:1}
.pr-step button{width:22px;height:22px;padding:0;border:1px solid var(--bxf-line-strong);background:var(--bxf-surface-1);color:var(--bxf-ink);border-radius:0}.pr-step b{min-width:34px;text-align:center}
.fx{display:grid;grid-template-columns:24px minmax(0,1fr) auto;gap:8px;align-items:center;padding:6px 10px;border-bottom:1px solid color-mix(in srgb,var(--bxf-line) 60%,transparent)}
.fx img{width:24px;height:24px;border:1px solid var(--e);background:color-mix(in srgb,var(--e) 18%,var(--bxf-surface-0))}
.fx-n{display:flex;flex-direction:column;font-weight:600;font-size:13px;color:var(--e)}.fx-n small{font-weight:500;font-size:11.5px;color:var(--bxf-ink-faint)}
.fx-s{display:flex;align-items:center;gap:4px}.fx-s button{width:20px;height:20px;padding:0;border:1px solid var(--bxf-line-strong);background:var(--bxf-surface-1);color:var(--bxf-ink);border-radius:0;font-size:12px}.fx-s b{min-width:14px;text-align:center}
.pn-add{display:flex;gap:4px;padding:8px 10px 2px}.pn-add button{flex:1;height:28px;border:1px dashed var(--bxf-line-strong);background:none;color:var(--bxf-ink-muted);font:600 12px var(--bxf-font-sans);border-radius:0;display:inline-flex;align-items:center;justify-content:center;gap:5px}
.pins{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;padding:8px 10px 2px}
.pin{height:auto;min-height:0;line-height:1.2;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:4px;padding:6px 2px;border:1px solid color-mix(in srgb,var(--e) 55%,var(--bxf-line));background:color-mix(in srgb,var(--e) 10%,var(--bxf-surface-1));color:var(--bxf-ink);font:600 11px var(--bxf-font-sans);border-radius:0}
.pin img{width:28px;height:28px;border:0}
/* B: strip */
.tb{position:absolute;width:180px;display:flex;flex-direction:column;gap:3px}
.tb-bars{display:flex;flex-direction:column;gap:2px}
.tbb{position:relative;height:14px;background:rgba(0,0,0,.6);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--rc) 40%,transparent)}.tbb i{position:absolute;left:0;top:0;bottom:0;background:color-mix(in srgb,var(--rc) 80%,transparent)}
.tbb span{position:relative;display:block;text-align:center;font:700 10.5px/14px var(--bxf-font-sans);color:#fff;text-shadow:0 1px 1px #000}
.tb-row{display:flex;gap:2px}.tb-row button{flex:1;height:26px;padding:0;border:1px solid var(--bxf-line-strong);background:color-mix(in srgb,var(--bxf-surface-0) 92%,transparent);color:var(--bxf-ink);font-size:12px;border-radius:0}.tb-row .gm i{color:#d9b25a}.tb-row .on{border-color:var(--bxf-accent)}
.qp{position:absolute;width:240px;background:color-mix(in srgb,var(--bxf-surface-0) 96%,transparent);border:1px solid var(--bxf-line-strong);box-shadow:0 14px 30px rgba(0,0,0,.55);padding-bottom:8px;display:flex;flex-direction:column;gap:6px}
.qp-h{display:flex;align-items:center;gap:7px;padding:8px 10px;border-bottom:1px solid var(--bxf-line);font-weight:600;font-size:13px}.qp-h i{color:var(--bxf-orb-health)}.qp-h b{margin-left:auto}
.qp .rb-q{padding:0 10px}
/* C: radial */
.rd{position:absolute;width:34px;height:34px;padding:0;border:1px solid var(--bxf-line-strong);background:color-mix(in srgb,var(--bxf-surface-0) 92%,transparent);color:var(--bxf-ink);font-size:13px;border-radius:0}
.arcs{position:absolute}.arcv{position:absolute;width:80px;text-align:center;font:700 11px var(--bxf-font-sans);color:#fff;text-shadow:0 1px 2px #000}
.note{position:absolute;width:300px;padding:10px 12px;background:rgba(10,12,18,.85);border:1px dashed #d9b25a;font-size:13px;line-height:1.45;color:#e6e9f0}.note b{color:#ffd79a}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>72</b>Right-click on a token, reworked</div>
<div class="lead">Replaces Foundry's token HUD (owner). It opens <b>beside</b> the token, never on it, and closes on a click elsewhere or Esc. Top: the token's name. Middle: every Buxa resource as a bar; the active one shows quick buttons, the number can be typed (<b>−12</b>, <b>+5</b>, <b>=30</b>, <b>2d6</b>), the mouse wheel steps ±1. <b>Damage / heal</b> goes through dnd5e (temp HP, damage reduction, "damage taken %" and stack rules all react); <b>Set</b> just writes the number. Bottom: <b>options</b> that open their own small panel: Effects, Give, Pins, and <b>GM</b> (combat, initiative, hide, to front / back, elevation, target, Looks, sheet, token settings). Foundry's other tools sit behind <b>⋯</b>.</div>
<div class="h2"><i>A</i>Card beside the token <span class="rec">RECOMMENDED</span></div>
<div class="grid2"><div>${sA}</div><div>${sA2}</div></div>
<div class="h2"><i>B</i>Strip under the token</div><div class="note2">Smallest on the map: two mini bars and five icons. Every change needs one more click (a pop-up).</div>
<div class="grid2"><div>${sB}</div><div>${sC}</div></div>
<div class="h2"><i>·</i>In every layout</div>
<div class="grid2"><div>${sP}</div><div>${sK}</div><div>${sM}</div></div>
</div></body></html>`;

mkdirSync(`${root}design/review`, { recursive: true });
const file = `${root}design/review/72-token-menu.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1840, height: 1200 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(700);
await page.screenshot({ path: `${root}design/review/72-token-menu.png`, fullPage: true });
await browser.close();
console.log("board 72 written");
