// Board 105 (owner 2026-12-01): map Buttons — make something drawn on the map art interactive (a chest, a notice board).
// → design/review/105-map-buttons.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const BTN = "#ff9f5a";
const MAP = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/ui/backgrounds/setup.webp").href;
const CHEST = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/chest.svg").href;
const BOOK = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/book.svg").href;
const MAN = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/mystery-man.svg").href;
const h2 = (n, t) => `<div class="h2"><i>${n}</i>${t}</div>`;
const cap = (t) => `<div class="cap2 gold">${t}</div>`;
const note = (t) => `<div class="note">${t}</div>`;
const push = (t) => `<div class="fix"><b class="gold">Decision:</b> ${t}</div>`;
const opt = (l, t, rec) => `<div class="opt${rec ? " rec" : ""}"><b>${l}</b>${rec ? '<span class="r">Recommended</span>' : ""}<div>${t}</div></div>`;
const chips = (list, on, c = GOLD) => `<div class="chips">${list.map((t) => `<span class="chip${t === on ? " on" : ""}" style="--z:${c}">${t}</span>`).join("")}</div>`;
const fr = (l, v) => `<div class="fr"><span class="lbl">${l}</span>${v}</div>`;
const inp = (t, w = 170, dim) => `<span class="in${dim ? " dim" : ""}" style="min-width:${w}px">${t}</span>`;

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
.fr{display:flex;align-items:center;gap:8px;font-size:12.5px;flex-wrap:wrap}.lbl{width:86px;font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:#8b95a8}
.in{border:1px solid #3a4566;padding:3px 8px;font-size:12px;display:inline-block}.in.dim{color:#8b95a8}
.chips{display:flex;flex-wrap:wrap;gap:4px}.chip{padding:3px 8px;border:1px solid #3a4566;font-size:12px}.chip.on{border-color:var(--z);color:var(--z);background:color-mix(in srgb,var(--z) 14%,transparent)}
/* map mock */
.scr{position:relative;width:360px;height:240px;background:#3a2c20 url("${MAP}") center/cover;overflow:hidden;border:1px solid #1c2438}
.art{position:absolute;width:70px;height:56px;left:150px;top:110px;background:url("${CHEST}") center/contain no-repeat;filter:sepia(1) brightness(.75);opacity:.9}
.hot{position:absolute;left:142px;top:102px;width:86px;height:72px}
.hot.glow{box-shadow:0 0 0 2px ${BTN}, 0 0 22px ${BTN}aa;background:${BTN}1f}
.hot.outline{box-shadow:inset 0 0 0 1px ${BTN}cc}
.mk{position:absolute;left:185px;top:92px;translate:-50% -100%;display:flex;align-items:center;gap:6px;padding:3px 9px 3px 4px;background:rgba(10,13,20,.9);box-shadow:inset 0 -2px 0 ${BTN};font:700 11px var(--bxf-font-display);letter-spacing:.1em;text-transform:uppercase;white-space:nowrap}
.mk img{width:18px;height:18px}
.mk.txt{padding:3px 9px}
.cur{position:absolute;left:200px;top:140px;width:0;height:0;border-left:8px solid #fff;border-top:5px solid transparent;border-bottom:5px solid transparent;transform:rotate(-35deg)}
.tok{position:absolute;width:30px;height:30px;border:2px solid #7cc8ff;background:#0d1220 url("${MAN}") center/80% no-repeat;border-radius:0}
.ring{position:absolute;border:1px dashed ${BTN}aa}
/* panel */
.pan{width:330px;background:rgba(10,13,20,.97);border:1px solid #2c3652;display:flex;flex-direction:column}
.pan .hd{display:flex;align-items:center;gap:8px;padding:10px 14px;border-bottom:1px solid #1c2438}.pan .hd b{font:700 14px var(--bxf-font-display);letter-spacing:.1em;text-transform:uppercase;color:${GOLD}}
.ed{padding:10px 14px 12px 11px;display:flex;flex-direction:column;gap:9px;border-left:3px solid ${BTN};background:#141a28}
.title{font:700 16px var(--bxf-font-display);border-bottom:1px dashed #3a4566;padding-bottom:3px}
.sub{font:600 10.5px var(--bxf-font-sans);letter-spacing:.09em;text-transform:uppercase;color:#8b95a8;margin-top:4px}
.btn{border:1px solid #3a4566;padding:4px 10px;font-size:12px;background:#0d1220}.btn.p{border-color:${GOLD};color:${GOLD}}
.bag{width:230px;background:#0d1220;border:1px solid #3a4566}.bag .t{padding:6px 10px;font:700 12px var(--bxf-font-display);letter-spacing:.08em;text-transform:uppercase;border-bottom:1px solid #1c2438}.bag .g{display:grid;grid-template-columns:repeat(5,1fr);gap:3px;padding:8px}.bag .g span{aspect-ratio:1;border:1px solid #2c3652;background:#141a28}.bag .g span.f{background:#2b2230;border-color:#7a5aa0}
`;

const map = (inner) => `<div class="scr"><div class="art"></div>${inner}</div>`;

const looks = `<div class="row">
<div class="col">${cap("Hidden spot")}${map('<div class="hot glow"></div><div class="cur"></div>')}<div class="note">Nothing shows; the area lights up under the mouse.</div></div>
<div class="col">${cap("Marker")}${map(`<div class="mk"><img src="${CHEST}">Old chest</div><div class="hot outline"></div>`)}<div class="note">An icon and a name above the spot.</div></div>
<div class="col">${cap("Label only")}${map('<div class="mk txt">Old chest</div>')}<div class="note">Just the words.</div></div>
<div class="col">${cap("Outline")}${map('<div class="hot outline"></div>')}<div class="note">A thin line round the area.</div></div>
</div>`;

const when = `<div class="row">
<div class="col">${cap("Always")}${map(`<div class="mk"><img src="${CHEST}">Old chest</div>`)}</div>
<div class="col">${cap("When a token is near")}${map(`<div class="ring" style="left:95px;top:45px;width:180px;height:180px;border-radius:50%"></div><div class="tok" style="left:110px;top:150px"></div><div class="mk"><img src="${CHEST}">Old chest</div>`)}</div>
<div class="col">${cap("When the mouse is over it")}${map(`<div class="hot glow"></div><div class="cur"></div><div class="mk"><img src="${CHEST}">Old chest</div>`)}</div>
</div>`;

const panel = `<div class="pan"><div class="hd"><b>Zones</b><span style="margin-left:auto;color:#8b95a8">✕</span></div>
<div class="ed"><div class="title">Old chest</div>
${chips(["Roleplay", "Forbidden", "Shop", "Teleport", "Named", "Button", "None"], "Button", BTN)}
<div class="sub">Does</div>${chips(["Storage", "Board", "Journal", "Picture"], "Storage", BTN)}
${fr("Storage", `${inp("5 × 4 · 3 items", 110)}<span class="btn">Open</span>`)}
<div class="sub">Looks</div>${chips(["Hidden spot", "Marker", "Label only", "Outline"], "Marker", BTN)}
${fr("Text", inp("Old chest"))}${fr("Under it", inp("Smells of salt", 170, true))}${fr("Icon", `<span class="in" style="min-width:0;padding:1px 4px"><img src="${CHEST}" style="width:16px;height:16px;vertical-align:middle"></span><span class="btn">Change</span>`)}
<div class="sub">Shows</div>${chips(["Always", "Token near", "Mouse over"], "Token near", BTN)}${fr("Near", inp("10 ft", 60))}
<div class="sub">Use</div>${chips(["Everyone", "GM only"], "Everyone", BTN)}${fr("Reach", inp("5 ft · like picking up", 170, true))}
<div style="display:flex;justify-content:space-between;color:#8b95a8;font-size:12px;margin-top:2px"><span>Pan to it</span><span>Remove…</span></div></div></div>`;

const using = `<div class="row">
<div class="col">${cap("Player clicks the chest")}${map(`<div class="hot glow"></div><div class="mk"><img src="${CHEST}">Old chest</div><div class="tok" style="left:120px;top:150px"></div>`)}</div>
<div class="col">${cap("Its storage opens (like a bag)")}<div class="bag"><div class="t">Old chest</div><div class="g">${Array.from({ length: 20 }, (_, i) => `<span class="${[0, 1, 7].includes(i) ? "f" : ""}"></span>`).join("")}</div></div></div>
<div class="col">${cap("A Board button opens the board")}${map(`<div class="art" style="background-image:url('${BOOK}')"></div><div class="mk" style="left:185px"><img src="${BOOK}">Town notices</div>`)}</div>
</div>`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>105</b>Map buttons</div>
<div class="lead">A button makes something drawn on the map art interactive: the chest painted on the map opens a storage, the notice board opens a Board journal. No extra token, no item on top, no empty map. You draw the area, pick what it does, how it looks and when it shows.</div>

${h2(1, "Where buttons are made")}
<div class="row"><div class="col">${cap("Zones panel: a Button is a new kind")}${panel}</div>
<div class="col" style="max-width:470px">
${opt("A", "A Button is one more kind in the Zones panel: pick Button, draw round the chest on the map, then set it up in place. Same drawing tools, same list, same Pan to it / Remove. The area you draw is what players hover and click.", true)}
${opt("B", "A separate Buttons tool that places a point with an icon. Simpler to place, but no area to hover, and a second tool and list that do almost the same as Zones.")}
${push("Settings in four short groups: <b>Does</b> (what clicking it does, and that action's own settings), <b>Looks</b>, <b>Shows</b> (when players see it), <b>Use</b> (who and how close). Each starts on a sensible default, so a new button works as soon as you pick what it does.")}
</div></div>

${h2(2, "Looks")}
${looks}
${note("Every look lights the area under the mouse and changes the cursor, so players know it can be clicked. Marker and Label take a text and an optional line under it; Marker also an icon from the image library.")}

${h2(3, "Shows")}
${when}
${note("'Token near' uses one of the player's tokens and a distance in feet; the GM always sees every button. A button that isn't showing can't be clicked.")}

${h2(4, "Does — first version")}
${using}
<div class="row">
${opt("Storage", "The button has its own storage (size set by the GM, like a bag). Behind the scenes it is a hidden chest on the map, so taking, storing and moving items work exactly like ground chests today, through the GM.", true)}
${opt("Board · Journal · Picture", "Opens a Board journal, any Codex journal, or a picture on the player's screen (the same window as 'Show to the table').", true)}
${opt("Later", "Play a sound, a locked button that needs a key item, a button that only works once, teleport. Each fits the same Does list without changing the rest.")}
</div>
${note("'Reach' (Use) is how close a token must be to click it; by default the same as the world's pickup distance. Too far: a short 'Get closer' note, nothing opens.")}
</div></body></html>`;

writeFileSync(`${root}design/review/105-map-buttons.html`, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
await page.goto(pathToFileURL(`${root}design/review/105-map-buttons.html`).href);
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}design/review/105-map-buttons.png`, fullPage: true });
await browser.close();
console.log("board 105 written");
