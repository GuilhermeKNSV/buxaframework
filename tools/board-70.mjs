// Board 70 (Evolution Quests): mockups with Buxa's tokens and Foundry's CSS loaded; the sheet part is the real item
// sheet template with the proposed section added. Prototype only. → design/review/70-evolution-quests.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { prepareItemSheetContext } from "../src/ui/sheets/item-sheet-context.mjs";
import { defaultItemRules } from "../src/core/items/rules.mjs";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";
import { setGives } from "../src/ui/base/gives.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";
import { readGiveIcons } from "../src/core/gives/catalog.mjs";

setGives(() => ({ cfg: defaultProgressionConfig(), icons: readGiveIcons(null), L: (k) => k.split(".").pop() }));
const root = fileURLToPath(new URL("..", import.meta.url));
const pub = "D:/Foundry/Foundry Virtual Tabletop/resources/app/public/";
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
Handlebars.registerHelper("localize", localize);
Handlebars.registerHelper("or", (...a) => a.slice(0, -1).some(Boolean));
const template = Handlebars.compile(readFileSync(`${root}templates/item-sheet.hbs`, "utf8"));
const icon = (p) => pathToFileURL(pub + p).href;
const R = (r) => `var(--bxf-rarity-${r})`;

function sheet(width, extraHtml) {
  const rules = { ...defaultItemRules(), rarity: "rare", typeLabel: "Longsword",
    dice: [{ id: "d1", name: "Slashing Damage", label: "Slashing Damage", mode: "fixed", count: 1, faces: 8, modifier: { kind: "none" }, bonus: 0, rollMode: "normal" }],
    increases: [{ id: "a", target: { kind: "attribute", key: "str", field: "value" }, mode: "flat", value: 1, activation: "equipped", discovery: "revealed" }] };
  const ctx = prepareItemSheetContext({
    effectInfo: () => null, skillInfo: () => null, attributeLabel: () => "Strength", resourceLabel: (id) => (id === "hp" ? "Health" : id),
    item: { name: "Ancient Sword", img: icon("icons/weapons/swords/greatsword-guard-gold-worn.webp"), typeName: "Weapon", weight: 3, grantedBy: null, flagRules: rules, usageFlag: null, owned: true, actor: { abilities: {}, level: 5 } },
    isGM: false, framedArt: false, localize, format, targetLabel: () => "Strength"
  });
  const html = template(ctx).replace('<footer class="bxf-card__foot">', `${extraHtml}<footer class="bxf-card__foot">`);
  return `<div class="application bxf bxf-item-sheet themed theme-dark" style="position:relative;left:auto;top:auto;width:${width}px;max-height:none"><section class="window-content">${html}</section></div>`;
}

// One quest card. q = { r, name, text, type, v, need, state, img?, look? }
const pin = (on) => `<button class="q-pin${on ? " is-on" : ""}"><i class="fa-solid fa-thumbtack"></i></button>`;
function quest(q, { compact = false } = {}) {
  const pct = q.type === "counter" ? Math.round((q.v / q.need) * 100) : q.v ? 100 : 0;
  const done = pct >= 100;
  let ctl = "";
  if (q.state === "locked") ctl = `<span class="q-say"><i class="fa-solid fa-lock"></i> Opens when “${q.after}” is approved</span>`;
  else if (q.state === "approved") ctl = `<span class="q-stamp"><i class="fa-solid fa-check"></i> Approved</span>`;
  else if (q.state === "asked") ctl = `<span class="q-wait"><i class="fa-solid fa-hourglass-half"></i> Waiting for the GM</span>`;
  else if (done) ctl = `<button class="q-finish">Finish</button>`;
  else if (q.type === "counter") ctl = `<button class="q-step"><i class="fa-solid fa-minus"></i></button><button class="q-step"><i class="fa-solid fa-plus"></i></button>`;
  else ctl = `<button class="q-check"><i class="fa-regular fa-square"></i> Mark done</button>`;
  const bar = q.state === "locked" ? "" : q.type === "counter"
    ? `<div class="q-bar"><i style="width:${pct}%"></i></div><b class="q-num">${q.v} / ${q.need}</b>`
    : `<b class="q-num">${done || q.state === "approved" || q.state === "asked" ? "<i class='fa-solid fa-square-check'></i> Done" : "<i class='fa-regular fa-square'></i> Not yet"}</b>`;
  const look = q.look ? ` style="--q:${q.look.accent}"` : ` style="--q:${R(q.r)}"`;
  return `<div class="q q--${q.r}${q.look ? " q--custom" : ""}${q.state === "locked" ? " is-locked" : ""}${q.state === "approved" ? " is-approved" : ""}${done && !["approved", "asked", "locked"].includes(q.state) ? " is-full" : ""}${compact ? " is-compact" : ""}"${look}>
    ${q.look?.banner ? `<div class="q-banner" style="background-image:url('${icon(q.look.banner)}')"></div>` : ""}
    ${q.r === "divine" ? `<span class="q-orn q-orn--a">✦</span><span class="q-orn q-orn--b">✦</span>` : ""}
    <div class="q-head"><span class="q-ic">${q.state === "locked" ? `<i class="fa-solid fa-lock"></i>` : `<img src="${icon(q.img ?? "icons/svg/target.svg")}" alt="">`}</span>
      <span class="q-name"><b>${q.state === "locked" && q.hideName ? "???" : q.name}</b>${compact ? `<small>${q.from}</small>` : `<small>${q.look?.label ?? q.r[0].toUpperCase() + q.r.slice(1)} quest${q.optional ? " · optional" : ""}</small>`}</span>${q.state === "locked" ? "" : pin(q.pinned)}</div>
    ${q.state === "locked" || (compact && !q.text) ? "" : `<p class="q-text">${q.text}</p>`}
    <div class="q-prog">${bar}<span class="q-ctl">${ctl}</span></div>
  </div>`;
}

