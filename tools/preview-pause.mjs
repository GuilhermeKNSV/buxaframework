// Preview of the pause tag (board 102 A) over a map with Foundry and dnd5e CSS loaded → design/previews/pause.png
import { writeFileSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";
import { chromium } from "playwright";
const root = fileURLToPath(new URL("..", import.meta.url));
const { foundryHead, BODY_CLASSES } = await import(pathToFileURL(root + "tools/ui-harness.mjs").href);
const bg = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/ui/backgrounds/setup.webp").href;
const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}</head><body class="${BODY_CLASSES}" style="background:url('${bg}') center/cover;height:100vh;margin:0">
<figure id="pause" class="paused bxf bxf-pause"><span class="bxf-pause__tag"><i aria-hidden="true">❚❚</i><span>Game Paused</span></span></figure></body></html>`;
writeFileSync(root + "design/previews/pause.html", html);
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 500 } });
await p.goto(pathToFileURL(root + "design/previews/pause.html").href); await p.waitForTimeout(600);
await p.screenshot({ path: root + "design/previews/pause.png" }); await b.close(); console.log("pause ok");
