// Preview + layout check of GM Shortcut (board 67 A + C + E) with Foundry's CSS: the scene with the frame, chip, pins
// and stack badges; the token menu; Give stack (with the right-click form); Manage resources. Two viewport widths.
// Usage: node tools/preview-gm-shortcut.mjs → design/previews/gm-shortcut-<view>[-narrow].png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { giveView, relatedOf, resourcesView } from "../src/ui/hud/gm-toolbox-context.mjs";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const F = (key, d = {}) => L(key).replace(/\{(\w+)\}/g, (_, k) => d[k] ?? "");
Handlebars.registerHelper("localize", L);
const T = (n) => Handlebars.compile(readFileSync(`${root}templates/hud/${n}.hbs`, "utf8"));
Handlebars.registerPartial("bxf-gmt-tile", readFileSync(`${root}templates/hud/gm-tile.hbs`, "utf8"));
const icon = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;

const drake = icon("creatures/reptiles/dragon-horned-blue.webp");
const who = { name: "Ashen Drake", img: drake, color: "var(--bxf-accent)", now: "Bleed 2 · Poison 1 · Burning" };
const templates = [
  ["Bleed", "svg/blood.svg", "rare", true, 3], ["Poison", "svg/poison.svg", "uncommon", true, 5], ["Ignite", "svg/fire.svg", "epic", true, 3],
  ["Holy Power", "svg/sun.svg", "legendary", true, 5], ["Rage", "svg/terror.svg", "relic", true, 5], ["Combo Points", "svg/combat.svg", "uncommon", true, 5],
  ["Cursed Mark of the Forgotten Ninth Circle", "svg/target.svg", "epic", true, 3], ["Burning", "svg/fire.svg", "rare", false, 0], ["Blessed", "svg/angel.svg", "uncommon", false, 0]
].map(([name, img, rarity, stack, max]) => ({ uuid: `Item.${name.replace(/\W/g, "")}`, name, img: icon(img), rarity, stack, max, line: "" }));
const onActor = new Map([["Item.Bleed", 3], ["Item.Poison", 1], ["Item.Burning", 1]]);
const related = relatedOf(onActor, [{ from: "players", label: "Aria · Serrated Sword", uuids: ["Item.Bleed"] }, { from: "players", label: "Nyx · Viper Fang", uuids: ["Item.Poison"] }, { from: "players", label: "Borin · Ember Axe", uuids: ["Item.Ignite"] }, { from: "self", label: "Fire Breath", uuids: ["Item.Burning"] }]);
const give = giveView({ tab: "stacks", query: "", chip: "all" }, { templates, onActor, related, L, F });
const cfg = T("gm-configure")({ name: "Bleed", color: "var(--bxf-rarity-rare)", stack: true, timed: true, turns: 2, now: F("BUXA.GmShortcut.NowOf", { n: 3, max: 3 }), timers: true,
  again: ["", "refresh", "keep"].map((v) => ({ value: v, label: L(`BUXA.GmShortcut.Again.${v || "set"}`), on: !v })), note: F("BUXA.GmShortcut.TurnsInto", { max: 3, name: "Severe Blood Loss" }), give: L("BUXA.GmShortcut.Give") });
const res = resourcesView([{ id: "hp", label: "Health", color: "#c7343f", value: 142, max: 210 }, { id: "ce", label: "Cursed Energy", color: "#3a6fd8", value: 40, max: 60 }, { id: "st", label: "Stamina of the Northern Wind", color: "#5fd08a", value: 8, max: 8 }],
  (id) => ({ src: icon(id === "hp" ? "svg/heal.svg" : "svg/aura.svg") }));

// Board 110: an NPC's actions by name come first, then its pins.
const pins = (name, c, imgs, acts = []) => `<div class="bxf-gmpins" style="--c:${c};position:relative;transform:none;left:0;top:0;display:inline-flex"><span class="bxf-gmpins__nm">${name}</span>${acts.map((a) => `<button type="button" class="bxf-gmpins__a">${a}</button>`).join("")}${imgs.map((p) => `<button type="button" class="bxf-gmpins__p"><img src="${icon(p)}" alt=""></button>`).join("")}</div>`;
const scene = `<div class="bxf bxf-gms-frame"></div><div class="bxf bxf-gms-chip"><i class="fa-solid fa-bolt" inert></i><b>${L("BUXA.GmShortcut.Title")}</b><small>${L("BUXA.GmShortcut.TapToClose")}</small></div>
<div class="bxf bxf-token-layer" style="left:0;top:0;width:1200px;height:700px">
  <div style="position:absolute;left:260px;top:120px;width:160px;height:160px;border:2px solid #e07a7a;background:url('${drake}') center/cover"></div>
  <div class="bxf-tstacks" style="left:340px;top:280px"><span class="bxf-tstack is-max" style="--c:var(--bxf-rarity-rare)"><img src="${icon("svg/blood.svg")}" alt=""><b>3</b></span><span class="bxf-tstack" style="--c:var(--bxf-rarity-uncommon)"><img src="${icon("svg/poison.svg")}" alt=""><b>1</b></span></div>
  <div style="position:absolute;left:340px;top:330px;transform:translateX(-50%)">${pins("Ashen Drake", "#e07a7a", ["magic/fire/beam-jet-stream-embers.webp", "creatures/abilities/mouth-teeth-fire-orange.webp", "creatures/claws/claw-curved-jagged-yellow.webp"])}</div>
  <div style="position:absolute;left:620px;top:200px;width:100px;height:100px;border:2px solid #7cc8ff;background:#222 url('${icon("svg/mystery-man.svg")}') center/cover"></div>
  <div style="position:absolute;left:670px;top:325px;transform:translateX(-50%)">${pins("Goblin Archer", "#7cc8ff", [], ["Shoot arrow", "Scimitar"])}</div>
</div>`;
const views = {
  scene,
  menu: `<div class="bxf bxf-gmt" style="left:40px;top:40px">${T("gm-menu")(who)}</div>`,
  give: `<div class="bxf bxf-gmt" style="left:40px;top:20px">${T("gm-give")({ ...who, ...give })}<div class="bxf-gmt__pop" style="left:120px;top:250px">${cfg}</div></div>`,
  resources: `<div class="bxf bxf-gmt" style="left:40px;top:40px">${T("gm-resources")({ ...who, rows: res, editMax: "Change the max", minus: "−", plus: "+", amount: "Amount" })}</div>`
};

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [label, w, h] of [["", 1100, 680], ["-narrow", 640, 680]]) {
  for (const [name, body] of Object.entries(views)) {
    const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:radial-gradient(ellipse at 40% 40%,#3a4a3a,#1d261d 70%)}</style></head><body class="${BODY_CLASSES}"><div style="position:fixed;inset:0;background:radial-gradient(ellipse at 40% 40%,#3a4a3a,#1d261d 70%)"></div>${body}</body></html>`;
    const file = `${root}design/previews/gm-shortcut-${name}${label}.html`;
    writeFileSync(file, html);
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.goto(pathToFileURL(file).href);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${root}design/previews/gm-shortcut-${name}${label}.png` });
    const problems = name === "scene" ? [] : await lintLayout(page, ".bxf-gmt");
    failures += problems.length;
    console.log(`gm-shortcut-${name}${label}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const p of problems) console.log(`   - ${p}`);
    await page.close();
  }
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
