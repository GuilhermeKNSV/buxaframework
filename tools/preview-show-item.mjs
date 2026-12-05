// Preview of "Show item" (owner 2026-12-05): the item sheet card in a chat message → design/previews/show-item.png
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { prepareItemSheetContext } from "../src/ui/sheets/item-sheet-context.mjs";
import { SAMPLES, sampleRules } from "../src/services/dev-samples.mjs";
import { foundryHead, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { setGives } from "../src/ui/base/gives.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";
import { readGiveIcons } from "../src/core/gives/catalog.mjs";
// Board 65: the give catalog as in a fresh world; Foundry's "icons/…" point at its public folder.
setGives(() => ({ cfg: defaultProgressionConfig(), icons: readGiveIcons(null), L: (k) => k.split(".").pop() }));
const PUBLIC_ICONS = (h) => h.replace(/src="icons\//g, 'src="file:///D:/Foundry/Foundry%20Virtual%20Tabletop/resources/app/public/icons/');

const root = fileURLToPath(new URL("..", import.meta.url));
const foundryPublic = "D:/Foundry/Foundry Virtual Tabletop/resources/app/public/";
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
Handlebars.registerHelper("localize", localize);
Handlebars.registerHelper("or", (...a) => a.slice(0, -1).some(Boolean));
Handlebars.registerHelper("eq", (a, b) => a === b);
Handlebars.registerPartial("bxf-rich", readFileSync(`${root}templates/rich-text.hbs`, "utf8"));
const template = Handlebars.compile(readFileSync(`${root}templates/item-sheet.hbs`, "utf8"));
const abilities = { dex: { value: 16, mod: 3 }, str: { value: 18, mod: 4 } };
const labels = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };
const { showItemContext } = await import("../src/ui/chat/show-item.mjs");
const die = (id, faces, bonus, label) => ({ id, name: id, label, rollMode: "normal", mode: "fixed", count: 1, faces, modifier: { kind: "none" }, bonus });
const { defaultItemRules } = await import("../src/core/items/rules.mjs");
const ctxOf = (name, img, flagRules) => showItemContext(prepareItemSheetContext({ attributeLabel: (k) => labels[k] ?? k, resourceLabel: (id) => id,
  item: { name, img: pathToFileURL(foundryPublic + img).href, typeName: "Loot", weight: 1, flagRules, owned: true, actor: { abilities, level: 3 } },
  isGM: false, framedArt: false, localize, format, targetLabel: (t) => `${labels[t.key] ?? t.key}${t.field === "mod" ? " Modifier" : ""}` }));
const pick = (i) => sampleRules(SAMPLES[i]);
const cards = [ctxOf("Fire Bolt", "icons/svg/fire.svg", { ...defaultItemRules(), rarity: "rare", dice: [die("bolt", 4, 0, "Bolt"), die("unl", 8, 1, "Unleash")] }), ctxOf(SAMPLES[9].name, SAMPLES[9].img, pick(9))];
const msg = (c) => `<li class="chat-message message flexcol"><header class="message-header flexrow"><h4 class="message-sender">Aria Vel</h4></header><div class="message-content"><div class="bxf bxf-showitem">${template(c)}</div></div></li>`;
const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;background:#1b1d24;display:block;padding:12px}</style></head><body class="${BODY_CLASSES}"><div id="chat" style="width:300px"><ol class="chat-log plain">${cards.map(msg).join("")}</ol></div></body></html>`;
writeFileSync(`${root}design/previews/show-item.html`, PUBLIC_ICONS(html));
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 340, height: 1400 } });
await p.goto(pathToFileURL(`${root}design/previews/show-item.html`).href); await p.waitForTimeout(1200);
await p.screenshot({ path: `${root}design/previews/show-item.png`, fullPage: true });
const problems = await lintLayout(p, ".bxf-showitem");
console.log(problems.length ? problems.join("\n") : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.", await p.$$eval("button, [data-action]", (e) => e.length + " clickables"));
await b.close();
