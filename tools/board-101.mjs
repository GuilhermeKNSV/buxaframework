// Board 101 (owner 2026-11-29, product review): five links between features — one rewards list, a finished quest
// as a requirement, DNA in skill trees, summons that grow with their summoner, and "Used in".
// → design/review/101-connected.png
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOLD = "#d9b25a";
const IMG = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/mystery-man.svg").href;
const h2 = (n, t) => `<div class="h2"><i>${n}</i>${t}</div>`;
const cap = (t) => `<div class="cap2 gold">${t}</div>`;
const note = (t) => `<div class="note">${t}</div>`;
const push = (t) => `<div class="fix"><b class="gold">Decision:</b> ${t}</div>`;
const opt = (l, t, rec) => `<div class="opt${rec ? " rec" : ""}"><b>${l}</b>${rec ? '<span class="r">Recommended</span>' : ""}<div>${t}</div></div>`;
const fr = (l, v) => `<div class="fr"><span class="lbl">${l}</span>${v}</div>`;
const inp = (t, w) => `<span class="in"${w ? ` style="min-width:${w}px"` : ""}>${t}</span>`;
const sel = (t, w) => `<span class="in sel"${w ? ` style="min-width:${w}px"` : ""}>${t}<i>▾</i></span>`;
const thing = (name, sub, c = "#8b95a8") => `<div class="row2"><img src="${IMG}"><b>${name}</b><span style="color:${c}">${sub}</span><span class="x">×</span></div>`;

const css = `
body{margin:0;background:#2b2f37}
.wrap{width:1600px;padding:34px 40px 44px;font-family:var(--bxf-font-sans);color:#e6e9f0;display:flex;flex-direction:column;gap:12px}
.tag{font:700 26px var(--bxf-font-display);letter-spacing:.04em}.tag b{display:inline-block;min-width:34px;height:34px;line-height:34px;text-align:center;background:${GOLD};color:#1a1406;margin-right:12px;padding:0 6px}
.lead,.note{font-size:15px;color:#c9d1e0;line-height:1.5;max-width:1500px}.note{font-size:12.5px;color:#8b95a8}
.h2{font:700 21px var(--bxf-font-display);letter-spacing:.06em;margin-top:16px;display:flex;align-items:center;gap:10px}.h2 i{font-style:normal;display:inline-flex;min-width:30px;height:30px;padding:0 6px;align-items:center;justify-content:center;background:${GOLD};color:#1a1406;font-size:16px}
.row{display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap}.col{display:flex;flex-direction:column;gap:8px}
.cap2{font:600 11px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;color:#8b95a8}.gold{color:${GOLD}}.dim{color:#8b95a8}
.fix{border-left:3px solid ${GOLD};background:#1a1f2b;padding:10px 14px;font-size:14px;line-height:1.55;max-width:470px}
.opt{border:1px solid #2c3652;background:#141a28;padding:10px 12px;font-size:13.5px;line-height:1.5;max-width:470px}.opt b{font:700 15px var(--bxf-font-display);letter-spacing:.05em;margin-right:8px}.opt.rec{border-color:${GOLD}}.opt .r{font-size:11px;color:#1a1406;background:${GOLD};padding:1px 7px;text-transform:uppercase;letter-spacing:.08em}
.pan{background:#0d1220;border:1px solid #1c2438;padding:12px;display:flex;flex-direction:column;gap:9px}.cap{font:700 14px var(--bxf-font-sans)}
.fr{display:flex;align-items:center;gap:8px;font-size:13px;flex-wrap:wrap}.lbl{width:110px;font-size:12px;color:#8b95a8}.in{border:1px solid #3a4566;padding:4px 8px;font-size:12.5px;display:inline-flex;gap:10px;justify-content:space-between}.in i{font-style:normal;color:#8b95a8}
.row2{display:flex;align-items:center;gap:8px;border:1px solid #1c2438;padding:7px 9px;font-size:13px;background:#0d1220}.row2 img{width:24px;height:24px;background:#333}.row2 b{min-width:120px}.row2 .x{margin-left:auto;color:#8b95a8;font-size:12px}
.menu{background:#0d1220;border:1px solid #3a4566;display:flex;flex-direction:column;font-size:12.5px;min-width:200px}.menu span{padding:6px 10px;border-bottom:1px solid #1c2438}.menu .g{color:${GOLD};font:600 10.5px var(--bxf-font-sans);letter-spacing:.1em;text-transform:uppercase;padding-top:9px}
.add{border:1px dashed #3a4566;padding:6px 10px;font-size:12.5px;color:#c9d1e0;align-self:flex-start}
.node{width:250px;border:2px solid #4a5578;background:#0a0d14;padding:10px;display:flex;flex-direction:column;gap:6px;font-size:12.5px}.node b{font:700 16px var(--bxf-font-display);letter-spacing:.05em}
.need{display:flex;gap:6px;align-items:center}.need .k{width:14px;text-align:center}.need.no{color:#e07a7a}.need.ok{color:#5fd08a}
.formula{border:1px solid #3a4566;padding:5px 8px;font:13px var(--bxf-font-mono, monospace);min-width:190px}
.chip{border:1px solid #3a4566;padding:2px 7px;font-size:11.5px;color:#c9d1e0}
.used{background:#0d1220;border:1px solid #3a4566;width:330px;display:flex;flex-direction:column}.used .u{display:flex;gap:8px;padding:7px 10px;border-bottom:1px solid #1c2438;font-size:12.5px}.used .u span{color:#8b95a8;margin-left:auto}
.hdr{display:flex;align-items:center;gap:10px;background:#0a0d14;border:1px solid #1c2438;padding:10px 12px;width:470px}.hdr img{width:40px;height:40px;background:#222}.hdr b{font:700 17px var(--bxf-font-display)}.pill{margin-left:auto;border:1px solid ${GOLD};color:${GOLD};font-size:12px;padding:3px 9px}
`;

