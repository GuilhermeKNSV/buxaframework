// Board 95 A: each card of the Form page on its own (run after tools/preview-config.mjs). → design/previews/config-form-card<i>[-narrow].png
import { chromium } from "playwright";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const browser = await chromium.launch();
for (const label of ["", "-narrow"]) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  await page.goto(pathToFileURL(`${root}design/previews/config-form${label}.html`).href);
  await page.waitForTimeout(500);
  const cards = await page.$$('section[data-bxf-tab="form"] .bxf-card2');
  for (let i = 0; i < cards.length; i++) {
    await cards[i].scrollIntoViewIfNeeded();
    await cards[i].screenshot({ path: `${root}design/previews/config-form-card${i}${label}.png` });
  }
  await page.close();
}
await browser.close();
