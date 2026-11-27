// Board 82 (owner 2026-11-27, after the multiplayer audit): while one player drags an item in a shared inventory
// (party storage, party bags), every other player sees it is taken and cannot grab it. Three looks, plus what the
// second player sees if they try anyway. → design/review/82-being-moved.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pub = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/${p}`).href;
const GOLD = "#d9b25a";
const ARIA = "#e07a7a"; // the mover's player colour (Foundry user colour)

const C = 48;
const ITEMS = [
  { x: 0, y: 0, w: 1, h: 2, img: "icons/weapons/swords/sword-guard-steel-green.webp", r: "uncommon" },
  { x: 1, y: 0, w: 1, h: 1, img: "icons/consumables/potions/bottle-round-corked-red.webp", r: "common", q: 3 },
  { x: 2, y: 0, w: 2, h: 2, img: "icons/containers/bags/pack-leather-brown.webp", r: "rare", claimed: true },
  { x: 1, y: 1, w: 1, h: 1, img: "icons/consumables/food/bread-toast-tan.webp", r: "common", q: 12 },
  { x: 4, y: 0, w: 1, h: 3, img: "icons/weapons/polearms/spear-flared-steel.webp", r: "common" }
];
const RAR = { common: "#8b95a8", uncommon: "#5fd08a", rare: "#5a9cff" };

const grid = (mode) => {
  const cells = Array.from({ length: 6 * 3 }, () => "<i></i>").join("");
  const items = ITEMS.map((it) => {
    const claimed = it.claimed ? ` is-claimed m-${mode}` : "";
    const tag = it.claimed && mode !== "ghost" ? `<span class="who" style="--p:${ARIA}">${mode === "tag" ? "Aria" : "A"}</span>` : "";
    const note = it.claimed && mode === "ghost" ? `<span class="gnote" style="--p:${ARIA}">Aria</span>` : "";
    return `<div class="it${claimed}" style="left:${it.x * C}px;top:${it.y * C}px;width:${it.w * C}px;height:${it.h * C}px;--r:${RAR[it.r]};--p:${ARIA}">
      <img src="${pub(it.img)}">${it.q ? `<b class="q">×${it.q}</b>` : ""}${tag}${note}</div>`;
  }).join("");
  return `<div class="grid" style="width:${6 * C}px;height:${3 * C}px">${cells}${items}</div>`;
};
const panel = (mode) => `<div class="pn"><div class="pt">Party storage</div>${grid(mode)}</div>`;

// What Bram (second player) sees if he grabs the claimed bag anyway.
const refused = `<div class="pn"><div class="pt">Party storage</div>${grid("tag")}
  <div class="toast"><i class="fa-solid fa-hand" inert></i><span><b style="color:${ARIA}">Aria</b> is moving the Leather Backpack</span></div></div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1500px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1400px}.lead b,.note b{color:#fff}.note{font-size:13.5px;color:#aab2c3}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:14px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:30px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:20px;width:330px}
.cap{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.cap.gold{color:${GOLD}}
.pn{position:relative;border:1px solid #4a3f25;padding:24px 12px 12px;background:#0a0d14;display:flex;flex-direction:column;align-items:center;gap:10px}
.pt{position:absolute;top:-12px;left:50%;transform:translateX(-50%);background:linear-gradient(#2a2416,#151209);border:1px solid #6b5a2e;padding:3px 14px;font:700 12.5px var(--bxf-font-display);letter-spacing:.12em;text-transform:uppercase;color:${GOLD};white-space:nowrap}
.grid{position:relative;display:grid;grid-template-columns:repeat(6,${C}px);grid-template-rows:repeat(3,${C}px);border:1px solid #2c3652}
.grid>i{border:1px solid #1c2438}
.it{position:absolute;box-sizing:border-box;border:1px solid var(--r);background:radial-gradient(color-mix(in srgb,var(--r) 18%,#0b0f18),#070a12);display:flex;align-items:center;justify-content:center}
.it img{width:86%;height:86%;object-fit:contain;border:0}
.q{position:absolute;right:3px;bottom:1px;font:700 11px var(--bxf-font-display);color:#fff;text-shadow:0 0 3px #000}
/* A · dimmed with the mover's name */
.is-claimed.m-tag img{filter:grayscale(1) brightness(.55)}
.is-claimed.m-tag{border-color:var(--p);box-shadow:inset 0 0 0 1px var(--p)}
.who{position:absolute;left:50%;bottom:-9px;transform:translateX(-50%);padding:1px 7px;background:var(--p);color:#15080a;font:700 10.5px var(--bxf-font-sans);letter-spacing:.04em;white-space:nowrap}
/* B · player-colour frame and an initial */
.is-claimed.m-dot{border:2px solid var(--p);box-shadow:0 0 10px color-mix(in srgb,var(--p) 55%,transparent)}
.is-claimed.m-dot .who{left:auto;right:-6px;top:-6px;bottom:auto;transform:none;width:16px;height:16px;padding:0;display:flex;align-items:center;justify-content:center;border-radius:0;font-size:10px}
/* C · ghost: the picture leaves, a dashed outline stays */
.is-claimed.m-ghost{background:transparent;border:1px dashed var(--p)}
.is-claimed.m-ghost img{opacity:.18;filter:grayscale(1)}
.gnote{position:absolute;inset:auto 0 50% 0;transform:translateY(50%);text-align:center;font:700 11px var(--bxf-font-sans);color:var(--p);letter-spacing:.04em}
.toast{display:flex;align-items:center;gap:8px;padding:7px 12px;border:1px solid #3a4566;background:#0d1220;font-size:13px;color:#c9d1e0}.toast i{color:${ARIA}}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>82</b>Someone is moving this</div>
<div class="lead">The fix from the audit already keeps two players from landing items in the same square. This is the part everyone sees: while <b style="color:${ARIA}">Aria</b> drags the backpack in the party storage, every other player sees it is taken and cannot pick it up until she drops it (or after a few seconds if her game freezes). The colour is Aria's own player colour from Foundry.</div>

<div class="h2"><i>1</i>What the others see while Aria drags</div>
<div class="row">
  <div class="col"><div class="cap gold">A · Greyed, with her name · recommended</div>${panel("tag")}<div class="note">The picture goes grey, the frame takes her colour and a small name tag says who. Clear at a glance, no extra text in the window.</div></div>
  <div class="col"><div class="cap">B · Her colour frame and initial</div>${panel("dot")}<div class="note">The picture stays bright; a glowing frame in her colour and her initial in the corner. Quieter, but two players with the same initial look alike.</div></div>
  <div class="col"><div class="cap">C · Ghost</div>${panel("ghost")}<div class="note">The picture fades to an outline, like the item has left; her name sits in it. Shows where it was taken from, but looks like the item is gone.</div></div>
</div>

<div class="h2"><i>2</i>If Bram grabs it anyway</div>
<div class="row">
  <div class="col">${refused}<div class="note">The drag does not start; one short line at the bottom says who has it. Nothing else changes.</div></div>
</div>
</div></body></html>`;

const file = `${root}design/review/82-being-moved.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1580, height: 900 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(900);
await page.screenshot({ path: `${root}design/review/82-being-moved.png`, fullPage: true });
await browser.close();
console.log("board 82 written");
