// Preview + layout check of the Buxa Image Library (design m2d/ImageLibrary) with Foundry's CSS and Foundry's own icons.
// Usage: node tools/preview-image-library.mjs → design/previews/image-library-<state>[-narrow].png. Exit 1 on layout problems.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { defaultPrefs, usedImages, defaultImageLibrary } from "../src/core/media/library.mjs";
import { buildLibraryView } from "../src/ui/apps/image-library-context.mjs";
import { readAlbums } from "../src/core/media/albums.mjs";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const PUBLIC = "D:/Foundry/Foundry Virtual Tabletop/resources/app/public/";
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, d) => localize(key).replace(/\{(\w+)\}/g, (_, k) => d[k]);
Handlebars.registerHelper("localize", localize);
const parts = ["head", "tree", "grid", "preview", "foot"].map((p) => Handlebars.compile(readFileSync(`${root}templates/image-library/${p}.hbs`, "utf8")));

const dir = "icons/weapons/swords";
const files = readdirSync(`${PUBLIC}${dir}`).filter((f) => /\.(webp|png|svg)$/.test(f)).map((f) => `${dir}/${encodeURIComponent(f)}`);
const listings = new Map([
  ["public:", { dirs: ["icons"], files: [] }],
  ["public:icons", { dirs: ["icons/commodities", "icons/consumables", "icons/equipment", "icons/magic", "icons/Legendary", "icons/Epic", "icons/Uncommon", "icons/weapons"], files: [] }],
  ["public:icons/weapons", { dirs: ["icons/weapons/axes", "icons/weapons/bows", "icons/weapons/swords", "icons/weapons/a-very-long-folder-name-for-wrapping"], files: [] }],
  ["public:icons/weapons/swords", { dirs: [], files }]
]);
const prefs = { ...defaultPrefs(), favImages: [files[3], files[7]], favFolders: [{ source: "public", path: "icons/weapons/swords" }, { source: "data", path: "worlds/test/portraits" }], recent: files.slice(0, 5), start: { source: "public", path: "icons/weapons" } };
const used = usedImages([{ label: "Stormcaller's Longsword of the Endless Tempest", paths: [files[3]] }, { label: "Bob", paths: [files[0], files[3]] }, { label: "Guard", paths: [files[9]] }]);
const base = {
  source: "public", path: "icons/weapons/swords", query: "", collection: "all", selected: files[3], shown: 300, scan: null, prefs, used,
  home: { source: "public", path: "icons" }, listings, expanded: new Set(["icons", "icons/weapons", "icons/weapons/swords"]),
  folderMode: false, allowNone: true, isGM: true, canUpload: false, title: "Image library", error: null
};
const states = {
  pick: base,
  search: { ...base, query: "blade", scan: { busy: true, images: files.slice(0, 6), folders: 12, partial: false } },
  empty: { ...base, collection: "favorites", prefs: { ...prefs, favImages: [] }, selected: null },
  upload: { ...base, source: "data", path: "worlds/test/portraits", listings: new Map([["data:", { dirs: ["worlds"], files: [] }], ["data:worlds/test/portraits", { dirs: [], files: [] }]]), canUpload: true, selected: null, expanded: new Set() },
  folder: { ...base, folderMode: true, selected: null, home: defaultImageLibrary().home },
  // Board 66 A: a folder with subfolder tiles (peeks of 4), its own pictures, back available, writable (New folder).
  browse: { ...base, source: "data", path: "worlds/test/art", selected: null, back: [{ source: "data", path: "worlds/test", album: null }], canWrite: true, canUpload: true,
    expanded: new Set(["worlds", "worlds/test", "worlds/test/art"]),
    listings: new Map([["data:", { dirs: ["worlds"], files: [] }], ["data:worlds", { dirs: ["worlds/test"], files: [] }], ["data:worlds/test", { dirs: ["worlds/test/art", "worlds/test/maps"], files: [] }],
      ["data:worlds/test/art", { dirs: ["worlds/test/art/Weapons", "worlds/test/art/Legendary", "worlds/test/art/Portraits%20of%20the%20Northern%20Reaches", "worlds/test/art/empty"], files: files.slice(20, 24) }],
      ["data:worlds/test/art/Weapons", { dirs: [], files: files.slice(0, 9) }], ["data:worlds/test/art/Legendary", { dirs: ["x"], files: files.slice(9, 12) }],
      ["data:worlds/test/art/Portraits%20of%20the%20Northern%20Reaches", { dirs: [], files: files.slice(12, 13) }], ["data:worlds/test/art/empty", { dirs: [], files: [] }]]) },
  // Board 66 C + E: an album open (GM), nested albums in the tree.
  album: { ...base, album: "a2", selected: files[4], back: [{ source: "public", path: "icons", album: null }], albumOpen: new Set(["a2"]),
    albums: readAlbums({ albums: [{ id: "a1", name: "Legendary loot", color: "#f2ca43", images: files.slice(0, 2) }, { id: "a2", name: "Campaign 2", color: "#e07a7a", images: files.slice(2, 10) },
      { id: "a3", name: "Act I bosses", color: "#7cc8ff", parent: "a2", images: [] }, { id: "a4", name: "Shops", color: "#5fd08a", parent: "a2", images: files.slice(0, 1) }] }) }
};