// ── 1 · One rewards list ──────────────────────────────────────────────────────────────────────
const questRewards = `<div class="pan" style="width:430px"><div class="cap">Quest · Free the Shrine · Rewards</div>
${thing("Blessed", "Effect · 10 turns", "#7cc8ff")}${thing("Dragonblood", "DNA · permanent", "#c48af0")}${thing("120 Gold", "Money", GOLD)}${thing("3 Ranger points", "Skill tree points", "#5fd08a")}${thing("The Shrine's Secret", "Journal · revealed", "#c9d1e0")}
<span class="add">+ Add reward</span>${note("Drag an item, skill, effect, DNA or journal straight onto the list.")}</div>`;
const addMenu = `<div class="menu"><span class="g">Things</span><span>Item</span><span>Skill</span><span>Effect or stack</span><span>DNA</span><span class="g">Progress</span><span>Skill tree points</span><span>Stat increase</span><span>Learn a skill tree</span><span class="g">Story</span><span>Money</span><span>Journal</span><span>Hidden reward (???)</span></div>`;

// ── 2 · A finished quest as a requirement ─────────────────────────────────────────────────────
const lockedNode = `<div class="node"><b>Shrine Warden</b><span class="dim">Rank 0 / 3 · 2 points</span>
<div class="need ok"><span class="k">✓</span>Level 5</div><div class="need no"><span class="k">✕</span>Quest done: Free the Shrine</div></div>`;
const needEditor = `<div class="pan" style="width:380px"><div class="cap">Node · Needs</div>
${fr("Kind", sel("Journal quest is done", 190))}${fr("Quest", sel("Free the Shrine", 190))}<span class="add">+ Add need</span></div>`;
const doneBy = `<div class="pan" style="width:380px"><div class="cap">Evolution quest · Wake the blade</div>
${fr("Done by", sel("A journal quest finishing", 200))}${fr("Quest", sel("Free the Shrine", 200))}
${note("Today: “By hand” or “Reading a journal”. This adds a third choice to the same list.")}</div>`;

// ── 3 · DNA in skill trees ───────────────────────────────────────────────────────────────────
const dnaNode = `<div class="node" style="border-color:#c48af0"><b>Wyrm Heart</b><span class="dim">Bloodline tree · 3 points</span>
<div class="need ok"><span class="k">✓</span>DNA active: Dragonblood</div><div class="dim">Gives · DNA: Elder Wyrm (evolves Dragonblood)</div></div>`;
const dnaReward = `<div class="pan" style="width:380px"><div class="cap">Node reward · DNA</div>
${fr("DNA", sel("Elder Wyrm", 190))}${fr("Mode", sel("Evolves from Dragonblood", 190))}${fr("Put it in a field", sel("Replace what is there", 190))}
${note("Kept while the node is learned; a refund takes it back and puts Dragonblood back.")}</div>`;
const dnaNeed = `<div class="pan" style="width:300px"><div class="cap">Node · Needs</div>${fr("Kind", sel("Has DNA", 140))}${fr("DNA", sel("Dragonblood", 140))}${fr("How", sel("Active in a field", 140))}</div>`;

