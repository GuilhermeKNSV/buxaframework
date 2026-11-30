// Preview + layout check of the one Buxa settings window (M11a; design m5/SettingsWindow) with Foundry's CSS.
// Usage: node tools/preview-settings-window.mjs → design/previews/buxa-settings*.png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { SETTING_DEFINITIONS } from "../src/data/settings.mjs";
import { buildSettingsView } from "../src/ui/apps/buxa-settings-context.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
Handlebars.registerHelper("localize", L);
Handlebars.registerHelper("eq", (a, b) => a === b);
Handlebars.registerHelper("or", (...a) => a.slice(0, -1).some(Boolean));
Handlebars.registerHelper("ifThen", (c, a, b) => (c ? a : b));
const tpl = Handlebars.compile(readFileSync(`${root}templates/buxa-settings.hbs`, "utf8"));
const values = { skipEffectConfirm: false, playersRemoveHarmful: false, effectsShow: "auto", pdNoticeSeconds: 3, pdCarouselShow: true, pdCarouselSize: 100, pdCarouselPosition: "top", pdCarouselPlate: "mine", pdHotbarSize: 100, pdMotion: "full", debug: false, gmTags: true, dragGhost: true, buxaDirectories: true, lootBeams: true, lootNameTags: false, lootShadows: true, lootFxOn: true, lootFxPlaced: "modules/JB2A_DnD5e/Library/Generic/Item/GlintFew01_01_Regular_Yellow_200x200.webm", lootFxLooted: "https://bad.example/x.webm", lootFxOpened: "", combatPane: true, autoKill: false, carouselOn: true, carouselBars: "hp1", carouselEnemies: "bars", carouselEffects: true, carouselBeforeStart: true, carouselDefeated: "fade", carouselPosition: "top", carouselSize: "m", treeLearnSound: "sounds/notify.wav", treeLearnChat: "all", pauseBanner: "buxa", visionDefaults: { schemaVersion: 1, kinds: { player: { range: 60, angle: null }, boss: { range: 120, angle: 360 } } } };
const shots = [["buxa-settings-defaults", true, "players", 860, 600], ["buxa-settings", true, "effects", 860, 600], ["buxa-settings-items", true, "items", 860, 780], ["buxa-settings-player", false, "effects", 860, 600], ["buxa-settings-narrow", true, "effects", 520, 700], ["buxa-settings-mapfx", true, "mapfx", 860, 760], ["buxa-settings-mapfx-narrow", true, "mapfx", 520, 700], ["buxa-settings-combat", true, "combat", 860, 760], ["buxa-settings-combat-player", false, "combat", 860, 600], ["buxa-settings-items-narrow", true, "items", 520, 1500, { treeLearnSound: "https://example.com/ding.mp3" }]];

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [name, isGM, group, width, height, over = {}] of shots) {
  const v = buildSettingsView(SETTING_DEFINITIONS, (k) => (k in over ? over[k] : values[k]), { isGM, localize: L, format: L, group });
  const file = `${root}design/previews/${name}.html`;
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b}</style></head><body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-settings", title: L("BUXA.Set.Title"), body: tpl({ v }), width, height })}</body></html>`);
  const p = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
  await p.goto(pathToFileURL(file).href);
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${root}design/previews/${name}.png` });
  const problems = await lintLayout(p, ".window-content");
  failures += problems.length;
  console.log(`${name}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
  for (const x of problems) console.log(`   - ${x}`);
  await p.close();
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