function evolution(e) {
  const segs = Array.from({ length: e.need }, (_, i) => `<i${i < e.approved ? ' class="on"' : ""}></i>`).join("");
  return `<div class="evo evo--${e.r}${e.open ? " is-open" : ""}${e.secret ? " is-secret" : ""}" style="--q:${R(e.r)};--qn:var(--bxf-rarity-${e.r}-name)">
    <div class="evo-head"><span class="evo-ic">${e.secret ? '<i class="fa-solid fa-eye-slash"></i>' : `<img src="${icon(e.img)}" alt="">`}</span>
      <span class="evo-name"><b>${e.name}</b><small>${e.sub}</small></span>
      ${e.secret ? "" : `<span class="evo-count"><b>${e.approved} / ${e.need}</b><span class="evo-segs">${segs}</span></span>`}
      <i class="fa-solid fa-chevron-${e.open ? "up" : "down"} evo-chev"></i></div>
    ${e.reward ? `<div class="evo-reward">${e.reward}</div>` : ""}
    ${e.open ? `<div class="evo-quests">${e.quests.map((q) => quest(q)).join("")}</div>` : ""}
  </div>`;
}

const divineQuests = [
  { r: "rare", name: "Goblin Slayer", text: "Your weapon has tasted the blood of countless enemies, but it still hasn't reached its true potential. Defeat 20 goblins with it.", type: "counter", v: 20, need: 20, state: "approved", img: "icons/svg/skull.svg" },
  { r: "epic", name: "Ancient Fragments", text: "Collect 10 fragments of the shattered hilt from the Ashen Vaults.", type: "counter", v: 6, need: 10, state: "open", pinned: true, img: "icons/svg/aura.svg" },
  { r: "legendary", name: "Unbreakable", text: "Survive the Warden's onslaught without falling.", type: "check", v: 1, state: "open", img: "icons/svg/shield.svg" },
  { r: "divine", name: "The Final Trial", text: "", type: "check", v: 0, state: "locked", after: "Unbreakable" }
];
const sheetSection = `<div class="bxf-rule"></div><div class="evos"><div class="evos-cap"><span>Evolutions</span><small>1 of 3 unlocked</small></div>
${evolution({ r: "uncommon", name: "Awakened Blade", sub: "Unlocked", img: "icons/svg/sword.svg", need: 1, approved: 1, reward: '<span class="rw is-got"><i class="fa-solid fa-check"></i> +2% damage dealt</span>' })}
${evolution({ r: "divine", name: "Divine Awakening", sub: "Divine evolution · needs all 4", img: "icons/svg/sun.svg", need: 4, approved: 1, open: true, reward: '<span class="rw"><i class="fa-solid fa-gift"></i> Reward: <b>+20% Health max</b></span>', quests: divineQuests })}
${evolution({ r: "secret", name: "Something stirs in the blade…", sub: "Secret evolution", secret: true, need: 3, approved: 0 })}
</div>`;

const looks = [
  { r: "common", name: "Gather Firewood", text: "Bring 5 bundles back to camp.", type: "counter", v: 2, need: 5, state: "open" },
  { r: "rare", name: "The Lost Map", text: "Find the map hidden in the ruins.", type: "check", v: 0, state: "open", img: "icons/svg/book.svg" },
  { r: "epic", name: "Storm Rider", text: "Ride out three storms at sea.", type: "counter", v: 1, need: 3, state: "open", img: "icons/svg/lightning.svg" },
  { r: "legendary", name: "Unbreakable", text: "Survive the Warden's onslaught without falling.", type: "check", v: 1, state: "open", img: "icons/svg/shield.svg" },
  { r: "divine", name: "The Final Trial", text: "Kneel before the Dawn Altar and offer the blade.", type: "check", v: 0, state: "open", img: "icons/svg/sun.svg" },
  { r: "mythical", name: "Forbidden Pact", text: "Feed the blade the blood of an innocent. It will remember.", type: "counter", v: 0, need: 1, state: "open", img: "icons/svg/blood.svg", look: { accent: "#b0172b", label: "Custom look: Cursed", banner: "icons/svg/skull.svg" } }
];

const tracker = `<div class="screen">
  <div class="scr-controls"></div><div class="scr-side"></div><div class="scr-hotbar"></div>
  <div class="dock"><div class="dock-head"><i class="fa-solid fa-thumbtack"></i> Quests <b>3</b><span class="dock-acts"><i class="fa-solid fa-grip"></i><i class="fa-solid fa-chevron-up"></i></span></div>
    ${quest({ ...divineQuests[1], from: "Ancient Sword · Divine Awakening", text: "" }, { compact: true })}
    ${quest({ r: "rare", name: "Master the Flame", from: "Fire Bolt · Inferno", type: "counter", v: 14, need: 20, state: "open", pinned: true, img: "icons/svg/fire.svg", text: "" }, { compact: true })}
    ${quest({ r: "legendary", name: "Unbreakable", from: "Ancient Sword · Divine Awakening", type: "check", v: 1, state: "open", pinned: true, img: "icons/svg/shield.svg", text: "" }, { compact: true })}
  </div>
  <div class="loose">${quest({ r: "common", name: "Gather Firewood", from: "Camp Kit · Homestead", type: "counter", v: 5, need: 5, state: "open", pinned: true, text: "" }, { compact: true })}<span class="loose-say"><i class="fa-solid fa-up-down-left-right"></i> pulled out of the stack</span></div>
</div>`;