mkdirSync(`${root}design/previews`, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
for (const [label, width, height] of [["", 1060, 700], ["-narrow", 760, 640]]) {
  for (const [name, s] of Object.entries(states)) {
    const ctx = { ...buildLibraryView(s, { localize, format }), multi: name === "pick" };
    const body = parts.map((t) => t(ctx)).join("\n");
    const html = `<!doctype html><html><head><meta charset="utf-8"><base href="${pathToFileURL(PUBLIC).href}">${foundryHead(root)}<style>body{margin:0;padding:20px;background:#30343b;overflow:auto}</style></head>
<body class="${BODY_CLASSES}">${foundryWindow({ classes: "bxf bxf-image-library", title: ctx.title, body, width, height })}</body></html>`;
    const file = `${root}design/previews/image-library-${name}${label}.html`;
    writeFileSync(file, html);
    const page = await browser.newPage({ viewport: { width: width + 40, height: height + 40 } });
    await page.goto(pathToFileURL(file).href);
    // In Foundry the picker fills each <img data-lib-src> with a thumbnail (image-thumbs.mjs); file:// cannot fetch, so the file itself.
    await page.evaluate(() => { for (const i of document.querySelectorAll("img[data-lib-src]")) i.src = i.dataset.libSrc; });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${root}design/previews/image-library-${name}${label}.png` });
    if (name === "pick") {
      // Ctrl + click: three pictures picked, numbered (owner 2026-11-14).
      await page.evaluate((label) => {
        [...document.querySelectorAll("[data-lib-tile]")].slice(0, 3).forEach((t, i) => { t.classList.add("is-picked"); t.dataset.n = String(i + 1); });
        const b = document.querySelector('[data-lib="pick"]'); if (b) { b.disabled = false; b.textContent = label; }
      }, format("BUXA.Lib.UseMany", { n: 3 }));
      await page.screenshot({ path: `${root}design/previews/image-library-multi${label}.png` });
      // Right-click menu on a folder (same markup as the inventory menu, positioned like openPopover).
      const menu = Handlebars.compile(readFileSync(`${root}templates/actor/inv-menu.hbs`, "utf8"))({ entries: [
        { key: "start", label: localize("BUXA.Lib.Menu.Start"), detail: localize("BUXA.Lib.Menu.StartDetail") },
        { key: "home", label: localize("BUXA.Lib.Menu.Home"), detail: localize("BUXA.Lib.Menu.HomeDetail") },
        { key: "fav", label: localize("BUXA.Lib.Menu.Unfav") }] });
      await page.evaluate((html) => {
        const host = document.querySelector(".window-content"), a = document.querySelectorAll(".bxf-lib__row")[4].getBoundingClientRect(), r = host.getBoundingClientRect();
        const pop = document.createElement("div"); pop.className = "bxf-pop bxf-pop--menu"; pop.innerHTML = html;
        pop.style.left = `${a.left - r.left + 30}px`; pop.style.top = `${a.bottom - r.top + 4}px`; host.append(pop);
      }, menu);
      await page.screenshot({ path: `${root}design/previews/image-library-menu${label}.png` });
      await page.evaluate(() => document.querySelector(".bxf-pop").remove());
    }
    const problems = await lintLayout(page, ".window-content");
    failures += problems.length;
    console.log(`${name}${label || " (default)"}: ${problems.length ? problems.length + " problem(s)" : "ok"}`);
    for (const p of problems) console.log(`   - ${p}`);
    await page.close();
  }
}
await browser.close();
console.log(failures ? `Layout check: ${failures} problem(s). Browser preview with Foundry CSS, not Foundry itself.` : "Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
process.exit(failures ? 1 : 0);
