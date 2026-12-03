// Board 96 A: the Journal codex (Writing, Image, new-journal types) with Foundry's CSS, at two widths.
// → design/previews/codex-<view>[-narrow].png (exit 1 on layout problems)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { codexTree, flatRows, JOURNAL_TYPES } from "../src/core/journal/journal.mjs";
import { createMapView } from "../src/ui/journal/map-view.mjs";
import { fogPaint } from "../src/core/journal/map.mjs";
import { createBracketView } from "../src/ui/journal/bracket-view.mjs";
import { createQuestView } from "../src/ui/journal/quest-view.mjs";
import { provideLink } from "../src/ui/base/links.mjs";
import { createBoardView } from "../src/ui/journal/board-view.mjs";
import { seed, setWinner, toggleSlot } from "../src/core/journal/bracket.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (k) => k.split(".").reduce((o, x) => o?.[x], en) ?? k;
Handlebars.registerHelper("localize", L);
Handlebars.registerHelper("eq", (a, b) => a === b);
const IMG = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/ui/backgrounds/setup.webp").href;
const tpl = Handlebars.compile(readFileSync(`${root}templates/journal/codex.hbs`, "utf8"));

const folders = [{ id: "f1", name: "The Shattered Coast", parent: null }, { id: "f2", name: "Events", parent: null }];
const entries = [
  { id: "a", name: "Port Varren", folder: "f1", type: "writing" }, { id: "b", name: "The Salt Guild and Its Many Long Named Ledgers", folder: "f1", type: "writing" },
  { id: "c", name: "Faces of Varren", folder: "f1", type: "image" }, { id: "d", name: "Coast Map", folder: "f1", type: "map" }, { id: "e", name: "The Iron Cup", folder: "f2", type: "tournament" }
];
// Board 107: folders show a colour mark and how many journals they hold; journals can be dragged.
const FCOL = ["#d9b25a", "#7cc8ff", "#c8a0ff"];
const rows = (on) => flatRows(codexTree(folders, entries)).map((r, i) => ({ ...r, on: r.id === on, typeLabel: r.kind === "entry" ? L(`BUXA.Jr.Type.${r.type}`) : "", pad: r.depth * 14,
  count: r.kind === "folder" ? entries.filter((e) => e.folder === r.id).length : 0, color: r.kind === "folder" ? FCOL[i % 3] : "", canDrag: r.kind === "entry" }));
const base = { query: "", canCreate: true, canFolder: true, types: JOURNAL_TYPES.map((t) => ({ type: t, label: L(`BUXA.Jr.Type.${t}`), hint: L(`BUXA.Jr.TypeHint.${t}`) })), links: [{ id: "a", name: "Port Varren" }, { id: "d", name: "Coast Map" }], shownTo: L("BUXA.Jr.ShownAll") };
const views = {
  writing: { ...base, rows: rows("b"), entry: { id: "b", name: "The Salt Guild", type: "writing", typeLabel: "Writing", canEdit: false, writing: true,
    html: `<h2>Who they are</h2><p>The guild runs every pier in <a class="content-link">Port Varren</a>. Its master, <a class="content-link">Odda Kreel</a>, answers only to the champion of the <a class="content-link">Iron Cup</a>.</p><section class="secret"><p>GM only — Odda is the Masked One.</p></section><p>Members wear a white knot.</p>` } },
  image: { ...base, rows: rows("c"), entry: { id: "c", name: "Faces of Varren", type: "image", typeLabel: "Image", canEdit: true, image: true,
    images: [{ id: "1", src: IMG, caption: "Odda Kreel", hidden: false, canEdit: true }, { id: "2", src: IMG, caption: "Harbour at dusk", hidden: false, canEdit: true }, { id: "3", src: IMG, caption: "The Masked One", hidden: true, canEdit: true }] } },
  types: { ...base, rows: rows(null), adding: true, entry: null, links: [] }
};