// ── 4 · Summons that grow ────────────────────────────────────────────────────────────────────
const growA = `<div class="pan" style="width:440px"><div class="cap">A · Formula per number</div>
${fr("HP", `<span class="formula">10 + 5 × {s:level}</span>`)}${fr("Strength", `<span class="formula">8 + {s:str} / 2</span>`)}
<div class="fr"><span class="lbl">Insert</span><span class="chip">Summoner level</span><span class="chip">Summoner attribute…</span><span class="chip">Item rank</span></div>
${note("Same formula box as dice rows (ADR 0018), with “s:” meaning the summoner.")}</div>`;
const growB = `<div class="pan" style="width:440px"><div class="cap">B · Simple “grows by”</div>
${fr("HP", `${inp("10", 40)} <span class="dim">+</span> ${inp("5", 30)} <span class="dim">per</span> ${sel("summoner level", 140)}`)}
${fr("Strength", `${inp("8", 40)} <span class="dim">+</span> ${inp("½", 30)} <span class="dim">per</span> ${sel("summoner STR", 140)}`)}
${note("No formulas, but only one thing it can grow by.")}</div>`;
const wolfAt = `<div class="pan" style="width:250px"><div class="cap">Spirit Wolf, called by Aria</div><div class="fr"><span class="lbl">Aria level 2</span>HP 20 · STR 10</div><div class="fr"><span class="lbl">Aria level 8</span>HP 50 · STR 13</div></div>`;

// ── 5 · Used in ──────────────────────────────────────────────────────────────────────────────
const hdr = `<div class="hdr"><img src="${IMG}"><div><b>Storm Crystal</b><div class="dim" style="font-size:12px">Rare · Material</div></div><span class="pill">Used in 5</span></div>`;
const used = `<div class="used"><div class="u">Skill tree <b>Ranger</b> · node Stormcall<span>reward</span></div><div class="u">Quest <b>Free the Shrine</b><span>reward</span></div><div class="u">Shop zone <b>Market Row</b><span>stock · 40 Gold</span></div><div class="u">Item <b>Stormcaller's Gauntlet</b><span>recharge</span></div><div class="u">Skill <b>Arc Bolt</b><span>needs ×1</span></div></div>`;

const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${css}</style></head><body class="${BODY_CLASSES}"><div class="wrap bxf">
<div class="tag"><b>101</b>Connected features</div>
<div class="lead">Five small links so features work as one system: quests give what skill trees give, a finished quest opens other things, DNA joins skill trees, summons grow with whoever calls them, and every document shows where it is used. No new windows.</div>

${h2(1, "One rewards list")}
<div class="row"><div class="col">${cap("Quest journal (GM) — rewards")}${questRewards}</div><div class="col">${cap("+ Add reward")}${addMenu}</div>
<div class="col">${push("Quests, skill tree nodes and evolution steps use the same reward kinds and the same rows. Quests give once, so they don't get the tree's “remove” or “upgrade” kinds.")}
${opt("A", "One flat list of reward kinds (like the tree inspector today).")}${opt("B", "“+ Add reward” opens a short menu in three groups: Things, Progress, Story. Easier to scan once there are 11 kinds.", true)}</div></div>

${h2(2, "A finished quest opens things")}
<div class="row"><div class="col">${cap("Player sees (skill tree)")}${lockedNode}</div><div class="col">${cap("Skill tree editor")}${needEditor}</div><div class="col">${cap("Item config · Evolutions")}${doneBy}</div>
<div class="col">${push("The two quest systems stay separate (owner rule). A journal quest marked done can be a skill tree need, and can finish an evolution quest on an item. The quest's own GM “Done” button is the trigger — nothing ticks itself early.")}</div></div>

${h2(3, "DNA in skill trees")}
<div class="row"><div class="col">${cap("Player sees")}${dnaNode}</div><div class="col">${cap("Need")}${dnaNeed}</div><div class="col">${cap("Reward")}${dnaReward}</div>
<div class="col">${push("“Has DNA” (owned, or active in a field) as a need, and “DNA” as a reward with the same options as DNA grants on items. Today a tree can only give DNA through an item that holds it.")}</div></div>

${h2(4, "Summons that grow with their summoner")}
<div class="row"><div class="col">${growA}</div><div class="col">${growB}</div><div class="col">${cap("Result")}${wolfAt}
${opt("A", "Formula box with insert chips. One way to write numbers across the module; can mix level, attributes and the calling item's rank.", true)}${opt("B", "Simpler to read, but a second way to do the same thing, and it can't mix two sources.")}</div></div>
${note("Numbers are set when the summon is called and stay for that summon; a level-up mid-fight doesn't change a wolf already on the field.")}

${h2(5, "Used in")}
<div class="row"><div class="col">${cap("Header of an item / skill / journal / summon config (GM)")}${hdr}</div><div class="col">${cap("Click → the list (each row opens it)")}${used}</div>
<div class="col">${push("Read-only, GM only, no settings. Shown as a small count in the header, not a page: it is there when you need it and costs no space when you don't. Hidden when nothing uses it.")}</div></div>
</div></body></html>`;

writeFileSync(`${root}design/review/101-connected.html`, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
await page.goto(pathToFileURL(`${root}design/review/101-connected.html`).href);
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}design/review/101-connected.png`, fullPage: true });
await browser.close();
console.log("board 101 written");
