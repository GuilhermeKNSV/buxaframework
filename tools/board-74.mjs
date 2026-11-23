// Board 74 (owner 2026-11-23): Buxa AI Bridge, a separate add-on. Codex writes item files into the add-on's inbox;
// the GM sees them here, checked by Buxa's own rules, and imports them into the AI's compendiums.
// Mockups with Buxa's tokens and Foundry's CSS. → design/review/74-ai-bridge.png
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pub = "D:/Foundry/Foundry Virtual Tabletop/resources/app/public/";
const ic = (p) => pathToFileURL(`${pub}icons/${p}`).href;

const bar = (title, more = "") => `<div class="wbar"><span class="wt">${title}</span>${more}<i class="fa-solid fa-xmark x"></i></div>`;
const tog = (on) => `<span class="tog${on ? " on" : ""}"></span>`;
const chip = (k) => ({ new: '<span class="chip new">New</span>', chg: '<span class="chip chg">Changed</span>', err: '<span class="chip err">Error</span>', same: '<span class="chip same">Same</span>' })[k];

const items = [
  ["weapons/swords/greatsword-crossguard-blue.webp", "Frostbrand Greatsword", "rare", "Swords of the Vale", "new", true],
  ["weapons/swords/greatsword-crossguard-barbed.webp", "Thornbite", "uncommon", "Swords of the Vale", "chg"],
  ["weapons/swords/greatsword-crossguard-embossed-gold.webp", "Oath of the Sunken King, Blade of the Last Tide", "legendary", "Swords of the Vale", "new"],
  ["equipment/finger/ring-ball-gold-pink.webp", "Ring of Quiet Steps", "epic", "Rings", "err"],
  ["consumables/potions/bottle-bulb-corked-glowing-red.webp", "Emberdraught", "common", "Potions", "new"],
  ["consumables/potions/bottle-bulb-corked-green.webp", "Mossbrew", "common", "Potions", "same"],
  ["sundries/scrolls/scroll-bound-black-tan.webp", "Ledger of the Ashen Court", "relic", "Handouts", "new"]
];
const row = ([img, name, r, pack, st, on]) => `<div class="it${on ? " on" : ""}${st === "same" ? " dim" : ""}"><span class="ck${st === "err" || st === "same" ? "" : " on"}"></span><img src="${ic(img)}"><div class="nm"><b style="color:var(--bxf-rarity-${r}-name)">${name}</b><span>${pack}</span></div>${chip(st)}</div>`;

const preview = `<div class="pv">
  <div class="cap">Preview</div>
  <div class="hc"><div class="hch"><img src="${ic(items[0][0])}"><div><b style="color:var(--bxf-rarity-rare-name)">Frostbrand Greatsword</b><span>Rare · Tier 4 · Weapon</span></div></div>
    <div class="hcb"><div class="st"><span>Damage</span><b>2d6 slashing + 1d6 cold</b></div><div class="st"><span>Weight</span><b>6 lb</b></div>
    <p>Rime spreads along the blade when it is drawn. Once per short rest, a hit freezes the target's feet: speed 0 until its next turn.</p></div></div>
  <div class="src"><i class="fa-regular fa-file-lines"></i>inbox/swords/frostbrand.json</div>
  <button class="btn ghost"><i class="fa-solid fa-up-right-from-square"></i>Open in Configure</button>
</div>`;

const errBox = `<div class="eb"><div class="ebh"><i class="fa-solid fa-triangle-exclamation"></i><b>Ring of Quiet Steps</b> is not imported</div>
  <ul><li><code>rarity</code> "epik" is not a rarity</li><li><code>img</code> icons/rings/quiet.webp is not in your Foundry data</li></ul>
  <div class="ebn">Codex reads these in <code>reports/last.json</code> and fixes the file.</div></div>`;

// A: one inbox list with a preview, recommended.
const optA = `<div class="win" style="width:980px">${bar("Buxa AI Bridge", '<span class="hb"><i class="fa-solid fa-rotate-right"></i></span>')}
  <div class="tabs"><span class="on">Inbox <em>7</em></span><span>History</span><span>Setup</span></div>
  <div class="ab">
    <div class="lst"><div class="fl"><span class="on">All 7</span><span>New 4</span><span>Changed 1</span><span class="e">Errors 1</span></div>${items.map(row).join("")}</div>
    ${preview}
  </div>
  ${errBox.replace('class="eb"', 'class="eb in"')}
  <div class="foot"><label class="au">${tog(false)}<span>Import automatically while this window is open</span></label><span class="sum">5 to import · 1 error · 1 unchanged</span><button class="btn gold"><i class="fa-solid fa-file-import"></i>Import 5</button></div>
</div>`;

