// Board 98: the Zones tool overlay, shop tags / card / price editor, and the Economy window, with Foundry's CSS.
// → design/previews/zones[-narrow].png, economy[-narrow].png (exit 1 on layout problems)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (k) => k.split(".").reduce((o, x) => o?.[x], en) ?? k;
Handlebars.registerHelper("localize", L);
const MAP = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/ui/backgrounds/setup.webp").href;
const IMG = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/mystery-man.svg").href;

const kinds = [["roleplay", "#5fd08a"], ["forbidden", "#e07a7a"], ["shop", "#f2ca43"], ["teleport", "#7cc8ff"]];
const bar = `<div class="bxf-zonesui__bar"><span class="bxf-zonesui__hint">${L("BUXA.Area.NewKind")}</span>${kinds.map(([k, c], i) => `<button type="button" class="bxf-zonesui__kind${i === 1 ? " is-on" : ""}" style="--z: ${c}">${L(`BUXA.Area.Kind.${k}`)}</button>`).join("")}<button type="button" class="bxf-zonesui__x" aria-label="Close">✕</button></div>`;
const label = (x, y, k, c, name, open) => `<div class="bxf-zonesui__label" style="left:${x}px;top:${y}px;--z:${c}"><button type="button">${L(`BUXA.Area.Kind.${k}`)} · ${name}</button>${open ? `<div class="bxf-zonesui__box"><button type="button" class="bxf-zonesui__x" aria-label="Close">✕</button><input type="text" value="${name}" aria-label="Name"><select aria-label="Type"><option>${L(`BUXA.Area.Kind.${k}`)}</option></select><p>${L(`BUXA.Area.Does.${k}`)}</p><button type="button" class="is-danger">${L("BUXA.Area.Remove")}</button></div>` : ""}</div>`;
const zones = `<div class="bxf bxf-zonesui" data-lint>${bar}${label(80, 90, "roleplay", "#5fd08a", "Market Square", false)}${label(480, 90, "forbidden", "#e07a7a", "Boss Arena of the Long Forgotten King", true)}${label(120, 380, "shop", "#f2ca43", "Kreel's Wares", false)}</div>
<div class="bxf bxf-shoptags"><span class="bxf-shoptag" style="left:200px;top:520px">12 Gold</span><span class="bxf-shoptag is-none" style="left:320px;top:520px">${L("BUXA.Shop.NoPrice")}</span></div>
<div class="bxf bxf-shoptip" style="--c: var(--bxf-rarity-rare-name);left:360px;top:420px"><b>Moonsteel Dagger</b><span>Rare</span><em>12 Gold</em><small>${L("BUXA.Shop.Tip")}</small></div>
<form class="bxf bxf-shopedit" style="left:620px;top:380px" data-lint2><b>Moonsteel Dagger</b>
<label><span>${L("BUXA.Shop.Price")}</span><input type="number" value="12"></label><label><span>${L("BUXA.Shop.PaidWith")}</span><select><option>${L("BUXA.Shop.Mode.economy")}</option></select></label>
<label><span>${L("BUXA.Shop.Coin")}</span><select><option>Gold</option></select></label><label><span>${L("BUXA.Shop.Stock")}</span><select><option>${L("BUXA.Shop.StockOne")}</option></select></label>
<span class="bxf-shopedit__row"><button type="submit">${L("BUXA.Shop.Save")}</button><button type="button">${L("BUXA.Shop.Clear")}</button><button type="button">${L("BUXA.Shop.Close")}</button></span></form>`;
const econBody = Handlebars.compile(readFileSync(`${root}templates/gives/economy.hbs`, "utf8"))({
  modes: [{ value: "numbers", label: "Numbers" }, { value: "items", label: "Coin items" }, { value: "both", label: "Both", on: true }], groups: ["coins"], empty: false, full: false,
  rows: [{ id: "copper", name: "Copper", img: IMG, color: "#c87533", group: "coins", first: true, active: true, items: [{ uuid: "", name: "No item" }, { uuid: "x", name: "Copper Coin", on: true }], item: "x", convert: true, rate: 1 },
    { id: "gold", name: "Gold of the Old Imperial Mint", img: IMG, color: "#f2ca43", group: "coins", first: false, per: 5, prevName: "Silver", worth: "= 25 Copper", active: true, items: [{ uuid: "", name: "No item" }], item: "" },
    { id: "shards", name: "Soul Shards", img: "", color: "#c8a0ff", group: "", first: true, active: false, items: [{ uuid: "", name: "No item", on: true }], item: "" }]
});

const browser = await chromium.launch();
let bad = 0;
for (const [label2, w] of [["", 1200], ["-narrow", 760]]) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;width:${w}px;height:640px;background:url(${MAP}) center/cover}</style></head><body class="${BODY_CLASSES}">${zones}</body></html>`;
  writeFileSync(`${root}design/previews/zones${label2}.html`, html);
  const page = await browser.newPage({ viewport: { width: w, height: 640 } });
  await page.goto(pathToFileURL(`${root}design/previews/zones${label2}.html`).href);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${root}design/previews/zones${label2}.png` });
  const problems = [...(await lintLayout(page, ".bxf-zonesui__box")), ...(await lintLayout(page, ".bxf-shopedit")), ...(await lintLayout(page, ".bxf-zonesui__bar"))];
  console.log(`zones${label2}: ${problems.length ? problems.join("; ") : "ok"}`);
  bad += problems.length;
  const eh = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}</head><body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-economy", title: "Economy", body: econBody, width: label2 ? 340 : 460, height: 420 })}</body></html>`;
  writeFileSync(`${root}design/previews/economy${label2}.html`, eh);
  await page.goto(pathToFileURL(`${root}design/previews/economy${label2}.html`).href);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${root}design/previews/economy${label2}.png` });
  const p2 = await lintLayout(page, ".bxf-econ");
  console.log(`economy${label2}: ${p2.length ? p2.join("; ") : "ok"}`);
  bad += p2.length;
  await page.close();
}
// Board 99: Named zone banners, animation frozen at full view.
for (const [style, title, sub] of [["center", "Basic Village", "A quiet place at the edge of the woods"], ["corner", "Abandoned Mine", "Danger · Level 6"], ["cinematic", "Forest of Shadows", ""]]) {
  const bars = style === "cinematic" ? '<span class="bxf-namedz__bar"></span><span class="bxf-namedz__bar is-low"></span>' : "";
  const line = style === "center" ? '<span class="bxf-namedz__line"></span>' : "";
  const banner = `<div class="bxf bxf-namedz is-${style}" style="--nz:#f2e6c8;animation:none">${bars}<div class="bxf-namedz__text">${line}<b style="animation:none">${title}</b>${line}${sub ? `<span class="bxf-namedz__sub">${sub}</span>` : ""}</div></div>`;
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}<style>body{margin:0;width:1200px;height:640px;background:url(${MAP}) center/cover}.bxf-namedz *{animation:none!important}</style></head><body class="${BODY_CLASSES}">${banner}</body></html>`;
  writeFileSync(`${root}design/previews/named-${style}.html`, html);
  const page = await browser.newPage({ viewport: { width: 1200, height: 640 } });
  await page.goto(pathToFileURL(`${root}design/previews/named-${style}.html`).href);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${root}design/previews/named-${style}.png` });
  await page.close();
}
await browser.close();
process.exit(bad ? 1 : 0);
