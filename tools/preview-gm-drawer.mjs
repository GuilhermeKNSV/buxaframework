// Preview + layout check of the GM drawer (board 35): Items tab, Characters tab with a form open, Scene tab.
// Usage: node tools/preview-gm-drawer.mjs → design/previews/gm-drawer-*.png. Exit 1 on layout problems.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
// Modules do not load from file:// pages: the drawer code is inlined as a plain script.
const strip = (f) => readFileSync(`${root}src/ui/gm/${f}`, "utf8").replace(/^import .*$/gm, "").replace(/^export /gm, "");
const code = strip("zone-panel.mjs") + strip("gm-drawer.mjs");
// Teleport zones (owner 2026-11-29): sample regions, one long name, one not a zone yet.
const ZROWS = [
  { id: "a", name: "Stairs up", zone: { to: "b", type: "ask", text: "Climb the stairs?", button: "", fade: true }, toName: "Stairs down (tower top, behind the north wall)" },
  { id: "b", name: "Stairs down (tower top, behind the north wall)", zone: { to: "a", type: "button", text: "", button: "Go down", fade: true }, toName: "Stairs up" },
  { id: "c", name: "Cellar hatch", zone: { to: "Scene.B.Region.w", type: "ask", text: "Go down to the cellar?", button: "", fade: true }, toName: "Wine Cellar · Ladder" }
];
const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;width:1200px;height:760px;background:#2a3424}</style></head>
<body class="${BODY_CLASSES}"><script>
const EN = ${JSON.stringify(en)};
const get = (k) => k.split(".").reduce((o, p) => o?.[p], EN) ?? k;
const env = { document, game: { user: { isGM: true }, i18n: { localize: get, format: (k, d) => get(k).replace(/\\{(\\w+)\\}/g, (_, x) => d[x]) } } };
${code}
window.drawer = createGmDrawer({ env, tools: { startPick() {}, startResize() {} }, reveal: { show() {}, hide() {} },
  selection: () => [{ name: "Aria Vel" }, { name: "Borin" }],
  form: (k) => (k === "attr" ? { html: '<label>Attribute<select class="bxf-select"><option>Ki</option></select></label><label>How<select class="bxf-select"><option>Set the value</option></select></label><label>Amount<input class="bxf-input" type="number" value="40"></label>' } : k === "vision" ? { html: '<label>Who<select class="bxf-select"><option>Bosses</option></select></label><label>Range<input class="bxf-input" type="number" value="60"></label><label>Angle (°)<input class="bxf-input" type="number" placeholder="Keep theirs"></label>' } : k === "award" ? { html: '<label>Points<select class="bxf-select"><option>Attribute points</option></select></label><label>Amount<input class="bxf-input" type="number" value="3"></label>' } : null),
  charTools: () => ["award", "attr", "powerUp", "powerDown", "powerSet", "refill", "shortRest", "longRest"],
  sceneState: () => ({ looting: true }), hideRolls: { state: () => ({ kinds: [["npc","NPCs",false],["mob","Mobs",true],["boss","Bosses",true],["summon","Summons",false]].map(([k,label,on]) => ({ key: "kind:" + k, label, on })), gm: false, players: false, actors: [{ uuid: "Actor.c", name: "Bandit Captain" }] }), toggle() {}, pick() {}, unpick() {} }, zones: { rows: () => ${JSON.stringify(ZROWS)}, targets: (id) => [{ label: "This scene", opts: [{ value: "a", name: "Stairs up" }, { value: "b", name: "Stairs down" }].filter((o) => o.value !== id) }, { label: "Wine Cellar", opts: [{ value: "Scene.B.Region.w", name: "Ladder" }] }, { label: "Forest Road", opts: [{ value: "Scene.C.Region.f", name: "Town gate" }] }], save: async () => {} } });
drawer.mount();
document.querySelector(".bxf-gmd-pull").click();
</script></body></html>`;
const file = `${root}design/previews/gm-drawer.html`;
writeFileSync(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 760 } });
await page.goto(pathToFileURL(file).href);
await page.waitForTimeout(600);
let failures = 0;
for (const [label, steps] of [["items", []], ["chars", ['[data-gmtab="chars"]', '[data-gmt="award"]']], ["chars-attr", ['[data-gmtab="chars"]', '[data-gmt="attr"]']], ["scene", ['[data-gmtab="scene"]']], ["chars-hide", ['[data-gmtab="chars"]', "SCROLL"]], ["vision", ['[data-gmtab="scene"]', '[data-gmt="vision"]']], ["zone", ['[data-zone="a"]']], ["zone-across", ['[data-zone="c"]']], ["more", ['[data-gmtab="more"]']]]) {
  for (const s of steps) { if (s === "SCROLL") { await page.evaluate(() => { const b = document.querySelector(".bxf-gmd__body") ?? document.querySelector(".bxf-gmd__card"); b?.querySelector("[data-hide-pick]")?.scrollIntoView({ block: "end" }); }); continue; } await page.click(s); await page.waitForTimeout(250); }
  await page.screenshot({ path: `${root}design/previews/gm-drawer-${label}.png` });
  const problems = await lintLayout(page, ".bxf-gmd__card");
  failures += problems.length;
  console.log(`${label}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const p of problems) console.log(`   - ${p}`);
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
