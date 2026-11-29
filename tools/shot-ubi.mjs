// The Scenes list footer with Universal Battlemap Importer's button (run after tools/preview-directory.mjs).
import { chromium } from "playwright";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 2440, height: 720 } });
await page.goto(pathToFileURL(`${root}design/previews/directory.html`).href);
await page.waitForTimeout(600);
for (const sec of await page.$$(".bxf-dir")) {
  if ((await sec.textContent()).includes("The Drowned Keep")) await sec.screenshot({ path: `${root}design/previews/directory-scenes-ubi.png` });
}
await browser.close();
