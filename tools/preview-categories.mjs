// Board 95 A: Buxa settings → Categories window. → design/previews/categories[-narrow].png (exit 1 on layout problems)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (k) => k.split(".").reduce((o, x) => o?.[x], en) ?? k;
Handlebars.registerHelper("localize", localize);
const list = [{ id: "sword", name: "Sword", color: "#e07a7a" }, { id: "fire", name: "Fire", color: "#ff8a4a" }, { id: "ma", name: "Martial Arts of the Northern Wind and the Long Name", color: "#e0a35a" }, { id: "magic", name: "Magic", color: "#7cc8ff" }];
const body = Handlebars.compile(readFileSync(`${root}templates/gives/categories.hbs`, "utf8"))({ list, empty: false });
let bad = 0;
const browser = await chromium.launch();
for (const [label, width] of [["", 480], ["-narrow", 340]]) {
  const html = `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}</head><body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-categories", title: "Categories", body, width, height: 420 })}</body></html>`;
  const file = `${root}design/previews/categories${label}.html`;
  writeFileSync(file, html);
  const page = await browser.newPage({ viewport: { width: width + 80, height: 500 } });
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(500);
  const problems = await lintLayout(page, ".bxf-catwin");
  console.log(`categories${label}: ${problems.length ? problems.join("; ") : "ok"}`);
  bad += problems.length;
  await page.screenshot({ path: `${root}design/previews/categories${label}.png` });
}
await browser.close();
process.exit(bad ? 1 : 0);
