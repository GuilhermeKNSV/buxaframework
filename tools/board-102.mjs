// Board 102 (owner 2026-11-30): a quieter pause banner, and more look options for a dice line.
// → design/review/102-pause-dice.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const MAP = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/ui/backgrounds/setup.webp").href;
const h2 = (n, t) => `<div class="h2"><i>${n}</i>${t}</div>`;
const cap = (t) => `<div class="cap2 gold">${t}</div>`;
const note = (t) => `<div class="note">${t}</div>`;
const push = (t) => `<div class="fix"><b class="gold">Decision:</b> ${t}</div>`;
const opt = (l, t, rec) => `<div class="opt${rec ? " rec" : ""}"><b>${l}</b>${rec ? '<span class="r">Recommended</span>' : ""}<div>${t}</div></div>`;
const seg = (items, on) => `<span class="seg">${items.map((t) => `<span${t === on ? ' class="on"' : ""}>${t}</span>`).join("")}</span>`;
const fr = (l, v) => `<div class="fr"><span class="lbl">${l}</span>${v}</div>`;
const BOLT = `<svg class="ic" viewBox="0 0 24 24"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>`;
const FLAME = `<svg class="ic" viewBox="0 0 24 24"><path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-7 1 2 2 3 3 3 0-3-1-5 0-8z"/></svg>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1600px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1500px}.note{font-size:12.5px;color:#8b95a8}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:16px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px}
.cap2{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.gold{color:${GOLD}}
.fix{border-left:3px solid ${GOLD};background:#1a1f2b;padding:10px 14px;font-size:14px;line-height:1.55;max-width:470px}
.opt{border:1px solid #2c3652;background:#141a28;padding:10px 12px;font-size:13.5px;line-height:1.5;max-width:470px}.opt b{font:700 15px var(--bxf-font-display);letter-spacing:.05em;margin-right:8px}.opt.rec{border-color:${GOLD}}.opt .r{font-size:11px;color:#1a1406;background:${GOLD};padding:1px 7px;text-transform:uppercase;letter-spacing:.08em}
/* pause mocks */
.scr{position:relative;width:470px;height:250px;background:#3a2c20 url("${MAP}") center/cover;overflow:hidden;border:1px solid #1c2438}
.scr::before{content:"";position:absolute;left:0;top:0;bottom:0;width:34px;background:rgba(10,13,20,.8)}
.pA{position:absolute;top:10px;left:50%;translate:-50% 0;display:flex;align-items:center;gap:8px;padding:5px 14px;background:rgba(10,13,20,.88);box-shadow:inset 0 0 0 1px ${GOLD}66;font:700 13px var(--bxf-font-display);letter-spacing:.14em;text-transform:uppercase;color:#e6e9f0}
.pA i{font-style:normal;color:${GOLD};font-size:11px;letter-spacing:1px}
.pB{position:absolute;top:0;left:0;right:0;height:26px;display:flex;align-items:center;justify-content:center;gap:8px;background:linear-gradient(rgba(10,13,20,.92),rgba(10,13,20,.6));border-bottom:1px solid ${GOLD}88;font:700 12px var(--bxf-font-display);letter-spacing:.2em;text-transform:uppercase}
.pC{position:absolute;inset:0;box-shadow:inset 0 0 0 3px ${GOLD}aa}.pC span{position:absolute;top:0;left:50%;translate:-50% 0;padding:3px 12px;background:${GOLD};color:#1a1406;font:700 11px var(--bxf-font-sans);letter-spacing:.14em;text-transform:uppercase}
/* dice mocks */
.card{width:300px;background:#0a0d14;border:1px solid #1c2438;padding:12px 14px;display:flex;flex-direction:column;gap:2px}
.f{font:700 30px var(--bxf-font-display);letter-spacing:.02em;line-height:1.1}.f.s{font-size:22px}.f.l{font-size:38px}
.sub{display:flex;align-items:center;gap:6px;font-size:13px;color:#8b95a8}.sub b{font-weight:600;font-size:14px}
.ic{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2;stroke-linejoin:round}
.bar{border-left:3px solid var(--c);padding-left:11px;background:linear-gradient(90deg,color-mix(in srgb,var(--c) 14%,transparent),transparent 70%)}
.glow{text-shadow:0 0 14px color-mix(in srgb,var(--c) 70%,transparent)}
.pan{width:470px;background:#0d1220;border:1px solid ${GOLD};padding:12px;display:flex;flex-direction:column;gap:9px}.pan .cap{font:700 14px var(--bxf-font-sans);display:flex;justify-content:space-between}
.fr{display:flex;align-items:center;gap:8px;font-size:13px;flex-wrap:wrap}.lbl{width:90px;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#8b95a8}
.seg{display:inline-flex;border:1px solid #3a4566}.seg span{padding:4px 10px;font-size:12.5px;border-right:1px solid #3a4566}.seg span:last-child{border-right:0}.seg .on{background:${GOLD};color:#1a1406;font-weight:600}
.in{border:1px solid #3a4566;padding:4px 8px;font-size:12.5px;min-width:180px;color:#8b95a8}
.sw{display:inline-block;width:16px;height:16px;border:1px solid #3a4566}
.new{color:${GOLD};font-size:10.5px;font-weight:700;letter-spacing:.1em;margin-left:6px}
`;

