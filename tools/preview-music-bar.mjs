// Preview + layout check of the music bar beside My settings (owner 2026-12-05): playing at 64 % and muted.
// Usage: node tools/preview-music-bar.mjs → design/previews/music-bar.png
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const bar = (top, pct, muted) => `<div class="bxf bxf-music-bar${muted ? " is-muted" : ""}" style="left:126px;top:${top}px">
  <button type="button" class="bxf-music-bar__mute" aria-label="${L(muted ? "BUXA.MusicBar.Unmute" : "BUXA.MusicBar.Mute")}"><i class="fa-solid ${muted ? "fa-volume-xmark" : "fa-volume-high"}" inert></i></button>
  <input type="range" class="bxf-music-bar__vol" min="0" max="100" value="${pct}" aria-label="${L("BUXA.MusicBar.Volume")}"><span class="bxf-music-bar__pct">${muted ? 0 : pct}%</span></div>`;
const btn = (top, icon, label, cls = "") => `<button type="button" class="bxf bxf-my-btn ${cls}" style="left:14px;top:${top}px"><i class="fa-solid ${icon}" inert></i><span>${label}</span></button>`;
const scene = (y) => `${btn(y, "fa-flag", L("BUXA.Party.Button"))}${btn(y + 38, "fa-user-gear", L("BUXA.My.Title"))}`;
mkdirSync(`${root}design/previews`, { recursive: true });
const file = `${root}design/previews/music-bar.html`;
writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;background:#4d6b34;display:block;height:220px}</style></head><body class="${BODY_CLASSES}">
${scene(14)}${bar(52, 64, false)}${scene(114)}${bar(152, 64, true)}</body></html>`);
const browser = await chromium.launch();
const p = await browser.newPage({ viewport: { width: 420, height: 220 } });
await p.goto(pathToFileURL(file).href);
await p.waitForTimeout(500);
await p.screenshot({ path: `${root}design/previews/music-bar.png` });
const problems = await lintLayout(p, ".bxf-music-bar");
for (const x of problems) console.log(`   - ${x}`);
await browser.close();
console.log(problems.length ? `Layout check: ${problems.length} problem(s).` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(problems.length ? 1 : 0);