// B: grouped by compendium, changes shown field by field.
const pk = (name, n, open = "") => `<div class="pk"><div class="pkh"><i class="fa-solid fa-${open ? "caret-down" : "caret-right"}"></i><i class="fa-solid fa-book-atlas bk"></i><b>${name}</b><span class="pkc">${n}</span></div>${open}</div>`;
const diff = `<div class="df"><div class="dfr"><img src="${ic(items[1][0])}"><b style="color:var(--bxf-rarity-uncommon-name)">Thornbite</b>${chip("chg")}</div>
  <div class="dl"><span>Damage</span><s>1d8 piercing</s><i class="fa-solid fa-arrow-right"></i><b>1d10 piercing</b></div>
  <div class="dl"><span>Price</span><s>250 gp</s><i class="fa-solid fa-arrow-right"></i><b>400 gp</b></div>
  <div class="dfr"><img src="${ic(items[0][0])}"><b style="color:var(--bxf-rarity-rare-name)">Frostbrand Greatsword</b>${chip("new")}</div></div>`;
const optB = `<div class="win" style="width:560px">${bar("Buxa AI Bridge")}<div class="bb">
  ${pk("Swords of the Vale", "2 new · 1 changed", diff)}${pk("Rings", '<span class="e">1 error</span>')}${pk("Potions", "1 new · 1 same")}${pk("Handouts", "1 new · new compendium")}
  </div><div class="foot"><span class="sum">5 to import</span><button class="btn gold"><i class="fa-solid fa-file-import"></i>Import 5</button></div></div>`;

const setup = `<div class="win" style="width:560px">${bar("Buxa AI Bridge")}<div class="tabs"><span>Inbox</span><span>History</span><span class="on">Setup</span></div><div class="su">
  <div class="sr"><span>Codex works in</span><code>Data/modules/buxaframework-ai</code><button class="btn">Copy</button></div>
  <div class="sr"><span>First message to Codex</span><code>Read GUIDE.md, then make the items in inbox/.</code><button class="btn">Copy</button></div>
  <div class="sr"><span>AI compendiums</span><div class="pills"><span>Swords of the Vale</span><span>Rings</span><span>Potions</span></div></div>
  <div class="sr"><span>Before overwriting</span><div class="ctl">${tog(true)}<em>Back up the compendium</em></div></div>
  <div class="safe"><i class="fa-solid fa-shield-halved"></i>Writes only into its own compendiums. World items, actors and other compendiums are never touched.</div>
</div></div>`;

