// Preview + layout check of the Playlists tab (board 58 A): GM view (YouTube track playing, a trimmed file, two
// playlists, one open) and a player's view, in a sidebar-sized column; plus the YouTube ad mini player.
// Usage: node tools/preview-playlists.mjs → design/previews/playlists*.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { buildPlaylistView } from "../src/ui/sound/playlist-context.mjs";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
Handlebars.registerHelper("localize", L);
const tpl = Handlebars.compile(readFileSync(`${root}templates/sound/playlist-panel.hbs`, "utf8"));
const yt = (videoId, extra = {}) => ({ schemaVersion: 1, source: "youtube", videoId, title: "", thumb: "", start: 0, end: null, fadeIn: 0, fadeOut: 0, ...extra });
const playlists = [
  { id: "combat", name: "Combat", mode: 1, playing: true, sounds: [
    { id: "a", name: "Battle of the Ashen Gate — Epic Orchestral Battle Music for Tabletop Games", playing: true, repeat: false, volume: 0.7, flag: yt("aaaaaaaaaaa", { duration: 270 }), elapsed: 102 },
    { id: "b", name: "Iron Siege", playing: false, volume: 0.5, flag: { schemaVersion: 1, source: "file", start: 42, end: 78.5, fadeIn: 2, fadeOut: 3 } },
    { id: "c", name: "Storm Over the Pass", playing: false, volume: 0.5, flag: yt("ccccccccccc", { duration: 362 }) },
    { id: "d", name: "Last Stand", playing: false, volume: 0.5, flag: { schemaVersion: 1, source: "file", start: 0, end: null, duration: 190 } }
  ] },
  { id: "amb", name: "Ambience", mode: 0, playing: true, sounds: [{ id: "r", name: "Rain on the Old Roof", playing: true, volume: 0.4, flag: null }] },
  { id: "tav", name: "Tavern", mode: 0, playing: false, sounds: [] }
];
const modes = { [-1]: "off", 0: "sequential", 1: "shuffle", 2: "together" };
const view = (isGM) => buildPlaylistView({ playlists, expanded: new Set(["combat"]), isGM, localize: L, modeLabel: (m) => L(`BUXA.Pl.Mode.${modes[m]}`) });
const dock = `<div class="bxf bxf-ytdock" style="position:fixed;left:360px;bottom:auto;top:20px"><div class="bxf-ytdock__box is-ad"><div style="width:200px;height:112px;background:repeating-linear-gradient(135deg,#1a1f2b 0 10px,#151a24 10px 20px)"></div><div class="bxf-ytdock__cap"><b>${L("BUXA.Pl.Ad")}</b> ${L("BUXA.Pl.AdHint")}</div></div></div>`;

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [suffix, isGM, width] of [["", true, 300], ["-wide", true, 380], ["-player", false, 300]]) {
  const file = `${root}design/previews/playlists${suffix}.html`;
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;display:block}#col{width:${width}px;height:860px;background:var(--color-cool-5, #0b0a13);border:1px solid #444}</style></head><body class="${BODY_CLASSES}"><section id="col" class="tab sidebar-tab bxf-pl-on">${tpl(view(isGM))}</section>${suffix === "" ? dock : ""}</body></html>`);
  const p = await browser.newPage({ viewport: { width: width + 300, height: 920 } });
  await p.goto(pathToFileURL(file).href);
  await p.waitForTimeout(600);
  await p.screenshot({ path: `${root}design/previews/playlists${suffix}.png` });
  const problems = await lintLayout(p, "#col");
  failures += problems.length;
  console.log(`playlists${suffix || " (gm)"}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const x of problems) console.log(`   - ${x}`);
  await p.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