// Board 97: a Map journal as the GM sees it (tools, striped fog, a hidden landmark, a note box open) and as a player.
let fog = { on: true, cols: 64, rows: 36, open: "0".repeat(64 * 36) };
fog = fogPaint(fogPaint(fogPaint(fog, 0.3, 0.35, 9, true), 0.55, 0.5, 7, true), 0.2, 0.7, 6, true);
const mapRaw = { src: IMG, fog, party: { x: 0.33, y: 0.42 }, notes: [{ id: "n1", x: 0.5, y: 0.18, text: "Storm season: ships stay in port", hidden: false }],
  pins: [{ id: "p1", x: 0.25, y: 0.3, label: "Port Varren", journal: "JournalEntry.a", hidden: false }, { id: "p2", x: 0.55, y: 0.55, label: "The Salt Guild", journal: "", hidden: false }, { id: "p3", x: 0.85, y: 0.3, label: "Black Spire", journal: "", hidden: true }] };
const mapEnv = { game: { i18n: { localize: L }, journal: { contents: [{ id: "a", uuid: "JournalEntry.a", name: "Port Varren" }] } } };
const mv = createMapView({ env: mapEnv, gateway: null });
const mapEntry = (gm) => ({ id: "d", isOwner: gm, _source: { flags: { buxaframework: { journal: { schemaVersion: 1, type: "map", map: mapRaw } } } } });
views.map = { ...base, rows: rows("d"), entry: { id: "d", name: "Coast Map", type: "map", typeLabel: "Map", canEdit: true, map: true, ...(await mv.context(mapEntry(true), { mapTool: "reveal", mapOpen: "p2" })) } };
views["map-player"] = { ...base, rows: rows("d"), entry: { id: "d", name: "Coast Map", type: "map", typeLabel: "Map", canEdit: false, map: true, ...(await mv.context(mapEntry(false), {})) } };
// Board 97: a Tournament journal (8 actors, two rounds played, one participant hidden) for the GM and a player.
const IMG2 = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/mystery-man.svg").href;
const names = ["Aria Vel", "Brakk the Unbroken of the Northern Wastes", "Odda Kreel", "Sen Tal", "Mira", "Joss", "Kael", "Thorne"];
let br = seed(names.map((_, i) => `Actor.a${i}`));
for (const [k, side] of [["0:0", 0], ["0:1", 0], ["0:2", 0], ["0:3", 1], ["1:0", 0]]) br = setWinner(br, k, side);
br = toggleSlot(br, 7);
const brEnv = { game: { i18n: { localize: L }, actors: { contents: [] } }, foundry: { utils: { fromUuidSync: (u) => ({ name: names[Number(u.slice(7))], img: IMG2 }) } } };
const bv = createBracketView({ env: brEnv, gateway: null });
const brEntry = (gm, b) => ({ id: "e", isOwner: gm, _source: { flags: { buxaframework: { journal: { schemaVersion: 1, type: "tournament", bracket: b } } } } });
views.bracket = { ...base, rows: rows("e"), entry: { id: "e", name: "The Iron Cup", type: "tournament", typeLabel: "Tournament", canEdit: true, tournament: true, ...(await bv.context(brEntry(true, br), {})) } };
views["bracket-player"] = { ...base, rows: rows("e"), entry: { id: "e", name: "The Iron Cup", type: "tournament", typeLabel: "Tournament", canEdit: false, tournament: true, ...(await bv.context(brEntry(false, setWinner(setWinner(br, "1:1", 0), "2:0", 0)), {})) } };
views["bracket-setup"] = { ...base, rows: rows("e"), entry: { id: "e", name: "The Iron Cup", type: "tournament", typeLabel: "Tournament", canEdit: true, tournament: true, ...(await bv.context(brEntry(true, {}), { bracketDraft: ["Actor.a0", "Actor.a2", "Actor.a4"] })) } };