const entry = `<div class="side"><div class="sdh">Compendium Packs</div><div class="sdl"><span><i class="fa-solid fa-book"></i>Swords of the Vale</span><span><i class="fa-solid fa-book"></i>Rings</span><span><i class="fa-solid fa-book"></i>Potions</span></div>
  <button class="sdb"><i class="fa-solid fa-wand-magic-sparkles"></i>AI Bridge<em>7</em></button></div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1700px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:#d9b25a;color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1620px}.lead b,.note b{color:#fff}.note{font-size:14px;color:#aab2c3}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:12px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:#d9b25a;color:#1a1406;font-size:16px}
.rec{color:#d9b25a;font:600 13px var(--bxf-font-sans);letter-spacing:.06em}
.row{display:flex;gap:34px;align-items:flex-start}.col{display:flex;flex-direction:column;gap:8px}.col .note{max-width:560px}
.cap{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}
.win{background:#0d1220;border:1px solid #46526f;box-shadow:0 22px 50px rgba(0,0,0,.55);display:flex;flex-direction:column}
.wbar{height:32px;display:flex;align-items:center;gap:10px;padding:0 10px;background:#07090f;border-bottom:1px solid #1c2438;font:600 13px var(--bxf-font-display);letter-spacing:.06em;text-transform:uppercase}
.wt{flex:1}.x,.hb{color:#8b95a8}
.tabs{display:flex;border-bottom:1px solid #1c2438}.tabs span{padding:9px 16px;font:600 13px var(--bxf-font-sans);color:var(--bxf-ink-muted)}.tabs span.on{color:#fff;box-shadow:inset 0 -2px var(--bxf-accent)}
.tabs em{font-style:normal;margin-left:6px;padding:1px 6px;background:#d9b25a;color:#1a1406;font-size:11px}
.ab{display:grid;grid-template-columns:minmax(0,1fr) 330px}
.lst{display:flex;flex-direction:column;border-right:1px solid #1c2438}
.fl{display:flex;gap:4px;padding:8px 10px;border-bottom:1px solid #1c2438}.fl span{padding:4px 9px;font:600 12px var(--bxf-font-sans);color:#c9d1e0;border:1px solid #2c3652}.fl span.on{background:var(--bxf-surface-2);border-color:var(--bxf-accent);color:#fff}.fl span.e{color:#ff8a7a}
.it{display:grid;grid-template-columns:18px 36px minmax(0,1fr) auto;align-items:center;gap:10px;padding:7px 10px;border-bottom:1px solid #141b2c}
.it.on{background:var(--bxf-surface-2);box-shadow:inset 3px 0 var(--bxf-accent)}.it.dim{opacity:.55}
.it img{width:36px;height:36px;border:1px solid #2c3652;background:#070b15}
.nm{display:flex;flex-direction:column;min-width:0}.nm b{font:600 14px var(--bxf-font-sans);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.nm span{font-size:12px;color:#8b95a8}
.ck{width:14px;height:14px;border:1px solid #46526f;background:#070b15}.ck.on{background:#d9b25a;border-color:#d9b25a}
.chip{padding:2px 7px;font:700 10.5px var(--bxf-font-sans);letter-spacing:.06em;text-transform:uppercase;border:1px solid}
.chip.new{color:#8fd694;border-color:#3b6b41}.chip.chg{color:#e9c46a;border-color:#7a6430}.chip.err{color:#ff8a7a;border-color:#8a3a30}.chip.same{color:#8b95a8;border-color:#2c3652}
.pv{padding:12px;display:flex;flex-direction:column;gap:10px}
.hc{border:1px solid #2c3652;background:#0a0f1b}.hch{display:flex;gap:10px;align-items:center;padding:10px;border-bottom:1px solid #1c2438}.hch img{width:44px;height:44px;border:1px solid var(--bxf-rarity-rare-name)}
.hch div{display:flex;flex-direction:column}.hch b{font:600 15px var(--bxf-font-display);letter-spacing:.04em}.hch span{font-size:12px;color:#8b95a8}
.hcb{padding:10px;display:flex;flex-direction:column;gap:6px}.st{display:flex;justify-content:space-between;font-size:12.5px}.st span{color:#8b95a8}.hcb p{margin:4px 0 0;font-size:12.5px;line-height:1.5;color:#c9d1e0}
.src{font-size:12px;color:#8b95a8;display:flex;gap:6px;align-items:center}
.btn{height:30px;display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:0 12px;border:1px solid #2c3652;background:#141b2c;color:#e6e9f0;border-radius:0;font:600 13px var(--bxf-font-sans)}
.btn.gold{background:#d9b25a;border-color:#d9b25a;color:#1a1406}.btn.ghost{background:transparent}
.eb{border:1px solid #8a3a30;background:rgba(138,58,48,.14);padding:10px 12px;font-size:13px}.eb.in{margin:10px}
.ebh{display:flex;gap:8px;align-items:center;color:#ffb3a8}.ebh i{color:#ff8a7a}
.eb ul{margin:6px 0 4px 22px;padding:0;color:#e6e9f0}.eb code,.sr code,.ebn code{font:12.5px ui-monospace,Consolas,monospace;color:#e9c46a;background:#070b15;padding:1px 5px}
.ebn{font-size:12px;color:#aab2c3}
.foot{display:flex;align-items:center;gap:14px;padding:10px 12px;border-top:1px solid #1c2438;background:#0a0f1b}.sum{margin-left:auto;font-size:13px;color:#aab2c3}
.au{display:flex;align-items:center;gap:8px;font-size:13px;color:#c9d1e0}
.tog{display:inline-block;flex:none;width:38px;height:20px;border:1px solid #2c3652;background:#070b15;position:relative}.tog::after{content:"";position:absolute;left:3px;top:3px;width:12px;height:12px;background:#5b6478}
.tog.on{border-color:#d9b25a;background:rgba(217,178,90,.2)}.tog.on::after{left:21px;background:#d9b25a}
.bb{display:flex;flex-direction:column}
.pk{border-bottom:1px solid #1c2438}.pkh{display:flex;align-items:center;gap:9px;padding:10px 12px;font-size:14px}.pkh .bk{color:var(--bxf-accent)}.pkc{margin-left:auto;font-size:12.5px;color:#aab2c3}.pkc .e,.e{color:#ff8a7a}
.df{padding:0 12px 10px 34px;display:flex;flex-direction:column;gap:6px}
.dfr{display:flex;align-items:center;gap:9px}.dfr img{width:28px;height:28px;border:1px solid #2c3652}.dfr b{font:600 13.5px var(--bxf-font-sans);flex:1}
.dl{display:grid;grid-template-columns:70px auto 14px auto;justify-content:start;gap:8px;align-items:center;padding-left:37px;font-size:12.5px}.dl span{color:#8b95a8}.dl s{color:#8b95a8}.dl i{color:#5b6478;font-size:11px}.dl b{color:#e9c46a}
.su{padding:12px;display:flex;flex-direction:column;gap:10px}
.sr{display:grid;grid-template-columns:150px minmax(0,1fr) auto;align-items:center;gap:10px}.sr>span{font:600 11px var(--bxf-font-sans);letter-spacing:.08em;text-transform:uppercase;color:#8b95a8}
.sr code{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:6px 8px}
.pills{display:flex;gap:6px;flex-wrap:wrap}.pills span{padding:3px 8px;border:1px solid #2c3652;font-size:12px}
.ctl{display:flex;align-items:center;gap:8px}.ctl em{font-style:normal;font-size:13px;color:#c9d1e0}
.safe{display:flex;gap:8px;align-items:center;padding:9px 10px;border:1px solid #3b6b41;background:rgba(59,107,65,.14);font-size:13px;color:#cfe8d1}.safe i{color:#8fd694}
.side{width:300px;background:#0d1220;border:1px solid #46526f;display:flex;flex-direction:column}
.sdh{padding:9px 12px;font:600 13px var(--bxf-font-display);letter-spacing:.06em;text-transform:uppercase;border-bottom:1px solid #1c2438}
.sdl{display:flex;flex-direction:column;padding:6px 0}.sdl span{padding:7px 12px;font-size:13.5px;display:flex;gap:8px;align-items:center}.sdl i{color:#8b95a8}
.sdb{margin:8px;height:32px;display:flex;align-items:center;justify-content:center;gap:8px;border:1px solid #2c3652;background:#141b2c;color:#e6e9f0;border-radius:0;font:600 13px var(--bxf-font-sans)}.sdb i{color:var(--bxf-accent)}
.sdb em{font-style:normal;padding:1px 6px;background:#d9b25a;color:#1a1406;font-size:11px}
`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>74</b>Buxa AI Bridge · items made by Codex</div>
<div class="lead">A separate add-on. <b>Codex</b> only works in the add-on's folder and writes one file per item into its <b>inbox</b>. This window shows what is waiting, already checked by Buxa's own rules (the same as Configure), and imports it into the AI's compendiums (it creates them if needed). After each import it writes a report back, so Codex fixes its own mistakes. Nothing goes in without the GM clicking Import, unless the GM turns on "import automatically".</div>
<div class="h2"><i>A</i>Inbox list with a preview <span class="rec">RECOMMENDED</span></div>
<div class="row"><div class="col">${optA}<div class="note" style="max-width:980px">Each item with its compendium and a chip: <b>New</b>, <b>Changed</b> (updates the existing one, never a copy), <b>Error</b> (cannot be ticked; the reasons show below) or <b>Same</b> (nothing to do). Click a row to preview it as its hover card. Untick to skip one. History lists past imports with an undo for the last one.</div></div>
<div class="col"><div class="cap">Opened from the Compendium sidebar</div>${entry}<div class="note" style="max-width:300px">GM only. The number is what is waiting in the inbox.</div></div></div>
<div class="h2"><i>B</i>Grouped by compendium</div>
<div class="row"><div class="col">${optB}<div class="note">One row per compendium; open it to see its items. Changed items show what changed, field by field. Clearer when Codex rewrites many items; harder to scan one item at a time. (A could show the same field list in its preview.)</div></div>
<div class="col"><div class="cap">Setup tab (A and B)</div>${setup}<div class="note">Where Codex works and the first message to give it, the AI's compendiums, and the backup before an overwrite (on by default).</div></div></div>
</div></body></html>`;

mkdirSync(`${root}design/review`, { recursive: true });
const file = `${root}design/review/74-ai-bridge.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1780, height: 1200 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(600);
await page.screenshot({ path: `${root}design/review/74-ai-bridge.png`, fullPage: true });
await browser.close();
console.log("board 74 written");
