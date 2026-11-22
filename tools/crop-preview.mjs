// Dev helper: crop some elements of a preview HTML at 2x for close inspection.
// Usage: node tools/crop-preview.mjs <html> <out.png> <selector> [index...]
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";

const [html, out, sel, ...idx] = process.argv.slice(2);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 2400, height: 1400 }, deviceScaleFactor: 2 });
await p.goto(pathToFileURL(html).href);
await p.waitForTimeout(400);
const els = await p.$$(sel);
const pick = idx.length ? idx.map(Number).map((i) => els[i]) : els;
const boxes = await Promise.all(pick.map((e) => e.boundingBox()));
const x = Math.min(...boxes.map((r) => r.x));
const y = Math.min(...boxes.map((r) => r.y));
const w = Math.max(...boxes.map((r) => r.x + r.width)) - x;
const h = Math.max(...boxes.map((r) => r.y + r.height)) - y;
await p.screenshot({ path: out, fullPage: true, clip: { x, y, width: w, height: h } });
await b.close();