// Board 99: a Quest journal (player after Accept, GM editing) and a Board journal (cork, strings, a poster, a note).
const F2 = (k, d) => Object.entries(d).reduce((s, [x, v]) => s.split(`{${x}}`).join(String(v)), L(k));
const docs = { "Item.gp": { name: "Gold", img: IMG2 }, "Item.dg": { name: "Moonsteel Dagger", img: IMG2, flags: { buxaframework: { item: { rarity: "rare" } } } }, "Item.dna": { name: "Dragonblood", img: IMG2 }, "JournalEntry.q": { name: "Goblin Trouble", _source: { flags: { buxaframework: { journal: { type: "quest", quest: { rarity: "rare", level: 5, text: "Clear the old mill of goblins before the harvest.", rewards: [{ id: "r1", kind: "coins", amount: 50, coin: "Item.gp" }, { id: "r3", kind: "unknown" }] } } } } } }, "JournalEntry.a": { name: "The Salt Guild", visible: true, pages: { contents: [{ type: "text", text: { content: "<p>Runs every pier in Port Varren. Master: Odda Kreel. Ask about the white knot.</p>" } }] } } };
const qEnv = { game: { i18n: { localize: L, format: F2 }, user: { id: "u1" }, users: { get: () => ({ name: "Aria" }) }, items: { contents: [] }, settings: { get: () => ({ coins: [] }) }, journal: { contents: [] } }, foundry: { utils: { fromUuidSync: (u) => docs[u] ?? null } } };
provideLink("trees", { list: () => [{ id: "ranger", tree: { name: "Ranger", img: IMG2 } }] });
const qv = createQuestView({ env: qEnv, gateway: null, act: null, pins: { has: () => false } });
const questRaw = { img: IMG, rarity: "rare", level: 5, giver: "Odda Kreel", text: "Something has been stealing grain from the old mill. The miller is paying for anyone brave enough to clear it out.",
  objectives: [{ id: "a", text: "Find the old mill", kind: "tick", have: 1 }, { id: "b", text: "Kill goblins", kind: "counter", need: 10, have: 3 }, { id: "c", text: "Who sent them?", hidden: true }],
  rewards: [{ id: "r1", kind: "coins", amount: 50, coin: "Item.gp" }, { id: "r2", kind: "item", uuid: "Item.dg" }, { id: "r4", kind: "dna", uuid: "Item.dna" }, { id: "r5", kind: "points", treeId: "ranger", amount: 3 }, { id: "r3", kind: "unknown" }], advance: "players", status: "accepted", accepted: ["u1"] };
const qEntry = (gm) => ({ id: "q", isOwner: gm, _source: { flags: { buxaframework: { journal: { schemaVersion: 1, type: "quest", quest: questRaw } } } } });
views.quest = { ...base, rows: rows("b"), entry: { id: "q", name: "Goblin Trouble", type: "quest", typeLabel: "Quest", canEdit: false, quest: true, ...(await qv.context(qEntry(false), { questFresh: null })) } };
views["quest-edit"] = { ...base, rows: rows("b"), entry: { id: "q", name: "Goblin Trouble", type: "quest", typeLabel: "Quest", canEdit: true, quest: true, folderName: "Quests",
  questToggle: [{ value: "edit", label: L("BUXA.Jr.Q.Edit"), on: true }, { value: "view", label: L("BUXA.Jr.AsPlayers"), on: false }], ...(await qv.context(qEntry(true), { questMenu: null })) } };