const chat = `<div class="chat">
  <div class="msg"><div class="msg-h"><img src="${icon("icons/svg/mystery-man.svg")}"><b>Aria</b><small>to the GM</small></div>
    <div class="ask" style="--q:${R("epic")}"><span class="ask-k">Quest finished</span><b class="ask-q">Ancient Fragments</b><span class="ask-p">10 / 10</span>
      <div class="ask-m"><span><i class="fa-solid fa-user"></i> Aria Vell</span><span><i class="fa-solid fa-khanda"></i> Ancient Sword</span><span><i class="fa-solid fa-sun"></i> Divine Awakening · 2 of 4 approved</span></div>
      <div class="ask-b"><button class="ok">Approve</button><button>Reject</button></div></div></div>
  <div class="msg"><div class="msg-h"><img src="${icon("icons/svg/sun.svg")}"><b>Buxa</b><small>to the GM</small></div>
    <div class="ask is-ready" style="--q:${R("divine")}"><span class="ask-k">Evolution ready</span><b class="ask-q">Divine Awakening</b><span class="ask-p">4 / 4</span>
      <div class="ask-m"><span><i class="fa-solid fa-user"></i> Aria Vell · Ancient Sword</span><span><i class="fa-solid fa-gift"></i> +20% Health max</span></div>
      <div class="ask-b"><button class="ok">Unlock</button><button>Not yet</button></div></div></div>
  <div class="msg"><div class="msg-h"><img src="${icon("icons/svg/sun.svg")}"><b>Ancient Sword</b><small>everyone</small></div>
    <div class="won" style="--q:${R("divine")}"><span class="won-rays"></span><span class="won-k">Evolution unlocked</span><b>Divine Awakening</b><span class="won-r">+20% Health max</span></div></div>
</div>`;