const R = "#e0603a"; // a fire red
const roll = (cls, f, fcol, lab, lcol, ic) => `<div class="card"><div class="${cls}" style="--c:${R}"><div class="f${cls.includes("big") ? " l" : ""}" style="color:${fcol}">${f}</div><div class="sub" style="color:${lcol}">${ic}<b>${lab}</b><span>· 2–12</span></div></div></div>`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>102</b>Pause banner and dice look</div>
<div class="lead">Two small things. The "Game paused" art covers the middle of the map, so it moves to the top edge. And a dice line's look gets real colour and size options: today the colour only tints the small label under the dice. Also fixed already: the line icon you pick now shows on the item.</div>

${h2(1, "Game paused")}
<div class="row">
<div class="col">${cap("A · Small tag, top centre")}<div class="scr"><div class="pA"><i>❚❚</i>Game paused</div></div></div>
<div class="col">${cap("B · Thin strip across the top")}<div class="scr"><div class="pB">❚❚ Game paused</div></div></div>
<div class="col">${cap("C · Gold frame round the screen")}<div class="scr"><div class="pC"><span>Paused</span></div></div></div>
</div>
<div class="row">
${opt("A", "Clear, small, out of the way. Reads like the rest of Buxa's bars (same as the Zones bar).", true)}
${opt("B", "Even quieter, but a full-width strip fights with Foundry's top-left scene tabs.")}
${opt("C", "You notice it out of the corner of your eye, but a frame round the whole screen is the most intrusive while you play.")}
</div>
${push("A world setting <b>Pause banner</b>: Buxa (top) / Foundry's own. Default Buxa. The map stays fully visible; no spinning logo.")}

${h2(2, "Dice look")}
<div class="row">
<div class="col">${cap("Today")}${roll("", "2d6 + 3", "#e6e9f0", "Fire", R, "")}</div>
<div class="col">${cap("Colour: dice and label")}${roll("", "2d6 + 3", R, "Fire", R, FLAME)}</div>
<div class="col">${cap("Colour: whole line (tinted bar)")}${roll("bar", "2d6 + 3", R, "Fire", R, FLAME)}</div>
<div class="col">${cap("Size big + glow")}${roll("bar big glow", "2d6 + 3", R, "Fire", R, FLAME)}</div>
</div>
<div class="row">
<div class="col">${cap("Line style panel (new rows marked)")}<div class="pan"><div class="cap"><span>Line style · Fire</span><span>✕</span></div>
${fr("Label", '<span class="in">Empty: automatic</span>')}
${fr("Colour", `<span class="sw" style="background:${R}"></span><span class="in" style="min-width:140px">Fire red ▾</span><span class="in" style="min-width:0">Custom</span>`)}
${fr("Colours", `${seg(["Label", "Dice and label", "Whole line"], "Dice and label")}<span class="new">NEW</span>`)}
${fr("Size", `${seg(["Small", "Normal", "Big"], "Normal")}<span class="new">NEW</span>`)}
${fr("Glow", `${seg(["Off", "On"], "Off")}<span class="new">NEW</span>`)}
${fr("Icon", `<span class="in" style="min-width:0">∅</span><span class="in" style="min-width:0;color:#e6e9f0">${BOLT}</span><span class="in" style="min-width:0;color:${GOLD};border-color:${GOLD}">${FLAME}</span>`)}
</div></div>
<div class="col">
${opt("Recommended set", "Three new rows: <b>Colours</b> (what the colour paints), <b>Size</b> and <b>Glow</b>. Each also gets a world default in Settings, so you set your taste once and only override odd lines.", true)}
${push("Default for new lines: <b>Dice and label</b>, Normal, no glow. Glow is the 'this is special' look, kept off by default so it stays special.")}
${note("Colour names come from the same list as now (Neutral, Item rarity, the 12 rarities, Custom). No per-line font picker: one more control that rarely helps.")}
</div></div>
</div></body></html>`;

writeFileSync(`${root}design/review/102-pause-dice.html`, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
await page.goto(pathToFileURL(`${root}design/review/102-pause-dice.html`).href);
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}design/review/102-pause-dice.png`, fullPage: true });
await browser.close();
console.log("board 102 written");