const bv2 = createBoardView({ env: { ...qEnv, game: { ...qEnv.game, journal: { contents: [] } } }, gateway: null, act: null, open: null });
// Board 106: the medieval board (planks, nails, stone wall, carved sign, a poster).
// Foundry loads its fonts with code at start; the preview loads the two the board uses.
const FONTDIR = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/fonts/").href;
const FONTS = `@font-face{font-family:"Modesto Condensed";src:url("${FONTDIR}modesto-condensed/modesto-condensed.woff2")}@font-face{font-family:"Amiri";src:url("${FONTDIR}amiri/amiri-regular.woff2")}@font-face{font-family:"Amiri";font-weight:700;src:url("${FONTDIR}amiri/amiri-bold.woff2")}`;
const boardRaw = { bg: "planks", pin: "nail", wall: "stone", sign: true, signText: "Quest Board", strings: true, things: [
  { id: "w", kind: "poster", title: "Wanted", text: "Kreel the Unbroken, for banditry on the king's road.", price: "500 gold", src: IMG, x: 640, y: 330, rot: 2 },
  { id: "j", kind: "journal", uuid: "JournalEntry.a", x: 200, y: 180, rot: -4 }, { id: "p", kind: "image", src: IMG, text: "Seen at the docks", x: 960, y: 420, rot: 5, w: 240 },
  { id: "n", kind: "note", text: "Who paid the guard? Ledger page 3 missing!", x: 990, y: 170, rot: 3 }, { id: "q", kind: "quest", uuid: "JournalEntry.q", x: 300, y: 540, rot: 2 },
  { id: "i", kind: "item", uuid: "Item.dg", take: "take", x: 960, y: 560, rot: -3 }], links: [{ a: "j", b: "p" }, { a: "p", b: "n" }] };
views.board = { ...base, rows: rows("b"), entry: { id: "bd", name: "Investigation", type: "board", typeLabel: "Board", canEdit: true, board: true, ...(await bv2.context({ id: "bd", isOwner: true, _source: { flags: { buxaframework: { journal: { type: "board", board: boardRaw } } } } }, {})) } };
views["board-settings"] = { ...base, rows: rows("b"), entry: { id: "bd", name: "Investigation", type: "board", typeLabel: "Board", canEdit: true, board: true, ...(await bv2.context({ id: "bd", isOwner: true, _source: { flags: { buxaframework: { journal: { type: "board", board: boardRaw } } } } }, { boardSettings: true })) } };
const boardScript = '<script>window.addEventListener("load",()=>{const v=document.querySelector("[data-bd-view]");const s=document.querySelector("[data-bd-space]");if(!v)return;const k=v.clientWidth/1200;s.style.transform="scale("+k+")";v.style.height=Math.round(750*k)+"px";});</script>';

const fogScript = (gm) => `<script>window.addEventListener("load",()=>{const c=document.querySelector("[data-mj-canvas]");if(!c)return;const img=c.parentElement.querySelector("img");const f=${JSON.stringify(fog)};c.width=img.clientWidth;c.height=img.clientHeight;const g=c.getContext("2d");g.fillStyle="rgb(5,7,12)";c.style.opacity=${gm ? '"0.6"' : '"1"'};const cw=c.width/f.cols,ch=c.height/f.rows;for(let j=0;j<f.rows;j++)for(let i=0;i<f.cols;i++)if(f.open[j*f.cols+i]!=="1")g.fillRect(Math.floor(i*cw),Math.floor(j*ch),Math.ceil(cw),Math.ceil(ch));});</script>`;

const browser = await chromium.launch();
let bad = 0;
for (const [name, ctx] of Object.entries(views)) {
  for (const [label, w, h] of [["", 1100, 680], ["-narrow", 760, 620]]) {
    const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>${FONTS}</style></head><body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-codex", title: "Codex", body: tpl(ctx), width: w, height: h })}${name.startsWith("map") ? fogScript(name === "map") : ""}${name.startsWith("board") ? boardScript : ""}</body></html>`;
    const file = `${root}design/previews/codex-${name}${label}.html`;
    writeFileSync(file, html);
    const page = await browser.newPage({ viewport: { width: w + 40, height: h + 40 } });
    await page.goto(pathToFileURL(file).href);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${root}design/previews/codex-${name}${label}.png` });
    const problems = await lintLayout(page, ".bxf-cx");
    console.log(`codex-${name}${label}: ${problems.length ? problems.join("; ") : "ok"}`);
    bad += problems.length;
    await page.close();
  }
}
await browser.close();
process.exit(bad ? 1 : 0);