const field = (l, c) => `<div class="f"><span>${l}</span><div class="ctl">${c}</div></div>`;
const seg = (opts, on) => `<span class="seg">${opts.map((o) => `<span${o === on ? ' class="on"' : ""}>${o}</span>`).join("")}</span>`;
const qrow = (n, r, type, need, extra = "") => `<div class="qr"><i class="fa-solid fa-grip-vertical"></i><span class="qr-ic" style="--q:${R(r)}"></span><b>${n}</b><span class="qr-r" style="color:${R(r)}">${r}</span><span class="qr-t">${type}${need ? ` · ${need}` : ""}</span>${extra}<i class="fa-solid fa-pen"></i><i class="fa-solid fa-xmark"></i></div>`;
const editor = `<div class="win" style="width:1180px"><div class="bar">Configure · Ancient Sword<span class="x">✕</span></div><div class="ed">
  <div class="ed-nav"><span>Writing</span><span>Function</span><span>Look</span><span class="on">Evolutions <b>3</b></span><span>Display</span></div>
  <div class="ed-main">
   <div class="evtabs"><span>Awakened Blade</span><span class="on" style="--q:${R("divine")}">Divine Awakening</span><span>Bloodthirst</span><span class="add">+ Evolution</span></div>
   <div class="sec">The evolution</div>
   ${field("Name", `<span class="in l">Divine Awakening</span><span class="pick" style="--c:${R("divine")}">Divine</span><span class="pick"><i class="fa-regular fa-image"></i> Picture</span>`)}
   ${field("Story", '<span class="in l wide">The weapon has absorbed the power of countless battles…</span>')}
   ${field("Players see", seg(["Everything", "No reward", "Name only", "Secret"], "No reward"))}
   ${field("Needs", `${seg(["All quests", "Any"], "All quests")}<span class="hint">or “Any 3” of 5</span>`)}
   ${field("Order", `${seg(["Any order", "In order"], "Any order")}`)}
   ${field("Links", '<span class="pick">After: Awakened Blade</span><span class="pick">Not with: Cursed Blade</span>')}
   <div class="sec">Quests <small>drag to reorder</small></div>
   ${qrow("Goblin Slayer", "rare", "counter", "20")}
   ${qrow("Ancient Fragments", "epic", "counter", "10")}
   ${qrow("Unbreakable", "legendary", "check", "")}
   ${qrow("The Final Trial", "divine", "check", "", '<span class="qr-opt">optional</span>')}
   <div class="adds"><span>+ Counter quest</span><span>+ Checkbox quest</span></div>
   <div class="sec">Reward <small>what this evolution adds, with the item's own cards</small></div>
   <div class="rwcards"><span class="on">Bonuses <b>1</b></span><span>Dice</span><span>★ Lines</span><span>Effects</span><span>Gives</span><span>Stacks</span><span>Moves</span><span>New look</span></div>
   <div class="brow"><span class="gi" style="--c:#e05a5a"><i class="fa-solid fa-heart"></i></span><span class="in l">Health max</span>${seg(["Flat", "%"], "%")}<span class="in">20</span><span class="hint">always</span></div>
  </div>
  <div class="ed-side"><div class="sec">Quest · Ancient Fragments</div>
   ${field("Type", seg(["Checkbox", "Counter"], "Counter"))}
   ${field("Goal", '<span class="in">10</span><span class="hint">starts at</span><span class="in">0</span>')}
   ${field("Rarity", `<span class="pick" style="--c:${R("epic")}">Epic</span>`)}
   ${field("Look", `<span class="sw" style="background:${R("epic")}"></span><span class="pick">Frame: Epic</span><span class="pick"><i class="fa-regular fa-image"></i> Banner</span>`)}
   ${field("Optional", '<span class="tog"></span>')}
   <div class="in l area">Collect 10 fragments of the shattered hilt from the Ashen Vaults.</div>
   <div class="sec">Aria's copy <small>GM</small></div>
   <div class="gmrow"><b>6 / 10</b><span class="in">6</span><button>Approve now</button><button>Reset</button></div>
   <div class="gmrow"><span>Evolution</span><button>Unlock now</button><button disabled>Lock again</button></div>
  </div>
 </div></div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1780px;padding:36px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:14px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}
.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:#d9b25a;color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1680px}.lead b,.note b{color:#fff}.note{color:#aab2c3;font-size:14px}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:18px;display:flex;align-items:center;gap:10px}
.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:#d9b25a;color:#1a1406;font-size:16px}
.row{display:flex;gap:28px;align-items:flex-start}
.rec{color:#d9b25a;font:600 13px var(--bxf-font-sans);letter-spacing:.06em}
.cap{font:600 12.5px var(--bxf-font-sans);letter-spacing:.06em;text-transform:uppercase;color:#9aa3b5;margin-bottom:6px}
.application{width:auto}.window-content{display:block}
/* evolutions on the sheet */
.evos{display:flex;flex-direction:column;gap:8px}
.evos-cap{display:flex;align-items:baseline;justify-content:space-between;font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:var(--bxf-ink-muted)}
.evos-cap small{letter-spacing:.02em;text-transform:none;font-size:12px;color:var(--bxf-ink-faint)}
.evo{border:1px solid color-mix(in srgb,var(--q) 45%,var(--bxf-line));background:color-mix(in srgb,var(--q) 7%,rgba(4,7,14,.55))}
.evo-head{display:grid;grid-template-columns:30px minmax(0,1fr) auto 12px;gap:9px;align-items:center;padding:7px 9px}
.evo-ic{width:30px;height:30px;display:flex;align-items:center;justify-content:center;border:1px solid var(--q);background:color-mix(in srgb,var(--q) 18%,#05080f);color:var(--q)}
.evo-ic img{width:76%;height:76%;object-fit:contain;border:0}
.evo-name{min-width:0;display:flex;flex-direction:column;line-height:1.2}
.evo-name b{font:600 15px var(--bxf-font-display);letter-spacing:.04em;color:var(--qn);text-transform:uppercase;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.evo-name small{font-size:12px;color:var(--bxf-ink-faint)}
.evo-count{display:flex;flex-direction:column;align-items:flex-end;gap:3px}.evo-count b{font:600 13px var(--bxf-font-sans);color:var(--bxf-text-strong)}
.evo-segs{display:flex;gap:2px}.evo-segs i{width:12px;height:4px;background:color-mix(in srgb,var(--q) 22%,transparent)}.evo-segs i.on{background:var(--q)}
.evo-chev{color:var(--bxf-ink-faint);font-size:11px}
.evo-reward{padding:0 9px 8px 48px;font-size:13px;color:var(--bxf-ink-muted)}.evo-reward b{color:var(--bxf-valid)}.evo-reward .rw i{margin-right:5px;color:var(--q)}
.evo-reward .is-got{color:var(--bxf-valid);font-weight:600}.evo-reward .is-got i{color:var(--bxf-valid)}
.evo.is-secret{border-style:dashed}.evo.is-secret .evo-name b{color:var(--bxf-ink-muted);text-transform:none;letter-spacing:0;font-style:italic}
.evo--divine{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--q) 25%,transparent),0 0 18px -6px var(--q)}
.evo-quests{display:flex;flex-direction:column;gap:6px;padding:2px 8px 9px}
/* quest card */
.q{position:relative;display:flex;flex-direction:column;gap:6px;padding:8px 10px 9px 12px;border:1px solid color-mix(in srgb,var(--q) 40%,var(--bxf-line));background:linear-gradient(100deg,color-mix(in srgb,var(--q) 12%,#070b15),#070b15 70%);overflow:hidden}
.q::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--q)}
.q--common::before{background:var(--bxf-line-strong)}
.q--legendary{box-shadow:inset 0 0 14px -4px color-mix(in srgb,var(--q) 60%,transparent)}
.q--legendary::after,.q--divine::after{content:"";position:absolute;inset:3px;pointer-events:none;background:
 linear-gradient(var(--q),var(--q)) left top/10px 1px no-repeat,linear-gradient(var(--q),var(--q)) left top/1px 10px no-repeat,
 linear-gradient(var(--q),var(--q)) right top/10px 1px no-repeat,linear-gradient(var(--q),var(--q)) right top/1px 10px no-repeat,
 linear-gradient(var(--q),var(--q)) left bottom/10px 1px no-repeat,linear-gradient(var(--q),var(--q)) left bottom/1px 10px no-repeat,
 linear-gradient(var(--q),var(--q)) right bottom/10px 1px no-repeat,linear-gradient(var(--q),var(--q)) right bottom/1px 10px no-repeat}
.q--divine{border-color:var(--q);background:radial-gradient(120% 90% at 85% 0%,color-mix(in srgb,var(--q) 26%,transparent),transparent 60%),linear-gradient(100deg,color-mix(in srgb,var(--q) 14%,#0a0a10),#07090f 75%);box-shadow:0 0 0 1px #07090f,0 0 0 2px color-mix(in srgb,var(--q) 55%,transparent),0 0 22px -6px var(--q)}
.q--divine .q-name b{color:var(--bxf-rarity-divine-name);text-shadow:0 0 10px color-mix(in srgb,var(--q) 60%,transparent)}
.q-orn{position:absolute;color:var(--q);font-size:10px;opacity:.85}.q-orn--a{left:50%;top:-1px}.q-orn--b{left:50%;bottom:-2px}
.q--custom{border-color:color-mix(in srgb,var(--q) 70%,transparent);background:linear-gradient(100deg,color-mix(in srgb,var(--q) 22%,#0c0508),#08050a 75%)}
.q-banner{position:absolute;right:-10px;top:-10px;width:90px;height:90px;background-size:contain;background-repeat:no-repeat;opacity:.13;filter:drop-shadow(0 0 0 var(--q))}
.q-head{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:9px;align-items:center}
.q-ic{width:28px;height:28px;display:flex;align-items:center;justify-content:center;border:1px solid color-mix(in srgb,var(--q) 70%,transparent);background:color-mix(in srgb,var(--q) 16%,#05080f);color:var(--q);font-size:12px}
.q-ic img{width:72%;height:72%;object-fit:contain;border:0}
.q-name{min-width:0;display:flex;flex-direction:column;line-height:1.2}
.q-name b{font:600 14.5px var(--bxf-font-sans);color:var(--bxf-text-strong);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.q-name small{font-size:11.5px;color:var(--q);font-weight:600;letter-spacing:.02em}
.q--common .q-name small{color:var(--bxf-ink-faint)}
.q-pin{width:22px;height:22px;display:flex;align-items:center;justify-content:center;border:0;background:none;color:var(--bxf-ink-faint);font-size:11px;padding:0;transform:rotate(30deg)}
.q-pin.is-on{color:var(--bxf-accent);transform:none}
.q-text{margin:0;font-size:13.5px;line-height:19px;color:var(--bxf-text-body)}
.q-prog{display:flex;align-items:center;gap:8px;min-height:26px}
.q-bar{flex:1;height:6px;background:color-mix(in srgb,var(--q) 16%,#05080f);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--q) 35%,transparent)}
.q-bar i{display:block;height:100%;background:var(--q)}
.q-num{font:600 13px var(--bxf-font-sans);color:var(--bxf-text-strong);white-space:nowrap}.q-num i{color:var(--q);margin-right:3px}
.q-ctl{margin-left:auto;display:flex;gap:4px;align-items:center}
.q-step{width:26px;height:26px;display:flex;align-items:center;justify-content:center;border:1px solid var(--bxf-line-strong);background:var(--bxf-surface-1);color:var(--bxf-ink);font-size:11px;padding:0}
.q-check{height:26px;padding:0 10px;border:1px solid var(--bxf-line-strong);background:var(--bxf-surface-1);color:var(--bxf-ink);font:600 12.5px var(--bxf-font-sans);display:flex;gap:6px;align-items:center}
.q-finish{height:26px;padding:0 14px;border:1px solid var(--bxf-accent);background:var(--bxf-accent);color:#1a1406;font:700 12.5px var(--bxf-font-sans);letter-spacing:.04em;text-transform:uppercase}
.q.is-full .q-bar i{background:linear-gradient(90deg,var(--q),#fff6d0)}
.q-stamp{font:700 11.5px var(--bxf-font-sans);letter-spacing:.08em;text-transform:uppercase;color:var(--bxf-valid);border:1px solid color-mix(in srgb,var(--bxf-valid) 55%,transparent);padding:3px 7px}
.q-wait{font:600 12px var(--bxf-font-sans);color:var(--bxf-warning)}
.q-say{font-size:12.5px;color:var(--bxf-ink-faint)}
.q.is-approved{opacity:.8}.q.is-approved .q-bar i{background:var(--bxf-valid)}
.q.is-locked{background:repeating-linear-gradient(135deg,#080b13 0 6px,#0a0e18 6px 12px);border-style:dashed}.q.is-locked::before{opacity:.35}.q.is-locked .q-name b{color:var(--bxf-ink-muted)}
.q.is-compact{width:270px;padding:7px 8px 8px 11px;gap:5px;box-shadow:0 10px 24px rgba(0,0,0,.5)}
.q.is-compact .q-name small{color:var(--bxf-ink-faint);font-weight:500}
.looks{display:grid;grid-template-columns:repeat(3,330px);gap:12px}
/* screen + tracker */
.screen{position:relative;width:860px;height:470px;background:radial-gradient(60% 70% at 40% 50%,#3c4a3a,#1d241c 70%),#1d241c;overflow:hidden;border:1px solid #46526f}
.screen::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(0deg,transparent 0 49px,rgba(0,0,0,.18) 49px 50px),repeating-linear-gradient(90deg,transparent 0 49px,rgba(0,0,0,.18) 49px 50px)}
.scr-controls{position:absolute;left:8px;top:8px;width:40px;height:240px;background:rgba(10,12,18,.8);border:1px solid #333b4e;z-index:1}
.scr-side{position:absolute;right:0;top:0;bottom:0;width:150px;background:rgba(10,12,18,.92);border-left:1px solid #333b4e;z-index:1}
.scr-hotbar{position:absolute;left:220px;bottom:8px;width:360px;height:46px;background:rgba(10,12,18,.8);border:1px solid #333b4e;z-index:1}
.dock{position:absolute;right:162px;top:10px;z-index:2;display:flex;flex-direction:column;gap:5px}
.dock-head{display:flex;align-items:center;gap:7px;height:26px;padding:0 8px;background:rgba(7,9,15,.92);border:1px solid #333b4e;font:600 12px var(--bxf-font-sans);letter-spacing:.08em;text-transform:uppercase;color:var(--bxf-ink-muted)}
.dock-head b{color:var(--bxf-accent)}.dock-acts{margin-left:auto;display:flex;gap:10px;color:var(--bxf-ink-faint)}
.loose{position:absolute;left:70px;top:150px;z-index:2;display:flex;flex-direction:column;gap:4px}
.loose-say{font-size:12px;color:#d7e0cf;text-shadow:0 1px 2px #000}
/* chat */
.chat{width:330px;display:flex;flex-direction:column;gap:10px;background:#11141b;padding:10px;border:1px solid #333b4e}
.msg-h{display:flex;align-items:center;gap:8px;margin-bottom:6px}.msg-h img{width:26px;height:26px;border:1px solid #333b4e}.msg-h b{font-size:14px}.msg-h small{margin-left:auto;color:var(--bxf-ink-faint);font-size:12px}
.ask{position:relative;border:1px solid color-mix(in srgb,var(--q) 55%,var(--bxf-line));background:linear-gradient(160deg,color-mix(in srgb,var(--q) 14%,#0a0e18),#0a0e18 70%);padding:9px 11px;display:grid;grid-template-columns:1fr auto;gap:2px 8px}
.ask-k{grid-column:1/-1;font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:var(--q)}
.ask-q{font:600 16px var(--bxf-font-display);letter-spacing:.04em;text-transform:uppercase}.ask-p{font:600 14px var(--bxf-font-sans);color:var(--bxf-valid)}
.ask-m{grid-column:1/-1;display:flex;flex-direction:column;gap:2px;margin-top:4px;font-size:12.5px;color:var(--bxf-ink-muted)}.ask-m i{width:16px;color:var(--bxf-ink-faint)}
.ask-b{grid-column:1/-1;display:flex;gap:6px;margin-top:8px}.ask-b button{flex:1;height:28px;border:1px solid var(--bxf-line-strong);background:var(--bxf-surface-1);color:var(--bxf-ink);font:600 13px var(--bxf-font-sans)}
.ask-b .ok{background:var(--bxf-accent);border-color:var(--bxf-accent);color:#1a1406}
.ask.is-ready{box-shadow:0 0 18px -6px var(--q)}
.won{position:relative;overflow:hidden;border:1px solid var(--q);background:radial-gradient(80% 120% at 50% 0%,color-mix(in srgb,var(--q) 35%,transparent),#0a0a10 70%);padding:14px 12px;display:flex;flex-direction:column;align-items:center;gap:3px;text-align:center}
.won-rays{position:absolute;left:50%;top:-60px;width:220px;height:220px;margin-left:-110px;background:repeating-conic-gradient(color-mix(in srgb,var(--q) 22%,transparent) 0 6deg,transparent 6deg 18deg);opacity:.6}
.won > :not(.won-rays){position:relative}.won-k{font:600 11px var(--bxf-font-sans);letter-spacing:.14em;text-transform:uppercase;color:var(--q)}
.won b{font:700 22px var(--bxf-font-display);letter-spacing:.06em;text-transform:uppercase;color:var(--bxf-rarity-divine-name);text-shadow:0 0 12px color-mix(in srgb,var(--q) 70%,transparent)}.won-r{font-weight:600;color:var(--bxf-valid)}
/* editor */
.win{background:#0d1220;border:1px solid #46526f;box-shadow:0 22px 50px rgba(0,0,0,.55)}
.bar{height:34px;display:flex;align-items:center;padding:0 12px;background:#07090f;border-bottom:1px solid #1c2438;font:600 14px var(--bxf-font-display);letter-spacing:.06em;text-transform:uppercase}.bar .x{margin-left:auto;color:#8b95a8}
.ed{display:grid;grid-template-columns:130px minmax(0,1fr) 360px}
.ed-nav{display:flex;flex-direction:column;border-right:1px solid #1c2438;padding:8px 0}.ed-nav span{padding:9px 12px;font:600 13.5px var(--bxf-font-sans);color:var(--bxf-ink-muted)}
.ed-nav span.on{background:var(--bxf-surface-2);color:#fff;box-shadow:inset 3px 0 var(--bxf-accent)}.ed-nav b{color:var(--bxf-accent);margin-left:4px}
.ed-main,.ed-side{padding:12px 14px;display:flex;flex-direction:column;gap:9px;min-width:0}.ed-side{border-left:1px solid #1c2438}
.evtabs{display:flex;gap:4px;flex-wrap:wrap}.evtabs span{padding:5px 10px;border:1px solid #2c3652;font:600 13px var(--bxf-font-sans);color:var(--bxf-ink-muted)}
.evtabs span.on{border-color:var(--q);color:var(--bxf-rarity-divine-name);background:color-mix(in srgb,var(--q) 12%,transparent)}.evtabs .add{border-style:dashed}
.sec{display:flex;align-items:center;gap:10px;font:700 12px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#d9b25a;margin-top:4px}
.sec small{font-weight:500;letter-spacing:.02em;text-transform:none;color:var(--bxf-ink-faint)}
.sec::after{content:"";flex:1;height:1px;background:#2c3652}
.f{display:grid;grid-template-columns:96px 1fr;align-items:center;gap:10px;font-size:13.5px;color:#aab2c3}
.f > span:first-child{font:600 11px var(--bxf-font-sans);letter-spacing:.08em;text-transform:uppercase;color:#8b95a8}
.ctl{display:flex;align-items:center;gap:6px;flex-wrap:wrap;color:#c9d1e0;min-width:0}
.seg{display:inline-flex;border:1px solid #2c3652}.seg span{padding:5px 9px;font:600 12.5px var(--bxf-font-sans);color:#c9d1e0;white-space:nowrap}.seg span.on{background:#d9b25a;color:#1a1406}
.in{height:30px;min-width:46px;padding:0 8px;border:1px solid #2c3652;background:#070b15;display:inline-flex;align-items:center;justify-content:flex-end;font:700 14px var(--bxf-font-sans);color:#fff}
.in.l{justify-content:flex-start;font-weight:500;min-width:150px}.in.wide{flex:1;color:var(--bxf-ink-muted)}
.in.area{height:auto;min-height:60px;align-items:flex-start;padding:7px 8px;font-size:13px;line-height:18px;color:var(--bxf-text-body)}
.pick{height:30px;display:inline-flex;align-items:center;gap:7px;padding:0 10px;border:1px solid var(--c,#2c3652);background:#141b2c;font:600 13px var(--bxf-font-sans);color:#e6e9f0;white-space:nowrap}
.hint{font-size:12.5px;color:var(--bxf-ink-faint)}
.sw{width:22px;height:22px;border:1px solid #fff3}.tog{width:34px;height:18px;border:1px solid #2c3652;background:#070b15;position:relative}.tog::after{content:"";position:absolute;left:3px;top:3px;width:10px;height:10px;background:#5b6478}
.qr{display:grid;grid-template-columns:12px 18px minmax(0,1fr) auto auto auto 14px 14px;gap:9px;align-items:center;height:36px;padding:0 10px;border:1px solid #1c2438;background:#0a0f1b;font-size:13.5px}
.qr > i{color:var(--bxf-ink-faint);font-size:12px}.qr-ic{width:18px;height:18px;border:1px solid var(--q);background:color-mix(in srgb,var(--q) 25%,transparent)}
.qr-r{font:600 11.5px var(--bxf-font-sans);text-transform:uppercase;letter-spacing:.06em}.qr-t{color:var(--bxf-ink-muted);font-size:12.5px}.qr-opt{font-size:11.5px;color:var(--bxf-ink-faint);border:1px solid #2c3652;padding:1px 6px}
.adds,.rwcards{display:flex;gap:4px;flex-wrap:wrap}.adds span{padding:5px 10px;color:var(--bxf-ink-muted);font:600 13px var(--bxf-font-sans)}
.rwcards span{padding:5px 10px;border:1px solid #2c3652;font:600 12.5px var(--bxf-font-sans);color:var(--bxf-ink-muted)}.rwcards span.on{border-color:var(--bxf-accent);color:#fff}.rwcards b{color:var(--bxf-accent)}
.brow{display:flex;gap:8px;align-items:center;padding:8px 10px;border:1px solid #1c2438;background:#0a0f1b}.gi{width:30px;height:30px;display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--c);color:var(--c);background:color-mix(in srgb,var(--c) 15%,transparent)}
.gmrow{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--bxf-ink-muted)}.gmrow b{color:#fff;min-width:44px}.gmrow button{height:28px;padding:0 9px;border:1px solid var(--bxf-line-strong);background:var(--bxf-surface-1);color:var(--bxf-ink);font:600 12.5px var(--bxf-font-sans)}
.gmrow button:disabled{opacity:.45}
/* alt: evolution page */
.alt{width:330px}
.tabs{display:flex;border-bottom:1px solid var(--bxf-line);margin:-4px 0 4px}.tabs span{flex:1;text-align:center;padding:7px 0;font:600 13px var(--bxf-font-sans);color:var(--bxf-ink-muted)}.tabs span.on{color:#fff;box-shadow:inset 0 -2px var(--bxf-accent)}
.path{display:flex;flex-direction:column;gap:0;padding-left:16px;position:relative}.path::before{content:"";position:absolute;left:22px;top:14px;bottom:14px;width:2px;background:var(--bxf-line-strong)}
.node{display:grid;grid-template-columns:14px 1fr;gap:12px;align-items:center;padding:7px 0}.node i{width:14px;height:14px;transform:rotate(45deg);border:2px solid var(--q);background:#0a0e18;position:relative;z-index:1}.node i.on{background:var(--q)}
.node b{font:600 14px var(--bxf-font-display);letter-spacing:.04em;text-transform:uppercase;color:var(--qn)}.node small{display:block;font-size:12px;color:var(--bxf-ink-faint)}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>70</b>Evolution Quests</div>
<div class="lead">An <b>Evolution</b> is the upgrade (Divine Awakening: +20% Health max). Its <b>quests</b> are what unlock it. Players count their own progress and press <b>Finish</b>; the GM approves each quest, then unlocks the Evolution. The reward is made with the item's own Configure cards and is added on top of the item once unlocked (never copied, so it is given once and the GM can lock it again). Progress belongs to each player's own copy.</div>

<div class="h2"><i>A</i>On the item or skill sheet <span class="rec">RECOMMENDED</span></div>
<div class="note">A section at the bottom of the card, one row per Evolution: name in its rarity, quests approved as <b>2 / 4</b> with segments, and the reward line (or "Reward hidden"). Open it to see the quests with their own rarity, story text, progress and controls. Secret Evolutions show as a dashed row with a hint, or not at all.</div>
<div class="row">
 <div><div class="cap">Player · Divine Awakening open</div>${sheet(380, sheetSection)}</div>
 <div class="alt"><div class="cap">Alternative B · its own page on the sheet</div><div class="application bxf bxf-item-sheet themed theme-dark" style="position:relative;left:auto;top:auto;width:330px"><section class="window-content"><article class="bxf-card bxf-card--rare" style="--c:var(--bxf-rarity-rare)"><div class="bxf-card__body">
  <div class="tabs"><span>Item</span><span class="on">Evolution 1 / 3</span></div>
  <div class="path">
   <div class="node" style="--q:${R("uncommon")};--qn:var(--bxf-rarity-uncommon-name)"><i class="on"></i><span><b>Awakened Blade</b><small>Unlocked · +2% damage dealt</small></span></div>
   <div class="node" style="--q:${R("divine")};--qn:var(--bxf-rarity-divine-name)"><i></i><span><b>Divine Awakening</b><small>1 / 4 quests · +20% Health max</small></span></div>
   <div class="node" style="--q:${R("secret")};--qn:var(--bxf-ink-muted)"><i></i><span><b>???</b><small>Secret</small></span></div>
  </div>${quest(divineQuests[1])}</div></article></section></div>
  <div class="note" style="margin-top:10px">A path view: good for many Evolutions, but the progress moves away from what the item does. I'd keep A and add B later only if items get 5+ Evolutions.</div></div>
 <div style="width:520px;display:flex;flex-direction:column;gap:10px"><div class="cap">Quest states, left to right in the flow</div>
  ${quest({ r: "epic", name: "Ancient Fragments", text: "Collect 10 fragments of the shattered hilt.", type: "counter", v: 6, need: 10, state: "open", img: "icons/svg/aura.svg" })}
  ${quest({ r: "epic", name: "Ancient Fragments", text: "At the goal the − and + give way to Finish.", type: "counter", v: 10, need: 10, state: "open", img: "icons/svg/aura.svg" })}
  ${quest({ r: "epic", name: "Ancient Fragments", text: "Sent to the GM. Rejected keeps the progress and brings the buttons back.", type: "counter", v: 10, need: 10, state: "asked", img: "icons/svg/aura.svg" })}
  ${quest({ r: "epic", name: "Ancient Fragments", text: "Approved: stays visible as done.", type: "counter", v: 10, need: 10, state: "approved", img: "icons/svg/aura.svg" })}
  ${quest({ r: "legendary", name: "Find the Map", text: "A checkbox quest: Mark done, then Finish.", type: "check", v: 0, state: "open", img: "icons/svg/book.svg" })}
 </div>
</div>

<div class="h2"><i>B</i>Quest looks: rarity first, then a few overrides</div>
<div class="note">The rarity gives the whole look (accent strip, frame, glow; Legendary gets corner brackets, Divine a double frame in its colour, a glow and ✦ marks). The GM can override only what matters: <b>accent colour, frame (any rarity's), a banner picture</b>. Quest rarity is separate from the item's: a common item can hold a Divine quest. Reduced motion: no glow animation.</div>
<div class="looks">${looks.map((q) => quest(q)).join("")}</div>

<div class="h2"><i>C</i>Pinned tracker</div>
<div class="note">The pin in a quest's corner puts it on screen. Pinned quests stack in one small column (default: left of the sidebar, under the top edge), with the same rarity look, progress, − / + and Finish as on the sheet; both read the same data. Drag the header to move the stack; drag one card out to leave it alone anywhere; positions are remembered per player. Collapse to a single "Quests 3" bar.</div>
<div class="row">${tracker}
 <div style="display:flex;flex-direction:column;gap:10px"><div class="cap">GM: requests and the unlock, in chat</div>${chat}</div></div>

<div class="h2"><i>D</i>GM setup: Configure → Evolutions</div>
<div class="note">One tab per Evolution. Two controls cover required / optional / alternatives: <b>Needs: all, or any N</b>, plus <b>Optional</b> on a quest. <b>In order</b> opens each quest after the one above is approved. <b>After</b> and <b>Not with</b> link Evolutions (Holy Blade or Cursed Blade). The <b>Reward</b> row opens the same cards as the item's own Function page, so anything the item can have can be a reward, including new moves for a branch and a new name, picture or rarity. On a player's copy the GM also sets progress, approves, resets, unlocks or locks again.</div>
${editor}
</div></body></html>`;

mkdirSync(`${root}design/review`, { recursive: true });
const file = `${root}design/review/70-evolution-quests.html`;
writeFileSync(file, html.replace(/src="icons\//g, `src="${pathToFileURL(pub).href}icons/`));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1860, height: 1200 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(600);
await page.screenshot({ path: `${root}design/review/70-evolution-quests.png`, fullPage: true });
await browser.close();
console.log("board 70 written");
