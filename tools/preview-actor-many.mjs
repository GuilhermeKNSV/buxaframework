// Preview + layout check of the edit-many-actors window (board 108 A, part 3): the real window code (_prepareContext)
// with 5 bandits and a hero, the owner's example typed in (Health 20, Strength modifier +2), on the Resources and
// Attributes pages. Usage: node tools/preview-actor-many.mjs → design/previews/actor-many*.png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { actorManyOpener } from "../src/ui/apps/actor-many.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
Handlebars.registerHelper("localize", localize);
const body = Handlebars.compile(readFileSync(`${root}templates/apps/actor-many.hbs`, "utf8"));
const preview = Handlebars.compile(readFileSync(`${root}templates/apps/actor-many-preview.hbs`, "utf8"));
const art = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/mystery-man.svg").href;

const cfg = { attributes: [{ id: "str", label: "Strength" }, { id: "dex", label: "Dexterity" }, { id: "con", label: "Constitution" }], resources: [{ id: "hp", label: "Health" }, { id: "sta", label: "Stamina" }] };
const actor = (id, name, type, hp, str) => ({
  id, name, img: art, type, documentName: "Actor",
  _source: { flags: { buxaframework: { npc: { schemaVersion: 1, kind: "mob", overrides: {} } } }, prototypeToken: { width: 1, height: 1, disposition: -1, displayName: 20, displayBars: 40, lockRotation: false, texture: { scaleX: 1, scaleY: 1 }, sight: { enabled: true, range: 30 }, light: { dim: 0, bright: 0 } } },
  st: { cfg, attributes: { str: { value: str, modifier: Math.floor(str / 2) }, dex: { value: 4, modifier: 2 }, con: { value: 5, modifier: 2 } }, resources: [{ id: "hp", max: hp }, { id: "sta", max: 10 }] }
});
const actors = [actor("a", "Bandit", "npc", 12, 4), actor("b", "Bandit", "npc", 15, 5), actor("c", "Bandit Archer", "npc", 18, 6), actor("d", "Bandit", "npc", 11, 4), actor("e", "Bandit Captain of the Crimson Road", "npc", 20, 6), actor("f", "Aria", "character", 30, 8)];

const cats = { schemaVersion: 1, list: [{ id: "undead", name: "Undead", color: "#9098a6" }, { id: "bandit", name: "Bandits of the Red Hollow", color: "#e07a7a" }] };
actors[0]._source.flags.buxaframework.categories = { schemaVersion: 1, list: ["bandit"] };
const env = { game: { i18n: { localize, format }, user: { isGM: true }, settings: { get: () => cats }, actors: { get: (id) => actors.find((a) => a.id === id) } }, foundry: { applications: { instances: new Map() } }, setTimeout, document: null };
const api = { HandlebarsApplicationMixin: (B) => B, ApplicationV2: class { constructor(o) { this.options = o; } render() { return this; } } };
const open = actorManyOpener({ api }, (B) => B, { env, gateway: {}, progression: { state: (a) => a.st } });
const app = open(actors);

const shots = [];
app.draft = { "res:hp": { value: "20" }, "attr:str:modifier": { mode: "add", value: "2" }, kind: { value: "mob" } };
app.page = "resources"; shots.push(await app._prepareContext());
app.page = "attributes"; app.flip = 4; shots.push(await app._prepareContext());
app.page = "token"; app.draft["doc:size"] = { value: "abc" }; shots.push(await app._prepareContext());
// Board 109 A: Basics with one Add / Remove row per category.
app.page = "basics"; app.flip = 0; delete app.draft["doc:size"]; app.draft["cat:bandit"] = { value: "add" }; shots.push(await app._prepareContext());

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [tag, width, height] of [["", 1180, 640], ["-narrow", 860, 640]]) {
  const win = (id, ctx) => `<div id="${id}">${foundryWindow({ classes: "bxf bxf-item-config bxf-actor-many", title: format("BUXA.ManyA.Title", { n: 6 }), body: body(ctx) + preview(ctx), width, height })}</div>`;
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;display:flex;flex-direction:column;gap:20px}</style></head>
<body class="${BODY_CLASSES}">${shots.map((c, i) => win(`w${i}`, c)).join("")}</body></html>`;
  const file = `${root}design/previews/actor-many${tag}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: width + 40, height: 900 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${root}design/previews/actor-many${tag}.png`, fullPage: true });
  for (const i of shots.keys()) {
    const problems = await lintLayout(page, `#w${i} .window-content`);
    failures += problems.length;
    console.log(`#w${i}${tag}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const p of problems) console.log(`   - ${p}`);
  }
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
