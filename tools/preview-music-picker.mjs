// Preview + layout check of the music picker (board 58 A): pick mode with a file selected (waveform, part 0:42–1:18.5,
// fades) and edit mode for a YouTube track. Usage: node tools/preview-music-picker.mjs → design/previews/music-picker*.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { fmtTime } from "../src/core/sound/tracks.mjs";
import { peaks, pctOf } from "../src/core/sound/wave.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const F = (k, d) => L(k).replace(/\{(\w+)\}/g, (_, x) => d[x]);
Handlebars.registerHelper("localize", L);
const tpl = Handlebars.compile(readFileSync(`${root}templates/sound/music-picker.hbs`, "utf8"));
const samples = Float32Array.from({ length: 48000 }, (_, i) => Math.sin(i / 7) * (0.3 + 0.7 * Math.abs(Math.sin(i / 3000))) * (0.6 + 0.4 * Math.sin(i / 900)));
const dur = 175;
const base = (o) => ({
  tabs: ["files", "youtube", "playlists"].map((id) => ({ id, label: L(`BUXA.Mp.Tab.${id}`), on: id === "files" })),
  isFiles: true, folder: "music/boss", canUp: true,
  dirs: [{ path: "music/boss/old", name: "old" }],
  files: ["ancient-dragon.ogg", "iron-siege.mp3", "lich-king-rises-from-the-frozen-throne-extended-version.mp3", "ogre-warlord.ogg"].map((n) => ({ path: `music/boss/${n}`, name: n, on: n === "iron-siege.mp3" })),
  any: true, tracks: [],
  whole: false, timeline: true, bars: peaks(samples, 200).map((v, i) => ({ h: Math.max(4, Math.round(v * 100)), on: ((i + 0.5) / 200) * dur >= 42 && ((i + 0.5) / 200) * dur <= 78.5 })),
  a: pctOf(42, dur), b: pctOf(78.5, dur), fi: pctOf(2, dur), fo: pctOf(3, dur),
  ruler: [0, 1, 2, 3, 4, 5, 6].map((i) => fmtTime((dur * i) / 6)),
  startText: "0:42.0", endText: "1:18.5", fadeIn: 2, fadeOut: 3, says: F("BUXA.Mp.Plays", { from: "0:42.0", to: "1:18.5", len: 36.5 }),
  repeat: true, volume: 62, previewing: true, canEven: true, problem: "",
  sel: { name: "Iron Siege", sub: "iron-siege.mp3", thumb: "", yt: false }, ...o
});
const cases = [
  ["", 1000, base({ pick: true })],
  ["-narrow", 760, base({ pick: true })],
  ["-youtube", 800, base({ pick: false, timeline: false, bars: [], noTimeline: L("BUXA.Mp.NoLengthYt"), canEven: false, previewing: false, sel: { name: "Storm Over the Pass — Epic Battle Music", sub: "YouTube", thumb: "", yt: true }, embed: "" })]
];
mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [suffix, width, ctx] of cases) {
  const file = `${root}design/previews/music-picker${suffix}.html`;
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;display:block}</style></head><body class="${BODY_CLASSES}"><div id="w">${foundryWindow({ classes: "bxf bxf-mp-window", title: L("BUXA.Mp.Title"), body: tpl(ctx), width, height: 0 }).replace(/height:0px;/, "height:auto;")}</div><script>document.querySelector("[data-mp-ph]")?.style.setProperty("left","33%")</script></body></html>`);
  const p = await browser.newPage({ viewport: { width: width + 40, height: 760 } });
  await p.goto(pathToFileURL(file).href);
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${root}design/previews/music-picker${suffix}.png`, fullPage: true });
  const problems = await lintLayout(p, "#w .window-content");
  failures += problems.length;
  console.log(`music-picker${suffix || " (default)"}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const x of problems) console.log(`   - ${x}`);
  await p.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
